# Backend specification: native apps (iOS, Android, macOS, Windows)

## Changelog 2026-10-21 (decisions of 2026-10-20)

Each change was checked against the backend code in the 2026-10-20 review (references per that review).

- `02` §2/§3: `clientRecordingId` is the real column (`client_recording_id`, unique `(user_id, client_recording_id)`), not `metadata`; the "partial index" wording is gone. Same fix in `../backend-changes.md`. Why: `migration.sql` already creates the column.
- `02` §2: state names made exactly `created`, `uploading`, `completing`, `completed`, `aborted` (matches `openapi-native.yaml`); wrong `rerun.ts` reference replaced by `services/api/.../cleanup.ts`.
- `02` §9 + `08` §7: REQUIREMENT that the stale-recordings sweep skips `mobile`/`desktop` rows in `created`/`uploading`/`completing` (backend does it in M2); abandon timer measured from `updatedAt`; invariant that `storageKey` is set only at upload completion. Why: the sweep would fail slow uploads after 360 min.
- `02` §8: infra lines marked "already in place, per the backend team, 2026-10-20"; RULE that the multipart-abort lifecycle period stays at or above the abandon window (backend will raise 3 to 7 days separately); bucket CORS recorded as not required by any client today.
- `02` §4: `S3_RECORDING_KEY_PREFIX || 'meeting-bot'` (was `??`), matching the bot's default.
- `02` §9b: client-side upload behaviour (slow-connection pause, Android screen-off stall) added.
- `04` §6 rewritten: entity graph needs no hook; stale names in semantic search worded as a possible limitation; Cognee/Mem0 retired; Onyx gated by `ONYX_ENABLED`; `/push` is a Slack/Notion recap, not a re-index.
- `01` §7 rewritten and `01` §12 added: accepted redirect forms, exact matching, `/.well-known` values, canonical host `https://notetaker.spreix.com`; App Links/Universal Links not implemented in the apps. Apple Team ID and release SHA-256 are PENDING.
- README: "Configuration" and "Verifying the migration" sections added; "Files touched" updated. `migration.sql` header says where `scripts/backend-verify` lives; baseline is 44 migrations.
- Unchanged: `openapi-native.yaml`, the 15 BC rules, the "Not read" list.

Target: `spreix-notetaker/services/web` (Next.js route handlers + Prisma), the only service the apps talk to.
Written against the main repo as read on 2026-10-20. **Nothing here has been run against a live backend**; every
statement about existing behaviour cites the file it came from, and §"Not read" lists what was not examined.

> This replaces the single-file sketch in `../backend-changes.md` (kept as the short overview). Where they differ, **this
> directory wins**.

## Contents

| File | Covers |
|---|---|
| [`01-device-auth.md`](01-device-auth.md) | Sign-in for native clients: OAuth code + PKCE, access/refresh tokens, bearer-aware `getSession()`, CORS, revocation |
| [`02-native-recordings-and-upload.md`](02-native-recordings-and-upload.md) | Creating a `mobile`/`desktop` recording; resumable S3 multipart upload; finishing into the existing analysis pipeline |
| [`03-consent.md`](03-consent.md) | Recording consent evidence for native recordings, and the `summarizeConsent` fix |
| [`04-speakers.md`](04-speakers.md) | List detected speakers; map a speaker to a participant (existing or new) |
| [`05-notes.md`](05-notes.md) | User-typed markdown notes on S3, ETag sync, export, erasure |
| [`06-document-generation.md`](06-document-generation.md) | The two REST endpoints that replace `'use server'` actions |
| [`07-later.md`](07-later.md) | Live transcription and on-device AI (design only) |
| [`08-test-plan.md`](08-test-plan.md) | Backward-compatibility tests, tenancy tests, migration tests, contract tests |
| [`openapi-native.yaml`](openapi-native.yaml) | OpenAPI 3.1 for every NEW endpoint. The apps' mock server is tested against it |
| [`migration.sql`](migration.sql) | The one additive migration |

## Delivery order

Each milestone is independently deployable and, with its feature flag off, changes nothing for existing users.

