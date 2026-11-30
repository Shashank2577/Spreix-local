# Backend changes needed for the Spreix 2.0 native apps

> **Superseded.** This file was the first sketch. The authoritative, in-depth specification (every new endpoint with request/response
> schemas, errors, edge cases, the backward-compatibility contract, the migration and the OpenAPI document) is in
> [`backend/`](backend/README.md). Where the two disagree, `backend/` wins. Kept for the short summary table and the findings in §0.


Audience: whoever owns `spreix-notetaker/services/web`. Written against the main repo as read on 2026-10-20 (read-only; nothing was run against a live backend and nothing in the main repo was modified).

## How to read this

- **EXISTS** – in the main repo today, with the file that proves it.
- **CHANGE** – exists but must behave differently for native clients.
- **NEW** – does not exist. The apps are built against `mock-server/server.mjs` for these; going live should mean only changing `VITE_API_BASE_URL` and the token provider.
- "Not verified" marks anything I inferred rather than read.

### Summary

| # | Endpoint / change | Status | Phase |
|---|---|---|---|
| 1 | Bearer device-token resolution in `getSession()` | CHANGE | 2 |
| 2 | `POST /api/auth/device/start`, `/complete`, `/token`; `DELETE /api/auth/device/:id` | NEW | 2 |
| 3 | CORS for native origins | NEW | 2 |
| 4 | `POST /api/recordings/native` (create, `source=mobile\|desktop`) | NEW | 2 |
| 5 | `POST …/upload/init`, `…/upload/parts`, `GET …/upload/status`, `POST …/upload/complete`, `POST …/upload/abort` | NEW | 2 |
| 6 | `POST /api/recordings/:id/consent` + `summarizeConsent` fix | NEW + CHANGE | 2 |
| 7 | `GET /api/recordings/:id/speakers`, `PUT …/speakers/:speakerId/mapping` | NEW | 3 |
| 8 | Markdown note: export + project attach | EXISTS (+ open question) | 3 |
| 9 | `POST /api/recordings/:id/generate-document` (sync) and `GET /api/recordings/:id/suggested-agent` to replace two `'use server'` actions | NEW | 3 (recording page) |
| 10 | `POST /api/recordings/:id/ingest` (client-supplied transcript/notes) | NEW | 5 |
| 11 | Live-transcription token | NEW | 5 |
| 12 | Bearer-capable SSE | CHANGE | 5 |

## 0. Findings that change the plan (read these first)

1. **Every endpoint the v2 UI calls is cookie-session only.** `getSessionUserId()` (`src/lib/session.ts:264`) → `getSession()` → the `meeting_bot_session` cookie. There is no bearer path. The only bearer auth is `requireApiAuth()` (`src/lib/api-v1/auth.ts`) for `/api/v1/*` with `sk_…` org API keys. Those keys are org-integration credentials (created by `POST /api/apikeys`, which itself needs a cookie session), they are not per-device, and `/api/v1` does not expose the endpoints the UI uses. Do not hand `sk_` keys to phones.
2. **`summarizeConsent` would report native recordings as "not applicable".** `src/lib/consent.ts:76-99`: any `source !== 'bot'` returns `not_applicable` ("no bot in the room… nobody to notify"). That is correct for an uploaded file and **wrong** for a phone recording of people in a room. Left alone, every `mobile`/`desktop` recording would show a consent state that says nothing was required. This is the "reports success, did nothing" class; fix it in the same change that introduces the sources (§6).
3. **There is no presigned or multipart upload anywhere in web.** `grep` for `getSignedUrl|createPresignedPost|CreateMultipartUpload` in `src/lib` and `src/app` found nothing. Today's upload (`src/app/api/recordings/upload/route.ts`) streams the whole file through Next into the bot service's `/upload` (`MEETING_BOT_URL`, `x-sa-api-key`), which writes to S3 and returns `storageKey`. `@aws-sdk/s3-request-presigner` is a **devDependency** in `package.json`; it must move to `dependencies`.
4. **Nothing writes speaker names today.** `Speaker.userRenamedTo` is read in ~10 places (`talk-time`, `export`, `share/clip`, `account/export`, the v2 recording page) but no code in `src/app` or `src/lib` sets it, and there is no `prisma.speaker.update/create` there. (I searched `src/app` and `src/lib` only, not `services/worker`; check the worker before building.) The speaker-mapping write path is entirely new.
5. **Middleware does not gate `/api/*`.** `src/middleware.ts` lets any non-public `/api/` path through ("API routes handle their own auth"), so bearer support is a route-level concern, not an edge concern. Two middleware touch points remain: `rateLimitIdentity()` (`lib/rate-limit-identity`) keys on the cookie session and must learn bearer tokens, and `enforceReadOnlyWhileViewingAs` keys on the `ACT_AS` cookie (a bearer client has none, which is the safe default).
6. **`/api/recordings/upload` is excluded from the middleware matcher** (to stream large bodies) and therefore does its own rate limit: 10 uploads / 5 min / user (`checkRateLimit('user:…:recordings-upload')`). Chunk calls must not share that bucket.

