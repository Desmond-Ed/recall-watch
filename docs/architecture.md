# Architecture

This document describes the current system. It is not a claim that the project
is production ready. The open and measured notes below say what was checked and
on which date.

## Overview

```mermaid
flowchart LR
  openFDA[(openFDA drug enforcement API)]

  subgraph local["Local full stack"]
    sync["sync CLI\n(api/src/cli/sync.ts)"]
    db[("PostgreSQL 17\nrecalls, sync_runs,\nrecall_changes, watchlist")]
    api["Express API\n/recalls /drugs /watchlist\n/sync/status /health"]
    web["React dashboard\nSearch, detail, summary, watch list"]
  end

  gh["GitHub Actions refresh"]
  pages["GitHub Pages static demo\nJSON snapshot"]

  openFDA -->|paged fetch| sync
  sync -->|upsert and change rows| db
  db --> api
  api -->|HTTP adapter| web
  gh -->|migrate and sync| db
  gh -->|snapshot JSON| pages
  pages -->|static adapter| web
```

The same sync code feeds both the local database and the public demo. The demo
is a static export, not a hosted API.

## Current shape

- `api/` is an Express and TypeScript service with plain SQL through `pg`.
- The sync command reads the openFDA drug enforcement endpoint and upserts
  recalls by `recall_number`.
- PostgreSQL stores recalls, sync runs, change rows and the watch list.
- `web/` is a React and Vite dashboard. It uses the HTTP adapter, or the static
  snapshot adapter in demo mode.
- `docs/openapi.yaml` is the API contract.

## Data model

Four tables are created by the SQL migrations in `api/migrations`.

- `recalls` stores one row per `recall_number`, which is `UNIQUE` and is the
  natural key. The surrogate `id` is a `bigint generated always as identity`
  primary key. The table keeps display columns, the parsed `brand_names` and
  `generic_names` arrays, a derived `search_text`, the original `openfda` object
  and the full source record in `raw`.
- `sync_runs` records each sync with start and finish times, status, and fetched,
  upserted, skipped and rejected counts.
- `recall_changes` stores one row per detected update to a recall. Each row holds
  the before and after values for `status`, `classification` and
  `termination_date`. A check constraint requires at least one of those fields
  to differ, so an empty change row cannot be stored.
- `watchlist` stores one row per `(client_id, drug_term)`. The unique key makes a
  repeated add idempotent. It also stores `created_at` and `last_seen_at`, which
  the alert queries compare against.

### Indexes and why they exist

Four SQL migrations (`0001` through `0004`) define and tune the schema indexes:

- `recalls_report_date_recall_number_idx` on
  `recalls (report_date DESC NULLS LAST, recall_number ASC)` (added in
  migration `0004` to replace `recalls_report_date_idx`) matches the default
  newest-first pagination `ORDER BY` expression so PostgreSQL can scan in order
  without an extra sort step.
- `recalls_lower_classification_idx` on `recalls (lower(classification))` and
  `recalls_lower_status_idx` on `recalls (lower(status))` (added in migration
  `0004` while dropping the unused raw `recalls_classification_idx`) support
  case-insensitive `lower(...)` filters on `/recalls`.
- `recalls_search_text_trgm_idx` is a GIN index with `gin_trgm_ops` on
  `search_text`. It supports the `LIKE '%term%'` drug search.
- `recalls_first_seen_at_idx` on `recalls (first_seen_at DESC)` supports the
  new-alert query.
- `recall_changes_changed_at_idx` on `recall_changes (changed_at DESC)` and
  `recall_changes_recall_number_idx` on
  `recall_changes (recall_number, changed_at DESC)` support the updated-alert
  query and per-recall change lookups.
- The `watchlist` unique key (`watchlist_client_id_drug_term_key`) on
  `(client_id, drug_term)` is the main access path and enforces one row per
  term per client. The redundant `watchlist_client_id_idx` from migration `0003`
  was dropped in migration `0004`.

Migration `0001` also creates the `pg_trgm` extension. The pinned
`postgres:17-alpine` image accepted it.

## Search path

The drug search uses one derived column instead of searching several columns at
query time. During sync, `buildSearchText` joins the lowercased, trimmed and
space-collapsed brand names, generic names, recalling firm and product
description. Search queries and watch list normalization collapse internal
whitespace the same way, build a parameterised pattern `%term%`, escape
backslash, percent and underscore so `LIKE` wildcards are literal, and run
`search_text LIKE $n ESCAPE '\'`. The term is never concatenated into the SQL,
so a single quote in user input is safe.

