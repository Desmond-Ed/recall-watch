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

Measurements to fill in before using a number:

- Sync time for the full dataset: `[MEASURE: run npm run sync and record the
  command and duration]`
- Stored record count and snapshot size: `[MEASURE: run npm run snapshot and
  record meta.json and file size]`
- Search query plan and timing: `[MEASURE: run EXPLAIN ANALYZE on the search
  query and record the plan]`
- Test counts: `[MEASURE: run npm test and npm run test:integration and record
  the passing counts]`
- Lighthouse scores: `[MEASURE: run Lighthouse on the demo and record the date
  and scores]`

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
