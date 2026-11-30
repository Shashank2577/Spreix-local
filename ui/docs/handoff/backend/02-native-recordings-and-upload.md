# 02. Native recordings and resumable upload (M2)

Goal: a phone or desktop app records locally, then uploads the audio file in resumable chunks straight to S3, and the
recording enters the **existing** analysis pipeline exactly like an uploaded file does today.

Flag: `NATIVE_RECORDINGS_ENABLED` (default `false`). Auth: any credential `getSessionUserId()` accepts (M1 makes that
include device tokens). Ownership: every route resolves the recording as `{ id, userId, deletedAt: null }` and answers
404 `E3101` otherwise.

## 1. What exists today (and is not changed)

`POST /api/recordings/upload` (`src/app/api/recordings/upload/route.ts`), excluded from the middleware matcher:

1. impersonation guard → `getSessionUserId()` → rate limit `user:<id>:recordings-upload` 10 / 5 min.
2. `resolveBillingOrgId({ userId })`, then `checkAndConsume(orgId, 'meeting')`; over quota → `402` `quotaErrorPayload`.
3. Multipart: validate type against `ALLOWED_TYPES`, size ≤ 500 MB, content sniff `contentMatchesDeclaredType`, `assertOwnsRefs(userId, { projectId })`.
4. Stream the file to the bot service `POST {MEETING_BOT_URL}/upload` (header `x-sa-api-key`); response `{ storageKey, storageProvider, url }`. The bot builds the key `${S3_RECORDING_KEY_PREFIX}/${userId|'manual'}/${Date.now()}-${safeTitle}${ext}` (`services/meeting-bot/app/upload.ts`).
5. `prisma.recording.create({ source: 'upload', status: 'processing', startedAt: now, contentType, fileSizeBytes, storageKey, storageProvider, storageBucket: resolveStorageConfig().recordingsBucket, storageUrl, metadata })`.
6. Ask the bot for a pipeline-audience signed URL: `GET {MEETING_BOT_URL}/media/signed-url?storageKey&recordingId&expiresIn=86400&audience=pipeline`; store it as `storageUrl`.
7. `triggerAnalysisPipeline(recording.id, signedUrl || botData.url || '/api/recordings/<id>/stream')` fire-and-forget → `201 success({ id, title, status, message, recording })`.

`ALLOWED_TYPES` = `video/mp4, video/webm, video/quicktime, video/x-msvideo, audio/mpeg, audio/mp4, audio/x-m4a, audio/wav,
audio/x-wav, audio/wave, audio/webm`. **The apps record AAC in `.m4a` (`audio/mp4`) on iOS/Android and AAC/WAV on
desktop, so no allow-list change is needed.** `GET /api/recordings/upload` (config) is unchanged.

The new endpoints reproduce steps 2, 3 (sniff), 5, 6 and 7 with the same helpers and the same order, replacing step 4
(a proxied byte stream) with a client-direct multipart upload to the same bucket.

## 2. Lifecycle of a native recording

```
POST /api/recordings/native ──▶ Recording{ source: mobile|desktop, status: 'processing', metadata.native.state: 'created' }
POST …/consent ───────────────▶ RecordingConsentNotice (03)
POST …/upload/init ───────────▶ state 'uploading'   (refused until a consent notice exists: E3113)
POST …/upload/parts  (repeat) ┐
GET  …/upload/status  (resume)┘
POST …/upload/complete ───────▶ state 'completed'; storageKey/size/duration set; signed URL; triggerAnalysisPipeline
                                 → existing pipeline → status 'completed' | 'failed'
POST …/upload/abort ──────────▶ state 'aborted'; status 'failed', errorCode 'upload_aborted'
(sweep, §9) ──────────────────▶ abandoned after 3 days: status 'failed', errorCode 'upload_abandoned'
```

**Why `status: 'processing'` and not `'recording'`:** the web UI treats `recording` as a *live bot meeting* (home
"live now" count, 5-second polling, the `LIVE` pill). A phone recording that is being uploaded is not live in that
sense. `processing` renders correctly everywhere today; `metadata.native.state` distinguishes "uploading" from
"analysing" for the apps. (A new enum value was rejected: `RECORDING_STATUS_CONFIG satisfies` forces every UI mapping to
change, which is a far wider blast radius.) *Reviewed 2026-10-20: a job does treat long-`processing` rows as stuck, see
the REQUIREMENT in §9 (`services/api/src/routes/internal/cleanup.ts`). `STALE_PROCESSING_MS` (2 h) in
`lib/analysis/rerun.ts` only gates re-runs and is not the hazard.*