`GET /drugs/:name/summary` runs its summary aggregate queries and its top-five
recent query (`listRecentRecallsForDrug`, without a redundant `count(*)`)
concurrently.

Measured `EXPLAIN (ANALYZE, BUFFERS)` checks on the 18,201-row local dataset
after `ANALYZE recalls`:

- On 2026-12-05 (`semaglutide` list query): Bitmap Index Scan on
  `recalls_search_text_trgm_idx` with 60 matching rows, Planning Time 6.812 ms,
  Execution Time 1.479 ms.
- On 2026-12-06 after migration `0004`: default newest-first page used
  `Index Scan using recalls_report_date_recall_number_idx` (Execution Time
  0.038 ms); `lower(classification) = lower('Class I')` count used
  `Index Scan using recalls_lower_classification_idx` (Execution Time 5.278 ms);
  `lower(status) = lower('Completed')` page used
  `Index Scan using recalls_lower_status_idx` (Execution Time 1.748 ms);
  `semaglutide` drug summary subqueries ran in 13.352 ms (totals), 0.630 ms
  (classification), 0.438 ms (status), and 0.743 ms (top 5 recent).

These are single local runs, not general performance claims.

## Change tracking, sync locking and first_seen_at

Two timestamps answer different questions:

- `recalls.first_seen_at` records when this database first saw a recall. It has a
  `now()` default and is deliberately not in the upsert update list, so a later
  sync cannot make an old recall look new.
- `recall_changes.changed_at` records when a tracked field changed. Before each
  chunk upsert, the sync sorts rows by `recall_number` and locks matching rows
  with `SELECT ... FOR UPDATE`, compares `status`, `classification` and
  `termination_date`, and inserts one change row when any differ. `ON CONFLICT`
  guards updates with `IS DISTINCT FROM` across mutable columns so unchanged
  rows do not rewrite disk tuples or bump `updated_at`.

To prevent overlapping sync runs, `createPostgresSyncStore` acquires
PostgreSQL's two-argument session advisory lock `pg_try_advisory_lock(1001, 1)`
and passes `unlockFailed` to `client.release(unlockFailed)` if unlocking fails.
This two-argument `(int4, int4)` lock lives in a separate keyspace from the
one-argument `pg_advisory_xact_lock(hashtext(client_id))` used by `addWatch` to
enforce the 50-item watch list limit atomically.

The watch list alert query compares both timestamps against
`watchlist.last_seen_at` and bounds the response with a server `checkedAt`
timestamp and `truncated` flags (capped at 100 alerts per category).
`POST /watchlist/alerts/seen` accepts an optional `seenThrough` timestamp and
advances `last_seen_at = GREATEST(last_seen_at, LEAST(seenThrough, now()))` so
alerts arriving after `checkedAt` are not silently skipped.

`GET /sync/status` exposes `lastSuccessfulSyncAt`, `lastRunStatus` and
`totalRecalls` without exposing internal sync error messages.

Note on `--since`: `--since` filters openFDA by `report_date:[since TO today]`.
Status or termination changes on older recalls, as well as records with a future
`report_date`, are not fetched by `--since` and require a full sync.

## Static snapshot v2 export

`npm run snapshot` queries only the required columns (omitting `openfda` and
`raw` in SQL) and writes atomically via `.tmp` plus `rename`:

- `web/public/snapshot/recalls-index.json`: list-level fields sorted newest
  first.
- `web/public/snapshot/details/<YYYY>.json` (and `details/unknown.json`):
  detail-only fields bucketed by report year, lazy-loaded by
  `staticRecallDataSource` when a user opens a recall detail.
- `web/public/snapshot/meta.json`: `schemaVersion: 2`, `generatedAt`,
  `recordCount`, date bounds, `omittedFields` and `detailBuckets`.

`npm run snapshot:verify` validates that `meta.json`, `recalls-index.json` and
every `details/<bucket>.json` file match before GitHub Pages deployment.

## Data problems in the openFDA dataset

These are measured facts from the audit, recorded here so the design choices are
tied to real data.

- The full live audit on 2026-12-04 found 18,202 records over 19 pages. The
  `recall_number` field was empty on 1 record, so the sync skips and counts it.
  There were 18,201 non-empty values and no duplicates.
