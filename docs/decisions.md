# Project decisions

Entries use this format:

- **Date:** YYYY-MM-DD
- **Decision:** What was chosen.
- **Reason:** Why it was chosen.
- **Alternatives:** Other options considered.

## 2026-11-27

- **Date:** 2026-11-27
- **Decision:** Use one PostgreSQL 17 Alpine service and create `recall_watch_test` with a SQL initialization script.
- **Reason:** One local service and port serve both development and test databases, avoiding a second container while keeping test data separate. The official image's initialization directory runs the script when the named data volume is initialized.
- **Alternatives:** Run a second PostgreSQL service on another host port; create the test database manually.

- **Date:** 2026-11-27
- **Decision:** Include `POSTGRES_USER`, `POSTGRES_PASSWORD`, and `POSTGRES_DB` in `.env.example` alongside the application settings.
- **Reason:** The official PostgreSQL image needs these values to initialize the server, and Compose passes them from the ignored `.env` file. The database URLs use matching local development placeholders.
- **Alternatives:** Hard-code local database credentials in Compose; derive server credentials from the connection URL.

- **Date:** 2026-11-27
- **Decision:** Pin the Compose image to the PostgreSQL 17 Alpine major-version tag.
- **Reason:** A major-version tag provides a predictable PostgreSQL data format while receiving updates within that major line.
- **Alternatives:** Use the floating `postgres` tag; use another major version.

- **Date:** 2026-11-27
- **Decision:** Make the host port configurable with a default of 5432.
- **Reason:** The requested standard port remains the default, while a developer with another local database already bound to 5432 can run this project on a free port without stopping the other service.
- **Alternatives:** Always bind host port 5432; use a fixed nonstandard host port.

- **Date:** 2026-11-27
- **Decision:** Publish the project in the public GitHub repository `Desmond-Ed/recall-watch`.
- **Reason:** The repository owner requested a public GitHub repository and a push of the local project.
- **Alternatives:** Keep the repository local; create a private GitHub repository.

- **Date:** 2026-11-27
- **Decision:** Use ES modules with Node's `NodeNext` TypeScript settings.
- **Reason:** This works with the TypeScript source imports used by tsx, Vitest, and Node. Source imports include `.js` extensions so the compiled output runs as native ESM.
- **Alternatives:** CommonJS with extensionless imports.

- **Date:** 2026-11-27
- **Decision:** Load the repository-root `.env` file with Node's built-in `process.loadEnvFile` in the server entry point.
- **Reason:** It avoids an extra dependency, and keeping environment loading outside the config module lets tests pass environment objects directly.
- **Alternatives:** Use dotenv; load environment files inside the config module.

- **Date:** 2026-11-27
- **Decision:** Validate configuration with Zod, require `PORT`, default `NODE_ENV` and `LOG_LEVEL`, and treat blank optional values as unset.
- **Reason:** Invalid runtime configuration fails early with variable names and validation messages, without echoing values that might be secrets.
- **Alternatives:** Read process environment variables directly in each module; require every setting before those features are implemented.

- **Date:** 2026-11-27
- **Decision:** Keep the Express app construction separate from the server listener.
- **Reason:** Tests can exercise routes with Supertest without binding a network port.
- **Alternatives:** Put app setup and listening in one module.

- **Date:** 2026-11-27
- **Decision:** Return API errors in a consistent `{ "error": { "code", "message" } }` shape and hide unknown error details from clients.
- **Reason:** Clients get a predictable response, while internal error details are logged rather than exposed.
- **Alternatives:** Return different error shapes per route; expose internal error messages.

- **Date:** 2026-11-27
- **Decision:** Use separate TypeScript configurations for checking source and tests versus emitting the API build.
- **Reason:** Tests are type-checked without being included in the production output.
- **Alternatives:** Use one TypeScript configuration for both checking and building.

## 2026-12-02

- **Date:** 2026-12-02
- **Decision:** Keep `OPENFDA_API_KEY` optional and use a default page size of 1000.
- **Reason:** Live checks with curl.exe showed that a keyless request with `limit=1000` returned HTTP 200 and a keyless request with no limit returned HTTP 200 with a default page size of 1. The official authentication page says an API key is required, but the live keyless calls succeeded today. A default of 1000 reduces the number of requests while staying within the documented maximum. A live smoke run that sent the example placeholder as a key returned HTTP 403 with code `API_KEY_INVALID`, so the example file now leaves the optional value blank.
- **Alternatives:** Require an API key for every call; default to 100 records without a key.
- **Sources:** https://open.fda.gov/apis/authentication and https://open.fda.gov/apis/query-parameters

- **Date:** 2026-12-02
- **Decision:** Treat `recall_number` as a string, use `product_description` for quoted user search terms, and build date ranges as `report_date:[YYYYMMDD+TO+YYYYMMDD]`.
- **Reason:** The searchable fields page lists `product_description`. A live escaped quote search returned HTTP 404 with the standard no matches body, so the request was accepted. A live date range search with `+TO+` returned HTTP 200 and `meta.results.total` of 829. A space must become `+` in the request URL, not `%2B`.
- **Alternatives:** Build raw search expressions by string concatenation; use `%20` for spaces in date ranges.
- **Sources:** https://open.fda.gov/apis/drug/enforcement/searchable-fields/ and https://open.fda.gov/apis/query-syntax/

- **Date:** 2026-12-02
- **Decision:** Follow the `Link` header for paging, keep `skip` absent or 0 when using `search_after`, and add `api_key` back as the first parameter if a next URL does not contain it.
- **Reason:** The official paging page says `skip` and `search_after` must not be used together. A live `limit=1` response included `skip=0` in its next URL. The next URL did not include `api_key` because no key was sent. The behaviour of a Link URL when a key is sent is not verified. Adding a missing key back is a defensive rule for that case.
- **Alternatives:** Use `skip` paging only; trust next URLs without checking the host or key.
- **Sources:** https://open.fda.gov/apis/paging

- **Date:** 2026-12-02
- **Decision:** Record the live openFDA behaviour used by the client as of 2026-12-02.
- **Reason:** Keyless `limit=1000` returned HTTP 200. Keyless `limit=5` returned HTTP 200. Keyless no-limit returned HTTP 200 with default `limit` 1. `limit=1001` returned HTTP 400 with code `BAD_REQUEST`. `skip=25001` returned HTTP 400 with code `BAD_REQUEST`. A no-match search returned HTTP 404 with body `{"error":{"code":"NOT_FOUND","message":"No matches found!"}}`. The unfiltered `meta.results.total` was 18202 measured today. No rate-limit headers were present on the `limit=1` response. The exact `Link` URL with a configured API key is not verified.
- **Alternatives:** Rely only on documentation; assume rate-limit headers exist.
- **Sources:** https://open.fda.gov/apis/authentication, https://open.fda.gov/apis/query-parameters, https://open.fda.gov/apis/paging, https://open.fda.gov/apis/drug/enforcement/, and https://open.fda.gov/apis/drug/enforcement/searchable-fields/

- **Date:** 2026-12-02
- **Decision:** Make `center_classification_date` optional in the response schema and allow `recall_number` to be an empty string at this layer.
- **Reason:** A live recent page with `limit=5` and `sort=report_date:desc` contained one record with no `center_classification_date` and one record with `recall_number` set to an empty string. The saved fixture did not contain either case. Phase 3 mapping must decide how to handle an empty `recall_number`.
- **Alternatives:** Fail the whole page when a field is missing; require a non-empty `recall_number` and reject the record at the client layer.
- **Sources:** https://api.fda.gov/drug/enforcement.json?sort=report_date%3Adesc&limit=5

- **Date:** 2026-12-02
- **Decision:** Use `AbortSignal.timeout` with a 15000 ms timeout, allow 4 attempts, and retry only HTTP 429, HTTP 5xx and network or timeout errors. Use exponential backoff with equal jitter starting at 500 ms, and cap any `Retry-After` value at 30000 ms.
- **Reason:** These rules keep one slow request from blocking a sync, recover from temporary openFDA or network errors, and avoid sleeping for an hour when a server sends a very large `Retry-After`. HTTP 400, 401 and 403 are not retried because repeating the same request will not fix them. A 404 with the exact `NOT_FOUND` and `No matches found!` body is returned as an empty page.
- **Alternatives:** No retries; fixed retry delays; retry every non-2xx response; follow `Retry-After` without a cap.
- **Sources:** https://open.fda.gov/apis/paging and a live 404 response from https://api.fda.gov/drug/enforcement.json

## 2026-12-04

- **Date:** 2026-12-04
- **Decision:** Use `recalls.id bigint generated always as identity` as the primary key and `recall_number text NOT NULL UNIQUE` as the natural unique key.
- **Reason:** A full live audit on 2026-12-04 found 18202 records over 19 pages. The `recall_number` field was missing on 0 records, empty on 1 record, and whitespace-only on 0 records. There were 18201 non-empty values, 0 duplicated non-empty values and 0 duplicated rows. The measured empty count is small, and the default key decision applies without a further question.
- **Alternatives:** Use `event_id` as the key; use a composite key; stop and ask for a different key.
- **Measurement command:** `npm run openfda:audit` from the `api` directory.