`Recording.metadata` (existing `Json` column, no migration) holds the native state. The idempotency key is **not** in
`metadata`: it is the real column `Recording.clientRecordingId` (`client_recording_id`, nullable UUID, unique on
`(user_id, client_recording_id)`; see `migration.sql`). State names, exactly as in `openapi-native.yaml` (`native.state`
enum): `created`, `uploading`, `completing`, `completed`, `aborted`.

```json
{ "native": { "state": "created|uploading|completing|completed|aborted",
  "uploadId": "…", "key": "…", "contentType": "audio/mp4", "partSizeBytes": 8388608,
  "initiatedAt": "ISO", "completedAt": "ISO",
  "device": { "platform": "android", "appVersion": "0.1.0", "osVersion": "16" } } }
```

## 3. `POST /api/recordings/native`: create

Request (zod, strict):

| Field | Type | Rule |
|---|---|---|
| `clientRecordingId` | uuid | required. Idempotency key generated on the device. |
| `source` | `"mobile"` \| `"desktop"` | required |
| `title` | string | optional, ≤ 500 |
| `startedAt` | ISO datetime | required; must be ≤ now + 5 min and ≥ now − 7 days (a phone offline for longer sends its real start but within bounds) |
| `contentType` | string | required; one of `ALLOWED_TYPES` |
| `projectId` | uuid \| null | optional; `assertOwnsRefs(userId, { projectId })` |
| `device` | `{ platform: ios\|android\|mac\|windows, appVersion ≤32, osVersion ≤32 }` | optional |

Algorithm:
1. Look up `Recording where userId = caller and clientRecordingId = body.clientRecordingId` (the column, served by the unique index `recordings_user_id_client_recording_id_key` on `(user_id, client_recording_id)` in `migration.sql`; NULLs are distinct in a PostgreSQL unique index, so existing rows never collide). If found: return it with **`200`** (replay), same body shape. If its `source` differs from the request → `409 E3003` (`context: { existing: source }`).
2. `assertOwnsRefs`; `resolveBillingOrgId`; `checkAndConsume(orgId, 'meeting')` (**only on first creation**, never on replay) → `402` with `quotaErrorPayload` on refusal.
3. `create` the row: `userId`, `organizationId`, `source`, `status: 'processing'`, `title` (default `"Recording <local date>"`), `startedAt`, `contentType`, `projectId`, `uploadedById: userId`, `clientRecordingId`, `metadata`.
4. A unique-violation from a concurrent create is caught and handled as step 1 (the loser returns the winner's row with 200 and **does not** consume quota).
5. Audit `recording.native.create`.

Response `201`:
```json
{ "data": { "recording": { "id": "uuid", "source": "mobile", "status": "processing", "title": "…",
  "startedAt": "…", "projectId": null, "contentType": "audio/mp4", "createdAt": "…" } } }
```
Errors: `400 E1001/E1010/E1003/E1004` validation; `402` quota; `404 E3101`/`E3301` (project not owned); `409 E3003`;
`503 E5011`. Rate limit: bucket `native-create` 60 / 5 min per user.

## 4. Upload endpoints

All bodies/responses use the standard envelopes. All require the recording to have `source ∈ {mobile, desktop}` and
`metadata.native` present (else `404 E3101`; the upload endpoints never operate on bot/upload recordings).

Storage facts: bucket = `resolveStorageConfig().recordingsBucket` (`STORAGE_BUCKET_RECORDINGS`); S3 client built from
`resolveStorageConfig()` (endpoint, region, `forcePathStyle` for MinIO, static keys or the AWS credential chain). Object
key, **server-generated only**: `${process.env.S3_RECORDING_KEY_PREFIX || 'meeting-bot'}/${userId}/${recordingId}-${Date.now()}${ext}`
(`ext` from a fixed map of the content type; no client string is ever part of a key). Use `||`, **not** `??`: an empty value
falls back to `'meeting-bot'`, exactly as the bot does (`services/meeting-bot/config.ts:57`, per the 2026-10-20 review; the
dispatcher does not forward the variable and `deploy-env-contract.test.ts:360-363` pins the bot default). The prefix must be
the same value the bot service uses; production's value is `meeting-bot` per `docs/runbooks/prod-start-log.md:167` (runbook text,
not a live check). See the README "Configuration" section.

### 4.1 `POST /api/recordings/:id/upload/init`

