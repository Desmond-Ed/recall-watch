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