- **Date:** 2026-12-04
- **Decision:** Skip records with a missing or empty `recall_number`, count them, and never insert them. Log the skipped count in the sync summary and log `event_id` only at debug level.
- **Reason:** The measured dataset has one empty key on 2026-12-04. A recall without a source key cannot be matched safely on a repeat sync. The raw record would add a row that changes on every run, so skipping is the honest choice. Do not log full records.
- **Alternatives:** Insert a synthetic key; insert the empty string once; abort the sync on the first empty key.

- **Date:** 2026-12-04
- **Decision:** Keep the Phase 2 strict record schema and page level validation, because the full live audit found 0 schema failures.
- **Reason:** Every one of the 18202 records parsed with `openFdaRecallSchema` on 2026-12-04, so no field needed to be made optional or looser. A future record that breaks the schema would still fail its page and abort the sync. That risk is recorded here and is not hidden. Individual record validation was therefore not added in this phase.
- **Alternatives:** Make every field optional; change the client to validate records one by one now.

- **Date:** 2026-12-04
- **Decision:** Use `search_after` paging through the Link header and do not add date windows for the full sync.
- **Reason:** The Phase 2 client already follows the Link header and does not send `skip` with `search_after`, so the 25000 skip cap does not apply. A full sync was measured at 19 requests, well below the keyless limit of 1000 requests per day. Date windows were only needed to work around the skip cap, so they are not used.
- **Alternatives:** Use `skip` paging with date windows; use a fixed date range for every sync.

- **Date:** 2026-12-04
- **Decision:** Use `node-pg-migrate` 9.0.1 with the plain SQL loader and the programmatic runner. The version was published and the package metadata showed `time.modified` as 2026-12-03. The package requires Node 20.11 or higher, and this project uses Node 26. The SQL loader uses `-- Up Migration` and `-- Down Migration` marker comments.
- **Reason:** The tool is maintained and fits the fixed stack. SQL migrations keep the schema explicit and easy to defend in an interview. The runner is called from a small `tsx` script that loads the repository `.env` with the existing helper, so Windows works without `cross-env`.
- **Alternatives:** Write a custom SQL file runner; use the CLI binary directly; use an ORM migration system.
- **Sources:** https://salsita.github.io/node-pg-migrate/api and https://salsita.github.io/node-pg-migrate/migration-loading-strategies

- **Date:** 2026-12-04
- **Decision:** Create the `pg_trgm` extension inside migration 0001 and add a trigram GIN index on `recalls.search_text`. The down migration drops the index with the table and then drops the extension.
- **Reason:** The pinned `postgres:17-alpine` image accepted `CREATE EXTENSION IF NOT EXISTS pg_trgm`. The test database showed `pg_trgm` in `pg_extension` and `recalls_search_text_trgm_idx` in `pg_indexes` after migration. This project uses a dedicated local database, so dropping the extension on a down migration is acceptable.
- **Alternatives:** Assume the extension exists; create it in a separate migration; leave the extension behind after a down migration.

- **Date:** 2026-12-04
- **Decision:** Upsert in chunks of 100 rows and wrap each openFDA page in one transaction. The insert has 26 columns, so 100 rows use 26 times 100 equals 2600 parameters per statement. This is far below the PostgreSQL limit of 65535 parameters.
- **Reason:** One transaction per page keeps a partially failed page from leaving half a page of rows behind. The 100 row chunk keeps SQL statements readable and short. The upsert uses `ON CONFLICT (recall_number) DO UPDATE`, sets every mutable column from `EXCLUDED`, and sets `updated_at = now()`. `created_at` is left alone.
- **Alternatives:** One transaction for the whole sync; one transaction per chunk; one row per statement.

- **Date:** 2026-12-04
- **Decision:** Map `YYYYMMDD` dates to `YYYY-MM-DD`, convert empty strings to null, keep real text such as `N/A`, take brand and generic names from `openfda`, and build `search_text` from the lowercased, trimmed and space-collapsed brand names, generic names, recalling firm and product description.
- **Reason:** The real dataset uses `YYYYMMDD` strings and contains empty strings and `N/A`. Real calendar checks reject values such as `20261345` and `20260231`. `search_text` never contains the word `null` because missing parts are replaced with empty strings before joining. The raw record is stored unchanged in `raw`.
- **Alternatives:** Let PostgreSQL parse the source strings directly; store `N/A` as null; build `search_text` from every column.

- **Date:** 2026-12-04
- **Decision:** Reuse the `recall_watch_test` database created by `docker/init-test-db.sql`. Integration tests drop the project tables and `pgmigrations`, run the migrations, and create their own pool from `TEST_DATABASE_URL`. They run with `npm run test:integration`, which uses a separate Vitest config so `npm test` still works without a database.
- **Reason:** This follows the Phase 0 test database approach and keeps test data away from development data. Dropping and recreating the schema at the start of each file makes the tests repeatable.
- **Alternatives:** Create a new database per test run; use a temporary schema; use transactions only.

- **Date:** 2026-12-04
- **Decision:** Record the measured sync results without making speed claims beyond them.
- **Reason:** On 2026-12-04, `npm run sync -- --max=200` fetched 200 records, upserted 199 and skipped 1, leaving 199 rows. A second identical run left the count at 199. A full `npm run sync` measured on my machine on 2026-12-04 with `Measure-Command { npm run sync }` took 28.610 seconds, fetched 18202, upserted 18201 and skipped 1. A second full sync left the table at 18201 rows with a newest `report_date` of 2026-11-25. These numbers describe one local run and are not a general performance claim.
- **Alternatives:** Report no timings; report timings without the command and date.

- **Date:** 2026-12-04
- **Decision:** Add only `pg`, `@types/pg` and `node-pg-migrate`. `pg` is the PostgreSQL client and pool, `@types/pg` provides its TypeScript types, and `node-pg-migrate` runs the SQL migrations.
- **Reason:** These are the approved dependencies for this phase. No ORM, HTTP endpoint, web code, CI or scheduled job was added.
- **Alternatives:** Use an ORM and its migration tool; use a custom database client.

## 2026-12-05

- **Date:** 2026-12-05
- **Decision:** Reorder Phases 4 to 10 in `PLAN.md` to run CI next, ship a thin frontend and scheduled snapshot demo earlier, add recall change tracking (`recall_changes` and `first_seen_at`) to v1, trim solo-project ceremony (`CONTRIBUTING.md`, `SECURITY.md`), and include a hand-written "Defend it" step in every phase.
- **Reason:** Moving CI to Phase 4 gives an immediate green check on existing unit and integration tests. Running the real sync pipeline in GitHub Actions to generate the GitHub Pages snapshot behind a shared `RecallDataSource` interface keeps the public demo honest and connected to the backend pipeline. Tracking recall updates and separating `first_seen_at` from `report_date` turns real problems in the openFDA dataset into defensible features. Writing one piece by hand per phase reduces the risk of not being able to rebuild the code in an interview.
- **Alternatives:** Keep the original 11-phase order with CI at Phase 7 and a static browser-only demo at Phase 10; defer change tracking to v2.

- **Date:** 2026-12-05
- **Decision:** Add a GitHub Actions API job that checks out the repository, uses Node 26, runs `npm ci`, formatting, lint, typecheck, unit tests, test migrations, integration tests and the build. Use a `postgres:17-alpine` service with `recall_watch_test` as its database.
- **Reason:** The existing npm scripts cover each verification stage, and the test database is isolated inside the CI service container. The workflow has no API key and no live openFDA call, so it verifies repository code with local fixtures and PostgreSQL only.
- **Alternatives:** Run unit tests and integration tests in separate jobs; add a live openFDA smoke step; require a database secret in GitHub Actions.

- **Date:** 2026-12-05
- **Decision:** Pin the CI actions to the `v4` major versions and enable Dependabot updates for `api` npm packages and GitHub Actions on a weekly schedule.
- **Reason:** Fixed major versions give repeatable CI behavior while still receiving published patch updates. Dependabot is free for the public repository and keeps dependencies visible rather than relying on ad hoc upgrades.
- **Alternatives:** Use floating `@main` action references; disable automated dependency updates; open separate Dependabot configurations for production and development dependencies.

- **Date:** 2026-12-05
- **Decision:** Extend `npm run openfda:audit` with a reusable `auditNameFields` helper that counts missing, empty and present `openfda.brand_name` and `openfda.generic_name` arrays.
- **Reason:** On 2026-12-05 the audit fetched 18202 records over 19 pages. `openfda` was present on every record. Both name fields were missing on 14936 records (about 82.1 percent), empty on 0 records and present with at least one non-empty string on 3266 records. This confirms that a drug search cannot rely on brand or generic names alone and that the `search_text` built from names, firm and product description is the right search field. The measured counts also explain why the API describes name arrays as possibly empty.
- **Alternatives:** Assume the name fields are populated; fail records without names; search only brand and generic names.
- **Measurement command:** `npm run openfda:audit` from the `api` directory.
- **Sources:** the live audit output from https://api.fda.gov/drug/enforcement.json on 2026-12-05.

