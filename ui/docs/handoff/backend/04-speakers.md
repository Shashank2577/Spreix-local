# 04. Speaker mapping (M3)

Goal: after diarization, a person tells Spreix who each detected speaker is (an existing participant, or a new
person), so the transcript, talk-time, exports and markdown note use real names. One shared UI component serves the web
dashboard and the apps; this document specifies the API behind it.

**Decided (owner, 2026-10-20):** one speaker ↔ one person; a person has at most one email; email is optional.
No migration is needed: `Participant.speakerId` is already a single nullable FK and `Participant.email` is nullable.

## 1. What exists today

| Piece | Behaviour | Source |
|---|---|---|
| `Speaker` | per **Analysis**: `speakerLabel` ("Speaker 1"), `inferredName`, `userRenamedTo`, `confidence`. Created by `services/api` inside the analysis-complete transaction (`tx.speaker.create`). | `schema.prisma`; `services/api/src/routes/internal/analyses.ts:264` |
| `Participant` | per **Recording**: `name`, `email?`, `source` (`calendar\|platform\|ai_inferred\|manual`), `verified`, `confidence`, `speakerId?` (FK, `onDelete: SetNull`). | `schema.prisma` |
| Display name precedence everywhere | `userRenamedTo` → `inferredName` → `speakerLabel` | `talk-time`, `export`, `share/clip`, `account/export`, v2 recording page |
| `GET/POST/PUT/DELETE /api/recordings/:id/participants` | owner-scoped; `POST` creates `source:'manual', verified:true, confidence:1`; `PUT` sets `name/email/verified/speakerId` and relabels the participant `manual` when an email is typed; `assertSpeakerOfRecording` ensures the speaker belongs to this recording. | `api/recordings/[id]/participants/route.ts` |
| Writers of `Speaker.userRenamedTo` | **none** in `src/app` or `src/lib` (searched; `services/worker` not searched). Only readers exist. | grep |
| `GET /api/recordings/:id` | includes every analysis's `speakers` and the recording's `participantRecords`. | `api/recordings/[id]/route.ts` |
| Re-running analysis | **deletes the recording's analyses** and starts a new pipeline; `Speaker` rows cascade-delete; `Participant.speakerId` becomes NULL (`SetNull`). New `Speaker` rows are created when the new analysis completes. | `lib/analysis/rerun.ts` (header), schema `onDelete: Cascade` |
| Recap email recipients | a participant's address is mailed when `source === 'calendar' \|\| source === 'manual' \|\| verified \|\| confidence ≥ 0.8` (`isTrustedParticipantEmail`). | `lib/email/recap-recipients.ts:206` |

## 2. The privacy rule that shapes the API

Because `verified` and `source = 'manual'` make a participant's email eligible for the recap, **mapping must not change
trust**:

- Mapping an **existing** participant sets **only** `Participant.speakerId` (and `Speaker.userRenamedTo`). It never changes that participant's `email`, `source`, `verified` or `confidence`. (Otherwise one tap could escalate a low-confidence inferred address to "trusted" and cause a recap to be emailed to it.)
- Creating a **new** participant through mapping uses exactly the semantics of the existing `POST /participants`: `source: 'manual'`, `verified: true`, `confidence: 1`, because the owner typed the details (the existing route already treats owner-typed emails this way). No other behaviour is added.
- The mapping dialog must say, in the UI, that an email entered here may receive the meeting recap according to the workspace's recap policy.

## 3. `GET /api/recordings/:id/speakers`

Auth: `getSessionUserId()`. Recording `findFirst({ id, userId, deletedAt: null })` else `404 E3101`.

Scope: the **latest completed** analysis (`status = 'completed'`, newest `createdAt`). None → `409 E3123`.

Computation (no per-segment row loading; segments can number in the thousands): one `groupBy` over
`transcript_segments` for the analysis's transcript, `by: speakerId`, `_sum` of `(end_time − start_time)` (raw SQL) and
`_count`; sample segments per speaker via one query with `ROW_NUMBER() OVER (PARTITION BY speaker_id ORDER BY
(end_time − start_time) DESC)` ≤ 3 (use `editedText ?? text`).

