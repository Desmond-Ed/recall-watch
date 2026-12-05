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
rows. Records with an empty `recall_number` are skipped and counted. A full sync
is implemented. Scheduled or automatic sync is not implemented.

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
`npm run openfda:audit`. It fetches the full dataset in pages.

## Disclaimer

This is an information tool, not medical advice. openFDA adverse event or
recall data does not prove harm.
