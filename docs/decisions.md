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
