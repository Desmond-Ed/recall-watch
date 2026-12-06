# recall-watch: project plan and progress

This file is the working plan. Tick a box only after the step has been run and the output checked. Mark anything unfinished as planned, never as done.

Disclaimer: recall-watch is an information tool, not medical advice. openFDA adverse event or recall data does not prove harm.

## 1. What we are building

A REST API and React dashboard over the free openFDA drug enforcement (recall) data.

- A sync job copies recall records from openFDA into PostgreSQL and tracks changes when recalls are updated.
- The API serves search, filtering, single recalls and per-drug summaries from the database.
- A watch list lets a visitor follow drugs and see new and updated recalls since they last looked.
- A React dashboard uses the API through a shared `RecallDataSource` interface.
- A public demo on GitHub Pages runs on a labelled snapshot produced by the real sync pipeline in GitHub Actions, so no paid host is needed.

## 2. Scope

In scope for v1:

- openFDA drug enforcement endpoint only, stored in PostgreSQL
- Endpoints: `/health`, `/sync/status`, `/recalls`, `/recalls/:recallNumber`, `/drugs/:name/summary`, `/watchlist` family
- Recall change tracking (`recall_changes`) and `first_seen_at` to separate "new" and "updated" recalls from backfills
- Anonymous `X-Client-Id` (separates browsers, not real authentication)
- Zod validation, structured logs, central errors, tests, lint, typecheck
- Trimmed hardening: helmet, CORS allow-list, body limit, request ids, graceful shutdown, write rate limit, secret redaction test
- GitHub Actions CI, Dependabot, scheduled refresh and GitHub Pages demo
- README, OpenAPI file, architecture doc, decisions log, portfolio write-up

Out of scope for v1 (planned only):

- User accounts and JWT login (v2)
- Email or push alerts
- Drug label or adverse event data
- A live hosted API (the API runs locally with Docker Compose)
- Any paid service or anything that needs a credit card

## 3. Fixed stack

Node (current LTS), TypeScript strict, Express, Zod, pg with plain SQL, node-pg-migrate, pino, PostgreSQL in Docker, Vitest, Supertest, React + Vite + TypeScript, ESLint, Prettier, GitHub Actions, npm.

## 4. Rules for every phase

- Free tools only.
- Never guess openFDA paths, fields, limits or query syntax. Read the docs, inspect a real response, save fixtures.
- No unmeasured claims about speed, users, accuracy or scale.
- No secrets in git. Keep `.env.example` current.
- New behaviour gets a test in the same phase.
- Plain, honest docs. Never say production-ready.
- Medical disclaimer in the README and the UI.
- Ask one clear question when something is ambiguous.
- No em dashes in documentation.
- Check package versions with `npm view <pkg> version`.

## 5. How each phase runs

1. Say "Start Phase N".
2. Complete the "Defend it" hand-written piece for that phase.
3. Run the verification commands and check the output.
4. Only what the output proves is treated as working.
5. Commit in small conventional commits (`feat:`, `fix:`, `test:`, `docs:`, `chore:`, `ci:`).
6. End-of-phase report: what was built, verification commands and expected output, a `docs/decisions.md` entry, what was not verified, and a 3 to 4 sentence interview explanation.

## 6. Target dates

- Phase 4 (CI): 2026-12-06
- Phase 5 (Read API and contract): 2026-12-08
- Phase 6 (Thin web slice): 2026-12-10
- Phase 7 (Scheduled sync and public demo live): 2026-12-12
- Phases 8 to 10 (Watch list, hardening, docs/QA): 2026-12-16 (planned)

## 7. Phases

### Phase 0: Repo bootstrap (done)

- [x] Folder structure, `.gitignore`, `.editorconfig`, `docs/decisions.md`
- [x] `docker-compose.yml` with pinned Postgres, healthcheck, named volume, test database
- [x] `.env.example`, MIT licence, README disclaimer
- [x] Committed and pushed

### Phase 1: API skeleton (done)

- [x] TypeScript strict, Express, Zod config that fails fast
- [x] `app.ts` separate from `server.ts`
- [x] `/health`, `pino-http` logging, central error handler, JSON 404
- [x] npm scripts and tests for health, 404 and config
- [x] Committed and pushed

### Phase 2: openFDA client (done)