| Milestone | Contents | Unblocks |
|---|---|---|
| **M0** | Migration + feature flags + new error codes + rate-limit rules (no behaviour change) | everything |
| **M1** | `01` device auth + CORS | Every existing screen in the apps against production (home, library, recording detail, tasks, …) |
| **M2** | `02` + `03` | Phone recording end to end (Phase 2) |
| **M3** | `04` + `05` | Speaker mapping, typed notes |
| **M4** | `06` | Generate-document and agent suggestion on the recording screen |
| **M5** | `07` | Live transcription, on-device AI (Phase 5) |

## Facts about the existing system these specs rely on

| Fact | Evidence |
|---|---|
| The user-facing app API is `services/web`'s Next route handlers. `services/api` is an internal Fastify service (webhooks, internal jobs) and not called by the UI. | `services/api/src/routes/*`; `docker-compose.yml` |
| One Prisma schema, `services/web/prisma/schema.prisma`; `services/api`'s Docker build copies it. | `services/api/Dockerfile` lines 10, 18 |
| Production applies schema with `prisma migrate deploy` (committed SQL, recorded in `_prisma_migrations`); it replaced `db push --accept-data-loss`. | `docker-compose.yml` `migrate` service comment |
| Migrations live in `services/web/prisma/migrations/<UTC timestamp>_<name>/migration.sql`, written `IF NOT EXISTS`-style. | `20261017200001_analyses_recording_created_idx` |
| Success envelope `{ data, meta? }`; error envelope `{ error: { code, message, field?, details?, resource?, context? } }`. | `lib/errors/responses.ts`, `lib/errors/types.ts` |
| Some legacy routes return bare objects or `{ error: "string" }`; the 402 quota body is flat `{ error, code: "QUOTA_EXCEEDED", quota: {...} }`. | `lib/billing.ts` `quotaErrorPayload`; `api/stats/dashboard` |
| Not-owned resources answer **404, never 403**. Every new route must pass the tenancy checklist (see below). | `docs/architecture/TENANCY.md` |
| Cookie session `meeting_bot_session` holds a UUID; the DB stores `sha256(token)` in `sessions.session_token`; absolute expiry 30 d, idle 14 d. | `lib/session.ts` |
| `/api/*` is not gated by middleware (routes authenticate themselves); `/api/auth(.*)` is Clerk-public. | `src/middleware.ts` |
| Rate limits are a first-match prefix table in `lib/rate-limit-config.ts`, keyed `user:<id>` for a live cookie session else `ip:<addr>`. | `lib/rate-limit-config.ts`, `lib/rate-limit-identity.ts` |
| Deleting a `Session` row revokes it; "sign out everywhere", the Clerk webhooks and user deletion all work by deleting rows. | `lib/session.ts`, `TENANCY.md` §Sessions |

## Conventions for every NEW endpoint

1. **Auth first.** `const userId = await getSessionUserId(); if (!userId) throw ApiError.unauthorized();`. After M1 this transparently accepts a device access token; handlers must not care which credential was used.
2. **Tenancy checklist** (from `TENANCY.md`): resolve every client id *through the owner in the same query* (`findFirst({ where: { id, userId } })`), pass foreign keys through `assertOwnsRefs`, answer 404 for not-owned, never widen reads by organization, and ship a two-tenant test.
3. **Envelopes.** Success: `success(data, status)` → `{ "data": … }`. Errors: `throw new ApiError(code, …)` + `errorResponse(ApiError.from(error))` → `{ "error": { "code", "message", … } }`. **Exception:** `POST /api/auth/device/token` follows RFC 6749 §5.2 (`{ "error": "invalid_grant", "error_description": … }`) because OAuth client libraries and the spec expect it.
4. **Ids** are UUID strings validated with `validateUUID`. **Timestamps** are ISO-8601 UTC strings. **Sizes** are bytes as JSON numbers (the 500 MB cap fits a double exactly).
5. **Validation** with `zod` schemas (already a dependency) mapped through `fromZodError`; unknown JSON keys are rejected for write bodies.
6. **Audit** every state change with `recordAuditSafely` (or `buildAuditRow` in the same transaction for destructive ones), action names `<resource>.<verb>`.
7. **Rate limits** are added as new rules *before* `write-ops` in `rateLimitRules` (see each file); the table's first-match semantics keep every existing route in its current bucket.
8. **No secrets or tokens in logs.** Log ids and outcomes only (`logger` from `@/lib/logger`).
9. **Feature flags.** `DEVICE_AUTH_ENABLED` (default `false`) gates §01; `NATIVE_RECORDINGS_ENABLED` (default `false`) gates §02/§03; with a flag off the new routes answer `503` `E5011` and no existing code path changes.

