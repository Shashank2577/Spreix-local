# 05. Typed notes (M3)

Goal: a person types markdown notes about a meeting on any device; they are stored once on S3, sync to every client,
appear in the exported markdown meeting note, and are erased with the recording.

**Decided (owner, 2026-10-20):** notes live on S3 and sync to the app; 256 KB cap; S3 versioning on.

Flag: none required (additive endpoints, no behaviour change to existing ones); gate behind `NATIVE_RECORDINGS_ENABLED`
if you want a single switch.

## 1. Storage

- Bucket: `resolveStorageConfig().recordingsBucket`. Key: **`recordings/<recordingId>/notes.md`** (server-derived from the
  recording id; no client text in the key).
- **Why this key:** `worker/src/lib/pipeline/purge.ts` (`purgeRecordingArtifacts`) deletes every object under
  `recordings/<recordingId>/`, and the retention sweep enumerates the same prefix
  (`worker/src/lib/retention/retention-sweep.ts:199`). Notes are therefore erased with the recording and counted in its
  footprint **with no change to either**. (The visual pipeline writes under `recordings/<id>/frames`; nothing else lists
  the bare prefix for non-purge purposes; verify before shipping.)
- Content type `text/markdown; charset=utf-8`; `ServerSideEncryption` as the recordings bucket already uses.
- Bucket versioning ON (recoverability from a bad write). The purge deleting "all objects" must also remove noncurrent
  versions if versioning is on (a delete marker alone would leave data); confirm the bucket lifecycle expires noncurrent
  versions of this prefix (e.g. 30 days) and that erasure requests are satisfied by it. *Backend owner: this is a
  compliance decision; see "Erasure and versioning" below.*

## 2. Concurrency model

The `ETag` of the S3 object is the concurrency token (opaque: never parse it; with SSE-KMS it is not an MD5, which does
not matter). Writes use **S3 conditional writes** so there is no read-then-write race:

- first write: `PutObject` with `IfNoneMatch: '*'`;
- update: `PutObject` with `IfMatch: <etag the client last saw>`.

`@aws-sdk/client-s3` (the repo has `^3.787`) supports `IfMatch`/`IfNoneMatch` on `PutObjectCommand`. A failed
precondition surfaces as `PreconditionFailed` (HTTP 412) / `ConditionalRequestConflict` (409, a concurrent write in
flight); both map to `412 E3130` after re-reading the current object. *Verify the production S3 / MinIO version supports
conditional writes; if MinIO does not, fall back to a Postgres advisory lock + `HeadObject` compare in the route.*

## 3. `GET /api/recordings/:id/notes`

Owner-scoped recording (`404 E3101`). `GetObject`:
- exists → `200 { "data": { "markdown": "…", "etag": "\"abc\"", "updatedAt": "<LastModified ISO>" } }` and an `ETag` response header.
- `NoSuchKey` → `200 { "data": { "markdown": "", "etag": null, "updatedAt": null } }`. An explicit empty note, **not** a 404 (a 404 is reserved for a missing recording) and never a silent empty success for a failure: any S3 error other than `NoSuchKey` is `502 E5002`.

`Cache-Control: no-store`.

## 4. `PUT /api/recordings/:id/notes`

Headers: exactly one of `If-Match: <etag>` or `If-None-Match: *` is **required** (`428 E3132` otherwise). Body
`{ "markdown": "…" }`; JSON key set is strict; the UTF-8 byte length must be ≤ 262144 (`413 E3131`); NUL characters are
rejected (`400 E1001`). The text is stored verbatim; rendering clients must sanitise (the apps and the web UI render markdown
with a sanitising renderer; the export writes it as plain markdown).

- success → `200 { "data": { "markdown", "etag": "<new>", "updatedAt" } }` + `ETag` header.
- stale/duplicate → `412 E3130` with the standard error envelope and the current note so the client can merge without another round trip:
  ```json
  { "error": { "code": "E3130", "message": "Notes changed since you loaded them",
    "context": { "current": { "markdown": "…", "etag": "\"def\"", "updatedAt": "…" } } } }
  ```
- Audit `recording.notes.update` (`details: { bytes }`, never the content).
- Rate limit: new rule matching `PUT ^/api/recordings/[^/]+/notes$`, 60 / min per user (needs the matcher's optional
  `pathPattern`, see `README.md`). The generic `write-ops` 30/min would otherwise throttle autosave.

## 5. Client sync contract (what the apps do, for review)

Local copy per recording; edits queue in an outbox that survives offline and app kill; each queued write carries the last
known ETag. On `412` the client shows both versions (never last-write-wins) and the user resolves. "Not synced" is a
visible state. Autosave debounce ≥ 2 s. These behaviours are implemented and tested in the apps repo.

## 6. Export and account export

- `buildMarkdownMinutes` (`lib/transcript-export.ts`) gains an optional `notes` argument. `GET /api/export/:id?format=markdown` fetches the notes object; when it exists the markdown ends with `\n## Notes\n\n<notes>\n`. **When there are no notes the output is byte-identical to today** (golden test, BC-15). Other formats (pdf, docx, csv, json, srt, vtt) unchanged in v1.
- `GET /api/account/export`: each recording gains an additive `notes` string (omitted when none). A data export that omitted user-authored content would be incomplete.

## 7. Erasure and versioning

Deleting a recording's media must delete its notes (automatic via the prefix, §1) **including noncurrent versions** if
versioning is on. Decide and document either (a) `DeleteObject` with explicit `VersionId`s in the purge for this key, or
(b) a lifecycle rule that expires noncurrent versions of `recordings/` after N days and a documented erasure SLA of N
days. Option (a) is stricter and a small change to `purgeRecordingArtifacts`'s `deleteObjects`.

## 8. Errors

`E3101` (recording), `E3130` (412), `E3131` (413), `E3132` (428, new: *Precondition required*), `E1001`, `E5002` (S3 failure).

## 9. Tests required

Unit: size cap at the boundary (262144 vs 262145 bytes, multi-byte chars); header validation matrix. Integration
(MinIO): create with `If-None-Match: *`; second `If-None-Match: *` → 412 with current; update with right ETag; stale
ETag → 412 with current; two concurrent PUTs with the same ETag → one 200, one 412; GET of a never-written note returns
the explicit empty note; S3 failure → 502 (not an empty note); deleting the recording removes the notes object
(`purgeRecordingArtifacts` test extended); markdown export without notes identical to the golden snapshot; with notes
appended. Tenancy: user B gets 404 on user A's notes (GET and PUT) and cannot write them.