Response `200`:
```json
{ "data": {
  "analysisId": "uuid",
  "speakers": [ {
    "id": "uuid", "label": "Speaker 1", "inferredName": "Daniel", "userRenamedTo": null, "confidence": 0.62,
    "talkTimeSeconds": 412.5, "segmentCount": 37,
    "sampleSegments": [ { "startTime": 12.4, "endTime": 19.0, "text": "…" } ],
    "mappedParticipantId": "uuid|null" } ],
  "participants": [ { "id": "uuid", "name": "Priya Nair", "email": "priya@example.com|null", "avatarUrl": null,
    "source": "calendar", "verified": true, "speakerId": "uuid|null" } ] } }
```
- `speakers` ordered by `talkTimeSeconds` descending. A `Speaker` with no segments is still listed (talk time 0).
- `mappedParticipantId`: legacy data can already have several participants pointing at one speaker (the existing `PUT /participants` allows it). Choose deterministically: `ORDER BY verified DESC, updated_at DESC` first.
- `participants`: every participant of the recording (owner-visible, email included).
- Zero speakers is valid: `speakers: []` (the client shows "No speakers were detected").

## 4. `PUT /api/recordings/:id/speakers/:speakerId/mapping`

Body: **exactly one** of
```json
{ "participantId": "uuid" }
{ "newParticipant": { "name": "Dana Whitfield", "email": "dana@example.com" } }
{ "clear": true }
```
`name` 1–255 after trimming; `email` optional, ≤ 255, RFC-5322-ish via the existing `isValidEmail`, lower-cased; empty string is treated as absent. Anything else (none, two, unknown keys) → `400 E1001`.

One transaction (`prisma.$transaction`, isolation `Serializable` or a `SELECT … FOR UPDATE` on the speaker row):
1. Resolve the speaker through the recording: `speaker.findFirst({ id: speakerId, analysis: { recordingId, recording: { userId } } })` else `404 E3120`.
2. `clear`: set `Participant.speakerId = NULL` for every participant of this recording pointing at the speaker; `Speaker.userRenamedTo = NULL`.
3. `participantId`: `participant.findFirst({ id, recordingId })` else `404 E3121`. If `participant.speakerId` is set and ≠ this speaker → **`409 E3122`** with `context: { speakerId: <other> }` (one speaker ↔ one person; the client offers "move" by clearing the other first). Unlink any other participant on *this* speaker, then link. **Do not** touch `email/source/verified/confidence` (§2). `Speaker.userRenamedTo = participant.name`.
4. `newParticipant`: create as described in §2 (`recordingId`, `name`, `email`, `source:'manual'`, `verified:true`, `confidence:1`), then link as in step 3.
5. Audit `recording.speaker.map` (`details: { speakerId, participantId, mode: 'existing|new|clear' }`; **no email in the log**, ids only).

Response `200`:
```json
{ "data": { "speaker": { …same shape as a GET item… }, "participants": [ …all participants of the recording… ] } }
```
(returning both lets the client update in one round trip). Rate limit: existing `write-ops`.

Concurrency: two simultaneous maps of the same participant to different speakers must produce exactly one success and one `409 E3122`; the row lock above guarantees it. Idempotent: mapping the same speaker to the same participant twice returns `200`.

## 5. Re-analysis (decision for v1)

Re-running analysis deletes the analyses and with them the `Speaker` rows, so **mappings are lost** (participants
survive with `speakerId = NULL`). v1 behaviour: do **not** try to carry mappings across (diarization labels are not
stable between runs). The API makes the loss visible and cheap to fix:

- `GET …/speakers` after a re-run simply shows unmapped speakers and the same participants; the client re-prompts.
- Optional, later: before deleting analyses, store each mapped participant's speaking intervals in
  `participants.metadata.priorSpeaker`; after completion, auto-map a new speaker to a participant when the temporal
  overlap is ≥ 70 % and the match is unique, otherwise leave unmapped. Out of scope for M3.

## 6. What a rename or mapping changes downstream (reviewed 2026-10-20)