## 1. Device-token auth

### Today
- Cookie `meeting_bot_session`; DB `Session` row stores `sha256(token)` (`hashSessionToken`), `expires` = 30 days, idle timeout 14 days (`SESSION_IDLE_TIMEOUT_MS`), optional `clerkSessionId` so Clerk webhooks can revoke it.
- Sign-in: Clerk on `/login`, then `GET /api/auth/clerk-sync` (`src/app/api/auth/clerk-sync/route.ts`) finds/creates the `User` (by `clerkUserId`, link-by-email only if unclaimed, verified primary email only), ensures a billing org, calls `createSession()` which sets the cookie.
- Management: `GET/DELETE /api/auth/sessions`, `DELETE /api/auth/sessions/[id]` list/revoke sessions (no tokens returned).
- `GET /api/auth/session` returns `{ session: { userId, email, name, avatarUrl, isDemo, isAdmin, impersonating, realEmail } | null }`. It is Clerk-public in middleware and answers 200 `{session:null}` when signed out.

### Decision (2026-10-20): industry-standard token model
OAuth 2.0 Authorization Code + PKCE for native apps (RFC 8252, RFC 7636), with a **short-lived access token (15 min) and a rotating refresh token** (reuse of a rotated refresh token revokes the whole family). Refresh tokens live only in the platform keychain; access tokens in memory. This replaces the single long-lived opaque token sketched below: the "device token" the apps send as `Authorization: Bearer` is the access token.

### CHANGE: make `getSession()` bearer-aware (one change, every route benefits)
`resolveRealSession()` reads only the cookie. Add: if there is no cookie and the request has `Authorization: Bearer <token>`, look the token up by the same `hashSessionToken()` in `Session`. Reuse the `Session` table rather than a new one so revocation, "sign out everywhere", idle expiry, and the sessions UI all keep working. Needed columns (migration): `kind` (`'web' | 'device'`, default `'web'`), `deviceName`, `platform` (`ios|android|mac|windows`), `appVersion`. A device `Session` row is the refresh-token family: `sessionToken` = hash of the current refresh token, plus `previousTokenHash` for reuse detection. Access tokens are short-lived signed tokens (e.g. JWT, `sub` = userId, `sid` = Session.id, 15 min) so routes verify them without a DB hit, and a revoked session stops at the next refresh (≤15 min). Refresh-token idle window: 90 days sliding.

Requirements:
- A bearer token must never be accepted on the cookie-only auth-management routes (`/api/auth/clerk-sync`, `/api/auth/callback`) and must be refused when the `ACT_AS` cookie is present (impersonation stays cookie-only).
- `rateLimitIdentity()` resolves the user from a bearer token so limits are per user, not per IP.
- Responses to a bad/expired/revoked token: 401 with the same body for every reason (the existing v1 code makes the same choice, `V1Error.unauthorized()`).
- Audit: log `device.token.issued/revoked` through `buildAuditRow`/`recordAuditSafely`.