- **Date:** 2026-12-05
- **Decision:** Search recalls with a parameterised `search_text LIKE $n ESCAPE '\'` pattern built from the lowercased, trimmed drug term. Escape backslash, percent and underscore in the term so LIKE wildcards are literal. Use the existing trigram GIN index on `search_text`.
- **Reason:** The term is never concatenated into SQL, so a single quote is safe. Escaping the wildcard characters means a search for `%` finds a literal percent sign instead of every row. Lowercasing the term matches the lowercased `search_text` built during the sync. The full dataset had 60 rows for `semaglutide` and the planner chose a bitmap index scan on `recalls_search_text_trgm_idx`.
- **Alternatives:** Use `ILIKE` without escaping; use full text search or a separate search engine; build the SQL string by concatenation.
- **Measurement command:** `docker compose exec -T db psql -U recall_watch -d recall_watch -c "EXPLAIN (ANALYZE, BUFFERS) SELECT ... FROM recalls WHERE search_text LIKE '%semaglutide%' ESCAPE '\' ORDER BY recalls.report_date DESC NULLS LAST, recalls.recall_number ASC LIMIT 20 OFFSET 0;"` on 2026-12-05.
- **Measured result:** Bitmap Index Scan on `recalls_search_text_trgm_idx` with 60 matching rows, Planning Time 6.812 ms and Execution Time 1.479 ms for the list query. A count-only variant measured Planning Time 7.526 ms and Execution Time 19.719 ms. These are single local runs on 18201 stored rows and are not a general performance claim.

- **Date:** 2026-12-05
- **Decision:** Use `page` and `pageSize` offset pagination for `/recalls`, with `page` starting at 1, a default `pageSize` of 20 and a maximum of 100. Return `{ data, pagination: { page, pageSize, total, totalPages } }`.
- **Reason:** The stored dataset measured 18201 rows on 2026-12-05, so offset pagination is simple, predictable and cheap for this size. The maximum stops a caller asking for the whole table in one response. Ordering by `report_date DESC NULLS LAST` then `recall_number ASC` gives a stable order across pages.
- **Alternatives:** Cursor or keyset pagination; a fixed page size with no override; unbounded results.

- **Date:** 2026-12-05
- **Decision:** Match `classification` and `status` as case-insensitive exact values, and validate `since` as a real `YYYY-MM-DD` date that filters `report_date` on or after the value.
- **Reason:** The audit shows a small set of real classification and status strings, but hardcoding them would duplicate openFDA data and could reject a future value. Case-insensitive exact matching is predictable and lets a caller type `class ii`. The date check rejects impossible dates such as `2026-02-31` before the query reaches PostgreSQL.
- **Alternatives:** Partial or fuzzy matching on classification and status; hardcoded enums; accepting any string for `since`.

- **Date:** 2026-12-05
- **Decision:** Return individual recalls from `/recalls/:recallNumber` with the same camelCase field names as the list, plus detail fields and `createdAt`. Return `404` with `{ error: { code: 'NOT_FOUND', message: 'Recall not found' } }` when no row matches.
- **Reason:** One response field naming scheme is easier for the React client than mixing snake_case database names and camelCase. The detail route uses the natural key from openFDA, not the internal numeric `id`, so the API does not expose storage ids. The 404 uses the existing standard error shape.
- **Alternatives:** Return the raw openFDA record only; expose the internal `id`; return a 200 with `data: null`.

- **Date:** 2026-12-05
- **Decision:** Build `/drugs/:name/summary` from the same `search_text` match, returning `total`, `earliestReportDate`, `latestReportDate`, `byClassification`, `byStatus` and the five newest matching recalls.
- **Reason:** Reusing the search rule keeps the summary consistent with `/recalls`. The grouped counts come from PostgreSQL `GROUP BY` queries, and the recent list reuses `listRecalls` so the shape matches the list endpoint. A missing drug returns zero counts instead of an error, which is a valid search result.
- **Alternatives:** Return only a count; return every matching recall; require an exact drug name.

- **Date:** 2026-12-05
- **Decision:** Add a PostgreSQL check to `GET /health`. Return `200` with `status: "ok"` and `database: "up"` when `SELECT 1` succeeds, or `503` with `status: "degraded"` and `database: "down"` when it fails. Log the failure but do not expose the database error to the client.
- **Reason:** The health endpoint should show whether the database behind the read API is reachable. Returning 503 with a small, fixed body makes the state visible without leaking connection strings or driver messages. The existing log serializer still records the error on the server.
- **Alternatives:** Keep the health check static; return 200 with `degraded` in the body; return the raw database error.

- **Date:** 2026-12-05
- **Decision:** Require `DATABASE_URL` in the server config now that the API reads from PostgreSQL. Scripts still use `loadScriptConfig`, which does not require `PORT`.
- **Reason:** The read routes cannot work without a database. Failing fast with a named variable is clearer than starting and failing on the first request. The separate script config keeps sync, migration and audit commands usable without a `PORT`.
- **Alternatives:** Leave `DATABASE_URL` optional and fail per request; create the pool lazily.

- **Date:** 2026-12-05
- **Decision:** Write `docs/openapi.yaml` as OpenAPI 3.0.3 and lint it with `@redocly/cli` 2.87.0 through `npm run openapi:lint`.
- **Reason:** Redocly CLI is a free MIT licensed tool and lints the spec without a hosted service or account. The spec documents the Phase 5 responses and error shapes. The lint run passes with no problems. A small `api/redocly.yaml` disables two rules that do not fit a local-only, unauthenticated API: the localhost server warning and the requirement for a 4XX response on the parameterless health route.
- **Alternatives:** Hand-check the YAML; use a paid documentation host; omit the spec until later.
- **Sources:** https://www.npmjs.com/package/@redocly/cli and https://redocly.com/docs/cli

- **Date:** 2026-12-05
- **Decision:** Add a reusable Zod validation middleware that validates query strings and route params, stores the parsed values in `res.locals`, and returns `400` with the existing `{ error: { code, message } }` shape.
- **Reason:** Express 5 does not let route code assign to `req.query`, and `res.locals` keeps the parsed output without mutating the request. One middleware handles all read routes, and validation failures stay in the same error contract as other errors. Unknown query keys are ignored rather than rejected so future filters do not break older clients.
- **Alternatives:** Validate inside every handler; mutate `req.query`; add a new validation error shape.

- **Date:** 2026-12-05
- **Decision:** Complete the Phase 5 defend-it exercise by writing the `/recalls` search SQL by hand and checking it against a prepared statement on the local database.
- **Reason:** The hand-written query matches `api/src/recalls/queries.ts`. On 2026-12-05 a prepared statement with `$1 = '%semaglutide%'`, `$2 = 'Class II'`, `$3 = '2026-01-01'`, `LIMIT 20 OFFSET 20` returned a count of 24 and 4 rows on page 2 (`D-0392-2026`, `D-0393-2026`, `D-0244-2026`, `D-0245-2026`). The run confirmed `search_text LIKE $1 ESCAPE '\'`, `lower(classification) = lower($2)`, `report_date >= $3::date`, `ORDER BY report_date DESC NULLS LAST, recall_number ASC`, and parameterised `LIMIT` and `OFFSET`. These are single local results on 18201 stored rows and are not a general performance claim.
- **Alternatives:** Read the code without writing it by hand; skip the live database check.
- **Measurement command:** `docker compose exec -T db psql -U recall_watch -d recall_watch` with the prepared `listq` and `countq` statements.

- **Date:** 2026-12-05
- **Decision:** Add a separate `web` package with Vite, React, TypeScript strict, Vitest, React Testing Library, jsdom, ESLint and Prettier.
- **Reason:** This matches the fixed stack and keeps web dependencies out of the API package. CI runs a separate `web` job. Versions were checked with `npm view` on 2026-12-05: vite 8.4.1, react and react-dom 19.3.1, @vitejs/plugin-react 6.3.1, vitest 5.1.2, @testing-library/react 16.3.3, @testing-library/jest-dom 8.0.0, @testing-library/user-event 14.6.14 and jsdom 31.0.1. TypeScript is pinned to `^6.0.3` to match the API package.
- **Alternatives:** Put web dependencies in the root package; use a different test runner.

- **Date:** 2026-12-05
- **Decision:** Define a `RecallDataSource` interface with an HTTP adapter and have `App` accept the data source as a prop. Tests pass a fake implementation.
- **Reason:** The interface is the single seam between the UI and its data. Component tests do not need a network or database, and the Phase 7 static snapshot adapter can implement the same interface without changing components.
- **Alternatives:** Call `fetch` directly inside components; mock the global fetch in every test.

- **Date:** 2026-12-05
- **Decision:** Point the HTTP adapter at `/api` and use the Vite dev server proxy to forward `/api` to `http://localhost:3000` instead of adding CORS in this phase.
- **Reason:** The browser then makes same-origin requests during local development, so the API needs no CORS change yet. CORS hardening stays in Phase 9, and the Phase 7 snapshot demo will use a static adapter rather than a live cross-origin call. Vite reads the repository root `.env` through `envDir: '..'`; only `VITE_` prefixed values are exposed to the browser. A blank `VITE_API_BASE_URL` falls back to `/api`.
- **Alternatives:** Add CORS middleware now; call the API at a full URL.

