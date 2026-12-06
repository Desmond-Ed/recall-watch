# recall-watch

[![CI](https://github.com/Desmond-Ed/recall-watch/actions/workflows/ci.yml/badge.svg)](https://github.com/Desmond-Ed/recall-watch/actions/workflows/ci.yml)

A drug recall tracker built on the free openFDA drug enforcement data.

Live demo (static snapshot): https://desmond-ed.github.io/recall-watch/

**Work in progress.** This project is being built in phases. Features that are
not yet implemented will be documented as such.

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
upserts by `recall_number`. Running it again is safe and does not duplicate
rows. Records with an empty `recall_number` are skipped and counted. Records
that fail per-record validation are rejected and counted in
`sync_runs.rejected_count`. The scheduled refresh workflow in
`.github/workflows/refresh.yml` runs every Monday and has deployed the demo.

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

Every response uses camelCase field names. Errors use
`{ "error": { "code": "...", "message": "..." } }`.

Examples:

```bash
curl "http://localhost:3000/health"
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
- `GET /watchlist/alerts` returns new recalls and changed recalls since the
  client's `last_seen_at`.
- `POST /watchlist/alerts/seen` marks all alerts as seen. Send
  `{ "drugTerm": "semaglutide" }` to mark one term.

Terms are trimmed and compared in lower case. A client can watch at most 50
terms. A missing client id returns `400 CLIENT_ID_REQUIRED`, and a full list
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

The API is not production ready. Phase 9 adds a basic hardening layer:

- `helmet` sets standard security headers.
- CORS only allows origins in `ALLOWED_ORIGINS`. The default is an empty list,
  so no cross-origin calls are allowed.
- JSON bodies are limited by `JSON_BODY_LIMIT` (default `32kb`) and return
  `413 PAYLOAD_TOO_LARGE` when they are too big.
- Every response has an `X-Request-Id` header that also appears in the request
  log.
- Watch list writes are rate limited per client id with
  `WRITE_RATE_LIMIT_WINDOW_MS` and `WRITE_RATE_LIMIT_MAX`. A limited client gets
  `429 RATE_LIMITED`.
- The logger redacts `DATABASE_URL`, its password and `OPENFDA_API_KEY` from
  error logs.
- `SIGTERM` and `SIGINT` start a graceful shutdown that stops new connections,
  closes the database pool and exits. `SHUTDOWN_TIMEOUT_MS` limits the wait.

`docs/architecture.md` lists what is covered and what is not covered, including
accounts, TLS and multi-instance rate limiting. The anonymous watch list id is
not authentication.

`npm audit` was run on 2026-12-06. `api` reported 0 vulnerabilities after
`npm audit fix` updated two transitive packages. `web` reported 0
vulnerabilities.

## Web dashboard

The React dashboard in `web/` reads the API through a `RecallDataSource` interface. The HTTP adapter calls `/api`, and the Vite dev server proxies that to `http://localhost:3000`, so start the API first.

From the `web` directory:

```bash
npm install
npm run dev
```

Open the printed local URL (default `http://localhost:5173`). The dashboard has:

- a search form with drug, classification, status and report date filters
- paginated results with loading, empty and error states, and a retry button
- a recall detail view and a per drug summary view
- a watch list that adds, removes and marks alerts as seen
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
hosted on GitHub Pages for free. The deployed snapshot was generated on
2026-12-05 with 18,201 records and a latest report date of 2026-11-25.

From the `api` directory, after the database is populated:

```bash
npm run snapshot
```

This writes `web/public/snapshot/recalls.json` and `meta.json`. The snapshot
folder is git-ignored because it is generated data. A local run on 2026-12-05
wrote 18,201 records and 21,217,799 bytes of recall JSON. That is one measured
result on that date, not a general performance claim.

From the `web` directory:

```bash
npm run build:demo
npm run preview
```

The demo build selects the static adapter, shows a "Static snapshot" banner
with the snapshot date and record count, and does not call the live API. The
snapshot leaves out the `openfda` object because the dashboard does not display
it.

The scheduled job in `.github/workflows/refresh.yml` runs every Monday at 06:00
UTC and can also be started manually. It starts PostgreSQL, applies migrations,
syncs openFDA, writes the snapshot, builds the demo and deploys GitHub Pages.
GitHub Pages is enabled with Source: GitHub Actions, and the workflow has
deployed the site successfully.

## Disclaimer

This is an information tool, not medical advice. openFDA adverse event or
recall data does not prove harm.
