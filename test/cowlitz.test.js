// Header checks and the drop guard. Pages are built in the live page's shape
// (checked 2026-12-09) with made-up people, so these never touch ./data or the
// network.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseRoster } from '../scrapers/cowlitz.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// As the live page prints them ("Charge<br>Description" etc.).
const ROSTER_TH = ['Name', '', 'Number', 'Booked At', 'Location', 'Victim Notification'];
const CHARGE_TH = ['Charge<br>Description', 'Offense<br>Date', 'Arresting<br>Agency', 'Court', 'Warrant/Citation #',
  'Disposition', 'Billing<br>Agency', 'Bond<br>Type', 'Bond<br>Amount'];

const th = hs => hs.map(h => `<th>${h}</th>`).join('');
const td = cs => cs.map(c => `<td>${c}</td>`).join('');

function rowAndModal(p, chargeTh) {
  const row = `<tr>${td([`LAST${p.n}, FIRST`, '<button>Profile / Charges</button>', p.num, p.booked ?? '2026-12-03 20:15:00', 'A12', 'Register |'])}</tr>`;
  const profile = [['Inmate #', p.num], ['Bond Total', '$2,500.00'], ['Arresting<br>Agency', 'CCCD']]
    .map(([l, v]) => `<tr><th>${l}</th><td>${v}</td></tr>`).join('');
  const charges = `<table><thead><tr>${th(chargeTh)}</tr></thead><tbody><tr>` +
    td(['THEFT 3', '2026-12-03 19:45:00', 'LPD', 'DISTRICT', 'C123', '', '', 'Cash', '$2,500.00']) + '</tr></tbody></table>';
  const modal = `<div id="Modal-tab-${p.num}"><div id="profile_${p.num}"><table><tbody>${profile}</tbody></table></div>` +
    `<div id="charges_${p.num}">${charges}</div></div>`;
  return { row, modal };
}

function page(people, { rosterTh = ROSTER_TH, chargeTh = CHARGE_TH } = {}) {
  const parts = people.map(p => rowAndModal(p, chargeTh));
  return `<html><body><table id="basic-btn"><thead><tr>${th(rosterTh)}</tr></thead><tbody>` +
    parts.map(x => x.row).join('') + `</tbody></table>${parts.map(x => x.modal).join('')}</body></html>`;
}

const person = n => ({ n, num: String(100000 + n) });
const people = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => person(from + i));

const changed = expected => ({
  renamed: expected.map((h, i) => (i === 2 ? `${h} X` : h)),
  reordered: [expected[2], expected[1], expected[0], ...expected.slice(3)],
  added: [...expected, 'Extra'],
  missing: expected.slice(0, -1),
  none: [],
});

// ── Parser header checks ─────────────────────────────────────────────────────

test('expected headers: parses, charges and profile read', () => {
  const { inmates, chargeHeaderError } = parseRoster(page([person(1)]));
  assert.equal(chargeHeaderError, null);
  assert.equal(inmates[0].inmateNumber, '100001');
  assert.equal(inmates[0].bookedAt, '2026-12-03T20:15:00');
  assert.equal(inmates[0].bondTotal, 2500);
  assert.equal(inmates[0].arrestingAgency, 'CCCD');
  assert.equal(inmates[0].charges.length, 1);
  assert.equal(inmates[0].charges[0].bondAmount, 2500);
});

test('roster headers renamed, reordered, added, missing or absent: throws', () => {
  for (const [name, hs] of Object.entries(changed(ROSTER_TH))) {
    assert.throws(() => parseRoster(page([person(1)], { rosterTh: hs })), /Roster: column headers changed/, name);
  }
  assert.throws(() => parseRoster('<html><body>Site maintenance</body></html>'), /Roster: column headers changed/, 'placeholder page');
});

test('charges headers changed: no charges read, error returned, roster still parses', () => {
  for (const [name, hs] of Object.entries(changed(CHARGE_TH))) {
    const { inmates, chargeHeaderError } = parseRoster(page([person(1), person(2)], { chargeTh: hs }));
    assert.equal(inmates.length, 2, name);
    assert.match(chargeHeaderError, /Charges: column headers changed/, name);
    assert.equal(inmates[0].charges.length, 0, name);
  }
});

// ── End to end: the real scrape.js against built pages in a temp DATA_DIR ────