- [x] Official openFDA docs verified and doc URLs recorded in `docs/decisions.md`
- [x] Real sample saved to `api/tests/fixtures/openfda-enforcement-sample.json`
- [x] Types and Zod schema (`api/src/services/openfda/types.ts`)
- [x] Client (`api/src/services/openfda/client.ts`) with safe query building, timeout, retry with backoff and jitter on 429 and 5xx, `Retry-After` cap, `search_after` paging via `Link` header, empty result for no matches
- [x] Optional `OPENFDA_API_KEY` in `api/src/config.ts`
- [x] Unit tests with mocked fetch and `npm run openfda:smoke`
- [x] Committed and pushed

### Phase 3: Database and sync (done)

- [x] `node-pg-migrate` 9.0.1 with plain SQL migrations (`migrate:up`, `migrate:down`, `migrate:test`)
- [x] `pg_trgm` confirmed in `postgres:17-alpine`
- [x] Migration `0001_create-recalls-and-sync-runs.sql` with indexes on `report_date`, `classification`, and trigram GIN index on `search_text`
- [x] Pool module, recall mapper, repository with batch upsert, and sync service with `--since` and `--max`
- [x] Full dataset audit (`npm run openfda:audit`) and measured full sync recorded in `docs/decisions.md`
- [x] Unit tests and database integration tests (`npm run test:integration`)
- [x] Committed and pushed

### Phase 4: Continuous integration (done)

- [x] 4.1 `.github/workflows/ci.yml` on `push` and `pull_request` to `main`
- [x] 4.2 `api` job: `npm ci`, lint, typecheck, unit tests, Postgres service container, migrate, integration tests, build
- [x] 4.3 Pin actions by version, no paid secrets, no live openFDA calls in CI
- [x] 4.4 `.github/dependabot.yml` for npm (`api`) and GitHub Actions, weekly
- [x] 4.5 README status badge, confirmed green on a pull request
- [x] 4.6 Defend it: write the CI job steps list by hand first
- [x] Phase report and interview explanation done

### Phase 5: Read API and contract (done)

- [x] 5.1 Extend `openfda:audit` to count empty `brand_names` and `generic_names`, record the result in `docs/decisions.md`
- [x] 5.2 Reusable Zod validation middleware
- [x] 5.3 `GET /recalls` (`drug`, `classification`, `status`, `since`, `page`, `pageSize`)
- [x] 5.4 `GET /recalls/:recallNumber` (404 in the standard error shape)
- [x] 5.5 `GET /drugs/:name/summary`
- [x] 5.6 `/health` database check (503 degraded when unreachable)
- [x] 5.7 `docs/openapi.yaml` written in this phase and linted with a free tool
- [x] 5.8 Supertest tests including the single-quote search case and empty result case
- [x] 5.9 `EXPLAIN ANALYZE` for the search query on the full dataset, recorded with the command
- [x] 5.10 Defend it: write the search SQL by hand first
- [x] Phase report and interview explanation done

### Phase 6: Thin web slice (done)

- [x] 6.1 Vite, React, TypeScript, ESLint, Prettier, Vitest, React Testing Library
- [x] 6.2 `RecallDataSource` interface with an HTTP adapter
- [x] 6.3 Search page with filters and pagination, recall detail view, drug summary
- [x] 6.4 Loading, empty and error states with retry; disclaimer footer with openFDA link
- [x] 6.5 Component tests for search results
- [x] 6.6 CI `web` job runs lint, typecheck, test, build (and add `web` to Dependabot)
- [x] 6.7 Defend it: write one component and its test by hand
- [x] Phase report and interview explanation done

### Phase 7: Scheduled sync and public demo (done)

- [x] 7.1 Per-record validation in sync, with rejected records counted in `sync_runs`
- [x] 7.2 `npm run snapshot` exports API-shaped JSON plus a metadata file with the snapshot date and record count
- [x] 7.3 Measure snapshot size; trim fields or limit date range if needed, and record the choice
- [x] 7.4 Static adapter for `RecallDataSource`, visible "snapshot from DATE" banner
- [x] 7.5 `.github/workflows/refresh.yml`: scheduled job runs Postgres service, migrate, real sync, snapshot, then deploys GitHub Pages (verify current GitHub Actions and Pages free terms for public repos first)
- [x] 7.6 Demo mode test and local check with `vite preview`
- [x] 7.7 Live link and snapshot date added to README after deployment is confirmed
- [x] 7.8 Defend it: explain in your own words why the demo reuses the sync pipeline
- [x] Phase report and interview explanation done

### Phase 8: Watch list and change tracking (done)

