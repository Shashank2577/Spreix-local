/**
 * Live transcript helpers (roadmap 23 · E2/E3).
 *
 * Pure functions shared by the chunk-ingest webhook
 * (/api/webhooks/recording-chunk), the SSE live route
 * (/api/recordings/[id]/live) and their tests. No Prisma/Next imports here —
 * everything operates on plain rows/DTOs so it stays unit-testable.
 */

/** Recording.status values where the meeting is still in flight. Every other
 *  enum value (processing, completed, failed, not_admitted, deleted) is
 *  terminal for the live feed: no further segments can arrive, so the SSE
 *  stream emits `done` and closes. */
const LIVE_ACTIVE_STATUSES = new Set(['joining', 'recording']);

export function isLiveTerminalStatus(status: string): boolean {
  return !LIVE_ACTIVE_STATUSES.has(status);
}

/** Serialize one SSE frame. Multi-line data is not produced here (JSON.stringify
 *  never emits raw newlines), but guard anyway — a raw \n would split the frame.
 *  `id` (when given) becomes the browser's Last-Event-ID, which EventSource
 *  sends back by itself when it reconnects. */
export function serializeSSE(event: string, data: unknown, id?: string): string {
  const json = JSON.stringify(data) ?? 'null';
  const lines = json.split('\n').map((line) => `data: ${line}`).join('\n');
  const idLine = id ? `id: ${id}\n` : '';
  return `event: ${event}\n${idLine}${lines}\n\n`;
}

/**
 * Keyset position in a recording's live feed: the (startTime, id) of the last
 * segment a client holds. The feed is read in (startTime, id) order and only
 * ever grows at the end — the chunk-ingest route inserts a chunk's rows in one
 * transaction, under a per-recording lock, and only when no row at or past
 * the chunk's start offset exists yet — so "rows after the cursor" is exactly
 * "rows the client has not seen". Unlike skip/take this costs one index range
 * scan per read instead of re-sorting every segment of the meeting.
 */
export interface LiveCursor {
  startTime: number;
  id: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_CURSOR_LENGTH = 200;

/** Opaque, URL- and SSE-id-safe encoding of a cursor (base64url JSON). */
export function encodeLiveCursor(row: LiveCursor): string {
  return Buffer.from(JSON.stringify([row.startTime, row.id])).toString('base64url');
}

/** Decode a cursor from an untrusted source (Last-Event-ID header, query
 *  string). Anything malformed is null — the caller then starts from the top. */
export function decodeLiveCursor(raw: string | null | undefined): LiveCursor | null {
  if (!raw || raw.length > MAX_CURSOR_LENGTH) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    if (!Array.isArray(parsed) || parsed.length !== 2) return null;
    const [startTime, id] = parsed;
    if (typeof startTime !== 'number' || !Number.isFinite(startTime)) return null;
    if (typeof id !== 'string' || !UUID_RE.test(id)) return null;
    return { startTime, id };
  } catch {
    return null;
  }
}

/** Read order of the live feed; must match the keyset in liveSegmentsAfterWhere
 *  and the (recording_id, start_time, id) index. */
export const LIVE_SEGMENT_ORDER = [{ startTime: 'asc' }, { id: 'asc' }] as const;

/** Prisma `where` for a recording's live segments strictly after `cursor` in
 *  LIVE_SEGMENT_ORDER — (startTime, id) > (cursor.startTime, cursor.id). The
 *  `gte` bound is what lets Postgres start the index scan at the cursor
 *  instead of reading the recording from the top. */
export function liveSegmentsAfterWhere(recordingId: string, cursor: LiveCursor | null) {
  if (!cursor) return { recordingId };
  return {
    recordingId,
    startTime: { gte: cursor.startTime },
    OR: [{ startTime: { gt: cursor.startTime } }, { id: { gt: cursor.id } }],
  };
}

/** SSE comment frame — keeps proxies from closing an idle connection. */
export function serializeSSEComment(text: string): string {
  return `: ${text}\n\n`;
}

export interface LiveSegmentDTO {
  id: string;
  speakerLabel: string | null;
  speakerName: string | null;
  text: string;
  /** Seconds from recording start (matches the final TranscriptSegment timeline). */
  startTime: number;
  endTime: number | null;
  confidence: number | null;
  isFinal: boolean;
  createdAt: string;
}

type LiveSegmentRow = {
  id: string;
  speakerLabel: string | null;
  speakerName: string | null;
  text: string;
  startTime: number;
  endTime: number | null;
  confidence: number | null;
  isFinal: boolean;
  createdAt: Date;
};