- **Date:** 2026-12-05
- **Decision:** Do not add a router. `App` keeps a small view union for search, recall detail and drug summary.
- **Reason:** The thin slice has three views and does not need shareable URLs yet. Avoiding `react-router-dom` keeps the dependency list small and easy to defend. Routing can be added later when deep links matter.
- **Alternatives:** Use `react-router-dom`; hand-roll hash routing.

- **Date:** 2026-12-05
- **Decision:** Populate the classification and status selects with the values measured from the stored data on 2026-12-05.
- **Reason:** The measured values are classification Class I 1764, Class II 14712, Class III 1725, and status Terminated 14845, Ongoing 2931, Completed 425. Selects reduce typos while the API still accepts any exact case-insensitive string. These counts describe one local dataset on that date and could change after a future sync.
- **Alternatives:** Use free text inputs; hardcode values without measuring them.
- **Measurement command:** `docker compose exec -T db psql -U recall_watch -d recall_watch -c "SELECT classification, count(*) FROM recalls GROUP BY classification;"` and the same query for `status`.

- **Date:** 2026-12-05
- **Decision:** Add a `web` CI job that runs format check, lint, typecheck, tests and build, and add `/web` to Dependabot.
- **Reason:** The web package has its own lockfile and toolchain, so it needs its own install and cache path. The job needs no database or API key because component tests use the fake data source.
- **Alternatives:** Run web and API checks in one job; skip Dependabot for the web package.

- **Date:** 2026-12-05
- **Decision:** Validate each openFDA record in the sync service instead of validating the whole page with the record schema. `openFdaResponseSchema` now accepts `unknown[]` results, and `runSync` parses each record with `openFdaRecallSchema.safeParse`. Invalid records increment a new `rejected` count, are logged with their `event_id` when present, and do not stop the rest of the page. Migration `0002` adds `sync_runs.rejected_count` with a default of 0.
- **Reason:** One malformed record should not throw away up to 1000 valid records from the same page. Per-record validation also separates a rejected record (does not match the expected shape) from a skipped record (valid shape but an empty `recall_number`), which keeps the run counts honest. The counts stay in the database so a future run can be inspected.
- **Alternatives:** Reject the whole page on one bad record; drop bad records without counting them; validate only in the mapper.
- **Tests:** Unit and integration tests cover one invalid record beside valid records, the stored rejected count, and a rollback and re-apply of both migrations.

- **Date:** 2026-12-05
- **Decision:** Export the demo snapshot as the API detail shape without the `openfda` object. Keep report date ordering (`report_date DESC NULLS LAST, recall_number ASC`) and write a metadata file with `generatedAt`, `recordCount`, the earliest and latest report dates, and `omittedFields`.
- **Reason:** The dashboard never displays the raw `openfda` object, so omitting it removes dead payload. The measured sizes on 2026-12-05 were about 15 MB for list fields, 21 MB for detail fields and 24 MB for detail plus `openfda`. The chosen export wrote 18,201 records and 21,217,799 bytes. That is well under the GitHub Pages 1 GB published site limit. The metadata file lets the UI show an honest snapshot date and count.
- **Alternatives:** Include `openfda` for a larger file; export list fields only and lose detail fields in the demo; commit the snapshot to git.
- **Measurement command:** `npm run snapshot` from `api` on 2026-12-05.

- **Date:** 2026-12-05
- **Decision:** Build the demo with `vite build --mode demo`. The factory in `web/src/api/dataSource.ts` selects the static adapter when `import.meta.env.MODE` is `demo`, otherwise it selects the HTTP adapter. GitHub Pages uses `--base=/recall-watch/`, and local preview uses the default `/` base.
- **Reason:** The mode is part of Vite's standard environment, so the demo needs no extra env file or custom global. The same `RecallDataSource` interface is reused and no component changes are needed. The static adapter mirrors the API filters, ordering, pagination limits and summary counts, so the demo behaves like the local stack. The snapshot banner makes the data age visible.
- **Alternatives:** Commit a `.env.demo` file; add a separate entry point; call the local API from Pages.

- **Date:** 2026-12-05
- **Decision:** Define `.github/workflows/refresh.yml` to run weekly at 06:00 UTC on Monday and on manual dispatch. The job starts `postgres:17-alpine`, applies migrations, runs the real sync, writes the snapshot, builds the demo, and deploys Pages with `actions/configure-pages@v6`, `actions/upload-pages-artifact@v5` and `actions/deploy-pages@v5`.
- **Reason:** Reusing the sync pipeline means the demo is produced by the same code that fills the local database. GitHub Pages is free for public repositories. The current limits checked on 2026-12-05 are a 1 GB published site size, about 100 GB of soft bandwidth per month, and a deployment timeout of 10 minutes. The 10 builds per hour soft limit does not apply to a custom Actions workflow. The action versions were read from the GitHub releases API on the same date.
- **Alternatives:** Publish the snapshot from a local machine; use a paid host; deploy on every push with a separate Pages workflow.
- **Verification:** On 2026-12-06, the repository Pages settings reported the `workflow` build source, and the `refresh-demo` workflow completed successfully. The deployed page returned HTTP 200 at https://desmond-ed.github.io/recall-watch/.