function scrapeWith(n, html, env = {}, seed) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cowlitz-test-'));
  const log = Array.from({ length: n }, (_, i) => ({
    id: `${100001 + i}-20261203201500`, inmateNumber: String(100001 + i), name: `LAST${i + 1}, FIRST`,
    bookedAt: '2026-12-03T20:15:00', location: 'A12', arrestingAgency: 'CCCD', bondTotal: 2500,
    charges: [{ description: 'OLD CHARGE' }], status: 'in_custody', firstSeen: '2026-12-03T20:47:00',
    releasedAt: null, baseline: false,
  }));
  if (seed) seed(log);
  fs.mkdirSync(path.join(dir, 'data'));
  fs.writeFileSync(path.join(dir, 'data/change_log.json'), JSON.stringify(log));
  fs.writeFileSync(path.join(dir, 'data/status.json'), JSON.stringify({ inCustody: n, lastUpdated: '2026-12-09T10:00:00' }));
  fs.writeFileSync(path.join(dir, 'page.html'), html);
  // stdout and stderr both kept: a run that succeeds can still log an error.
  const run = spawnSync('node', ['scrape.js'], { cwd: ROOT, encoding: 'utf8',
    env: { ...process.env, DATA_DIR: path.join(dir, 'data'), ROSTER_HTML_FILE: path.join(dir, 'page.html'), ALLOW_LARGE_DROP: '', ...env } });
  const after = JSON.parse(fs.readFileSync(path.join(dir, 'data/change_log.json'), 'utf8'));
  fs.rmSync(dir, { recursive: true, force: true });
  return { code: run.status, out: `${run.stdout}${run.stderr}`, rows: after.length, after,
    released: after.filter(e => e.status === 'released').length };
}

test('guard: 7 of 100 leave (worst real run) -> goes through', () => {
  const r = scrapeWith(100, page(people(1, 93)));
  assert.equal(r.code, 0, r.out);
  assert.equal(r.released, 7);
});

test('guard: 10 of 100 leave -> goes through; 11 -> stops, nothing released', () => {
  assert.equal(scrapeWith(100, page(people(1, 90))).code, 0);
  const r = scrapeWith(100, page(people(1, 89)));
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /11 of the 100 in custody last run are missing/);
  assert.equal(r.released, 0);
});

test('guard: 20 missing stops; allow_large_drop accepts it', () => {
  const html = page(people(1, 80));
  assert.equal(scrapeWith(100, html).code, 1);
  const ok = scrapeWith(100, html, { ALLOW_LARGE_DROP: '1' });
  assert.equal(ok.code, 0, ok.out);
  assert.equal(ok.released, 20);
  assert.match(ok.out, /ALLOW_LARGE_DROP: accepting 20 of 100 missing/);
});

test('guard: 20 missing hidden by 20 junk new rows (head count flat) -> stops', () => {
  const r = scrapeWith(100, page([...people(1, 80), ...people(501, 520)]));
  assert.equal(r.code, 1, r.out);
  assert.equal(r.rows, 100);
});

test('audit case: extra cell in every row under an unchanged header -> stops, nothing released', () => {
  const html = page(people(1, 100)).replace(/<tr><td>LAST/g, '<tr><td>img</td><td>LAST');
  const r = scrapeWith(100, html);
  assert.equal(r.code, 1, r.out);
  assert.equal(r.rows, 100);
  assert.equal(r.released, 0);
});

test('audit case: extra roster column (header and cells) -> stops, nothing released', () => {
  const html = page(people(1, 100), { rosterTh: ['Photo', ...ROSTER_TH] }).replace(/<tr><td>LAST/g, '<tr><td>img</td><td>LAST');
  const r = scrapeWith(100, html);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /Roster: column headers changed/);
  assert.equal(r.released, 0);
});

test('charges header changed on a live run: logged, old charges kept, run goes through', () => {
  const r = scrapeWith(10, page(people(1, 10), { chargeTh: [...CHARGE_TH, 'Extra'] }));
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Charges: column headers changed.*keeping the charges we already have/);
  assert.ok(r.after.every(e => e.charges[0]?.description === 'OLD CHARGE'));
});

test('guard: small roster, 5 of 8 leave -> goes through; 6 of 8 -> stops', () => {
  assert.equal(scrapeWith(8, page(people(1, 3))).released, 5);
  assert.equal(scrapeWith(8, page(people(1, 2))).code, 1);
});

test('empty roster or a maintenance page -> stops', () => {
  assert.equal(scrapeWith(8, page([])).code, 1);
  const r = scrapeWith(8, '<html><body>Site maintenance</body></html>');
  assert.equal(r.code, 1);
  assert.match(r.out, /Roster: column headers changed/);
});

// ── Reappearance: a released booking listed again ────────────────────────────

const releaseFirst = (...idx) => log => idx.forEach(i => Object.assign(log[i], { status: 'released', releasedAt: '2026-12-08T14:05:00' }));

