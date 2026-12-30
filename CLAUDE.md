# Cowlitz Jail Roster — Project Context

## Standing rules (every session, before any work)
1. Always paste the full, real diff (`git diff` output). Never a summary.
2. Commit and push on your own when there is a justified reason (changed 2026-12-27 by the user: do not wait for a "commit" reply). Paste the full diff and a brief summary in the reply. Still stop and ask first for anything destructive or outside your own working branch: force-push, deleting or rewriting stored data, merging, credentials.
3. A release time must come from a value that actually parses. Cowlitz has
   no release feed, so every `releasedAt` is our scrape time (detected).
4. Test edge cases and list the actual cases run: blank, unparseable, small
   populations, reappearance (a released booking listed again), rebuild/error
   pages.
5. Flag anything uncertain and ask, instead of deciding silently.
6. `git pull` before auditing, so the checkout matches deployed `main`.
7. Do data repairs inside the scraper (idempotent, only acting while the bad
   rows still exist), never as hand edits to `data/`: the cron commits data
   every run. After a repair merges, check the next run kept the counts.

## Pending verification
Built and merged but not yet seen in production. Remove an item once it's
confirmed, noting the date and evidence.

**Verified:**
- 2026-12-27: Reappearance (added 2026-12-09). Inmate 23827 (`23827-20261212191150`, booked 2026-12-12T19:11:50): released `detected` 2026-12-12T20:35:18, listed again at 20:55:18, and the undone release is kept in `releaseReversals` (1 entry). On `main` the booking has one record only (no duplicate for that inmate number) and was later released again 2026-12-21T15:55:23 `detected`. Checked in the data; the `REAPPEARED` log line itself was not read. It is the only reversal in 1,201 rows.
- 2026-12-09: Release labels (`labelDetectedReleases()`, PR #7). First run
  after the merge (run 48387627585, 19:35 UTC) logged `LABELED: 804 earlier
  releases`, 0 new, 981 rows, 177 in custody. The next run (48391523437)
  logged none. On 2026-12-10 main had 816 releases, all `detected`, and no
  in-custody record with a label.
- 2026-12-09: Layout guard (header checks, 10% missing-by-number check, PR #5).
  First run after the merge (run 48379607505, 18:55 UTC): success, 0 new,
  0 released, 176 in custody, no guard or header messages.
- 2026-12-03: Booking-time correction repair (PR #4). Run at 11:15 UTC went
  895 to 893 rows with both `REPAIRED` lines; the next run logged none.

## What it is
A public jail roster monitor for Cowlitz County, WA, modeled on the Kitsap
monitor (`recordwatch/ksco-scraper`). Scrapes the Corrections Dept. roster about every
20 minutes, tracks bookings and releases, and serves a static site.

## Source
https://apps.co.cowlitz.wa.us/CCCD/custody/default/Index.html — one static HTML
page. The roster table (`#basic-btn`) lists name, inmate number, booked-at time
and cell; each inmate's profile and charges sit in a hidden modal
(`#Modal-tab-<number>`) on the same page. One request gets everything.

## Architecture
- **Scraper:** `scrape.js` (orchestrator) + `scrapers/cowlitz.js` (Cheerio parsing), Node 20 built-in fetch
- **Schedule:** `.github/workflows/scrape.yml`, cron every 30 min (backup only — see Scheduling)
- **Storage:** JSON committed to `data/` — no server, no database
- **Frontend:** React + Vite in `frontend/`, built and pushed to the `gh-pages` branch

## Key facts / gotchas
- The roster's "Number" is a **per-person** inmate number, reused across
  bookings. A booking's `id` is `<inmateNumber>-<bookedAt digits>`.
- The county sometimes corrects a booking time after posting it. People
  already in custody are also matched by inmate number: a new time at or
  before the previous run (`status.json` `lastUpdated`) updates `bookedAt` in
  place (the `id` keeps the original time); a time after it is a new booking
  and the old one is released. A blank or unparseable time keeps the booking
  and its last good time. Before this (fixed 2026-12-03) a correction logged a
  false release plus a duplicate; the two cases are merged by
  `repairCorrectedBookings()` in `scrape.js`.
- No release feed exists. `releasedAt` = the scrape where the person first
  went missing, so it's accurate to ~20 min (one run interval). Every
  release is labeled `releaseSource: 'detected'` (added 2026-12-09; the 804
  releases before that were labeled by `labelDetectedReleases()` in
  `scrape.js`, which only acts while an unlabeled release exists).
- No demographics (age/sex/race/height) are published.
- Entries present on the very first scrape have `baseline: true` — we didn't
  see those bookings happen. History hides their "booked" lines.
- Timestamps are Pacific local, `YYYY-MM-DDTHH:MM:SS` (same format as the
  roster), so they sort as strings.
- Safety: if the roster comes back empty, or more than 10% **and** more than
  5 of the people in custody last run are missing from it by inmate number,
  the run exits non-zero without marking anyone released (was a 50% head
  count drop until 2026-12-09; backtest of 4,479 runs 2026-10-10..12-09: at
  most 7 of 177 people, 4.0%, left between two runs). Counting missing
  numbers also catches shifted columns under an unchanged header and junk
  new rows that hide losses. A trip writes nothing, so it repeats every run
  until handled: for a real large drop, run the workflow by hand with
  `allow_large_drop` checked (`ALLOW_LARGE_DROP=1`). An empty roster is
  never accepted.
- Column headers are checked before any table is read (`ROSTER_HEADERS`,
  `CHARGE_HEADERS` in `scrapers/cowlitz.js`, added 2026-12-09), because
  columns are read by position. A changed roster header fails the run with
  nothing written. A changed charges header logs the error and keeps the
  charges we have. The charges id (`#charges_<n>`) is on the tab's div; the
  table is inside it.
- Reappearance: if a booking marked released is listed again, it goes back
  to `in_custody`, the run logs `REAPPEARED`, and the undone release is kept
  in `releaseReversals` (`{ releasedAt, releaseSource, reversedAt }`, oldest
  first; added 2026-12-09, same as Clark). Before that the release was
  silently erased. 0 reversals in the data then.
- Tests: `npm test` (parser header checks, the guard and reappearance:
  end-to-end runs of `scrape.js` against built pages in a throwaway
  `DATA_DIR`).
- Cheerio's `.map().get()` drops `null` values — use `.toArray().map()` when
  empty cells matter.

## Scheduling (important)
- GitHub's own `schedule:` cron is unreliable for small repos — Kitsap's
  measured gaps were 3–9 hours (median ~5.5 h), not 30 minutes.
- The real trigger is an external **cron-job.org** job that POSTs about
  every 20 minutes (measured 2026-12-21: median gap 20 min over the last 100 runs) to
  `https://api.github.com/repos/recordwatch/cowlitz-county-monitor/actions/workflows/scrape.yml/dispatches`
  with body `{"ref":"main"}`. The workflow's own `schedule:` stays as a backup.
- Each cron-job.org job has its own fine-grained GitHub token (Actions:
  read & write); it is not one shared token (corrected 2026-12-27). This
  repo's is **"cowlitz"**, which **expires Aug 9, 2027** (matched by name in GitHub's token list on 2026-12-27; not yet confirmed from a run). After
  that, runs silently fall back to GitHub's slow schedule: renew it and
  update the job's `Authorization` header before then. To see which token a job sends, open its latest attempt's DETAILS in
  cron-job.org: GitHub's reply header `github-authentication-token-expiration`
  is that token's expiry date.

## Data files
- `data/change_log.json` — every booking ever seen, newest `bookedAt` first;
  entries are updated in place (charges, location, release)
- `data/stats.json` — precomputed stats (`stats.js`)
- `data/status.json` — `{ inCustody, lastUpdated }`

## Look
- Gray look since 2026-12-30, shared with wajaildata.org: palette in `frontend/src/theme.css` (from `mason-jail-roster` `GRAY_COLORS`), Barlow Condensed headings, Lato body, Cardo italic names in a lighter card, charcoal top bar, double line kept under the header
- Light only: dark mode and its toggle were removed (user's call); page is cream `#F2EFE6`, name cards `#FBF9F4`
- Red, yellow and green are only for data, never decoration; no blue
- Dates read like the dateline at the top (`prettyDateTime` and `longDateTime` in `frontend/src/format.js`)

## Local dev
- `ROSTER_HTML_FILE=page.html node scrape.js` parses a saved page instead of fetching
- Frontend: copy `data/*.json` into `frontend/public/data/`, then `cd frontend && npm run dev`
