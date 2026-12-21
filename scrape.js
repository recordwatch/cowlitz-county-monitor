import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { fetchRoster } from './scrapers/cowlitz.js';
import { nowLocalIso } from './utils.js';
import { buildStats } from './stats.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// DATA_DIR lets the tests run the real scraper against a throwaway folder.
const STORAGE_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(STORAGE_DIR, { recursive: true });

const LOG_FILE    = path.join(STORAGE_DIR, 'change_log.json');
const STATS_FILE  = path.join(STORAGE_DIR, 'stats.json');
const STATUS_FILE = path.join(STORAGE_DIR, 'status.json');

// If more than this share (and more than MAX_DROP_PEOPLE) of the people in
// custody last run are missing from the roster by inmate number, assume the
// page is broken or partial, not a mass release, and stop without writing.
// Backtest of 4,479 runs (2026-10-10..12-09): at most 7 of 177 people (4.0%)
// left between two runs. ALLOW_LARGE_DROP=1 (the workflow's allow_large_drop
// input) accepts a real large drop.
const MAX_DROP_RATIO = 0.10;
const MAX_DROP_PEOPLE = 5;

function readJSON(file, fallback) {
  try {
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch (e) {
    console.error(`Could not parse ${file}: ${e.message}`);
    process.exit(1); // never overwrite history with an empty array
  }
  return fallback;
}

function writeJSON(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
}

// Booking times are stored as "YYYY-MM-DDTHH:MM:SS" (Pacific local).
const VALID_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/;

// One-time repair of bookings split in two before the inmate-number match
// existed: the county corrected the booking time, so the old record was
// released (falsely) and a duplicate was booked in the same run. Each pair is
// merged into the original record: earliest firstSeen and baseline from the
// original; booking time, status, release, charges and location from the
// corrected one. The duplicate row is removed. Runs every time but only acts
// while both rows exist and still look like a split, so it's safe to repeat.
// Pairs: [original id, duplicate id], found by audit on 2026-12-02.
const SPLIT_BOOKINGS = [
  ['30681-20261130193923', '30681-20261130190000'],
  ['102249-20261128103105', '102249-20261128100000'],
];

function repairCorrectedBookings(log) {
  for (const [origId, dupId] of SPLIT_BOOKINGS) {
    const orig = log.find(e => e.id === origId);
    const dup = log.find(e => e.id === dupId);
    if (!orig || !dup) continue;
    const looksSplit = orig.inmateNumber === dup.inmateNumber &&
      orig.status === 'released' && orig.releasedAt === dup.firstSeen &&
      dup.bookedAt < orig.firstSeen;
    if (!looksSplit) {
      console.error(`  REPAIR SKIPPED: ${origId} / ${dupId} no longer look like one booking split in two`);
      continue;
    }
    Object.assign(orig, {
      name: dup.name,
      bookedAt: dup.bookedAt,
      location: dup.location,
      arrestingAgency: dup.arrestingAgency || orig.arrestingAgency,
      bondTotal: dup.bondTotal ?? orig.bondTotal,
      charges: dup.charges.length ? dup.charges : orig.charges,
      status: dup.status,
      releasedAt: dup.releasedAt,
    });
    log.splice(log.indexOf(dup), 1);
    console.log(`  REPAIRED: merged ${dupId} into ${origId} (corrected booking time, false release removed)`);
  }
}

// Cowlitz has no release feed: every release time is our scrape time, so
// every release is labeled 'detected'. Releases recorded before the label
// existed (2026-12-09) get it here. Runs every time but only acts while an
// unlabeled release exists, so it's safe to repeat.
function labelDetectedReleases(log) {
  let labeled = 0;
  for (const e of log) {
    if (e.status === 'released' && !e.releaseSource) {
      e.releaseSource = 'detected';
      labeled++;
    }
  }
  if (labeled) console.log(`  LABELED: ${labeled} earlier releases as releaseSource 'detected'`);
}

async function run() {
  const now = nowLocalIso();
  console.log(`[${now}] Running scrape...`);

  // change_log.json is every booking we've ever seen, newest booking first.
  // Entries are updated in place (charges refresh, release) — no separate roster file.
  const log = readJSON(LOG_FILE, []);
  const isFirstRun = log.length === 0;

  let inmates;
  try {
    inmates = await fetchRoster();
  } catch (err) {
    console.error('Roster fetch failed:', err.message);
    process.exit(1);
  }

  repairCorrectedBookings(log);
  labelDetectedReleases(log);

  // When the previous run finished. A booking time at or before it was already
  // on the page last run, so a changed time on a known person is a correction.
  const prevRunAt = readJSON(STATUS_FILE, {}).lastUpdated || null;

  const byId = new Map(log.map(e => [e.id, e]));
  const wasInCustody = log.filter(e => e.status === 'in_custody');
  // The inmate number is per person and a person has one open booking, so
  // people already in custody are also matched by number. Otherwise a booking
  // time the county corrects changes the id and logs a false release plus a
  // duplicate booking (happened 2026-11-28 and 2026-12-01).
  const inCustodyByNumber = new Map(wasInCustody.map(e => [e.inmateNumber, e]));

  // Counting missing inmate numbers, not the head count, also catches shifted
  // columns under an unchanged header and junk new rows that hide losses.
  const listedNumbers = new Set(inmates.map(i => i.inmateNumber));
  const missing = wasInCustody.filter(e => !listedNumbers.has(e.inmateNumber)).length;
  const bigDrop = missing > MAX_DROP_PEOPLE && missing > wasInCustody.length * MAX_DROP_RATIO;
  if (inmates.length === 0 || (bigDrop && process.env.ALLOW_LARGE_DROP !== '1')) {
    console.error(`Got ${inmates.length} inmates; ${missing} of the ${wasInCustody.length} in custody last run are missing — skipping diff to avoid false releases. If this is a real drop, run the workflow by hand with allow_large_drop.`);
    process.exit(1);
  }
  if (bigDrop) console.log(`  ALLOW_LARGE_DROP: accepting ${missing} of ${wasInCustody.length} missing (${inmates.length} listed).`);

  const currentIds = new Set();
  let newCount = 0;

  for (const inmate of inmates) {
    let existing = byId.get(inmate.id);
    if (!existing) {
      const open = inCustodyByNumber.get(inmate.inmateNumber);
      if (open && !VALID_TIME.test(inmate.bookedAt || '')) {
        // A blank or unparseable time is not evidence of a new booking: keep
        // the booking we have and its last good time.
        console.log(`  BOOKING TIME UNREADABLE: ${inmate.inmateNumber} shows ${JSON.stringify(inmate.bookedAt)}; keeping ${open.bookedAt}`);
        existing = open;
      } else if (open && prevRunAt && inmate.bookedAt <= prevRunAt) {
        // Same person, a time that was already past at our last run: the
        // county corrected the booking we already have. A time after our last
        // run means they were released and booked again in between, so that
        // falls through to a new booking (and the old one is released below).
        // Log only a real change: a corrected booking keeps its original id, so
        // it comes through here every run with the time it already has.
        if (open.bookedAt !== inmate.bookedAt) {
          console.log(`  BOOKING TIME CORRECTED: ${inmate.inmateNumber} ${open.bookedAt} -> ${inmate.bookedAt}`);
        }
        open.bookedAt = inmate.bookedAt;
        existing = open;
      }
    }
    const key = existing ? existing.id : inmate.id;
    if (currentIds.has(key)) continue;
    currentIds.add(key);

    if (!existing) {
      console.log(`  NEW: ${inmate.name} (${inmate.inmateNumber})`);
      const entry = {
        ...inmate,
        status: 'in_custody',
        firstSeen: now,
        releasedAt: null,
        // true = already in jail when monitoring started, so we didn't watch
        // this booking happen. Stats use it to avoid skewed "new booking" counts.
        baseline: isFirstRun
      };
      log.push(entry);
      byId.set(entry.id, entry);
      newCount++;
      continue;
    }

    // Listed again after we marked them released: undo the release, but keep
    // a record of it in releaseReversals instead of erasing it (as Clark does).
    if (existing.status === 'released') {
      console.log(`  REAPPEARED: ${existing.name} (${existing.inmateNumber}), release at ${existing.releasedAt} undone`);
      existing.releaseReversals = [...(existing.releaseReversals || []),
        { releasedAt: existing.releasedAt, releaseSource: existing.releaseSource ?? null, reversedAt: now }];
    }

    // Still in custody: refresh fields that change during a stay (cell moves,
    // added charges, bond set). Keep old charges if the page shows none, so a
    // flaky render never wipes good data.
    existing.status = 'in_custody';
    existing.releasedAt = null;
    delete existing.releaseSource;
    existing.name = inmate.name;
    existing.location = inmate.location;
    existing.arrestingAgency = inmate.arrestingAgency || existing.arrestingAgency;
    existing.bondTotal = inmate.bondTotal ?? existing.bondTotal;
    if (inmate.charges.length) existing.charges = inmate.charges;
  }

  // Cowlitz publishes no release feed, so release time = the scrape where
  // they were first missing. Accurate to within one scrape interval (~30 min).
  let releasedCount = 0;
  for (const entry of wasInCustody) {
    if (currentIds.has(entry.id)) continue;
    console.log(`  RELEASED: ${entry.name} (${entry.inmateNumber})`);
    entry.status = 'released';
    entry.releasedAt = now;
    entry.releaseSource = 'detected';
    releasedCount++;
  }

  log.sort((a, b) => (b.bookedAt || '').localeCompare(a.bookedAt || ''));

  writeJSON(LOG_FILE, log);
  writeJSON(STATUS_FILE, { inCustody: currentIds.size, lastUpdated: now });
  writeJSON(STATS_FILE, buildStats(log, now));
  console.log(`[${nowLocalIso()}] Done. ${newCount} new, ${releasedCount} released, ${currentIds.size} in custody.`);
}

run().catch(err => {
  console.error('Fatal:', err);
  process.exit(1);
});