Code references are from the 2026-10-20 review of the backend (`services/web/src/`). The name rule everywhere is
`userRenamedTo || inferredName || speakerLabel`.

**Read live from `Speaker` on every request, so a new name shows immediately:** the transcript, talk-time
(`app/api/recordings/[id]/talk-time/route.ts:39-56`), exports and markdown minutes (`lib/transcript-export.ts`,
`lib/minutes/recording-minutes.ts:56,83`), the account export (`app/api/account/export/route.ts:145`), share pages and clips
(`app/api/share/clip/[token]/route.ts:89,124`), `/api/v1` (`lib/api-v1/serializers.ts:153,163`), source quotes
(`lib/source-quotes/attach.ts:32`) and grounding (`lib/grounding/*`). No speaker-name use was found in `lib/email` (grep), so
recap emails are not affected; recipients come from participants and `recap-policy` (§2).

**Knowledge graph: no hook needed.** `lib/knowledge/entity-graph.ts:238-280` (`loadProjectEntityGraph`) computes the graph per request
from the `Entity` and `ImportantSegment` tables and never reads `Speaker`.

**Possible limitation in semantic search (not confirmed by the backend team):** `embedTranscript` (`lib/embedding-service.ts:134,164-166`)
writes `"<name>: <text>"` lines into `transcript_embeddings.chunk_text` and the names into `speakers[]` at analysis-complete, and the
vector search path returns those stored values (`lib/grounding/retrieval.ts:149-152`). If that is what runs in production, a semantic
hit could show the old name after a rename until the transcript is re-embedded. v1 decision: accept this; no re-embed on rename.
Re-embedding can be added later (for example a debounced `embedTranscript(recordingId, analysisId)` after a mapping) without
changing the API. Not verified: whether stored summary text or action-item owners are ever regenerated.

**Retired and gated indexes.** Cognee and Mem0 are retired (`services/monitor/src/config.ts:38`); the earlier text of this section that named
them was stale. The Onyx client and push path (`lib/onyx/*`, `lib/analysis/post-analysis-effects.ts:41`) still exist but are gated by
`ONYX_ENABLED`, which is off everywhere (default `false`, `docker-compose.yml`, `.env.example`, per the 2026-10-20 review).

**`POST /api/recordings/:id/push` is not a re-index.** It posts a recap (summary, action items, link) to Slack or Notion and costs one
`aiAction` (`app/api/recordings/[id]/push/route.ts:17-19,129`). It must not be wired to a speaker change.

## 7. Front-end changes in the main web app

The component is built once in the apps repo (`src/shared/speaker-mapper/`; props + injected data functions, no router,
no app shell) and vendored into the main app.
1. API hooks `useRecordingSpeakers(recordingId)` and `useMapSpeaker(recordingId)` over §3 and §4. On success invalidate `['recording', id]`, the speakers query, `['recording-talk-time', id]` and the participants query.
2. Mount on `app/v2/recordings/[id]/page.tsx` (speaker names are derived at ~lines 485 and 649) and on the legacy `app/(dashboard)/dashboard/recordings/[id]/page.tsx` (own `userRenamedTo` type at ~line 156).
3. Prompt "Map speakers" when the analysis is `completed`, `speakers.length > 0` and some speaker has neither `userRenamedTo` nor `inferredName`.
4. The recap-policy disclosure from §2 in the new-person dialog.

## 8. Tests required

Unit: precedence/ordering; the one-of body validation table; email normalisation. Integration (Postgres): list with 0,
1, many speakers; talk-time sums equal the existing `talk-time` route's; **trust invariants**: after mapping an existing
`ai_inferred` participant with `verified:false`, `isTrustedParticipantEmail` is still false and
`buildRecapRecipients` still skips it; a new participant with an email is `manual`/`verified`; 409 on a participant
mapped elsewhere; remap replaces the old link; clear; heals legacy duplicates; concurrent double-map (exactly one wins);
re-analysis leaves participants and clears speakers. Tenancy: user B gets 404 (`E3101`) on user A's recording and
cannot map across recordings (a `speakerId` from another recording is `E3120`). Compatibility: the existing
`/participants` routes' tests pass unchanged.