test('reappearance: release undone, kept in releaseReversals, logged, no duplicate', () => {
  const r = scrapeWith(10, page(people(1, 10)), {}, releaseFirst(0));
  assert.equal(r.code, 0, r.out);
  assert.equal(r.rows, 10);
  const e = r.after.find(x => x.inmateNumber === '100001');
  assert.equal(e.status, 'in_custody');
  assert.equal(e.releasedAt, null);
  assert.equal(e.releaseReversals.length, 1);
  assert.equal(e.releaseReversals[0].releasedAt, '2026-12-08T14:05:00');
  assert.match(e.releaseReversals[0].reversedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);
  assert.match(r.out, /REAPPEARED: LAST1, FIRST \(100001\), release at 2026-12-08T14:05:00 undone/);
});

test('reappearance twice: earlier reversal kept, new one added after it', () => {
  const r = scrapeWith(10, page(people(1, 10)), {}, log => {
    releaseFirst(0)(log);
    log[0].releaseReversals = [{ releasedAt: '2026-12-05T09:00:00', reversedAt: '2026-12-05T09:30:00' }];
  });
  const e = r.after.find(x => x.inmateNumber === '100001');
  assert.deepEqual(e.releaseReversals.map(x => x.releasedAt), ['2026-12-05T09:00:00', '2026-12-08T14:05:00']);
});

test('still in custody: no REAPPEARED line, no releaseReversals field', () => {
  const r = scrapeWith(10, page(people(1, 10)));
  assert.doesNotMatch(r.out, /REAPPEARED/);
  assert.ok(r.after.every(e => !('releaseReversals' in e)));
});

// ── Release label: every release is 'detected' (no release feed) ─────────────

test('label: a new release is labeled detected', () => {
  const r = scrapeWith(10, page(people(1, 9)));
  assert.equal(r.code, 0, r.out);
  const e = r.after.find(x => x.inmateNumber === '100010');
  assert.equal(e.status, 'released');
  assert.equal(e.releaseSource, 'detected');
  assert.ok(r.after.filter(x => x.status === 'in_custody').every(x => !('releaseSource' in x)));
});

test('label: earlier unlabeled releases get detected once; labeled ones are left alone', () => {
  const seed = log => {
    log.push({ ...log[0], id: '900001-20261101100000', inmateNumber: '900001', status: 'released', releasedAt: '2026-11-02T08:00:00' });
    log.push({ ...log[0], id: '900002-20261101100000', inmateNumber: '900002', status: 'released', releasedAt: '2026-11-03T08:00:00', releaseSource: 'detected' });
  };
  const r = scrapeWith(10, page(people(1, 10)), {}, seed);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /LABELED: 1 earlier releases/);
  assert.equal(r.rows, 12);
  assert.ok(r.after.filter(x => x.status === 'released').every(x => x.releaseSource === 'detected'));
  // Second run on already-labeled data: nothing to label.
  const again = scrapeWith(10, page(people(1, 10)), {}, log => {
    seed(log);
    log.forEach(x => { if (x.status === 'released') x.releaseSource = 'detected'; });
  });
  assert.doesNotMatch(again.out, /LABELED/);
});

test('label: reappearance keeps the label in releaseReversals and drops it from the booking', () => {
  const r = scrapeWith(10, page(people(1, 10)), {}, releaseFirst(0));
  const e = r.after.find(x => x.inmateNumber === '100001');
  assert.equal(e.status, 'in_custody');
  assert.ok(!('releaseSource' in e));
  assert.equal(e.releaseReversals[0].releaseSource, 'detected');
});

// ── Booking-time corrections: log only when the time really changes ─────────

test('corrected booking listed again with its corrected time: no CORRECTED line, no new row', () => {
  // id keeps the original 20:15 time; bookedAt was already corrected to 18:00.
  const seed = log => { log[0].bookedAt = '2026-12-03T18:00:00'; };
  const r = scrapeWith(3, page([{ ...person(1), booked: '2026-12-03 18:00:00' }, person(2), person(3)]), {}, seed);
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /BOOKING TIME CORRECTED/);
  assert.equal(r.rows, 3);
  assert.equal(r.after.find(e => e.inmateNumber === '100001').bookedAt, '2026-12-03T18:00:00');
});

test('a real correction to an earlier time is still logged and applied in place', () => {
  const r = scrapeWith(3, page([{ ...person(1), booked: '2026-12-03 17:00:00' }, person(2), person(3)]));
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /BOOKING TIME CORRECTED: 100001 2026-12-03T20:15:00 -> 2026-12-03T17:00:00/);
  assert.equal(r.rows, 3);
  assert.equal(r.released, 0);
});
