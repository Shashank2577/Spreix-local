# 07. Later (Phase 5): live transcription and on-device AI

Design only. Nothing here is in M0–M4 and nothing here should be built until the owner confirms the product decisions.

## 1. Live transcription (AWS Transcribe streaming)

What exists: `GET /api/recordings/:id/live` is a cookie-authenticated **SSE poll** over `LiveTranscriptSegment`
(2 s poll, 15 s heartbeat, cursor-resumable with `Last-Event-ID`, `?poll=1` JSON fallback). The schema marks
`LiveTranscriptSegment` "DEPRECATED: WebSocket removed 2026-01-27". `Recording.liveTranscriptEnabled` and
`asrProvider` exist.

Proposed:
- `POST /api/recordings/:id/live/token` (native recordings only; owner-scoped): returns short-lived (≤ 5 min, refreshable) credentials or a presigned WebSocket URL for Transcribe streaming, scoped to this recording, plus the chosen language and sample rate. Audio goes device → Transcribe directly; the server never proxies audio.
- Segments flow back through `POST /api/recordings/:id/live/segments` (batched, idempotent by `(recordingId, startMs, endMs, hash)`), writing the rows the existing SSE already serves, so the web live view works unchanged.
- **The live result REPLACES the batch ASR pass for that recording** (set `asrProvider = 'transcribe-streaming'` and skip the batch transcription step). Running both doubles the cost (the owner's Oct 13 notes put it at roughly $0.61 → $1.17 per 24-minute meeting; not independently verified). Diarization/summary steps still run on the stitched transcript.
- `EventSource` cannot send an `Authorization` header: either accept a short-lived signed query token on `/live`, or the apps use the `?poll=1` JSON form (works with bearer today after M1).

Open: language handling, speaker labels from streaming vs batch diarization, what happens when the stream drops mid-meeting (resume vs fall back to batch for the remainder).

## 2. On-device AI results

`POST /api/recordings/:id/ingest` accepts a client-produced analysis (`generatedBy: { kind: 'on_device', model, version }`,
`transcript?`, `summary?`, `tasks?`) and writes the same `Analysis/Transcript/TranscriptSegment/Summary/AnalysisTask` rows
the cloud pipeline writes. `Analysis` has no provenance column: add `provenance JSONB NULL` (additive) so downstream
readers (search, exports, quality review) can tell on-device from cloud output. Gate behind an org flag (`getOrgFlags`)
and require explicit opt-in per recording. Open: model size and OS limits (to be researched), quality bar, whether on-device
output may skip the cloud pass.
