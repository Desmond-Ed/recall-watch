# recall-watch

[![CI](https://github.com/Desmond-Ed/recall-watch/actions/workflows/ci.yml/badge.svg)](https://github.com/Desmond-Ed/recall-watch/actions/workflows/ci.yml)

A drug recall tracker built on the free openFDA drug enforcement data.

Live demo (static snapshot): https://desmond-ed.github.io/recall-watch/

**Work in progress.** This project is being built in phases. Features that are
not yet implemented will be documented as such.

![recall-watch dashboard](docs/screenshot-dashboard.png)

The dashboard searches stored recalls, shows a recall detail and a per drug
summary, and keeps a watch list of followed drugs. The screenshot is the local
full stack on 2026-12-06.

## What it does

- Syncs the openFDA drug enforcement dataset into PostgreSQL.
- Serves search, single recall, drug summary and health endpoints.
- Tracks recall changes and keeps an anonymous per browser watch list.
- Shows new and updated recalls for watched drugs since the browser last looked.
- Publishes a free static snapshot demo on GitHub Pages from the same sync code.

This is an information tool, not medical advice. openFDA recall data does not
prove harm.

## Quick start

Requirements: Node 26 (the version used in CI and for the checks in this file;
the web toolchain needs Node 22.12 or newer), npm, Docker with Compose, and a
free port for PostgreSQL (the example uses 5432).

```bash
git clone https://github.com/Desmond-Ed/recall-watch.git
cd recall-watch
cp .env.example .env   # Windows PowerShell: copy .env.example .env
docker compose up -d

cd api
npm install
npm run migrate:up
npm run sync
npm run dev
```

In a second terminal:

```bash
cd web
npm install
npm run dev
```

Open the printed web URL (default `http://localhost:5173`). The rest of this
file explains each part, the demo build and the tests.

## Local database

Copy `.env.example` to `.env`, then run `docker compose up -d` from this
directory. Docker Compose starts the local PostgreSQL database and creates a
separate database for tests on first initialization.

The host port is read from `POSTGRES_PORT`. Change it if another service already
uses 5432, and keep the port in `DATABASE_URL` and `TEST_DATABASE_URL` in sync.

## Database and sync

Run these commands from the `api` directory after the database is healthy.

Apply the schema:

```bash
npm run migrate:up
```

Load every openFDA drug recall record:

```bash
npm run sync
```

Load at most 200 records:

```bash
npm run sync -- --max=200
```

Load records with a report date on or after a date:

```bash
npm run sync -- --since=2026-01-01
```

The sync pages through openFDA with the Link header and `search_after`, and it
upserts by `recall_number`. A PostgreSQL advisory lock (`pg_try_advisory_lock(1001, 1)`)
prevents overlapping sync runs, and `ON CONFLICT` skips unchanged row rewrites
with `IS DISTINCT FROM` so `updated_at` only moves when a stored recall changes.
Records with an empty `recall_number` are skipped and counted. Records that
fail per-record validation are rejected, logged at `warn` level with issue
paths, and counted in `sync_runs.rejected_count`.

Note on `--since`: `--since` filters openFDA by `report_date:[since TO today]`.
Status or termination date updates on older recalls (and records with a future
`report_date`) are not returned by `--since` and require a full `npm run sync`.
The scheduled refresh workflow in `.github/workflows/refresh.yml` runs a full
sync every Monday.

Apply migrations to the test database and run the integration tests:

```bash
npm run migrate:test
npm run test:integration
```

Unit tests do not need a database:

```bash
npm test
```

To repeat the full dataset audit that informed the Phase 3 decisions, run
`npm run openfda:audit`. It fetches the full dataset in pages and also counts
missing and empty brand and generic names.

## Read API

Start the API after the database is running and the schema is applied:

```bash
npm run dev
```

The server reads `PORT` and `DATABASE_URL` from `.env`. Read routes:

- `GET /health` checks the database and returns `200` when it is up or `503`
  with `status: "degraded"` when it is down.
- `GET /recalls?drug=&classification=&status=&since=&page=&pageSize=` searches
  and pages through recalls. `page` starts at 1, `pageSize` defaults to 20 and
  is capped at 100. A drug term is matched against brand names, generic names,
  recalling firm and product description.
- `GET /recalls/:recallNumber` returns one recall or a `404` in the standard
  error shape.
- `GET /drugs/:name/summary` returns counts by classification and status plus
  the five newest matching recalls.
- `GET /sync/status` returns `lastSuccessfulSyncAt`, `lastRunStatus`, and
  `totalRecalls` without exposing internal sync error messages.

Every response uses camelCase field names. Errors use
`{ "error": { "code": "...", "message": "..." } }`.

Examples:

```bash
curl "http://localhost:3000/health"
curl "http://localhost:3000/sync/status"
curl "http://localhost:3000/recalls?drug=semaglutide&pageSize=5"
curl "http://localhost:3000/recalls/D-321-2016"
curl "http://localhost:3000/drugs/semaglutide/summary"
```

The API contract is in `docs/openapi.yaml`. Lint it with the free Redocly CLI:

```bash
npm run openapi:lint
```

## Watch list API

The watch list routes require an `X-Client-Id` header. The value is an
anonymous browser id, not an account or a login. It only separates one browser
from another. Anyone who sends the same id can read that watch list, so it is
not authentication. Accounts with JWTs are planned for v2.

- `GET /watchlist` lists the watched terms for the client.
- `POST /watchlist` with `{ "drugTerm": "semaglutide" }` adds a term. It
  returns `201` when the term is new and `200` when it already exists.
- `DELETE /watchlist/:drugTerm` removes a term and returns `204` even when the
  term was not on the list.
- `GET /watchlist/alerts` returns `checkedAt`, `newRecalls`, `updatedRecalls`,
  and `truncated` flags (`newRecalls`, `updatedRecalls`, capped at 100 each)
  since each watched term's `last_seen_at`.
- `POST /watchlist/alerts/seen` marks alerts as seen. Send `{}` to mark every
  term, optional `drugTerm` to mark one term, or optional `seenThrough` (ISO
  timestamp) so alerts added after `checkedAt` are not skipped.

Terms are trimmed, lowercased, and space-collapsed. A client can watch at most
50 terms (enforced atomically with a per-client PostgreSQL transaction advisory
lock). A missing client id returns `400 CLIENT_ID_REQUIRED`, and a full list
returns `409 WATCHLIST_LIMIT_REACHED`. A recall counts as new when it was first
seen after `last_seen_at`. A recall counts as updated when its status,
classification or termination date changed after `last_seen_at`.

Example:

```bash
curl -H "X-Client-Id: demo-client-123" http://localhost:3000/watchlist
curl -H "X-Client-Id: demo-client-123" -H "Content-Type: application/json" \
  -d '{"drugTerm":"semaglutide"}' http://localhost:3000/watchlist
```

## Security and hardening

The API is not production ready. Hardening controls include:

- `helmet` sets standard security headers.
- CORS only allows origins in `ALLOWED_ORIGINS`. The default is an empty list,
  so no cross-origin calls are allowed.
- JSON bodies are limited by `JSON_BODY_LIMIT` (default `32kb`) and return
  `413 PAYLOAD_TOO_LARGE` when they are too big.
- Every response has an `X-Request-Id` header that also appears in the request
  log. Request logs strip `?query` strings from `path` so drug searches are not
  logged.
- Watch list writes are rate limited per IP (`WRITE_IP_RATE_LIMIT_WINDOW_MS`,
  `WRITE_IP_RATE_LIMIT_MAX`, default 120 per 60000 ms) before per-client-id
  write limiting (`WRITE_RATE_LIMIT_WINDOW_MS`, `WRITE_RATE_LIMIT_MAX`, default
  60 per 60000 ms). Reads on `/recalls`, `/drugs`, `/sync`, and `/watchlist` are
  rate limited per IP (`READ_RATE_LIMIT_WINDOW_MS`, `READ_RATE_LIMIT_MAX`,
  default 300 per 60000 ms), while `/health` stays unthrottled. Limited requests
  receive `429 RATE_LIMITED`. `TRUST_PROXY` defaults to `false`.
- The logger and CLI error sanitizers redact `DATABASE_URL`, `TEST_DATABASE_URL`,
  their raw and URL-decoded passwords, and `OPENFDA_API_KEY`, including nested
  `error.cause` chains.
- The openFDA client sets `redirect: 'error'` and validates `Link` next-page
  URLs against the configured base host and pathname.
- `pg.Pool` uses bounded pool size and timeouts (`DB_POOL_MAX`,
  `DB_STATEMENT_TIMEOUT_MS`), and `GET /health` times out stalled database
  checks after `HEALTH_CHECK_TIMEOUT_MS` (default 2000 ms).
- `SIGTERM` and `SIGINT` start a graceful shutdown that stops new connections,
  closes the database pool and exits. `SHUTDOWN_TIMEOUT_MS` limits the wait.
- GitHub Actions workflows pin actions to 40-character commit SHAs and split the
  Pages refresh into a read-only `build` job and a `deploy` job.

`docs/architecture.md` lists what is covered and what is not covered, including
accounts, TLS, `TRUST_PROXY` guidance, and multi-instance rate limiting. The
anonymous watch list id is not authentication.

`npm audit` was run on 2026-12-06 in both `api` and `web` and reported 0
vulnerabilities in each package.

## Web dashboard

The React dashboard in `web/` reads the API through a `RecallDataSource` interface. The HTTP adapter calls `/api`, and the Vite dev server proxies that to `http://localhost:3000`, so start the API first.

From the `web` directory:

```bash
npm install
npm run dev
```

Open the printed local URL (default `http://localhost:5173`). The dashboard has:

- a search form with drug, classification, status and report date filters, plus
  a reset button and preserved inputs across view switches
- paginated results with loading, empty and error states, retry, and distinct
  Class I, II and III badges
- a recall detail view, a per drug summary view with a "Watch this drug" action,
  and URL hash navigation (`#/`, `#/recalls/...`, `#/drugs/...`)
- a watch list that adds, removes, handles truncated/cursor alerts, and marks
  alerts as seen
- the medical safety disclaimer in the footer

The browser generates an anonymous client id and stores it in `localStorage`
under `recall-watch.client-id`. The HTTP adapter sends that value as
`X-Client-Id` on watch list requests only. This id is not a login.

Set `VITE_API_BASE_URL` in the repository root `.env` only to call a different API base URL. The Vite dev proxy keeps local calls same-origin. If the browser calls the API from a different origin, add that origin to `ALLOWED_ORIGINS` in the root `.env`.

Verify the web app:

```bash
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
```

A static snapshot of the dashboard is deployed at
https://desmond-ed.github.io/recall-watch/. It is the demo build described
below, not the live API. In the demo the watch list is stored in browser
`localStorage` under `recall-watch.watchlist.v1`. Adding and removing terms
works, but alerts are always empty because a static snapshot has no change
history.

## Snapshot demo

The public demo is live at https://desmond-ed.github.io/recall-watch/. It uses
the same sync pipeline, then exports the database to static JSON so it can be
hosted on GitHub Pages for free. The live GitHub Pages site currently serves the
snapshot deployed on 2026-12-06 (`18,201` records, latest report date
`2026-11-25`) until the updated v2 snapshot changes are pushed and
`.github/workflows/refresh.yml` runs.

From the `api` directory, after the database is populated:

```bash
npm run snapshot
npm run snapshot:verify
```

This writes `web/public/snapshot/recalls-index.json`, year-bucketed detail
files under `web/public/snapshot/details/`, and `meta.json` (`schemaVersion: 2`).
The snapshot folder is git-ignored because it is generated data. A local run on
2026-12-06 exported 18,201 records with `15,297,270` bytes in
`recalls-index.json`, `6,209,187` bytes across 15 detail bucket files (`2012` to
`2026`), and `413` bytes in `meta.json`. That is one measured result on that
date, not a general performance claim.

From the `web` directory:

```bash
npm run build:demo
npm run preview
```

The demo build selects the static adapter, shows a "Static snapshot" banner
with the snapshot date and record count, loads `recalls-index.json` for search
and summaries, and fetches `details/<year>.json` lazily when opening a recall
detail. The snapshot leaves out the `openfda` object because the dashboard does
not display it.

The scheduled job in `.github/workflows/refresh.yml` runs every Monday at 06:00
UTC and can also be started manually. Its `build` job (`contents: read`) starts
PostgreSQL, applies migrations, syncs openFDA, writes and verifies the v2
snapshot, and builds the demo artifact. Its `deploy` job (`pages: write`,
`id-token: write`) configures and deploys GitHub Pages.

## Data source, licence and terms

The data comes from the openFDA drug enforcement endpoint at
https://api.fda.gov/drug/enforcement.json. The openFDA terms of service
(https://open.fda.gov/terms/) say that, unless marked otherwise, openFDA
content and data are public domain under a Creative Commons CC0 1.0 Universal
dedication, so they can be copied, modified and redistributed, including for
commercial use, without permission. Some works may not be public domain and are
marked with a warning in the relevant documentation. Attribution is not
required but is requested, with the example citation: "Data provided by the
U.S. Food and Drug Administration (https://open.fda.gov)".

The service is offered "as is" and "as-available" with no warranty. openFDA may
limit access or calls, and may monitor use to manage load and prevent abuse.
The authentication page (https://open.fda.gov/apis/authentication/) lists the
standard limits as 240 requests per minute and 1,000 requests per day per IP
address without a key, or 240 per minute and 120,000 per day per key. A free key
can be added with `OPENFDA_API_KEY`. The sync makes about 19 requests for a full
dataset, so the daily limit was not a problem in practice, but these are the
documented limits, not a measured result.

The openFDA data is a record of enforcement actions. It is not medical advice
and it does not prove that a product caused harm.

## Quality checks

On 2026-12-06, the local test suites reported:

- `api` unit tests (`npm test`): 133 passed (16 files)
- `api` unit coverage (`npm run test:coverage`): 66.96% statements, 67.47% lines
- `api` database integration tests (`npm run test:integration`): 47 passed (5 files)
- `web` tests (`npm test`): 41 passed (4 files)
- `web` coverage (`npm run test:coverage`): 86.23% statements, 86% lines
- `npm audit`: 0 vulnerabilities in `api` (301 packages) and 0 vulnerabilities in `web` (202 packages)

Lighthouse 13.7.0 was run on the deployed v1 demo on 2026-12-06 with the command
below. Scores: performance 75, accessibility 100, best practices 96, SEO 90.

```bash
npx lighthouse https://desmond-ed.github.io/recall-watch/ \
  --only-categories=performance,accessibility,best-practices,seo
```

After splitting the snapshot into `recalls-index.json` and lazy detail buckets,
Lighthouse 13.7.0 was run locally against `vite preview` (`http://127.0.0.1:4173/`)
on 2026-12-06. Local preview scores: performance 98, accessibility 100, best
practices 100, SEO 91. Local preview scores reflect localhost serving without
network latency and are not a claim about remote hosting or other hardware.

## Limitations

- The live demo is a static snapshot updated by a weekly GitHub Action. It is
  not the live API and its watch list alerts are always empty.
- There are no user accounts or logins. The watch list uses an anonymous id that
  is not authentication.
- The hosted API is not deployed. The API runs locally with Docker Compose.
- Read and write rate limiting are in memory and per process.
- `--since` syncs filter openFDA by `report_date`, so updates on older recalls
  require a full sync.
- The project is not production ready. See `docs/architecture.md` for the full
  list of what is and is not covered.

## Disclaimer

This is an information tool, not medical advice. openFDA adverse event or
recall data does not prove harm.