- **Date:** 2026-12-06
- **Decision:** Reuse the existing `refresh-demo` workflow to deploy the Pages site. Do not change the Pages setting or add a new workflow because Pages was already enabled with GitHub Actions as its source and the workflow already builds and deploys the demo.
- **Reason:** This avoids duplicating the existing deployment process. The worktree had no pending changes to push, so a manual workflow dispatch was the appropriate way to publish the current site.
- **Alternatives:** Change the Pages setting again or add a new deployment workflow.
- **Verification:** Manual workflow run [47581650170](https://github.com/Desmond-Ed/recall-watch/actions/runs/47581650170) succeeded. The deployed page returned HTTP 200.

- **Date:** 2026-12-06
- **Decision:** Record the Phase 7 defend-it answer and publish the live demo link, snapshot date and record count in `README.md`.
- **Reason:** The demo reuses the sync pipeline because the public snapshot should come from the same openFDA records and the same mapping as the local database. A hand-made file would drift from the API and would not show that the sync works. Running migrate, sync, snapshot, build and deploy in one workflow means the demo is produced by the tested code and fails loudly if one step breaks. On 2026-12-06 the deployed `meta.json` returned `generatedAt` 2026-12-05T23:18:41.959Z, `recordCount` 18201 and `latestReportDate` 2026-11-25, and the page returned HTTP 200, so the README now states those facts and the live URL.
- **Alternatives:** Commit a hand-made snapshot; describe the demo as live before checking it; leave the README saying it is not deployed.
- **Measurement command:** `Invoke-WebRequest https://desmond-ed.github.io/recall-watch/` and `Invoke-WebRequest https://desmond-ed.github.io/recall-watch/snapshot/meta.json` from PowerShell.



- **Date:** 2026-12-06
- **Decision:** Track changes with `recalls.first_seen_at`, a `recall_changes` table and a `watchlist` table in migration `0003`. `first_seen_at` is a `timestamptz` column with a `now()` default and is not part of the upsert update list, so re-syncing a recall keeps its first sighting time. `recall_changes` stores `changed_at` plus before and after values for `status`, `classification` and `termination_date`, with a check that at least one of those fields differs. `watchlist` has a unique `(client_id, drug_term)` key and index `watchlist_client_id_drug_term_key`.
- **Reason:** A timestamp on the recall is enough to answer "is this new to this client" without a per-client seen table. Keeping `first_seen_at` out of the upsert means a later sync cannot make an old recall look new. One change row per event keeps the updated alert simple to read and avoids a column-per-field history table. The local development database had 18,201 recalls when the migration was applied on 2026-12-06, and `0002` was also pending, so both migrations ran then.
- **Alternatives:** Store new alerts per client; overwrite a single changed flag on the recall; use one table per changed field.
- **Tests:** `tests/recalls/changes.test.ts` and `tests/integration/migrations.test.ts`.

- **Date:** 2026-12-06
- **Decision:** Require an `X-Client-Id` header on watch list routes and return `400 CLIENT_ID_REQUIRED` when it is missing or invalid, not `401`. Accept 8 to 128 characters matching `^[A-Za-z0-9._:-]+$`.
- **Reason:** The header is an anonymous browser id, not a credential. There is no login and no token to be unauthorized, so `401` would suggest an authentication system that does not exist. `400` says the request is missing a required identifier. The README states clearly that anyone who sends the same id can read that watch list, so it is not authentication.
- **Alternatives:** Return `401`; use a cookie; add accounts in this phase.

- **Date:** 2026-12-06
- **Decision:** Normalise watch terms with `trim().toLowerCase()`, make add idempotent (`201` on create, `200` when present), return `204` on delete even when the term was absent, and cap each client at 50 terms with `409 WATCHLIST_LIMIT_REACHED`. Return at most 100 new and 100 updated alerts.
- **Reason:** Case and whitespace differences should not create duplicate watches, and a repeated add should not be an error. A delete that finds nothing is already in the desired state. The limit keeps one anonymous id from filling the table, and the alert limit keeps the response bounded without pagination in this phase.
- **Alternatives:** Reject duplicate adds with `409`; return `404` on missing delete; paginate alerts now.

- **Date:** 2026-12-06
- **Decision:** Define a new alert as a matching recall with `first_seen_at > watchlist.last_seen_at` and an updated alert as a matching `recall_changes` row with `changed_at > watchlist.last_seen_at`. Adding a term sets `last_seen_at = now()`, so older recalls are not reported as new. Marking seen updates one term when `drugTerm` is sent and all terms otherwise.
- **Reason:** Both alert types compare two timestamps that already exist, so the queries are small and do not need a per-client alert queue. Setting `last_seen_at` on add prevents a backfill of thousands of old recalls from becoming "new". The same timestamp rule means a change that happened before the user added the term is not shown.
- **Alternatives:** Store alert rows per client; use a boolean per recall; compare against `created_at` instead of a seen time.
- **Verification:** The alerts SQL was written by hand and run against the local 18,201-row database on 2026-12-06. With `last_seen_at` set to 2025-01-01, the hand-written new-alert query returned 60 semaglutide matches. A manual `recall_changes` row for `D-0018-2027` was returned by the hand-written updated-alert query with `status_before` Ongoing and `status_after` ManualCheckStatus. The transaction was rolled back. This is one local check on one dataset, not a general claim.

- **Date:** 2026-12-06
- **Decision:** In the web app, generate an anonymous client id in the browser and store it in `localStorage` under `recall-watch.client-id`. Send it as `X-Client-Id` only on watch list calls. In demo mode, store the watch list in `localStorage` under `recall-watch.watchlist.v1` and return empty alerts.
- **Reason:** The read endpoints stay unchanged and the existing HTTP adapter tests still see only the `Accept` header. Keeping the id out of read calls means search and detail caching are not tied to a browser id. The static demo has no change history, so returning empty alerts is honest instead of inventing changes.
- **Alternatives:** Send the id on every request; store the watch list on a server in demo mode; fake alert data in the demo.

- **Date:** 2026-12-06
- **Decision:** Put the watch list in a `WatchlistPanel` on the search view and reuse the existing `RecallDataSource` seam. The panel lists terms, adds and removes them, shows new and updated alerts with links to the recall detail, and has a mark-seen button.
- **Reason:** The same interface keeps the HTTP and static adapters interchangeable and lets component tests use the fake data source without a network. The panel is separate from the results list, so a watch list error does not replace the search results. Buttons that open a recall include the recall number in their accessible name so alerts are easy to distinguish and test.
- **Alternatives:** Add a separate watch list page and router; call `fetch` inside the panel; put the watch list inside each result card.

- **Date:** 2026-12-06
- **Decision:** Add `helmet`, CORS with an `ALLOWED_ORIGINS` allowlist and an `express.json` body size limit in Phase 9. `ALLOWED_ORIGINS` is a comma separated list and defaults to empty, which allows no cross-origin calls. `JSON_BODY_LIMIT` defaults to `32kb`. A larger body returns `413 PAYLOAD_TOO_LARGE` in the standard error shape.
- **Reason:** The API had no security headers, no explicit CORS policy and no body size limit. An empty allowlist is safer than a wildcard because the Vite dev proxy already makes local calls same-origin, so local development needs no CORS entry. A small default body limit is enough for the watch list payloads and rejects oversized input early. The 413 handler keeps the existing `{ error: { code, message } }` contract.
- **Alternatives:** Allow every origin by default; rely on a proxy for body limits; return the body parser default HTML error.
- **Tests:** `tests/app.test.ts` checks the helmet headers, allowed and denied origins, preflight, and the 413 response.

- **Date:** 2026-12-06
- **Decision:** Generate a request id with `crypto.randomUUID()` in pino-http, send it as `X-Request-Id`, and include it in the request log serializer.
- **Reason:** A request id ties a user report to one log line without logging headers, cookies or the client id. The server generates the id instead of trusting an incoming header, so a client cannot inject log text. The response serializer only keeps the status code and the request serializer only keeps the id, method and path.
- **Alternatives:** Trust an incoming `X-Request-Id`; use a counter; log the full request headers.
- **Tests:** `tests/app.test.ts` checks the header format, uniqueness and presence in the captured log.

- **Date:** 2026-12-06
- **Decision:** Rate limit watch list writes per `X-Client-Id` with `express-rate-limit`. The default is 60 writes per 60000 ms. The window and limit come from `WRITE_RATE_LIMIT_WINDOW_MS` and `WRITE_RATE_LIMIT_MAX`. A limited client gets `429 RATE_LIMITED`. Reads are not limited.
- **Reason:** The write routes are the only routes that change stored state, and the watch list is already keyed by client id, so the same key is the natural rate limit key. The limiter runs after `requireClientId`, so it cannot be bypassed by leaving the header out. The store is in memory, which is honest for one process and is noted in `docs/architecture.md` as a multi-instance gap.
- **Alternatives:** Limit by IP only; limit every route; skip write limits in this phase.
- **Tests:** `tests/app.test.ts` checks the third write, the per-client separation, and that reads still work.

- **Date:** 2026-12-06
- **Decision:** Extract graceful shutdown into `createShutdownHandler` and wire it to `SIGTERM` and `SIGINT` in `server.ts`. The handler closes the HTTP server, calls `closePool`, and exits 0. A second signal is ignored. `SHUTDOWN_TIMEOUT_MS` defaults to 10000 and forces exit 1 if the close does not finish.
- **Reason:** The server had no shutdown path, so a restart could leave connections or the pool open. A small tested function is easier to defend than signal logic with no test. It also keeps `server.ts` short and lets the handler be tested with fake server and pool objects.
- **Alternatives:** Call `process.exit` in the signal handler; rely on the process manager; test by sending real signals.
- **Tests:** `tests/shutdown.test.ts` covers the close sequence, repeated signals and a failed pool close.
- **Limitation:** The manual Windows run did not show the graceful log lines because Windows does not deliver `SIGTERM` the same way as POSIX. The handler itself is covered by unit tests and will run on the Linux CI host.

- **Date:** 2026-12-06
- **Decision:** Redact `DATABASE_URL`, its password and `OPENFDA_API_KEY` in the logger. The error serializer rewrites those values in messages and stacks, and the log formatter rewrites them in string and plain object fields.
- **Reason:** Error messages can include a connection string, and a future log call could include a secret by accident. Keeping the redaction in the logger means callers do not need to remember to sanitise every error. Request logs already leave out headers and cookies.
- **Alternatives:** Redact every `err.message`; rely on callers to sanitise; turn off error logging.
- **Tests:** `tests/logger.test.ts` and the secret case in `tests/app.test.ts` check logs and responses.

- **Date:** 2026-12-06
- **Decision:** Run `npm audit` in both packages and record the result. The `api` audit found 2 vulnerabilities (1 low, 1 critical) in transitive `cross-spawn` and `minimatch`. `npm audit fix` updated 2 packages and a second audit found 0 vulnerabilities. The `web` audit found 0 vulnerabilities.
- **Reason:** The critical advisory was a Windows command injection path in `cross-spawn`, a transitive development dependency. A non-forcing `npm audit fix` was enough, so no major version change was needed. Recording the before and after result keeps the claim tied to a command and a date.
- **Alternatives:** Leave the advisories unreported; force a major upgrade; ignore development dependencies.
- **Measurement commands:** `npm audit --json`, `npm audit fix`, and `npm audit` in `api` on 2026-12-06. `npm audit --json` in `web` on the same date.

- **Date:** 2026-12-06
- **Decision:** Complete the Phase 9 defend-it by writing the request id middleware by hand and checking the hardening behaviour against a real server process on port 3100.
- **Reason:** The manual run showed `health status 200`, a UUID `x-request-id` that also appeared in the request log, `x-content-type-options: nosniff`, `referrer-policy: no-referrer`, `delete 1 status 204`, `delete 2 status 429` with `RATE_LIMITED`, `large body status 413` with `PAYLOAD_TOO_LARGE`, an allowed origin header for `https://app.example`, no allow origin header for `https://evil.example`, and preflight status 204 with the allowed origin. The server was started with `ALLOWED_ORIGINS=https://app.example`, `JSON_BODY_LIMIT=1kb` and `WRITE_RATE_LIMIT_MAX=1`. These are single local results on 2026-12-06, not a general performance or security claim.
- **Alternatives:** Rely only on the automated tests; check headers without a real server.
- **Measurement command:** `npx tsx phase9-check.mts` from `api`, which spawned `node --import tsx src/server.ts` on port 3100, made the requests and closed the process.

- **Date:** 2026-12-06
- **Decision:** Expand `docs/architecture.md` with a Mermaid overview, a table and index inventory, the search path, the change tracking design and the measured openFDA data problems. Keep the Phase 9 security controls and the "Not covered" list in the same file.
- **Reason:** A reviewer can follow one data path from openFDA to the API and UI, then see why each index and derived column exists. The data problems section ties the sparse `openfda` name fields and the empty `recall_number` to the design instead of presenting them as guesses. The architecture doc stays separate from the README so the README can stay short.
- **Alternatives:** Keep the architecture notes only in the README; rely on the SQL migrations alone.

- **Date:** 2026-12-06
- **Decision:** Add a local full stack screenshot at `docs/screenshot-dashboard.png` and record a real Lighthouse run on the deployed demo.
- **Reason:** The screenshot was captured from the local API and Vite dev server on 2026-12-06 after loading the search view, so it shows the real UI, watch list and disclaimer. Lighthouse 13.7.0 was run on https://desmond-ed.github.io/recall-watch/ on the same date and reported performance 75, accessibility 100, best practices 96 and SEO 90. The performance number is limited by the large static snapshot and is recorded as one run, not a general claim.
- **Alternatives:** Add no screenshot; quote a Lighthouse score without a command or date.
- **Measurement command:** `npx lighthouse https://desmond-ed.github.io/recall-watch/ --only-categories=performance,accessibility,best-practices,seo` with `CHROME_PATH` set to the local Chrome.

- **Date:** 2026-12-06
- **Decision:** Summarise the openFDA terms in the README and keep the source URLs in `docs/PORTFOLIO.md`. Record the documented limits as 240 requests per minute and 1,000 per day per IP without a key, or 240 per minute and 120,000 per day per key.
- **Reason:** The terms page says openFDA data is public domain under CC0 1.0 unless marked otherwise, asks for optional attribution and offers the service as-is without warranty. The authentication page lists the limits. The project makes about 19 requests per full sync, but the README does not describe a measured rate limit result. Stating the source and the limits keeps the data use honest.
- **Alternatives:** Claim the data is unrestricted without reading the terms; omit the rate limits.
- **Sources:** https://open.fda.gov/terms/ and https://open.fda.gov/apis/authentication/

- **Date:** 2026-12-06
- **Decision:** Add `.gitattributes` with `* text=auto eol=lf` and binary markers for image and PDF files.
- **Reason:** A fresh clone on Windows with `core.autocrlf=true` checked out CRLF files. Prettier defaults to LF, so `npm run format:check` failed in `web` on the clone even though the Linux CI job passes. Normalising to LF at checkout makes the local Windows command match CI. The main working tree already held LF files, so no source file content changed.
- **Alternatives:** Set `endOfLine: "auto"` in Prettier; ask Windows users to change `core.autocrlf`; accept a local-only format failure.

- **Date:** 2026-12-06
- **Decision:** Run a fresh clone test from the public repository following the README. Clone to a temporary directory, copy `.env.example` to `.env`, change the host port from 5432 to 5435 because 5432 was in use, run `docker compose up -d`, then `npm ci`, `npm run migrate:up`, `npm run sync -- --max=200`, `npm run build` and the API, then the integration tests. Run `npm ci`, `format:check`, `lint`, `typecheck`, `test` and `build` in `web`.
- **Reason:** The fresh database started healthy, migrations applied, the sync fetched 200 records and upserted 199 with 1 skipped, `/health` returned ok and `/recalls` returned 199 records. The API integration tests passed 39 of 39. The web checks passed after the line ending fix. This verified the documented commands on one Windows machine on 2026-12-06, not on every platform.
- **Alternatives:** Trust the existing working copy; skip the line ending problem.

- **Date:** 2026-12-06
- **Decision:** Set the GitHub repository description and topics with `gh repo edit`. Leave pinning the repository on the profile as a manual step.
- **Reason:** `gh repo edit` set the description and the topics drug-recalls, express, openfda, postgresql, react, rest-api, typescript and vite, and `gh repo view` confirmed them. The GitHub GraphQL mutation list has no mutation for pinning a repository. Pinning is a profile UI action, so the PIN is not done and is not claimed.
- **Alternatives:** Guess at an undocumented pin API; claim the repository is pinned.

- **Date:** 2026-12-06
- **Decision:** Replace the `[MEASURE: ...]` placeholders in `docs/PORTFOLIO.md` with the values already recorded in this file, each with its command and date. Keep the note that every number is one run and must be re-measured before reuse.
- **Reason:** The sync, snapshot, search plan, test counts and Lighthouse scores were all measured and recorded in earlier phases. Repeating them in the portfolio notes without the date or command would invite a false claim. The values are now traceable: full sync 2026-12-04, snapshot 2026-12-05, search plan 2026-12-05, tests and Lighthouse 2026-12-06.
- **Alternatives:** Leave placeholders in the portfolio; quote numbers without their dates.

- **Date:** 2026-12-06
- **Decision:** Leave repository pinning as a manual profile step. Do not use an undocumented or community mutation.
- **Reason:** The public GraphQL mutation list has no repository pin mutation. The only pin mutations are for issues, issue comments and environments. The REST API has no pin endpoint and `gh` has no pin command. A web search found the same conclusion and one unverified claim of an `addPinnedItem` mutation, which was not used. The repository description and topics were set and confirmed with `gh repo view`.
- **Alternatives:** Call an undocumented endpoint and risk breaking or misreporting; claim the repository is pinned when it is not.

- **Date:** 2026-12-06
- **Decision:** Bump `actions/checkout` and `actions/setup-node` from `v4` to the current `v7` major in both `ci.yml` and `refresh.yml`. Leave `configure-pages@v6`, `upload-pages-artifact@v5` and `deploy-pages@v5`, which were already current.
- **Reason:** GitHub warns that the `v4` actions target Node 20, which is being retired on runners. The current release tags were checked with `gh api repos/actions/<name>/releases/latest`: checkout `v7.0.1` and setup-node `v7.2.0`. The v7 release notes list fork pull request handling and ESM changes for checkout, and cache input outputs and ESM changes for setup-node. This repository uses plain `pull_request` and `workflow_dispatch` with `cache: npm`, so those changes do not affect it. A CI run after the bump passed both jobs, and a manual `refresh-demo` run passed every step including the Pages deploy. The live `meta.json` returned `generatedAt` 2026-12-06T08:44:39.165Z, `recordCount` 18201 and `latestReportDate` 2026-11-25, and the page returned HTTP 200.
- **Alternatives:** Stay on `v4` and keep the warning; bump only `setup-node`; pin to a full commit SHA.
- **Measurement command:** `gh run watch` on the `ci` run and the manual `refresh-demo` run on 2026-12-06, then `Invoke-RestMethod https://desmond-ed.github.io/recall-watch/snapshot/meta.json`.

- **Date:** 2026-12-06
- **Decision:** Layer IP-based write rate limiting (`WRITE_IP_RATE_LIMIT_*`, default 120 per 60000 ms) before the per-client-id write limiter, add IP-based read rate limiting (`READ_RATE_LIMIT_*`, default 300 per 60000 ms) on `/recalls`, `/drugs`, and `/watchlist` reads while keeping `/health` unthrottled, and configure Express `trust proxy` via `TRUST_PROXY` (default `false`).
- **Reason:** Because `X-Client-Id` is client-supplied and unauthenticated, rotating random values bypassed the per-client-id write limiter and could grow the rate limiter store and `watchlist` table without bound. Unthrottled reads also left the database exposed to repeated search or alert queries. Keeping `/health` exempt ensures probes are never blocked.
- **Alternatives:** Rate limit by `X-Client-Id` only; rate limit `/health` too; hardcode `trust proxy` to `true`.
- **Tests:** `tests/config.test.ts` and `tests/app.test.ts` verify defaults, `TRUST_PROXY` parsing, rotating `X-Client-Id` throttling, and read route throttling.

- **Date:** 2026-12-06
- **Decision:** Wrap `addWatch` in a PostgreSQL transaction guarded by `pg_advisory_xact_lock(hashtext($1))` on `client_id` when running against a `Pool`.
- **Reason:** Separate check-then-insert queries allowed concurrent `POST /watchlist` requests for the same client id to all see fewer than 50 rows and exceed the 50-item cap. A transaction-scoped advisory lock serializes writes per `client_id` without blocking other clients.
- **Alternatives:** Use a database trigger; catch unique or count violations without a lock; keep non-transactional queries.
- **Tests:** `tests/integration/watchlist.test.ts` fires 10 concurrent `POST /watchlist` requests from 49 existing rows and confirms only 1 succeeds (`201`) and 9 return `409 WATCHLIST_LIMIT_REACHED`.

- **Date:** 2026-12-06
- **Decision:** Centralize secret extraction in `api/src/lib/secrets.ts` (including decoded URL passwords sorted longest-first), traverse `error.cause` and null-prototype/URL/circular values safely in `logger.ts`, strip query strings from `pinoHttp` request `path` logs, and disable HTTP redirects (`redirect: 'error'`) plus check exact path matching in `openfda/client.ts`.
- **Reason:** Percent-encoded database passwords could leak in their decoded form, `error.cause` was missed by `Object.entries`, query strings logged user drug search terms, and following unexpected openFDA redirects could send `OPENFDA_API_KEY` to another host or endpoint.
- **Alternatives:** Redact only encoded connection strings; trust `Link` headers anywhere on `api.fda.gov`; log full `req.url`.
- **Tests:** `tests/logger.test.ts`, `tests/app.test.ts`, and `tests/openfda/client.test.ts` cover decoded password and `error.cause` redaction, circular references, stripped query strings in request logs, and redirect/path rejection.

- **Date:** 2026-12-06
- **Decision:** Extract shared calendar-date helpers into `api/src/lib/dates.ts` and `blankToUndefined` into `api/src/lib/zodHelpers.ts`, move `isPool` (checking `connect` and absence of `release`) to `api/src/db/pool.ts`, remove unused `getPool()`, and read `page.results` directly in `api/src/scripts/openfdaAudit.ts`.
- **Reason:** Date parsing and `blankToUndefined` were duplicated across multiple modules, `openfdaAudit.ts` buffered raw HTTP strings unnecessarily, and checking only `connect` misclassified `pg.PoolClient` as `pg.Pool` because `PoolClient` inherits `Client.prototype.connect`.
- **Alternatives:** Keep separate copies per module; use `instanceof pg.Pool` only (which breaks with duck-typed test mocks).
- **Tests:** `tests/recalls/map.test.ts`, `tests/services/sync.test.ts`, and `tests/integration/sync.test.ts` pass against the shared helpers and `isPool` guard.

- **Date:** 2026-12-06
- **Decision:** Guard `runSync` with PostgreSQL's 2-argument advisory lock `pg_try_advisory_lock(1001, 1)` and `pg_advisory_unlock(1001, 1)`, sort chunks and use `ORDER BY recall_number ASC FOR UPDATE` in `fetchExistingRecallStates`, wrap `upsertRecalls` in a transaction when given a `Pool`, skip no-op `ON CONFLICT` updates using `IS DISTINCT FROM` across mutable columns, and wire `SIGINT`/`SIGTERM` via `AbortController` in `api/src/cli/sync.ts`.
- **Reason:** Using the 2-argument `(int4, int4)` advisory lock overload keeps sync locks in a completely separate keyspace from the 1-argument `hashtext(client_id)` lock used by `addWatch`. Locking rows with `FOR UPDATE` prevents duplicate `recall_changes` rows, the `IS DISTINCT FROM` guard stops full syncs from rewriting unchanged rows and falsely bumping `updated_at`, and `AbortController` lets interrupted CLI runs record `status = 'failed'` in `sync_runs`.
- **Alternatives:** Use a 1-argument advisory lock; rewrite every row on every sync; leave CLI interruptions unrecorded.
- **Tests:** `tests/services/sync.test.ts`, `tests/integration/repository.test.ts`, and `tests/integration/sync.test.ts` cover unchanged re-syncs returning 0, mid-page rollback, `AbortSignal` failure recording, and advisory lock contention.

- **Date:** 2026-12-06
- **Decision:** Make non-key fields `.nullish()` in `openFdaRecallSchema`, log rejected records at `warn` level with issue paths, trim text in `toNullableText`, collapse internal whitespace in `drugSearchPattern` and `normalizeDrugTerm`, and add `checkedAt`, `truncated`, and optional `seenThrough` cursor support to `/watchlist/alerts` and `/watchlist/alerts/seen`.
- **Reason:** Strict required strings on secondary address fields risked dropping valid future recalls without visible default logs, whitespace mismatch broke multi-space drug searches, and marking seen with unconditional `now()` could skip alerts synced while the user was viewing the page.
- **Alternatives:** Keep secondary openFDA fields required; ignore truncation past 100 alerts; rely on `now()` for mark-seen.
- **Tests:** `tests/openfda/schema.test.ts`, `tests/recalls/map.test.ts`, `tests/recalls/queries.test.ts`, `tests/services/sync.test.ts`, and `tests/integration/watchlist.test.ts`.

- **Date:** 2026-12-06
- **Decision:** Add migration `0004_optimize-indexes.sql` to create functional B-tree indexes on `lower(classification)` and `lower(status)`, replace `recalls_report_date_idx` with `recalls_report_date_recall_number_idx` on `(report_date DESC NULLS LAST, recall_number ASC)`, and drop redundant `recalls_classification_idx` and `watchlist_client_id_idx`. Run `getDrugSummary` subqueries in parallel and replace `listRecalls` in `/drugs/:name/summary` with `listRecentRecallsForDrug` so no redundant `count(*)` query executes.
- **Reason:** Read filters use `lower(classification)` and `lower(status)`, so the raw `classification` index could not be used and `status` had no index. Matching the exact `ORDER BY` expression removes the sort step on default paging, and `watchlist_client_id_idx` duplicated the `(client_id, drug_term)` unique index. Local `EXPLAIN (ANALYZE, BUFFERS)` on 18,201 rows after `ANALYZE recalls` showed: default page `ORDER BY report_date DESC NULLS LAST, recall_number ASC LIMIT 20` used `Index Scan using recalls_report_date_recall_number_idx` (Execution Time 0.038 ms); `count(*)` for `lower(classification) = 'class i'` used `Index Scan using recalls_lower_classification_idx` (Execution Time 5.278 ms); `lower(status) = 'completed' LIMIT 20` used `Index Scan using recalls_lower_status_idx` (Execution Time 1.748 ms); and `semaglutide` drug summary subqueries ran in 13.352 ms (totals), 0.630 ms (classification), 0.438 ms (status), and 0.743 ms (top 5 recent). These are single local runs and not general performance claims.
- **Alternatives:** Keep raw column indexes; combine drug summary into a single CTE without measuring; keep calling `listRecalls` in `/drugs/:name/summary`.
- **Measurement commands:** `docker compose exec -T db psql -U recall_watch -d recall_watch` with `ANALYZE recalls;` and `EXPLAIN (ANALYZE, BUFFERS)` on 2026-12-06.
- **Tests:** `tests/integration/migrations.test.ts` checks all new and dropped indexes across up, down, and re-apply; `tests/integration/recalls.test.ts` verifies `/drugs/:name/summary`.

- **Date:** 2026-12-06
- **Decision:** Harden `pg.Pool` in `api/src/db/pool.ts` with configurable `DB_POOL_MAX` (default 10), `idleTimeoutMillis` (30000), `connectionTimeoutMillis` (5000), `DB_STATEMENT_TIMEOUT_MS` (default 10000 for the API server only), and `{ err }` logging on pool errors. Destroy the connection with `client.release(true)` in `withSyncLock` if `pg_advisory_unlock` fails. Add `HEALTH_CHECK_TIMEOUT_MS` (default 2000) to `GET /health` and add read-only `GET /sync/status`.
- **Reason:** Bounding pool size, connection timeouts, API statement runtime, and health check wait times keeps hung database sockets from stalling HTTP workers, while leaving CLI bulk scripts without `statementTimeoutMs` avoids aborting long syncs or exports. Passing `unlockFailed` to `client.release` prevents returning a still-locked connection to the pool. `GET /sync/status` exposes `lastSuccessfulSyncAt`, `lastRunStatus`, and `totalRecalls` without exposing `error_message` or internal IDs.
- **Alternatives:** Leave `pg.Pool` defaults unbounded; return `client.release()` unconditionally in `withSyncLock`; expose raw `sync_runs` rows on `/health`.
- **Tests:** `tests/config.test.ts`, `tests/app.test.ts`, and `tests/integration/sync.test.ts`.

- **Date:** 2026-12-06
- **Decision:** Replace `recalls.json` in `api/src/scripts/snapshot.ts` with a slim `recalls-index.json` (`RecallListItem` fields only) plus year-bucketed `details/<YYYY>.json` (`details/unknown.json` for null dates) and `meta.json` (`schemaVersion: 2`, `detailBuckets`), skipping `openfda` and `raw` in the SQL query and writing every file atomically via `.tmp` plus `rename`.
- **Reason:** Omitting `openfda` and `raw` at the SQL layer avoids loading unused JSONB from PostgreSQL, atomic renames prevent truncated files, and splitting list fields from detail fields lets the static demo load 15,297,270 bytes (`recalls-index.json`) instead of 21,217,799 bytes upfront while fetching year-bucketed details (`6,209,187` bytes total across 15 buckets on 2026-12-06) only when a recall detail is opened.
- **Alternatives:** Keep exporting one 21.2 MB `recalls.json`; export per-recall JSON files (18,201 files); omit detail fields from the demo entirely.
- **Measurement command:** `npm run snapshot` from `api` on 2026-12-06 (`recordCount: 18201`, `recallsIndexBytes: 15297270`, `detailsTotalBytes: 6209187`, `detailBucketCount: 15`, `metaBytes: 413`).
- **Tests:** `tests/recalls/snapshot.test.ts`.

- **Date:** 2026-12-06
- **Decision:** Upgrade `web/src/api/staticRecallDataSource.ts` to read the v2 snapshot (`meta.json`, `recalls-index.json`, and lazy `details/<bucket>.json` files), clear rejected promises on failure, wrap `globalThis.localStorage` in `try/catch` via `web/src/api/storage.ts`, keep demo watch list operations independent of snapshot loading, enforce the 50-item cap and 200-char limit, and collapse internal whitespace when matching drug terms.
- **Reason:** Caching a rejected promise permanently broke Retry after a transient fetch failure, unguarded `localStorage` access threw in strict browsers, and loading `meta.json` separately lets the snapshot banner render before fetching the 15.3 MB index while deferring detail buckets until a recall is opened. Matching API normalization and watch list validation keeps demo mode consistent with the HTTP adapter.
- **Alternatives:** Keep loading a single 21.2 MB snapshot upfront; block demo watch list calls on index download; skip validation in local watch list storage.
- **Tests:** `web/tests/staticRecallDataSource.test.ts`.

- **Date:** 2026-12-06
- **Decision:** Harden `web/src/api/httpRecallDataSource.ts` with `CLIENT_ID_PATTERN` validation, `crypto.getRandomValues` fallback ID generation, 15,000 ms request timeouts combined with caller `AbortSignal` support, and `seenThrough` forwarding on `markWatchlistSeen`. Wire `AbortController` across `useRecalls`, `RecallDetailView`, `DrugSummaryView`, `WatchlistPanel`, and `App`.
- **Reason:** A corrupt `localStorage` client id previously caused persistent `400 CLIENT_ID_REQUIRED` errors, hung requests had no timeout, and forwarding `checkedAt` as `seenThrough` prevents marking newer alerts as seen accidentally.
- **Alternatives:** Trust any 8-character stored value; leave requests without timeouts or abort cleanup.
- **Tests:** `web/tests/httpRecallDataSource.test.ts` and `web/tests/App.test.tsx`.

- **Date:** 2026-12-06
- **Decision:** Preserve `SearchForm` filter inputs and `WatchlistPanel` state by keeping the search pane mounted with `hidden` while viewing details or summaries, sync views with URL hash navigation (`#/`, `#/recalls/<number>`, `#/drugs/<name>`) via `web/src/lib/hashRoute.ts`, return to `DrugSummaryView` when opening a recall from a summary, fix `WatchlistPanel` duplicate alert keys by including `drugTerm`, add a "Watch this drug" action on `DrugSummaryView`, and add meta description, SVG favicon, `:focus-visible`, and distinct Class I/II/III badge styles.
- **Reason:** Unmounting the search view wiped active filter inputs and triggered duplicate watch list fetches on every return, hash routing enables browser Back/Forward without adding a router dependency, and including `drugTerm` in alert keys prevents React key collisions when multiple watched terms match the same recall.
- **Alternatives:** Add `react-router-dom`; unmount the search pane and copy state into external storage.
- **Tests:** `web/tests/WatchlistPanel.test.tsx` and `web/tests/App.test.tsx`.

- **Date:** 2026-12-06
- **Decision:** Sync `docs/openapi.yaml` with all Phase A through Phase C API changes and add contract verification tests in `api/tests/contract.test.ts` using `yaml` 2.9.1.
- **Reason:** The spec still referenced Phase 5 and omitted `GET /sync/status`, `400` on `/recalls/{recallNumber}`, `maximum: 100000` on `PageQuery`, `429` responses on read routes, `checkedAt` and `truncated` on `WatchlistAlerts`, and `seenThrough` on `MarkSeenRequest`. Parsing the YAML directly in `contract.test.ts` verifies that live Express responses and status codes stay aligned with `docs/openapi.yaml` without needing a database or external server.
- **Alternatives:** Maintain the OpenAPI file by hand without automated response assertions; generate types from OpenAPI and replace existing Zod schemas.
- **Tests:** `npm run openapi:lint` and `api/tests/contract.test.ts`.

- **Date:** 2026-12-06
- **Decision:** Add `api/src/recalls/verifySnapshot.ts` and `npm run snapshot:verify` to validate the v2 snapshot directory (`meta.json` `schemaVersion === 2`, positive `recordCount`, matching `recalls-index.json` array length, and complete `details/<bucket>.json` entries) before deploying Pages.
- **Reason:** If an upstream sync or export produces an empty or partial snapshot, deploying it would break the live demo. Checking the generated files in `refresh.yml` catches missing buckets or count mismatches before `upload-pages-artifact`.
- **Alternatives:** Check only that `meta.json` exists; verify only file sizes.
- **Tests:** `api/tests/recalls/verifySnapshot.test.ts` and `npm run snapshot:verify` run against the local 18,201-record v2 snapshot on 2026-12-06.

- **Date:** 2026-12-06
- **Decision:** Add `"engines": { "node": ">=22.12.0" }` and `@vitest/coverage-v8` 5.1.2 (`test:coverage`) to both `api/` and `web/`, add `npm run build:demo` to `.github/workflows/ci.yml`, split `.github/workflows/refresh.yml` into `build` (`contents: read`) and `deploy` (`pages: write`, `id-token: write`) jobs, and pin all GitHub Actions in both workflows to full 40-character commit SHAs.
- **Reason:** Checking `build:demo` in CI prevents demo-only regressions from waiting until Monday's refresh run. Splitting `refresh.yml` isolates Pages write and OIDC token permissions to the `deploy` job only (`actions/configure-pages` calls the GitHub Pages API so it stays in `deploy`, while `actions/upload-pages-artifact` runs in `build` with `contents: read`). Commit SHAs were resolved from tag refs via `gh api` on 2026-12-06 (`actions/checkout` v7.0.1 `3d3c42e5aac5ba805825da76410c181273ba90b1`, `actions/setup-node` v7.2.0 `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce`, `actions/configure-pages` v6.0.0 `45bfe0192ca1faeb007ade9deae92b16b8254a0d`, `actions/upload-pages-artifact` v5.0.0 `fc324d3547104276b827a68afc52ff2a11cc49c9`, `actions/deploy-pages` v5.0.1 `368f82528645a54fb793d4d04e342629a3f51346`). `npm audit` reported 0 vulnerabilities in both `api` and `web` on 2026-12-06 after adding the new devDependencies.
- **Alternatives:** Keep mutable major tags (`@v7`, `@v6`, `@v5`); grant `pages: write` to the `build` job; skip `build:demo` in CI.
- **Measurement commands:** `npm run test:coverage` in `api` (66.96% statements across unit tests) and `web` (86.23% statements), and `npm audit --json` in both packages on 2026-12-06.

- **Date:** 2026-12-06
- **Decision:** Remove the stray `Build demo` step from the `api` job in `.github/workflows/ci.yml`, run full Phase F local end-to-end verification (compiled API server smoke check, `vite preview` demo check, local Lighthouse check, test suites, coverage, snapshot export/verification, and `npm audit`), and refresh `README.md`, `PLAN.md`, `docs/architecture.md`, and `docs/PORTFOLIO.md` with measured values and dates.
- **Reason:** `api/package.json` has no `build:demo` script so the stray step would fail CI on push. Re-running every suite and smoke checking both `node dist/server.js` (`/health` and `/sync/status` returned HTTP 200 with `totalRecalls: 18201`) and `vite preview` (`/`, `/snapshot/meta.json`, `/snapshot/recalls-index.json`, and `/snapshot/details/2026.json` returned HTTP 200) keeps all documentation honest and tied to observed 2026-12-06 commands.
- **Alternatives:** Leave the stray step until CI fails remotely; skip re-measuring after Phases A through E.
- **Measurement commands:** Compiled `node api/dist/server.js` smoke check on port 3105, `npx vite preview --host 127.0.0.1 --port 4173 --strictPort`, and `npx lighthouse http://127.0.0.1:4173/ --only-categories=performance,accessibility,best-practices,seo --output=json` (Lighthouse 13.7.0 local preview scores: performance 98, accessibility 100, best practices 100, SEO 91) on 2026-12-06.

- **Date:** 2026-12-06
- **Decision:** Push Phases A through F to `origin/main`, confirm remote GitHub Actions `ci` and `refresh-demo` runs, verify the live v2 GitHub Pages endpoints, and record the live remote Lighthouse 13.7.0 scores in `README.md` and `docs/PORTFOLIO.md`.
- **Reason:** Remote CI run `47650494818` passed (`web` 28s, `api` 48s) and manual `refresh-demo` run `47650600564` passed (`build` 1m6s, `deploy` 9s). Live checks on `https://desmond-ed.github.io/recall-watch/` returned HTTP 200 for `/`, `/snapshot/meta.json` (`schemaVersion: 2`, `generatedAt: 2026-12-06T12:41:27.965Z`, `recordCount: 18201`, 15 year buckets), `/snapshot/recalls-index.json` (`15,297,270` bytes), and `/snapshot/details/2026.json` (`274,099` bytes). Live Lighthouse 13.7.0 scored performance 98, accessibility 100, best practices 100, and SEO 100 (up from 75, 100, 96, 90 on the v1 single-file demo).
- **Alternatives:** Leave the README referencing the older v1 scores and pre-push state.
- **Measurement commands:** `gh run watch 47650494818`, `gh run watch 47650600564`, `Invoke-WebRequest` / `Invoke-RestMethod` against `https://desmond-ed.github.io/recall-watch/`, and `npx lighthouse https://desmond-ed.github.io/recall-watch/ --only-categories=performance,accessibility,best-practices,seo --chrome-flags="--headless=new --no-sandbox" --output=json --quiet` on 2026-12-06.