- [x] 8.1 Migration: `first_seen_at` on `recalls`, `recall_changes` table, `watchlist` with unique `(client_id, drug_term)`
- [x] 8.2 Sync writes a `recall_changes` row when `status`, `classification` or `termination_date` differ
- [x] 8.3 `X-Client-Id` middleware (choose 400 or 401 and record why), per-client item limit
- [x] 8.4 Watch list endpoints: add, list, remove, alerts (new and updated since last seen), mark seen
- [x] 8.5 Watch list UI (in demo mode, `localStorage` behind the same `RecallDataSource` interface)
- [x] 8.6 Tests: client isolation, idempotent add, status change produces an "updated" alert, backfill does not produce false "new" alerts
- [x] 8.7 README states the anonymous id is not authentication and lists JWT accounts as v2 (planned)
- [x] 8.8 Defend it: write the alerts query by hand first
- [x] Phase report and interview explanation done

### Phase 9: Hardening (trimmed) (done)

- [x] 9.1 `helmet`, CORS from `ALLOWED_ORIGINS` (no wildcard by default), body size limit
- [x] 9.2 Request id in logs and response header
- [x] 9.3 Graceful shutdown on `SIGTERM` and `SIGINT`, database pool closed cleanly
- [x] 9.4 Rate limiting on writes, configurable by env
- [x] 9.5 Test that `OPENFDA_API_KEY` and `DATABASE_URL` never appear in logs or responses
- [x] 9.6 `npm audit` result recorded with the date
- [x] 9.7 Security notes in `docs/architecture.md` (covered and not covered)
- [x] 9.8 Defend it: write one hardening middleware or test by hand
- [x] Phase report and interview explanation done

### Phase 10: Docs, QA and portfolio (done locally)

- [x] 10.1 `docs/architecture.md` with Mermaid diagram, SQL/index notes, and data problems (change tracking, `first_seen_at`, sparse `openfda` names)
- [x] 10.2 README: what it is, live demo link, screenshots or short GIF of the local full stack, quick start, disclaimer, limitations
- [x] 10.3 Fresh-clone test following the README exactly
- [x] 10.4 openFDA terms read and summarised accurately
- [x] 10.5 Real Lighthouse score recorded with the date
- [x] 10.6 `docs/PORTFOLIO.md`: summary, CV bullets with `[MEASURE: ...]` placeholders, change tracking challenge, spoken explanation, interview questions, limitations
- [x] 10.7 GitHub description and topics set and confirmed with `gh repo view`
- [ ] Pin the repository on the GitHub profile. This is a manual web UI step. There is no official GitHub API for pinning a repository to a profile.
- [x] Phase report done

### Remediation and hardening (Phases A to F)

- [x] Phase A: IP write and read rate limits, `TRUST_PROXY`, query-free request path logs, atomic watchlist cap via `pg_advisory_xact_lock`, unified secret redaction (decoded passwords, `error.cause`), `redirect: 'error'` and exact `Link` path checks in openFDA client
- [x] Phase B: 2-arg `(1001, 1)` sync advisory lock, `FOR UPDATE` row locks, `IS DISTINCT FROM` no-op upsert guard, `AbortSignal` CLI abort handling, resilient `.nullish()` openFDA schema, normalized search/watchlist whitespace, `checkedAt`/`seenThrough`/`truncated` alert cursor
- [x] Phase C: Migration `0004` index optimization (`lower(classification)`, `lower(status)`, composite sort), parallel drug summary without redundant `count(*)`, bounded `pg.Pool` and `/health` timeouts, `GET /sync/status`, slim v2 snapshot export (`recalls-index.json` + year-bucketed `details/*.json`)
- [x] Phase D: v2 lazy static snapshot adapter, promise reset on failure, safe `localStorage`, immediate demo watchlist with 50-item cap, `X-Client-Id` regex validation, request timeouts/`AbortController`, preserved search form/watchlist state, hash routing, duplicate alert key fix, accessibility and badge polish
- [x] Phase E: Synced `docs/openapi.yaml` + automated `contract.test.ts`, `snapshot:verify` script + tests, Node `engines` + Vitest v8 coverage, CI `build:demo` check, SHA-pinned actions, least-privilege split `refresh.yml`
- [x] Phase F: End-to-end local verification (`api` unit/integration, compiled API smoke check, `web` unit/build/demo/preview + local Lighthouse, `npm audit`), updated docs
- [ ] Push remediation commits to `origin/main` and verify remote GitHub Actions (`ci` and `refresh-demo`) runs

## 8. After the build

- [x] Real screenshots added to the README
- [x] Any quoted number measured, with the command recorded
- [x] Every claim in `docs/PORTFOLIO.md` checked on 2026-12-06 and tied to a measured value or a source
- [ ] Repo pinned on the GitHub profile. Manual web UI step, not possible through the API.
