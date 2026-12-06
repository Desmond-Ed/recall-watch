# recall-watch portfolio notes

This file is a working draft for a portfolio write-up and CV bullets. Numbers
marked `[MEASURE: ...]` must be measured with a recorded command before they
appear on a CV or in an application. Nothing here describes the project as
production ready.

## Summary

recall-watch is a full stack TypeScript project over the free openFDA drug
enforcement dataset. A sync job copies recall records into PostgreSQL, the
Express API serves search, detail, drug summary and a watch list, and a React
dashboard uses the same data source interface for a local API or a static demo.
Changes to recalls are tracked so a visitor can see what is new or updated for
the drugs they follow. The public demo is a static snapshot produced by the same
sync pipeline in GitHub Actions and hosted on GitHub Pages.

## CV bullets

- Built a TypeScript and Express REST API over openFDA drug recall data with
  PostgreSQL, plain SQL and Zod validation.
- Implemented a paged sync with retries, per record validation and idempotent
  upserts by natural key.
- Added change tracking with a `first_seen_at` column and a `recall_changes`
  table to separate new recalls from updated recalls.
- Designed a watch list keyed by an anonymous client id with timestamp-based
  new and updated alerts.
- Added a React dashboard with a shared data source interface, so the same UI
  runs against the live API or a static snapshot.
- Added CI that runs lint, typecheck, unit tests, database integration tests,
  the build and an OpenAPI lint.
- Shipped a free public demo by running the real sync in GitHub Actions and
  publishing a static export to GitHub Pages.
- Hardened the API with security headers, a CORS allowlist, request ids, write
  rate limiting, secret redaction and graceful shutdown.

Measured values, with the command and date, before using a number:

- Full sync on 2026-12-04: 18,202 fetched, 18,201 upserted, 1 skipped.
  `Measure-Command { npm run sync }` reported 28.610 seconds on the local machine.
  This is one run, not a general performance claim.
- Stored data on 2026-12-06: 18,201 rows. `npm run snapshot` exported v2 split
  files: `15,297,270` bytes in `recalls-index.json`, `6,209,187` bytes across 15
  year-bucketed `details/*.json` files (`2012` to `2026`), and `413` bytes in
  `meta.json` (down from `21,217,799` bytes in the single v1 `recalls.json` on
  2026-12-05). `npm run snapshot:verify` confirmed 18,201 matching entries.
- Search and index queries on 2026-12-06 after migration `0004` (`EXPLAIN (ANALYZE, BUFFERS)`
  after `ANALYZE recalls`):
  - Default newest-first page (`LIMIT 20`): `Index Scan using recalls_report_date_recall_number_idx`,
    Execution Time 0.038 ms.
  - `lower(classification) = lower('Class I')` count: `Index Scan using recalls_lower_classification_idx`,
    Execution Time 5.278 ms.
  - `lower(status) = lower('Completed')` (`LIMIT 20`): `Index Scan using recalls_lower_status_idx`,
    Execution Time 1.748 ms.
  - `semaglutide` drug summary subqueries: 13.352 ms (totals), 0.630 ms
    (classification), 0.438 ms (status), 0.743 ms (top 5 recent).
  - Earlier Phase 5 check on 2026-12-05 (`semaglutide` list query): Bitmap Index
    Scan on `recalls_search_text_trgm_idx` with 60 matching rows, Planning Time
    6.812 ms and Execution Time 1.479 ms.
- Tests and coverage on 2026-12-06: `api` unit tests 133 passed (`npm run test:coverage`
  66.96% statements, 67.47% lines), `api` integration tests 47 passed with
  `npm run test:integration`, `web` tests 41 passed (`npm run test:coverage`
  86.23% statements, 86% lines).
- `npm audit` on 2026-12-06: 0 vulnerabilities in `api` (301 packages) and 0
  vulnerabilities in `web` (202 packages).
- Lighthouse 13.7.0 on 2026-12-06 against the deployed v2 GitHub Pages demo
  (`https://desmond-ed.github.io/recall-watch/`): performance 98, accessibility
  100, best practices 100, SEO 100 (up from performance 75, accessibility 100,
  best practices 96, SEO 90 on the earlier single-file v1 demo).
- Remote GitHub Actions on 2026-12-06: `ci` run `47650494818` passed (`web`
  28s, `api` 48s) and `refresh-demo` run `47650600564` passed (`build` 1m6s,
  `deploy` 9s) and deployed the v2 split snapshot to GitHub Pages.
- openFDA terms and limits were read on 2026-12-06 from
  https://open.fda.gov/terms/ and https://open.fda.gov/apis/authentication/.

Do not turn any of these into a claim about another machine, network or dataset.
Re-run the command and update the date before reusing a number.

## The hard part: change tracking

The dataset is a moving snapshot, not an event log. The same recall can change
its status or classification after it is first published, and a naive re-sync
would either miss the change or make every old recall look new.

The project separates two ideas. `recalls.first_seen_at` is set when the
database first stores a recall and is deliberately excluded from the upsert
update list, so it never moves. `recall_changes` stores one row per detected
change, with the before and after values for status, classification and
termination date. A check constraint refuses an empty change row.

The watch list compares each watched term's `last_seen_at` against both
timestamps. New means `first_seen_at` is after last seen. Updated means a change
row is after last seen. Adding a term sets `last_seen_at` to now, so loading the
history does not create thousands of false new alerts.

This is a small but real version of the change data capture problem: decide what
identity means, keep a stable first seen time, and record only the fields that
matter instead of storing every version of every row.

## Spoken explanation

I built a drug recall tracker on top of free openFDA data to practise the whole
stack, from ingestion to a deployed UI. A sync job pages through the API with
retries and upserts records into PostgreSQL by their recall number, and it
records when a recall first appeared and when its status changes. The Express API
exposes search, detail, summary and watch list routes, all validated with Zod and
covered by unit and database integration tests. The React dashboard talks to the
API through one data source interface, which also lets the same UI run against a
static snapshot on GitHub Pages for free. I used CI and a weekly scheduled job so
the demo is built by the same pipeline, not a fake file.

## Interview questions to prepare for

- Why use `recall_number` as the natural key instead of a surrogate key or
  `event_id`?
- Why keep `first_seen_at` out of the upsert update list?
- How does the watch list avoid false new alerts after a backfill?
- Why compare timestamps instead of storing an alert row per client?
- Why is the `X-Client-Id` not authentication, and what would real accounts add?
- Why use a trigram index for `LIKE '%term%'`, and when would it not be used?
- Why parameterise the search and escape `LIKE` wildcards?
- How does the upsert avoid duplicate rows, and what happens on a partial page
  failure?
- Why does the demo reuse the sync pipeline instead of a hand-written file?
- What is still missing before this could be production ready?

## Limitations to state honestly

- No accounts, login, JWTs or per-user permissions.
- The watch list uses an anonymous id that anyone can reuse if they know it.
- No hosted API. The API runs locally and the demo is a static snapshot.
- Rate limiting is in memory and per process.
- No TLS setup in the repository.
- The project is not production ready.

## Sources

- openFDA terms: https://open.fda.gov/terms/
- openFDA authentication and limits: https://open.fda.gov/apis/authentication/
- openFDA drug enforcement endpoint:
  https://open.fda.gov/apis/drug/enforcement/