## New error codes

Added to `lib/errors/codes.ts` (all numbers confirmed unused: the file's ranges stop at E2011, E3110 and E5010 in these families).

| Code | Status | Message | Used by |
|---|---|---|---|
| `E2013` | 400 | Invalid redirect URI | device authorize |
| `E2014` | 400 | Invalid authorization request | device authorize |
| `E2015` | 426 | App update required | optional min-version gate |
| `E3111` | 409 | Upload not initialised | upload |
| `E3112` | 400 | Upload part invalid | upload |
| `E3113` | 409 | Consent required before upload | upload init |
| `E3114` | 409 | Upload incomplete | upload complete |
| `E3120` | 404 | Speaker not found | speakers |
| `E3121` | 404 | Participant not found | speakers |
| `E3122` | 409 | Participant already mapped to another speaker | speakers |
| `E3123` | 409 | No completed analysis for this recording | speakers |
| `E3130` | 412 | Notes changed since you loaded them | notes |
| `E3131` | 413 | Notes too large | notes |
| `E3132` | 428 | Precondition required | notes (`If-Match`/`If-None-Match` missing) |
| `E5011` | 503 | Feature not enabled | all flagged routes |

## Backward-compatibility contract (BC)

The requirement: **every existing endpoint behaves exactly as today for every existing client**, end to end. Each rule
below is testable, and `08-test-plan.md` maps each to a test that must exist before the milestone ships.

| # | Rule | How it is guaranteed |
|---|---|---|
| **BC-1** | The migration is **additive only**: new tables, new *nullable or defaulted* columns, new indexes. No drop, rename, type change, constraint tightening or backfill of existing rows. | `migration.sql` reviewed line by line; `prisma migrate diff` against production schema shows only additions; deploy order is migrate → app, and the *old* app code must run unchanged against the *new* schema (rolling deploy). |
| **BC-2** | **Cookie requests take the exact existing code path.** If a `meeting_bot_session` cookie is present, `getSession()` behaves as today and any `Authorization` header is ignored. | The bearer branch executes only when the cookie is absent. Golden test: a cookie request with a junk `Authorization` header returns the same status and body as without. |
| **BC-3** | A request with **no cookie and any `Authorization` header that is not a valid device access token** (garbage, expired, `sk_…`, another scheme) gets the **same 401 as today**, produced by the route's own unauthenticated branch. | `getSession()` returns `null` exactly as today; no new error body. Test per case. |
| **BC-4** | `sk_` API-key auth (`/api/v1/*`, MCP) is untouched. Device tokens (`sdt_…`) are not accepted there and fail with that API's existing 401. | Distinct prefix; `extractBearer` / `authenticateApiKey` unchanged; test. |
| **BC-5** | Web session lifetimes stay 30 d / 14 d idle. Device sessions (`kind = 'device'`) use their own constants; `isSessionExpired` keeps its current signature and result for rows without `kind`. | `kind` defaults to `'web'`; unit tests on both kinds. |
| **BC-6** | Existing revocation paths keep working and also cover device sessions, because revocation is "delete the row". Web sign-out does **not** end device sessions (they carry no `clerk_session_id`). | Test: Clerk `session.ended` webhook leaves a device session intact; `DELETE /api/auth/sessions` removes it. |
| **BC-7** | `/api/auth/session` response shape is unchanged (also for a bearer caller). | Contract test. |
| **BC-8** | **CORS**: headers are added only when the request carries an `Origin` in `NATIVE_APP_ORIGINS` (exact match, never `*`). Responses to same-origin or origin-less requests are byte-identical to today (no new headers, no new `Vary`). No `Access-Control-Allow-Credentials`. | Test: same-origin request header set before/after; allow-listed and non-listed origin cases. |
| **BC-9** | Existing rate-limit rules, their order, limits and buckets are unchanged. New rules are inserted before `write-ops` and match only new paths. `rateLimitIdentity` for cookie callers is unchanged. | Table snapshot test; matcher test over every existing route prefix. |
| **BC-10** | No existing endpoint's request schema, response shape, status code or error code changes. Two deliberate, tested internal changes only: **(a)** `summarizeConsent` gains a branch for the *new* sources; outputs for `bot`, `upload`, `url_import` and `not_admitted` are identical, pinned by golden tests. **(b)** the public `/api/v1` serializers report native sources as `upload` plus an *additive* `captureSource` field (see `02`). | Golden tests before/after. |
| **BC-11** | `Recording.source` gains values `mobile` and `desktop`. Every consumer that branches on `source` is audited (table in `02`). | Per-consumer test. |
| **BC-12** | The existing upload route (`/api/recordings/upload`, multipart/JSON, `GET` config) is not modified. | Existing tests unchanged and green. |
| **BC-13** | `triggerAnalysisPipeline`'s signature and idempotency are unchanged. The untrusted-media rule is extended **additively** for the new sources (see `02`). | Existing pipeline tests unchanged and green; new test for the extension. |
| **BC-14** | **Flags default off.** With `DEVICE_AUTH_ENABLED` and `NATIVE_RECORDINGS_ENABLED` unset, the deployed build is behaviourally identical to the previous one. | Test suite run with flags unset equals the baseline; new routes answer `503 E5011`. |
| **BC-15** | The full existing test suite passes **without edits to any existing test**. | CI. Plus the golden snapshots in `08-test-plan.md` for the ~20 endpoints the v2 UI calls. |

## Files touched (map)

Existing files modified (each change is additive and flag-guarded):
`prisma/schema.prisma` (`Session` device fields, `DeviceAuthCode`, `Recording.clientRecordingId` with `@@unique([userId, clientRecordingId])`, `RecordingConsentNotice.locale`/`noticeVersion`), `src/lib/session.ts` (bearer branch), `src/lib/rate-limit-identity.ts` (bearer branch),
`src/lib/rate-limit-config.ts` (new rules + optional `pathPattern`), `src/middleware.ts` (CORS wrapper),
`src/lib/errors/codes.ts` (new codes), `src/lib/consent.ts` (new-source branch), `src/lib/analysis-pipeline.ts`
(untrusted-media rule), `src/lib/api-v1/serializers.ts` (native `source` mapping), `src/lib/transcript-export.ts`
(`buildMarkdownMinutes` notes section, only when notes exist), the retention purge (delete the notes object),
`src/app/api/account/export/route.ts` (include notes), `src/app/api/auth/sessions/route.ts` (additive fields),
`package.json` (`@aws-sdk/s3-request-presigner` from devDependencies to dependencies).

In `services/api` (not `services/web`): `src/routes/internal/cleanup.ts`, whose `processing` branch of the stale-recordings sweep
skips native uploads (`02` §9).

New files: see each spec. New web UI: `src/app/device/authorize/page.tsx` (§01).

## Configuration

Every new variable or secret the spec introduces (checked across all spec files). "Set by" is who puts it in the web service's
environment; the apps repo sets none of them.

| Variable | Default | Secret | Set by | Read in |
|---|---|---|---|---|
| `DEVICE_AUTH_ENABLED` | `false` | no | backend/ops | the `01` routes, the bearer branch of `getSession()` and `rate-limit-identity` |
| `NATIVE_RECORDINGS_ENABLED` | `false` | no | backend/ops | the `02`, `03` and `05` routes |
| `DEVICE_TOKEN_SECRET` | none; required when `DEVICE_AUTH_ENABLED=true` (refuse to start without it) | **yes**, at least 32 random bytes | backend/ops, generated once, never committed | access-token HMAC and approval-page CSRF nonce (`01` §3, §5) |
| `DEVICE_ACCESS_TTL_SECONDS` | `900` (min 60, max 3600) | no | backend/ops (optional) | access-token issue (`01` §3) |
| `DEVICE_SESSION_IDLE_DAYS` | `90` | no | backend/ops (optional) | refresh rotation and `isDeviceSessionExpired` (`01` §3, §6) |
| `NATIVE_APP_ORIGINS` | none (empty ⇒ CORS feature off) | no | backend/ops | CORS wrapper in `src/middleware.ts` (`01` §8). Value: `capacitor://localhost,https://localhost,capacitor-electron://localhost` |
| `DEVICE_AUTH_REDIRECT_URIS` | none (empty ⇒ no https redirect; custom scheme and loopback are built in) | no | backend/ops | redirect allow-list (`01` §7). Value once hosted: `https://notetaker.spreix.com/app/auth` |
| `S3_RECORDING_KEY_PREFIX` | `meeting-bot` | no | backend/ops (optional) | key builder (`02` §4) |

`S3_RECORDING_KEY_PREFIX` is not set in the web env files today. The bot falls back to `'meeting-bot'`
(`services/meeting-bot/config.ts:57`, `process.env.S3_RECORDING_KEY_PREFIX || 'meeting-bot'`, per the 2026-10-20 review), the dispatcher
does not forward it, and `deploy-env-contract.test.ts:360-363` pins that. The spec's key builder uses the same `||` expression, so the
two services agree whether or not the variable is set. If production ever sets it for the bot, set it for web too.
Existing variables the spec relies on, unchanged: `STORAGE_BUCKET_RECORDINGS`, `MEETING_BOT_URL`, `STALE_PROCESSING_MINUTES`
(default 360, `services/api`; see `02` §9).

**Bucket CORS for `capacitor-electron://localhost`** (the backend asked for it) is **not required by any client today**:

| Uploader | Where the part `PUT` runs | CORS needed? |
|---|---|---|
| Android | native `HttpURLConnection` (`plugins/spreix-recorder/android/.../PartUploader.java:27`, called from `SpreixRecorderPlugin.java:208-235`) | No |
| Electron (macOS, Windows) | Electron **main process**, Node `fetch` (`plugins/spreix-recorder/electron/dist/plugin.mjs:307-322`); the renderer only passes `{url, filePath, offset, length}` (`src/native/upload/engine.ts:251`) | No |
| iOS | no uploader yet (`plugins/spreix-recorder` has no `ios/` directory) | Not applicable yet |
| Web / dev fallback | `plugins/spreix-recorder/src/web.ts:17` `uploadPart` throws "unavailable"; no browser `PUT` path | No |

It becomes necessary only if a renderer is ever made to `PUT` directly. The backend asked for it anyway; it is harmless. Infrastructure
(versioning, noncurrent expiry, abandoned-multipart cleanup, web-role S3 actions) is already in place per the backend team, 2026-10-20,
not verified here.

## Verifying the migration

`scripts/backend-verify/` (`lib.sh`, `01-baseline-db.sh`, `02-apply-and-check.sh`, `diff-vs-schema.sh`) lives in **this (apps) repo**,
not the backend repo. It never touches a real database: it needs a scratch Postgres on `127.0.0.1` (default port 55432,
`pgvector/pgvector:pg16`), builds `DATABASE_URL` itself (`postgresql://postgres@127.0.0.1:<port>/spreix_scratch`) and aborts if that is
not the URL, if run from inside the backend's `services/web` (its `.env` points at a real remote database), or from a directory
containing a `.env`. It copies the backend's `prisma/` directory, applies every migration that has a `migration.sql`, applies
`migration.sql` as one more migration, and checks: no destructive statements, no new schema drift against the proposed `schema.prisma`
(needs `$SPREIX_SCRATCH/schema.proposed.prisma`), a double re-run is a no-op, and existing session rows survive as `kind='web'`.
Run: `SPREIX_SCRATCH=<dir outside both repos> [SPREIX_MAIN_WEB=<web dir>] [SPREIX_PG_PORT=<port>] bash scripts/backend-verify/01-baseline-db.sh && bash scripts/backend-verify/02-apply-and-check.sh`.

Baseline, counted 2026-10-20 (directories with a `migration.sql`): the older main checkout has 43; the deploy checkout has **44**, adding
`20261020000001_embeddings_1024`. So "all 43 existing migrations" is no longer the right baseline. That migration (heavy table rewrite
and lock) is already applied on production, so there is no ordering issue with `native_clients`. Re-run on 2026-10-20 in a throwaway
container on 127.0.0.1 against the 44 baseline: baseline applied, `migration.sql` applied (45 recorded), drift after equals drift
before (18 pre-existing lines), two idempotent re-runs clean, existing session kept `kind='web'`. Re-run the apply-check whenever new
migrations land.

## Not read (verify before building)

The bot service's `/media/signed-url` implementation details; `POST /api/recordings`'s body; `lib/email/recap-policy`
(email privacy of mapped participants, see `04`); `services/worker` retention code (`purgeRecordingArtifacts` is named in
the schema comments but its file was not opened); `services/insightstream` (how it reports speakers); Cloudflare/Caddy
configuration in front of the app (CORS may also be set there); production values of `S3_RECORDING_KEY_PREFIX`.