Body `{ "totalBytes"?: int ≥ 1 ≤ 524288000 }`.
- State `created` → require ≥ 1 notice in `recording_consent_notices` for this recording with `status = 'posted'`, else `409 E3113`. Then `CreateMultipartUpload({ Bucket, Key, ContentType, ServerSideEncryption: <same setting the bot's uploads use> })`; persist `uploadId`, `key`, `partSizeBytes`, `state: 'uploading'`; audit `recording.upload.init`.
- State `uploading` → **idempotent**: return the stored `uploadId` (a resume after an app restart must not start a second upload).
- State `completed` → `409 E3104`; `aborted` → `409 E3111`.

`200`: `{ "data": { "uploadId": "…", "partSizeBytes": 8388608, "maxParts": 64, "state": "uploading" } }`.
`partSizeBytes` = 8 MiB (S3's minimum is 5 MiB for every part but the last; 500 MB / 8 MiB ⇒ ≤ 63 parts, `maxParts` 64).

### 4.2 `POST /api/recordings/:id/upload/parts`

Body `{ "partNumbers": [1, 2, 3] }`: 1–16 distinct integers in `1..maxParts`. State must be `uploading` else `409 E3111`.
Returns presigned `UploadPart` URLs (`@aws-sdk/s3-request-presigner`, `expiresIn: 900`):
```json
{ "data": { "urls": { "1": { "url": "https://…", "expiresAt": "ISO" } } } }
```
The client `PUT`s the raw bytes to `url` and reads the response `ETag` header (S3 returns it quoted; clients send it back
as received). The bucket CORS must allow `PUT` from the desktop origin and expose `ETag` (§8); phones use native HTTP.
Rate limit bucket `upload-chunks`: 240 / 5 min per user across `parts`, `status`, `complete`, `abort`.

### 4.3 `GET /api/recordings/:id/upload/status`

`ListParts` (paginated internally, ≤ 64 parts). `200`:
```json
{ "data": { "state": "uploading", "uploadId": "…", "partSizeBytes": 8388608,
  "parts": [ { "partNumber": 1, "size": 8388608, "etag": "\"abc…\"" } ] } }
```
`completed`/`aborted` states return `{ state, parts: [] }`. Used to resume: the client uploads only the missing parts.

### 4.4 `POST /api/recordings/:id/upload/complete`

Body `{ "parts": [ { "partNumber": 1, "etag": "\"abc\"" } ], "durationMs": 1480000 }` (`durationMs` int `1..14_400_000`, i.e.
at most 4 h; `parts` ascending, contiguous from 1, ≤ 64).

Algorithm:
1. Load the recording owned by the caller. If `state === 'completed'` → **`200` with the same result** (idempotent; **no** second pipeline run, no second quota effect). If not `uploading` → `409 E3111`.
2. **Claim atomically**: `updateMany({ where: { id, userId, metadata.native.state = 'uploading' }, data: { 'metadata.native.state': 'completing' } })`; `count !== 1` → re-read and apply step 1's rules (a concurrent `complete` is in flight: answer `409 E3114` *retry-able*, with `Retry-After: 2`).
3. `ListParts`; verify the request's parts equal S3's (numbers and ETags) and are contiguous → else release the claim (`state: 'uploading'`) and `409 E3114` with `context: { missing: [...] }`. Sum sizes; if `> 524288000` → `AbortMultipartUpload`, mark failed, `400 E1015`.
4. `CompleteMultipartUpload`.
5. **Sniff**: ranged `GetObject` of the first `SNIFF_BYTES`; `contentMatchesDeclaredType(head, contentType)`; mismatch → `DeleteObject`, `status: 'failed'`, `errorCode: 'invalid_media'`, `400 E1014`. (The client's declared type is not trusted, same rule as the legacy route.)
6. `HeadObject` for the final size. Update the row: `storageProvider: 's3'`, `storageBucket`, `storageKey: key`, `fileSizeBytes`, `durationSeconds = round(durationMs/1000)`, `endedAt: startedAt + durationMs`, `status: 'processing'`, `metadata.native.state: 'completed'`.
7. Pipeline URL: call the bot `GET /media/signed-url?storageKey&recordingId&expiresIn=86400&audience=pipeline` (same helper the legacy route uses). If it fails: `status: 'failed'`, `errorCode: 'media_sign_failed'`, **`502 E5002`**; do not fire the pipeline against a fallback URL and do not report success (the legacy route's silent fallback is deliberately not copied).
8. `triggerAnalysisPipeline(recordingId, signedUrl)` (fire-and-forget, errors logged, exactly as today). Its own idempotency check covers a retried request.
9. Audit `recording.upload.complete`. `200`:
```json
{ "data": { "recording": { "id": "uuid", "status": "processing", "durationSeconds": 1480, "fileSizeBytes": 12000000 } } }
```
Failure after step 4 but before 6 leaves a complete S3 object and a row in `completing`; the sweep (§9) resets
`completing` rows older than 10 minutes to `uploading` so a client retry completes them (CompleteMultipartUpload on an
already-completed upload id returns `NoSuchUpload`; handle by `HeadObject` on the key and continuing from step 5).

### 4.5 `POST /api/recordings/:id/upload/abort`

`AbortMultipartUpload`; `state: 'aborted'`; `status: 'failed'`, `errorCode: 'upload_aborted'`; audit `recording.upload.abort`.
Idempotent (`200` if already aborted). `completed` → `409 E3104`.

## 5. Pipeline trust rule (security, required)

`triggerAnalysisPipeline` decides whether the media URL is attacker-chosen (then insightstream downloads through the
SSRF-guarded path) with:

```ts
const mediaUrlUntrusted =
  !recording ||
  recording.source === 'url_import' ||
  (recording.source === 'upload' && !recording.storageKey);
```
(`lib/analysis-pipeline.ts:142`). A `mobile`/`desktop` row without a `storageKey` would be treated as **trusted**. The
native endpoints never accept a client URL, but the rule must not depend on that. Extend it **additively**:

```ts
const mediaUrlUntrusted =
  !recording ||
  recording.source === 'url_import' ||
  ((recording.source === 'upload' || recording.source === 'mobile' || recording.source === 'desktop') && !recording.storageKey);
```
Behaviour for `bot`, `upload`, `url_import` is identical. Test: native row without `storageKey` ⇒ untrusted (BC-13).

## 6. Consumers of `Recording.source` (BC-11 audit)

| Consumer | Today | Required for `mobile`/`desktop` |
|---|---|---|
| `lib/consent.ts:99` `summarizeConsent` | any non-`bot` source ⇒ `not_applicable` | **fix**: see `03-consent.md` |
| `lib/analysis-pipeline.ts:142` | untrusted rule above | extend as in §5 |
| `lib/api-v1/serializers.ts:72` (`source: row.source`) and `app/api/v1/meetings/[id]/route.ts:69` | exposes the stored value | public API clients may validate the enum. Report `source: 'upload'` for native rows and add an **additive** `captureSource: 'mobile' \| 'desktop' \| null` (null for every existing source). Existing integrations see no new `source` value (BC-10b). |
| `GET /api/recordings` (`source: true` in select) and the library UI | returns the stored string; UI does not branch on it (grep of `src/app/v2`, `src/components/v2`) | none; the apps' UI displays a phone/desktop badge from it |
| `app/v2/recordings/[id]/page.tsx:1072` → `ConsentNoticeCard` | passes `source` to the consent summary | works once `summarizeConsent` is fixed |
| recap recipients / `send-post-meeting` `source` | a different field (participant/delivery source) | none |
| retention / purge | by `storageKey` and `deletedAt` | none (the row has a `storageKey`) |
| `RECORDING_STATUS_CONFIG` etc. | by `status` | none: native rows use existing statuses |

## 7. Quota and billing

`checkAndConsume(orgId, 'meeting')` once at creation (same meter as an upload or a bot join; "meeting seconds" are
consumed at analysis-complete from `durationSeconds`, exactly as for uploads). Re-running analysis, document generation
and other AI actions meter as they do today.

## 8. Storage configuration the backend owner must apply

Infrastructure lines below marked "already in place" are per the backend team, 2026-10-20 (not verified by the spec authors).

- Recordings bucket versioning on; noncurrent versions expire after 30 days; abandoned multipart uploads cleaned up. Already in place, per the backend team, 2026-10-20.
- `@aws-sdk/s3-request-presigner` moves from `devDependencies` to `dependencies` (it is currently dev-only).
- IAM: the web service's role needs `s3:PutObject`, `s3:AbortMultipartUpload`, `s3:ListMultipartUploadParts`, `s3:GetObject`, `s3:DeleteObject`, `s3:HeadObject` on the recordings bucket prefix (today only the bot service writes). Already in place, per the backend team, 2026-10-20.
- Bucket CORS: `AllowedOrigins: [capacitor-electron://localhost]`, `AllowedMethods: [PUT]`, `AllowedHeaders: [*]`, `ExposeHeaders: [ETag]`, `MaxAgeSeconds: 600`. **Not required by any client today** (2026-10-20 review): Android uploads with native `HttpURLConnection`, the desktop app uploads from the Electron main process (Node `fetch`), iOS has no uploader yet, and the web fallback cannot upload. It is needed only if a renderer ever `PUT`s directly. The backend asked for it anyway; it is harmless. Details in the README "Configuration" section.
- Lifecycle rule `AbortIncompleteMultipartUpload` on the recordings prefix. **RULE: its period must stay at or above the §9 abandon window** (3 days), or a client resuming near the end of the window finds its parts gone. The backend team will raise it from 3 to 7 days as a separate infra change, applied only when the owner says so.

## 9. Sweep (existing scheduler)

Daily job (reuse the retention sweep's scheduling): for `source in (mobile, desktop)`:
- `metadata.native.state = 'completing'` older than 10 min → `'uploading'`.
- `state in ('created','uploading')` older than 3 days, **measured from `updatedAt`** (so an active upload keeps its row alive) → `AbortMultipartUpload` if an `uploadId` exists, `status: 'failed'`, `errorCode: 'upload_abandoned'`, audit `recording.upload.abandoned`.

### REQUIREMENT: the stale-recordings sweep must skip native uploads (owner decision, 2026-10-20)

Per the 2026-10-20 review: `services/api/src/routes/internal/cleanup.ts:71-78` (`POST /internal/cleanup/stale-recordings`, run every
30 minutes by `services/worker/src/index.ts:76-79,125`) marks every `processing` recording untouched for `STALE_PROCESSING_MINUTES`
(default 360, `cleanup.ts:50`) as `failed`. It filters only on `status` and `updatedAt`. A native recording is `processing` from
creation (§2), so a slow upload would be failed after six idle hours.

That sweep MUST NOT touch a recording whose `source in ('mobile','desktop')` AND `metadata.native.state in ('created','uploading','completing')`.
The backend implements this in M2, in `services/api` (not `services/web`), on the `processing` branch only:

```ts
NOT: {
  source: { in: ['mobile', 'desktop'] },
  OR: ['created', 'uploading', 'completing'].map((state) => ({ metadata: { path: ['native', 'state'], equals: state } })),
}
```

Dead uploads are the abandon job's business (above). Once the state is `completed` or `aborted` the row is an ordinary
recording again and the stale sweep applies unchanged. Tests: `08-test-plan.md` §7 (the backend writes the NULL-`metadata`
JSON-path cases).

**Invariant to keep:** a native row gets its `storageKey` only at upload completion (§4.4 step 6). The backend pins this with a test.
It is what keeps re-runs away from uploads in progress: `rerun.ts` answers `422 Recording has no media to analyse` without a
`storageKey` (`lib/analysis/rerun.ts:101-103`), and `failed-jobs/replay.ts` acts only on an existing DLQ row.

Other jobs that touch long-`processing` rows (same review): the retention sweep (`worker/src/lib/retention/retention-sweep.ts:53-60`)
purges in-flight rows only when older than the org's `retentionDays` and idle 48 h. **Unverified risk:** it could matter if an org sets
`retentionDays` below the 3-day abandon window (minimum value not checked). `POST /internal/cleanup/stale-analyses` sweeps `Analysis`
rows, which a native recording does not have before `complete`; no exemption needed.

## 9b. Client behaviour the apps own (decided 2026-10-20)

- Uploads pause on slow connections: below about 32 KB/s with more than 10 minutes left, the app waits and retries in 10 minutes; "Retry now" overrides. The apps own that threshold and its screen; the backend has no part in it.
- On Android the page's JavaScript may stall while the screen is off, so a long upload can wait until the screen is next on. The recording is always safe on the device. The server must therefore tolerate long gaps between part requests (the 3-day abandon window and `updatedAt` rule above).

## 10. Tests required

Unit: key builder (no client text, extension map); part-list validation; state machine transitions (every illegal
transition → the listed error). Integration (real Postgres, S3 via MinIO): create idempotency (replay returns 200, quota
consumed once; concurrent creates); consent gate; init idempotency; resume after partial upload; complete happy path
triggers the pipeline once; double `complete` and concurrent `complete`; sniff failure deletes the object; total-size
cap; `media_sign_failed` → 502 and no pipeline call; abort; sweep (including the stale-recordings exemption, `08-test-plan.md` §7). Tenancy: user B cannot init/part/complete user A's
recording (404 on each). Compatibility: BC-10b/11/12/13 (see test plan).