- On 2026-12-05 the audit found that both `openfda.brand_name` and
  `openfda.generic_name` were missing on 14,936 of 18,202 records, about 82.1
  percent. They were present with at least one non-empty string on 3,266
  records. This is why drug search uses `search_text`, which also includes the
  recalling firm and product description, and why the API allows name arrays to
  be empty.
- Dates arrive as `YYYYMMDD` strings. Mapping rejects impossible calendar values
  such as `20261345`, and real text such as `N/A` is kept as text rather than
  silently turned into null.

## Security and reliability controls

- `helmet` sets standard response headers such as
  `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN` and
  `Referrer-Policy: no-referrer`.
- CORS uses the `ALLOWED_ORIGINS` list. An empty list allows no cross-origin
  calls. There is no wildcard default.
- `express.json` uses a `JSON_BODY_LIMIT` size limit. The default is `32kb`, and
  a larger body returns `413 PAYLOAD_TOO_LARGE`.
- Every response has an `X-Request-Id` header generated server-side with
  `crypto.randomUUID()`. The same id appears in the request log line so a
  report can be matched to a log entry.
- Watch list writes are rate limited per IP (`WRITE_IP_RATE_LIMIT_*`, default
  120 per 60000 ms) before per-`X-Client-Id` limiting (`WRITE_RATE_LIMIT_*`,
  default 60 per 60000 ms), preventing rotating client ids from bypassing limits
  or growing the store unboundedly. Reads on `/recalls`, `/drugs`, `/sync` and
  `/watchlist` are rate limited per IP (`READ_RATE_LIMIT_*`, default 300 per
  60000 ms), while `/health` stays exempt for probes. Limited requests receive
  `429 RATE_LIMITED`.
- `TRUST_PROXY` configures Express `trust proxy` and defaults to `false`. When
  running behind a reverse proxy, prefer a specific numeric hop count such as
  `TRUST_PROXY=1` over `TRUST_PROXY=true`, because `true` trusts any
  client-supplied `X-Forwarded-For` header.
- Secret redaction in `api/src/lib/secrets.ts` and `api/src/logger.ts` redacts
  `DATABASE_URL`, `TEST_DATABASE_URL`, their raw and `decodeURIComponent`
  passwords, and `OPENFDA_API_KEY` longest-first across strings, plain and
  null-prototype objects, `URL` instances, and `error.cause` chains with a
  circular-reference guard. Error responses stay generic.
- Request logs keep only the method, path without query string, request id,
  status code and response time. Query strings (drug searches), headers,
  cookies and the client id are not logged.
- The openFDA client sets `redirect: 'error'` and validates `Link` next-page
  URLs against the configured base `https` host and exact pathname so an API key
  cannot be forwarded to another host or path.
- `pg.Pool` sets `max`, `idleTimeoutMillis`, `connectionTimeoutMillis` and
  API-only `statement_timeout`, logs `{ err }` on pool errors, and `GET /health`
  times out stalled database checks after `HEALTH_CHECK_TIMEOUT_MS`.
- SQL uses parameterised queries. The drug search escapes `LIKE` wildcards.
- `X-Client-Id` is an anonymous browser id validated against
  `^[A-Za-z0-9._:-]{8,128}$`. It is not authentication, and anyone who sends the
  same id can read that watch list.
- Secrets stay in the root `.env`, which is git ignored. `.env.example` lists
  the keys with local placeholder values.
- The API handles `SIGTERM` and `SIGINT`, stops accepting connections, closes
  the database pool and exits. `SHUTDOWN_TIMEOUT_MS` limits the wait. The sync
  CLI handles `SIGINT` and `SIGTERM` via `AbortController` so interrupted runs
  record `failed` in `sync_runs`.
- GitHub Actions workflows pin actions to 40-character commit SHAs and split
  `.github/workflows/refresh.yml` into a read-only `build` job and a `deploy`
  job that holds Pages write permissions.

## Not covered

- There are no user accounts, login, JWTs or per-user permissions. JWT accounts
  are a v2 idea, not implemented.
- There is no TLS setup in this repository. A deployment must put the API behind
  HTTPS.
- There is no CSRF token. The API uses no cookies or browser sessions.
- Rate limiting is in memory and per process. A multi-instance deployment would
  need a shared store.
- There is no WAF and no bot detection.
- Data isolation depends on the anonymous client id. Do not store private data
  in the watch list.
- `npm audit` is run by hand. There is no automated dependency policy beyond
  Dependabot updates.
- Logs may still contain other fields added by future code. New log fields
  should be checked against the secret redaction list.
- The project is not production ready.