export function toLiveSegmentDTO(row: LiveSegmentRow): LiveSegmentDTO {
  return {
    id: row.id,
    speakerLabel: row.speakerLabel,
    speakerName: row.speakerName,
    text: row.text,
    startTime: row.startTime,
    endTime: row.endTime,
    confidence: row.confidence,
    isFinal: row.isFinal,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Insightstream speaker-context carry (see insightstream
 *  lib/transcription-prompt.ts buildPreviousChunkContext): the named speakers
 *  established so far + the tail of the transcript, so chunk N+1 keeps the same
 *  speaker identities instead of re-guessing them per chunk. */
export interface SpeakerCarry {
  speakers: Array<{ label: string; inferredName: string }>;
  tailText: string;
}

const SPEAKER_CARRY_MAX = 8;
const TAIL_CHARS = 600;

export function buildSpeakerCarry(
  rows: Array<Pick<LiveSegmentRow, 'speakerLabel' | 'speakerName' | 'text'>>,
): SpeakerCarry | null {
  const byLabel = new Map<string, string>();
  for (const row of rows) {
    // rows come newest-last from the caller — first (oldest) naming wins so a
    // bad late guess cannot rename an established speaker
    if (row.speakerLabel && row.speakerName && !byLabel.has(row.speakerLabel)) {
      byLabel.set(row.speakerLabel, row.speakerName);
    }
  }
  const speakers = Array.from(byLabel.entries())
    .slice(0, SPEAKER_CARRY_MAX)
    .map(([label, inferredName]) => ({ label, inferredName }));

  const tailText = rows
    .slice(-8)
    .map((r) => r.text)
    .join(' ')
    .slice(-TAIL_CHARS);

  if (speakers.length === 0 && !tailText) return null;
  return { speakers, tailText };
}

/** Map insightstream's /transcribe-chunk response (segments already offset onto
 *  the recording timeline) to insertable LiveTranscriptSegment rows. Skips
 *  empty/hallucinated rows (empty text, or annotation-only text). */
export interface ChunkSegment {
  speakerLabel?: string | null;
  text?: string | null;
  startTime?: number | null;
  endTime?: number | null;
  confidence?: number | null;
}

export interface ChunkSpeaker {
  label?: string | null;
  inferredName?: string | null;
}

/** A LiveTranscriptSegment row ready for createMany. */
export interface NewLiveSegment {
  recordingId: string;
  speakerLabel: string | null;
  speakerName: string | null;
  text: string;
  startTime: number;
  endTime: number | null;
  confidence: number | null;
  isFinal: boolean;
}

export function mapChunkSegmentsToRows(
  recordingId: string,
  segments: ChunkSegment[],
  speakers: ChunkSpeaker[],
): NewLiveSegment[] {
  const nameByLabel = new Map<string, string>();
  for (const s of speakers) {
    if (s?.label && s?.inferredName && !nameByLabel.has(s.label)) {
      nameByLabel.set(s.label, s.inferredName);
    }
  }

  const rows: NewLiveSegment[] = [];
  for (const seg of segments) {
    const text = typeof seg?.text === 'string' ? seg.text.trim() : '';
    if (!text) continue;
    if (!Number.isFinite(seg?.startTime ?? NaN)) continue;
    rows.push({
      recordingId,
      speakerLabel: typeof seg.speakerLabel === 'string' ? seg.speakerLabel.slice(0, 100) : null,
      speakerName: seg.speakerLabel ? (nameByLabel.get(seg.speakerLabel) ?? null) : null,
      text,
      startTime: seg.startTime as number,
      endTime: Number.isFinite(seg?.endTime ?? NaN) ? (seg.endTime as number) : null,
      confidence: Number.isFinite(seg?.confidence ?? NaN) ? (seg.confidence as number) : null,
      isFinal: false, // live rows are interim — the final pass stays authoritative
    });
  }
  return rows;
}

/** Recording.participants (Json) → plain name list for the transcription hint.
 *  Tolerates every shape the codebase has stored: plain strings,
 *  {name}, {displayName}, {email}. */
export function participantNamesFromJson(participants: unknown): string[] {
  if (!Array.isArray(participants)) return [];
  const names = participants
    .map((p) => {
      if (typeof p === 'string') return p;
      if (p && typeof p === 'object') {
        const obj = p as { name?: unknown; displayName?: unknown; email?: unknown };
        if (typeof obj.name === 'string' && obj.name.trim()) return obj.name.trim();
        if (typeof obj.displayName === 'string' && obj.displayName.trim()) return obj.displayName.trim();
        if (typeof obj.email === 'string' && obj.email.trim()) return obj.email.trim();
      }
      return null;
    })
    .filter((n): n is string => Boolean(n && n.trim()));
  return Array.from(new Set(names)).slice(0, 20);
}
