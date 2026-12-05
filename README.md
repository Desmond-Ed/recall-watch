# recall-watch

[![CI](https://github.com/Desmond-Ed/recall-watch/actions/workflows/ci.yml/badge.svg)](https://github.com/Desmond-Ed/recall-watch/actions/workflows/ci.yml)

A drug recall tracker built on the free openFDA drug enforcement data.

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
`sync_runs.rejected_count`. A scheduled refresh workflow is defined in
`.github/workflows/refresh.yml` but has not run yet.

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

The server reads `PORT` and `DATABASE_URL` from `.env`. Routes implemented so
far:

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

The API is read only in this phase. The watch list is not implemented yet.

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
- the medical safety disclaimer in the footer

Set `VITE_API_BASE_URL` in the repository root `.env` only to call a different API base URL. The API does not send CORS headers yet, so the Vite dev proxy is what makes the browser calls work locally.

Verify the web app:

```bash
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
```

The dashboard is not deployed yet. The snapshot demo workflow is defined, but
GitHub Pages has not been enabled and the workflow has not run. The watch list
is not implemented yet.

## Snapshot demo

The public demo is planned to use the same sync pipeline, then export the
database to static JSON so it can be hosted on GitHub Pages for free. It is not
live yet.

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
To enable Pages, open the repository on GitHub, go to Settings, then Pages, and
set Build and deployment to Source: GitHub Actions. Until that is done and the
workflow runs successfully, no live link is recorded here.

## Disclaimer

This is an information tool, not medical advice. openFDA adverse event or
recall data does not prove harm.
