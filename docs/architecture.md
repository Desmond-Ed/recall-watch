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
    api["Express API\n/recalls /drugs /watchlist /health"]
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

- `recalls_report_date_idx` on `recalls (report_date DESC)` supports the default
  newest first order.
- `recalls_classification_idx` on `recalls (classification)` supports the
  classification filter.
- `recalls_search_text_trgm_idx` is a GIN index with `gin_trgm_ops` on
  `search_text`. It supports the `LIKE '%term%'` drug search.
- `recalls_first_seen_at_idx` on `recalls (first_seen_at DESC)` supports the
  new-alert query.
- `recall_changes_changed_at_idx` on `recall_changes (changed_at DESC)` and
  `recall_changes_recall_number_idx` on
  `recall_changes (recall_number, changed_at DESC)` support the updated-alert
  query and per-recall change lookups.
- The `watchlist` unique key on `(client_id, drug_term)` is the main access path
  and also enforces one row per term per client.

Migration `0001` also creates the `pg_trgm` extension. The pinned
`postgres:17-alpine` image accepted it.

## Search path

The drug search uses one derived column instead of searching several columns at
query time. During sync, `buildSearchText` joins the lowercased, trimmed and
space-collapsed brand names, generic names, recalling firm and product
description. The query builds a parameterised pattern `%term%`, escapes
backslash, percent and underscore so `LIKE` wildcards are literal, and runs
`search_text LIKE $n ESCAPE '\'`. The term is never concatenated into the SQL,
so a single quote in user input is safe.

The Phase 5 check on 2026-12-05 ran `EXPLAIN (ANALYZE, BUFFERS)` on the 18,201
row local dataset for `semaglutide`. The planner chose a bitmap index scan on
`recalls_search_text_trgm_idx` with 60 matching rows, Planning Time 6.812 ms and
Execution Time 1.479 ms for the list query. These are single local runs, not a
general performance claim.

## Change tracking and first_seen_at

Two timestamps answer different questions:

- `recalls.first_seen_at` records when this database first saw a recall. It has a
  `now()` default and is deliberately not in the upsert update list, so a later
  sync cannot make an old recall look new.
- `recall_changes.changed_at` records when a tracked field changed. The sync
  fetches the existing state of each chunk before the upsert, compares `status`,
  `classification` and `termination_date`, and inserts one change row when any
  differ.

The watch list alert query compares both against `watchlist.last_seen_at`. A
recall is new when `first_seen_at > last_seen_at`. A recall is updated when a
`recall_changes` row has `changed_at > last_seen_at`. Adding a term sets
`last_seen_at = now()`, so a full backfill does not become a burst of false new
alerts.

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

## Security controls covered in Phase 9

- `helmet` sets standard response headers such as
  `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN` and
  `Referrer-Policy: no-referrer`.
- CORS uses the `ALLOWED_ORIGINS` list. An empty list allows no cross-origin
  calls. There is no wildcard default.
- `express.json` uses a `JSON_BODY_LIMIT` size limit. The default is `32kb`, and
  a larger body returns `413 PAYLOAD_TOO_LARGE`.
- Every response has an `X-Request-Id` header. The same id appears in the
  request log line so a report can be matched to a log entry.
- Watch list writes are rate limited per `X-Client-Id`. The window and limit
  come from `WRITE_RATE_LIMIT_WINDOW_MS` and `WRITE_RATE_LIMIT_MAX`. A limited
  client gets `429 RATE_LIMITED`. Reads are not rate limited in this phase.
- The logger redacts `DATABASE_URL`, its password and `OPENFDA_API_KEY` from
  error messages, stacks and string fields. Error responses stay generic.
- Request logs keep only the method, path, request id, status code and response
  time. Headers, cookies and the client id are not logged.
- SQL uses parameterised queries. The drug search escapes `LIKE` wildcards.
- The `X-Client-Id` is an anonymous browser id. It separates one browser watch
  list from another. It is not authentication, and anyone who sends the same id
  can read that watch list.
- Secrets stay in the root `.env`, which is git ignored. `.env.example` lists
  the keys with local placeholder values.
- The server handles `SIGTERM` and `SIGINT`, stops accepting connections, closes
  the database pool and exits. `SHUTDOWN_TIMEOUT_MS` limits the wait.

## Not covered

- There are no user accounts, login, JWTs or per-user permissions. JWT accounts
  are a v2 idea, not implemented.
- There is no TLS setup in this repository. A deployment must put the API behind
  HTTPS.
- There is no CSRF token. The API uses no cookies or browser sessions.
- Rate limiting is in memory and per process. A multi-instance deployment would
  need a shared store.
- There is no request rate limit on reads, no WAF and no bot detection.
- Data isolation depends on the anonymous client id. Do not store private data
  in the watch list.
- `npm audit` is run by hand. There is no automated dependency policy beyond
  Dependabot updates.
- Logs may still contain other fields added by future code. New log fields
  should be checked against the secret redaction list.
- The project is not production ready.
