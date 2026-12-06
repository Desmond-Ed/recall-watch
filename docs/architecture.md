# Architecture

This document is a work in progress. Phase 9 records the security controls and
the gaps. Phase 10 will add the full architecture diagram and data notes.

## Current shape

- `api/` is an Express and TypeScript service with plain SQL through `pg`.
- The sync command reads the openFDA drug enforcement endpoint and upserts
  recalls by `recall_number`.
- PostgreSQL stores recalls, sync runs, change rows and the watch list.
- `web/` is a React and Vite dashboard. It uses the HTTP adapter, or the static
  snapshot adapter in demo mode.
- `docs/openapi.yaml` is the API contract.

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