### NEW: sign-in handshake (system browser + PKCE; the apps never see Clerk credentials)
1. App generates `code_verifier`, sends `code_challenge` (S256) and opens the system browser (`ASWebAuthenticationSession` on iOS, Custom Tabs on Android, loopback or custom scheme on desktop) at `GET /api/auth/device/start?code_challenge=…&state=…&redirect_uri=<app scheme or loopback>&platform=…`.
2. `start` requires a Clerk sign-in (reuse `/login` then a variant of `clerk-sync`), then redirects to `redirect_uri?code=<one-time>&state=…`. The code is single-use, ≤60 s, bound to the `code_challenge` and to the user.
3. `POST /api/auth/device/token` `{ grant_type: "authorization_code", code, code_verifier, deviceName, platform, appVersion }` → `{ access_token, expires_in: 900, refresh_token, user: <same shape as /api/auth/session> }`. Only the refresh token's hash is stored.
4. `POST /api/auth/device/token` `{ grant_type: "refresh_token", refresh_token }` → new pair (rotation). A reused (already rotated) refresh token returns 401 and revokes the session.
5. `DELETE /api/auth/device/:id` (or the existing `DELETE /api/auth/sessions/[id]`) revokes.
- `redirect_uri` must be an exact-match allowlist (custom scheme `com.spreix.notetaker://auth`, `http://127.0.0.1:<port>/cb` for desktop). Open redirects here are a token-theft path. `lib/safe-redirect` exists for web paths and is not enough for custom schemes.
- **Clerk (checked 2026-10-20 from Clerk's public docs, not the account dashboard):** no Clerk change is expected. The handshake runs on our own web domain: `device/start` is a page on the existing web app using the existing Clerk `<SignIn>` and `clerk-sync`, so Clerk never sees the native redirect URI. Clerk-as-OAuth-provider with public PKCE clients exists, but Clerk's docs say it is not designed for authenticating users into your own app, so this design does not build on it. Clerk's native SDKs target Expo/React Native, not Capacitor. Remaining check for the backend owner: the existing Clerk instance's allowed redirect/origin settings already cover `/login`, which is the page reused.

### Client side (already built in the apps repo)
`src/lib/http.ts` attaches `Authorization: Bearer` to `/api/*` only, drops cookies when it does, and notifies on 401. `src/native/token-store.ts` refuses to keep a token in `localStorage` on native shells; the keychain plugin (iOS Keychain, Android Keystore-backed storage, Electron `safeStorage`) is not built. Still to build on the client: refresh-on-401 with one in-flight refresh shared by concurrent requests.

### CORS (NEW)
A native shell is cross-origin to the API (`capacitor://localhost`, `https://localhost` on Android, `capacitor-electron://localhost` on desktop; the last one confirmed by running the Electron shell). Next sends no CORS headers today. Either (a) add CORS to `/api/*` for an explicit allowlist of those origins, allowing the `Authorization` and `Content-Type` headers and answering `OPTIONS`; or (b) on phones, enable Capacitor's native HTTP so requests bypass CORS. Desktop still needs (a): the renderer enforces CORS. The mock already does (a) for any origin; production must use the allowlist, not `*`.

## 2. Create a native recording

### Today
- `Recording.source` is a free `VarChar(50)`, default `'bot'`, documented as `bot, upload, url_import` (`schema.prisma` ~line 380). `mobile` and `desktop` need **no migration** but every consumer that branches on `source` must be checked (at least `lib/consent.ts`, the recordings list/filter UI, `source`-indexed queries).
- `POST /api/recordings` exists (creates a row with `status: 'recording'`, `src/app/api/recordings/route.ts:110`). I did not read its full body or confirm what the UI uses it for.
- `RecordingStatus`: `joining | recording | processing | completed | failed | not_admitted | deleted`.
- Quota: `checkAndConsume(orgId, 'meeting')` → 402 with `quotaErrorPayload` (`recordings/upload/route.ts`). A native recording must consume the same quota.

### NEW: `POST /api/recordings/native`
Request:
```json
{
  "clientRecordingId": "uuid-generated-on-device",
  "source": "mobile",
  "title": "Hallway chat",
  "startedAt": "2026-10-20T04:10:40.588Z",
  "contentType": "audio/mp4",
  "projectId": "uuid|null",
  "device": { "platform": "ios", "appVersion": "0.1.0", "osVersion": "19.1" }
}
```
Response `201`: `{ "recording": { "id", "status": "recording", "source" } }`.
- `clientRecordingId` is an idempotency key: a retry after a dropped response returns the same recording (stored in the real column `Recording.clientRecordingId`, unique on `(user_id, client_recording_id)`; see `backend/02-native-recordings-and-upload.md` §3). Mobile networks make this necessary.
- Validate `source ∈ {mobile, desktop}`; `projectId` through `assertOwnsRefs(userId, { projectId })` as the upload route does; quota check before the row is created.
- `contentType` must be in the existing `ALLOWED_TYPES`. **Recommendation:** record AAC in `.m4a` (`audio/mp4`) on iOS and Android, and AAC/WAV on desktop, so the allowlist needs no change (`ogg/opus` and `3gpp` are not on it).
- Fails with 409 if the same `clientRecordingId` exists with a different `source`.

## 3. Chunked, resumable upload to S3

### NEW (S3 multipart with presigned parts)
Storage config already exists in web: `resolveStorageConfig()` (`src/lib/storage-config.ts`; `STORAGE_ENDPOINT`, `STORAGE_REGION`, `STORAGE_BUCKET_RECORDINGS`, static keys or the AWS credential chain, path-style for MinIO). Key layout must follow whatever the bot service's `/upload` uses (not read; `services/meeting-bot`).

| Call | Purpose | Request | Response |
|---|---|---|---|
| `POST /api/recordings/:id/upload/init` | `CreateMultipartUpload`; refuses without a consent record (§6) | `{ contentType, totalBytes? }` | `{ uploadId, partSizeBytes, maxParts, storageKey }` |
| `POST /api/recordings/:id/upload/parts` | presign `UploadPart` URLs | `{ partNumbers: [1,2,3] }` | `{ urls: { "1": "https://…" } }` (short expiry, e.g. 15 min) |
| `GET /api/recordings/:id/upload/status` | resume: `ListParts` | none | `{ uploadId, parts: [{ partNumber, size, etag }] }` |
| `POST /api/recordings/:id/upload/complete` | `CompleteMultipartUpload`, then finalize | `{ parts: [{ partNumber, etag }], durationMs }` | `{ recording: { id, status: "processing" } }` |
| `POST /api/recordings/:id/upload/abort` | `AbortMultipartUpload` | none | `{ ok: true }` |

On `complete`:
1. Verify total size ≤ the existing 500 MB cap (`MAX_FILE_SIZE`) by summing `ListParts`; reject otherwise.
2. Re-run the content sniff (`contentMatchesDeclaredType` / `SNIFF_BYTES`, `src/lib/media-sniff`) on the first bytes via a ranged `GET`; the upload route does this for multipart bodies and the client's `contentType` is not trustworthy.
3. Set `status: 'processing'`, `storageKey/Provider/Bucket`, `fileSizeBytes`, `durationSeconds`, `endedAt`; call `triggerAnalysisPipeline` (`src/lib/analysis-pipeline.ts:96`) exactly as the upload route does after its insert (the rest of that route was not read; mirror it).
4. Idempotent: a second `complete` for a finished upload returns the same result, not an error and not a second pipeline run.

Other requirements:
- Parts are ≥5 MiB except the last (S3 rule); suggest 8 MiB. Phone recordings of ~25 min at AAC 64 kbps are ~12 MB, so most uploads are 2 parts; the resume logic still matters on cellular.
- Rate limit: a new bucket, e.g. `user:<id>:upload-chunk` at a high ceiling; keep the existing 10 uploads / 5 min on `init`.
- Bucket CORS: Electron's renderer enforces CORS on the presigned PUT; the bucket needs `AllowedOrigins` for the desktop origin, `PUT`, and `ExposeHeaders: ETag`. Phones can use native upload and avoid this.
- Orphans: an `init` that never completes leaves an incomplete multipart upload costing storage. Add an S3 lifecycle rule `AbortIncompleteMultipartUpload` (e.g. 3 days) and mark the `Recording` `failed` with `errorCode: 'upload_abandoned'` from a sweep. `lib/privacy/orphan-upload` exists for a related case; reuse if it fits (not read in detail).

## 4. Transcript + notes → markdown meeting note

### EXISTS
- A processed recording already becomes a normal meeting; attach it to a project with `PATCH /api/recordings/:id { projectId }` (`recordings/[id]/route.ts:206`, `assertOwnsRefs`; it also re-scopes `transcript_embeddings` and merges the decision log).
- Markdown export: `GET /api/export/:recordingId?format=markdown` (`buildMarkdownMinutes` in `src/lib/transcript-export`; formats list in `lib/minutes/formats.ts`). It reads speaker names through `effectiveText()` and `userRenamedTo`, so a speaker mapping (§5) flows into the note.
- There is also `Document` (`projectId`, `sourceRecordingId`, `mimeType`, storage + extraction status) if a note must be a separate artifact.

### Phase 3 conclusion
For audio captured by the apps, **no new ingest endpoint is required**: upload (§3) → existing pipeline → transcript/summary → speaker mapping (§5) → existing markdown export → existing project attach. The "markdown note" is a rendering, not a new object.

### Decision (2026-10-20): typed notes live on S3 and sync to the app
Typed notes are a markdown object in the recordings bucket (suggested key `notes/<recordingId>/notes.md`, bucket versioning on), referenced from `Recording.metadata.notesKey` (no migration). Sync contract:
- `GET /api/recordings/:id/notes` → `{ markdown, etag, updatedAt }`. A recording with no notes returns an explicit empty note with `etag: null`, not a 404 and not a silent empty success.
- `PUT /api/recordings/:id/notes` with `{ markdown }` and `If-Match: <etag>` (`If-None-Match: *` for the first write). A stale ETag answers 412 with the current `{ markdown, etag }` so the client can merge. Size cap (e.g. 256 KB).
- The app keeps a local copy and an outbox of unsent edits (survives offline and app kill), shows a "not synced" state, and on 412 shows both versions instead of overwriting. No silent last-write-wins.
- `buildMarkdownMinutes` appends the notes section, so the exported markdown meeting note contains transcript + notes; project attach is unchanged.
- Notes follow the recording through retention/erasure (`lib/privacy`; not read), so deleting a recording deletes its notes object.

## 5. Speaker mapping

### Existing building blocks
- `Speaker` (`analysisId`, `speakerLabel`, `inferredName`, `userRenamedTo`, `confidence`) is **per Analysis**. `Participant` (`recordingId`, `analysisId?`, `speakerId?`, `name`, `email?`, `source: calendar|platform|ai_inferred|manual`, `verified`, `confidence`).
- `GET /api/recordings/:id` includes the analyses' speakers and participants (the v2 page builds its name map from `spk.userRenamedTo || spk.inferredName || spk.speakerLabel`).
- `GET/POST/PUT/DELETE /api/recordings/:id/participants` (`recordings/[id]/participants/route.ts`) are owner-scoped, validate that a `speakerId` belongs to this recording (`assertSpeakerOfRecording`), and set `source: 'manual'` + `verified: true` on create. They do **not** set `Speaker.userRenamedTo`, are not atomic with the link, and `Participant.speakerId` is not unique.
- Display precedence everywhere: `userRenamedTo` > `inferredName` > `speakerLabel`.

### NEW: `GET /api/recordings/:id/speakers`
```json
{
  "speakers": [{
    "id": "uuid", "label": "Speaker 1", "inferredName": "Priya", "userRenamedTo": null,
    "confidence": 0.62, "talkTimeSeconds": 412,
    "sampleSegments": [{ "startTime": 12.4, "endTime": 19.0, "text": "…" }],
    "mappedParticipantId": "uuid|null"
  }],
  "participants": [{ "id": "uuid", "name": "Priya Nair", "email": "priya@example.test", "source": "calendar", "verified": true, "speakerId": null }]
}
```
Scope to the **latest completed** analysis (a recording can have several; `rerun-analysis` creates a new `Analysis` and therefore **new `Speaker` rows**). Auth: owner-scoped like every `/api/recordings/:id/*` route.

### NEW: `PUT /api/recordings/:id/speakers/:speakerId/mapping`
Exactly one of:
```json
{ "participantId": "uuid" }
{ "newParticipant": { "name": "Dana Whitfield", "email": "dana@example.test" } }
{ "clear": true }
```
One transaction:
1. `assertSpeakerOfRecording` (reuse), and for `participantId` assert it belongs to this recording.
2. For `newParticipant`: create `Participant` (`source:'manual'`, `verified:true`, `confidence:1`, email optional, validated).
3. Link participant ↔ speaker (`participant.speakerId = speaker.id`), unlinking whatever the speaker pointed at before; 409 if the participant is already linked to a different speaker.
4. Set `speaker.userRenamedTo = participant.name` (`null` on `clear`).
5. Return the same shape as one `speakers[]` item.
Audit-log the change.

Edge cases the implementation must decide (not defaults I can pick for you):
- **Decision (2026-10-20): one speaker ↔ one person; a person has at most one email, and may have none.** This matches the schema as it is: `Participant.speakerId` is a single FK and `Participant.email` is nullable, so **no migration** is needed. Two diarization fragments of the same human stay two speakers, each mapped to its own participant row (the UI may show them grouped when names/emails match). Enforce in the mapping endpoint: remapping a speaker replaces its old link; mapping a participant that is already linked to another speaker is a 409 with the other speaker's id.
- **Re-analysis loses mappings** (new Speaker rows). Carry them forward: after a rerun, auto-map by previous `participantId` + overlapping segment times, or require re-mapping and surface that.
- **Email privacy:** `participants.email` feeds recap recipients (`lib/email/recap-recipients`, `recap-policy`; the participants route comments that a typed email is relabelled `manual` so the recap's "was this person in the meeting?" check does not count it as evidence). I did not read the recap policy. Confirm that adding an email through mapping cannot cause a recap to be mailed to a person who never consented.
- Speaker count 0 or 1 (diarization failed or single speaker): `GET` returns the list as-is; the UI shows "no speakers detected" instead of an empty success.

### Front-end changes in the main web app (shared component)
The component is built once in the apps repo under `src/shared/speaker-mapper/` (props + injected data functions; no Next or app-shell imports) and vendored into the main app. Main-app work:
- Add API hooks (`useRecordingSpeakers`, `useMapSpeaker`) over §5; invalidate `['recording', id]`, the speakers query, and the participants query on success.
- Mount the component on `app/v2/recordings/[id]/page.tsx` (where speaker names are derived at ~lines 485 and 649) and the legacy `app/(dashboard)/dashboard/recordings/[id]/page.tsx` (it has its own `userRenamedTo` type at ~line 156).
- Show a "Map speakers" prompt when the analysis completes and `speakers.length > 0` with any `userRenamedTo == null && inferredName == null`.
- The shared transcript view must read `userRenamedTo` first (already the precedence) so the rename shows without reload.

## 6. Consent record

### Today
- `RecordingConsentNotice` (`recordingId`, `method` – only `meeting_chat` is valid in `CONSENT_METHODS`, `status: posted|failed`, `message`, `audienceCount`, `error`, `noticedAt`, `createdAt`).
- Written only by `POST /api/webhooks/recording-consent`, **HMAC-authenticated bot callback** (`verifyBotCallback`), plus an audit row. A user cannot write one.
- `summarizeConsent` (see §0.2).

### CHANGE
- Extend `CONSENT_METHODS` with `in_app_notice` (the app showed the notice text and the user confirmed) and `in_person_attested` (user attests the room was told). Update the zod enum and the `method` doc comment.
- `summarizeConsent`: for `source ∈ {mobile, desktop}` with no notice → `not_notified`, never `not_applicable`. Keep `not_applicable` for `upload`/`url_import`. Add a test pinning both.

### NEW: `POST /api/recordings/:id/consent`
```json
{ "method": "in_person_attested", "status": "posted",
  "message": "<the exact text shown>", "noticeVersion": "2026-10-1",
  "audienceCount": 3, "noticedAt": "2026-10-20T04:10:30Z", "locale": "en-IN" }
```
- Device-token auth, owner-scoped. Persist `noticedAt` (client clock) **and** the server `createdAt`; display the server time as the evidence.
- `upload/init` returns 409 `consent_required` until a `posted` notice exists for the recording. This makes "recorded without a notice" impossible to do silently from the apps.
- Notice wording and which jurisdictions need all-party consent are legal decisions; the code only guarantees the shown text is stored verbatim with a version.

## 7. Replace server actions the UI imports

`src/app/actions/agents.ts` and `analysis.ts` are `'use server'` files that talk to Prisma directly; they cannot run in a static bundle. The shipped v2 pages call exactly five of their functions, and the apps replace them with REST adapters (`src/actions/*`, same return shapes). Mapping, verified against the route handlers:

| Server action (used by the UI) | REST it maps to | Status |
|---|---|---|
| `retryAnalysis(recordingId)` | `POST /api/recordings/:id/rerun-analysis` → `{ success, analysisId }`, 402 quota body | EXISTS |
| `getAgents()` | `GET /api/agents` → array | EXISTS (not checked that it applies `visibleAgentsWhere` like the action does; confirm it never returns another user's private agents) |
| `getGeneratedDocuments(recordingId)` | `GET /api/generated-documents?recordingId=` → `{ success, data }` | EXISTS |
| `generateDocument(recordingId, agentId, additionalContext?)` | **`POST /api/recordings/:id/generate-document`** `{ agentId, additionalContext? }` → `{ data, wasTruncated }`; 402 quota body | **NEW** |
| `suggestBestAgent(recordingId)` | **`GET /api/recordings/:id/suggested-agent`** → `{ agentId }` | **NEW** |

Why `generateDocument` needs a new route rather than reusing `POST /api/agents/:id/run`: the action is **synchronous** (runs `executeAgentGeneration`, returns the finished document, and charges one `aiAction` of quota), whereas `/api/agents/[id]/run` creates an asynchronous worker `AgentRun`. The UI expects the document back in the same call. Both new routes should use the same ownership checks and quota charge as the actions (`findOwnedRecording`, `visibleAgentsWhere`, `checkAndConsume(..., 'aiAction')`). Until they exist, the adapters answer with an explicit "needs <endpoint>" message on 404/405/501; they never report success.

`createAgent/updateAgent/deleteAgent` are not used by any shipped v2 page and are intentionally not replaced.

## 8. Later (design only)

### Live transcription (Phase 5)
- Today: `GET /api/recordings/:id/live` is an **SSE poll over `LiveTranscriptSegment`** (2 s poll, 15 s heartbeat, cursor-resumable via `Last-Event-ID`), cookie auth, read-only. The schema marks `LiveTranscriptSegment` "DEPRECATED: WebSocket removed 2026-01-27".
- NEW: `POST /api/recordings/:id/live/token` → short-lived credentials/presigned WebSocket URL for AWS Transcribe streaming, scoped to this recording, TTL ≤ 5 min, refreshable. Audio goes device → Transcribe directly; segments are written back via an ingest call so the existing SSE/UI keeps working.
- **Design rule:** live results must **replace** the batch ASR pass for that recording (set `asrProvider` accordingly and skip the batch step), because running both doubles the cost. The figures in the kickoff (~$0.61 → ~$1.17 per 24-min meeting, from the Oct 13 notes) were not independently checked.
- CHANGE: SSE cannot carry an `Authorization` header from `EventSource` (`lib/live-transcript-client.ts` uses `new EventSource`). Either accept a short-lived signed query token on `/live`, or port the client to `fetch` streaming. The `?poll=1` JSON fallback works with bearer today once §1 is done.

### On-device AI result upload (Phase 5)
- `POST /api/recordings/:id/ingest { generatedBy: { kind: "on_device", model, version }, transcript?, summary?, tasks? }` writing the same `Analysis/Transcript/Summary/AnalysisTask` rows the cloud pipeline writes. `Analysis` has no provenance column: add one (or `AnalysisStep` metadata) so a downstream reader can tell on-device from cloud output; otherwise quality problems become undiagnosable.
- Gate behind an org flag (`getOrgFlags`) and require explicit user opt-in per recording.

## 9. Cross-cutting requirements

- **Versioning:** apps in the wild cannot be force-updated. Send `X-Spreix-Client: ios/0.1.0`; add a minimum-supported-version response (426) so an old build fails loudly with an upgrade prompt.
- **Errors:** keep the existing `ApiError` shapes (`success()/errorResponse()`); the apps' `apiFetch` treats non-2xx as failures and never maps them to empty data.
- **Audit:** device sign-in/out, consent writes, mapping changes, upload completion.
- **Docs:** `src/app/api/docs/openapi` exists; add the new endpoints so the contract the mock mirrors has a single source of truth.
- **Mock parity:** `mock-server/server.mjs` mirrors the endpoints the home, library and recording-detail screens call (each annotated with the handler it copies) plus the NEW contracts of §1, §4, §5, §6 and §7, with their edge rules enforced and tested. Anything else answers 501 in the mock; nothing silently returns an empty list.
- **Web origin:** share links and OAuth redirects in the ported UI are built from `window.location.origin`. In the apps that is `capacitor://localhost`, so the apps need the real web origin (`VITE_WEB_APP_URL`); a native build without it throws instead of producing a dead link.

## 10. Needs from you

- Decided: bundle id `com.spreix.notetaker`; OAuth code + PKCE with access and rotating refresh tokens; typed notes on S3 with ETag sync; no single-email speaker mapping; Clerk needs no change (§1).
- Also decided: refresh-token idle window 90 days; notes cap 256 KB with S3 versioning on.
- Deferred by the owner (2026-10-20): consent-notice wording and per-jurisdiction rules. The consent *record* and the `summarizeConsent` fix in §6 are still required; only the text is deferred.
- Legal: consent-notice wording per jurisdiction.
- Backend owner: someone to implement §1-§6 (Phase 2 is blocked on §1, §4, §5, §6 for anything beyond the mock).

## 11. Verification status of this document

Read from source: schema models (`Recording`, `Speaker`, `SpeakerSegment`, `Participant`, `RecordingConsentNotice`, `Transcript`, `TranscriptSegment`, `Analysis`, `Summary`, `Document`, `ApiKey`, `Session`), `middleware.ts`, `lib/session.ts`, `lib/api-v1/auth.ts`, `lib/api-key-access.ts`, `lib/consent.ts`, `api/auth/{session,clerk-sync,sessions}`, `api/apikeys`, `api/recordings/{route,upload,[id],[id]/participants,[id]/live}`, `api/export/[recordingId]` (head), `api/webhooks/recording-consent`, `lib/storage-config.ts`.
Not read: bot service `/upload` and key layout, `POST /api/recordings` body, recap policy, `services/worker`, `api/agents`, `lib/privacy/orphan-upload`, the rest of the upload route after the Recording insert.
Nothing here was exercised against a running backend.
