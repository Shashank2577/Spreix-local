/**
 * Transcript/document passages from the vector store (Onyx), resolved to the
 * Spreix record they came from. Pure — safe to import from client components.
 *
 * Onyx's own ids are ours with a prefix (lib/onyx/push-transcript.ts writes
 * `spreix-rec-<recordingId>`, lib/onyx/push-document.ts `spreix-doc-<docId>`).
 * The search mappers used to keep only that raw id, so ⌘K sent every
 * "From transcripts" hit to /v2/documents/spreix-rec-<uuid> — a URL the
 * documents route rejects, i.e. a broken page every time (go-live finding 93).
 */

import type { OnyxSearchResult } from '@/lib/onyx/client';

export interface PassageHit {
  /** Onyx's id for the source document (kept as a stable list key). */
  documentId: string;
  content: string;
  score: number;
  /** What the passage was cut from. */
  source: 'recording' | 'document';
  /** The Spreix recording or document id the passage belongs to. */
  sourceId: string;
  /** Recording passages: where in the meeting the passage starts, if known. */
  startSeconds: number | null;
  /** Human-readable source name, when the vector store returned one. */
  sourceTitle: string | null;
}

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const RECORDING_ID_RE = new RegExp(`^spreix-rec-(${UUID})$`, 'i');
const DOCUMENT_ID_RE = new RegExp(`^spreix-doc-(${UUID})$`, 'i');
const BARE_UUID_RE = new RegExp(`^${UUID}$`, 'i');

/**
 * The transcript we ingest is one line per chunk, `[<seconds>s] Speaker: …`
 * (push-transcript.ts). Onyx re-chunks it, so a passage carries the markers of
 * the lines it spans; the first one is where the passage starts.
 */
export function passageStartSeconds(content: string): number | null {
  const match = /\[(\d+)s\]/.exec(content);
  return match ? Number(match[1]) : null;
}

function uuidOrNull(value: string | undefined): string | null {
  return value && BARE_UUID_RE.test(value) ? value : null;
}

/**
 * Resolve an Onyx hit to its Spreix source, or null when it cannot be
 * attributed (such a hit cannot be linked or access-checked, so it is dropped).
 *
 * The prefixed id wins; metadata is the fallback for Onyx builds whose
 * `results` shape omits document_id. A document's metadata also carries the
 * recording it was generated from, so metadata.documentId must be checked
 * before metadata.recordingId.
 */
export function toPassage(hit: OnyxSearchResult): PassageHit | null {
  const fromRecordingId = RECORDING_ID_RE.exec(hit.documentId)?.[1] ?? null;
  const fromDocumentId = DOCUMENT_ID_RE.exec(hit.documentId)?.[1] ?? null;
  const metadata = hit.metadata ?? {};

  let source: PassageHit['source'];
  let sourceId: string | null;
  if (fromRecordingId) {
    source = 'recording';
    sourceId = fromRecordingId;
  } else if (fromDocumentId) {
    source = 'document';
    sourceId = fromDocumentId;
  } else if (uuidOrNull(metadata.documentId)) {
    source = 'document';
    sourceId = uuidOrNull(metadata.documentId);
  } else {
    source = 'recording';
    sourceId = uuidOrNull(metadata.recordingId);
  }
  if (!sourceId) return null;

  const startSeconds =
    source === 'recording'
      ? (typeof metadata.startTime === 'number'
          ? Math.floor(metadata.startTime)
          : passageStartSeconds(hit.content))
      : null;

  return {
    documentId: hit.documentId,
    content: hit.content,
    score: hit.score,
    source,
    sourceId,
    startSeconds,
    sourceTitle: metadata.documentName ?? null,
  };
}

/**
 * Where a passage opens: the recording at the passage's moment, or the
 * document. `base` selects the app shell ('/v2' or the legacy '/dashboard').
 */
export function passageHref(
  hit: Pick<PassageHit, 'source' | 'sourceId' | 'startSeconds'>,
  base: '/v2' | '/dashboard' = '/v2',
): string {
  if (hit.source === 'document') return `${base}/documents/${hit.sourceId}`;
  const at = hit.startSeconds !== null && hit.startSeconds > 0 ? `?t=${hit.startSeconds}` : '';
  return `${base}/recordings/${hit.sourceId}${at}`;
}

/**
 * The recording page's `?t=<seconds>` deep link, validated: a positive,
 * finite number of seconds, or null (ignore it).
 */
export function parseStartSeconds(value: string | null | undefined): number | null {
  if (!value || !/^\d+(\.\d+)?$/.test(value)) return null;
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

/** Href for a screen moment (RecordingVisual) at its timestamp. */
export function momentHref(
  moment: { recordingId: string; timestampMs: number },
  base: '/v2' | '/dashboard' = '/v2',
): string {
  const seconds = Math.floor(moment.timestampMs / 1000);
  return `${base}/recordings/${moment.recordingId}${seconds > 0 ? `?t=${seconds}` : ''}`;
}
