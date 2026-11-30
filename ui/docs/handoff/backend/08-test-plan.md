# 08. Test plan

Principle: **existing tests are the compatibility oracle and are never edited.** New behaviour gets new tests; old
behaviour is additionally pinned by golden snapshots captured from the *current* build *before* the change.

## 1. Golden snapshots (capture first, from the unchanged build)

For each endpoint below, call it with a seeded cookie session and record `status`, response headers (minus date/ids that
vary) and the JSON body with volatile fields masked. Store under `services/web/src/__golden__/`. After the change the
snapshots must match exactly.

`GET /api/auth/session`, `GET /api/stats/dashboard`, `GET /api/recordings`, `GET /api/recordings/:id`,
`GET /api/recordings/:id/participants`, `GET /api/recordings/:id/talk-time`, `GET /api/recordings/:id/visuals`,
`GET /api/saved-items`, `GET /api/meetings/scheduled`, `GET /api/meetings/context`, `GET /api/team/presence`,
`GET /api/notifications`, `GET /api/projects`, `GET /api/apikeys`, `GET /api/agents`, `GET /api/generated-documents`,
`GET /api/export/:id?format=markdown`, `GET /api/auth/sessions`, `GET /api/recordings/upload`, `GET /api/v1/meetings`,
`GET /api/v1/meetings/:id`; plus the unauthenticated 401 body of each of `/api/recordings`, `/api/v1/meetings`.

## 2. Compatibility tests (BC → test)

| BC | Test |
|---|---|
| BC-1 | `prisma migrate diff --from-url <prod-like DB> --to-schema-datamodel` output contains only `CREATE`/`ADD COLUMN`/`CREATE INDEX`; script rejects `DROP`, `ALTER COLUMN`, `SET NOT NULL`, `RENAME`. Apply `migration.sql` twice (idempotent). |
| BC-1 | **Old code, new schema**: check out the previous release, run its full suite against a database migrated with the new SQL. |
| BC-2 | Cookie request + `Authorization: Bearer sdt_<valid for another user>` → identity is the cookie's user, response equals the cookie-only response. |
| BC-3 | No cookie + each of: `Bearer garbage`, `Bearer sk_<valid key>`, `Bearer sdt_<expired>`, `Bearer sdt_<tampered>`, `Basic …`, empty header → each route's existing 401 body, byte-equal to the golden 401. |
| BC-4 | `sdt_` token on `/api/v1/meetings` → 401 identical to an invalid key; `sk_` key on a cookie route → 401 as today. |
| BC-5 | `isSessionExpired` table test for rows without `kind` equals the existing tests; device idle rule tested separately. |
| BC-6 | Clerk `session.ended` webhook removes web sessions for that Clerk session and **not** device sessions; `DELETE /api/auth/sessions` removes both; user deletion cascades both. |
| BC-7 | golden `/api/auth/session` with cookie and with bearer: identical shape. |
| BC-8 | Same-origin request headers equal the baseline set; `Origin` in allow-list gets exactly the documented CORS headers; unlisted `Origin` gets none; `OPTIONS` from unlisted origin behaves as today; `Allow-Credentials` never present. |
| BC-9 | Snapshot the exported `rateLimitRules`; assert the first N existing rules are unchanged and in order; for every existing route prefix `matchRateLimitRule` returns the same bucket as before; new paths match new rules. |
| BC-10a | `summarizeConsent` matrix (see `03-consent.md`): existing rows equal pre-change outputs. |
| BC-10b | `/api/v1/meetings*` for a native recording reports `source: "upload"` and `captureSource`; for every existing source `captureSource` is null and `source` unchanged. |
| BC-11 | one test per row of the `source`-consumer table in `02`. |
| BC-12 | `/api/recordings/upload` existing tests green and unedited. |
| BC-13 | existing pipeline tests green; native row without `storageKey` ⇒ untrusted media. |
| BC-14 | full suite with `DEVICE_AUTH_ENABLED` and `NATIVE_RECORDINGS_ENABLED` unset equals baseline; every new route answers `503 E5011`; `getSession()` ignores bearer. |
| BC-15 | CI: `git diff --stat -- '**/*.test.ts'` shows no modified existing test file (additions only). |

## 3. Tenancy tests (two tenants, per `TENANCY.md`)

For every new route: tenant B authenticated with a valid credential requests tenant A's recording/speaker/participant
ids and receives **404** (never 403, never A's data), and cannot write. Plus: a device token for A is rejected as B's
(`sub` mismatch), and a device session of A cannot be used after A's session row is deleted (immediate revocation).

## 4. Migration test

Spin Postgres at the previous schema (from `_prisma_migrations`), run `prisma migrate deploy`, then a smoke suite; roll
back by dropping only the new objects (documented in `migration.sql` footer) and confirm the previous app still boots.

## 5. Contract tests against the OpenAPI

`openapi-native.yaml` is the single description of the new endpoints. The apps repo runs its mock server through it
(every mock response validated against the schema), and the backend should do the same against the real handlers in
integration tests: parse the YAML, dereference, validate each handler response with Ajv (JSON Schema 2020-12). A
change to a handler or the spec fails the build until both agree.

## 6. Load / abuse (before enabling in production)

Token endpoint: 1,000 invalid grants/min from one IP is rate-limited with 429 and no DB growth; 10,000 expired
`device_auth_codes` rows are cleaned by the sweep; refresh under contention (200 parallel refreshes of one token ⇒ one
success, the rest `invalid_grant` or the same rotation result, zero 500s).

## 7. Stale-recordings sweep must skip native uploads (`02` §9, owner decision 2026-10-20)

Integration test against `services/api` (real Postgres, `POST /internal/cleanup/stale-recordings` with `STALE_PROCESSING_MINUTES`
set low or `updatedAt` back-dated). Every row is `status: 'processing'` with `updatedAt` older than the threshold:

| Row | Expected |
|---|---|
| `source: 'mobile'`, `metadata.native.state: 'created'` | untouched |
| `source: 'mobile'`, `state: 'uploading'` | untouched |
| `source: 'desktop'`, `state: 'completing'` | untouched |
| `source: 'desktop'`, `state: 'completed'` | marked `failed` (ordinary stale analysis) |
| `source: 'mobile'`, `state: 'aborted'` | marked `failed` |
| `source: 'mobile'`, `metadata` SQL NULL or without `native` | marked `failed` (backend writes these JSON-path NULL cases, so three-valued logic cannot silently exempt rows) |
| `source: 'bot'`; `source: 'upload'` | marked `failed`, exactly as before |

Also: a native row has no `storageKey` until upload completion (pinned by a test), the existing `services/api` sweep tests pass
unedited (BC-15), the `joining` and `recording` branches are unchanged, and the abandon job still fails a `created`/`uploading` row
after 3 days idle (`updatedAt`).
