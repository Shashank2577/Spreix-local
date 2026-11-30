/**
 * Response shapes for the public REST API (roadmap 40 · J1).
 *
 * These are a published contract: once a developer ships against them, a
 * renamed field is a breaking change. Keep them decoupled from Prisma row
 * shapes — a column rename must not leak into a customer's integration — and
 * never include a field the caller has no business seeing (storage keys,
 * signed URLs, internal error codes, other users' ids).
 *
 * Dates are always ISO-8601 UTC strings. Absent values are `null`, never
 * omitted, so a typed client can rely on the key existing.
 */

import { effectiveText } from '@/lib/transcript-export';
import type { ConsentSummary } from '@/lib/consent';

// ── meetings ─────────────────────────────────────────────────────────────────

export interface V1Meeting {
  id: string;
  title: string | null;
  platform: string | null;
  status: string;
  meetingUrl: string | null;
  source: string;
  projectId: string | null;
  startedAt: string | null;
  endedAt: string | null;
  durationSeconds: number | null;
  participantCount: number | null;
  createdAt: string;
}

/** Row shape `serializeMeeting` needs — a Prisma `select`, not the full model. */
export interface MeetingRow {
  id: string;
  title: string | null;
  platform: string | null;
  status: string;
  meetingUrl: string | null;
  source: string;
  projectId: string | null;
  startedAt: Date | null;
  endedAt: Date | null;
  durationSeconds: number | null;
  participantCount: number | null;
  createdAt: Date;
}

export const MEETING_SELECT = {
  id: true,
  title: true,
  platform: true,
  status: true,
  meetingUrl: true,
  source: true,
  projectId: true,
  startedAt: true,
  endedAt: true,
  durationSeconds: true,
  participantCount: true,
  createdAt: true,
} as const;

export function serializeMeeting(row: MeetingRow): V1Meeting {
  return {
    id: row.id,
    title: row.title,
    platform: row.platform,
    status: String(row.status),
    meetingUrl: row.meetingUrl,
    source: row.source,
    projectId: row.projectId,
    startedAt: row.startedAt?.toISOString() ?? null,
    endedAt: row.endedAt?.toISOString() ?? null,
    durationSeconds: row.durationSeconds,
    participantCount: row.participantCount,
    createdAt: row.createdAt.toISOString(),
  };
}

export interface V1MeetingDetail extends V1Meeting {
  /** Null until the analysis pipeline has produced a summary. */
  summary: {
    executiveSummary: string | null;
    keyTopics: unknown;
  } | null;
  /** Whether GET /v1/meetings/{id}/transcript will return segments. */
  hasTranscript: boolean;
  participants: V1Participant[];
  /** Whether the people in the meeting were told it was being recorded — see lib/consent.ts. */
  consent: ConsentSummary;
}

/** `source` is how the participant was identified: calendar, platform, ai_inferred, manual. */
export interface V1Participant {
  name: string;
  email: string | null;
  source: string;
}

export interface MeetingDetailExtras {
  summary: { executiveSummary: string | null; keyTopics: unknown } | null;
  hasTranscript: boolean;
  participants: V1Participant[];
  consent: ConsentSummary;
}

export function serializeMeetingDetail(
  row: MeetingRow,
  extras: MeetingDetailExtras,
): V1MeetingDetail {
  return { ...serializeMeeting(row), ...extras };
}

// ── transcript ───────────────────────────────────────────────────────────────

export interface V1TranscriptSegment {
  id: string;
  /** Seconds from the start of the recording. */
  startTime: number;
  endTime: number;
  /** The user-corrected text when the segment was edited, else the ASR text. */
  text: string;
  /** True when a human corrected this segment — the raw ASR text is not exposed. */
  edited: boolean;
  speaker: string | null;
  confidence: number | null;
}

export interface TranscriptSegmentRow {
  id: string;
  startTime: number;
  endTime: number;
  text: string;
  editedText: string | null;
  confidence: number | null;
  speaker: {
    speakerLabel: string;
    inferredName: string | null;
    userRenamedTo: string | null;
  } | null;
}

export const TRANSCRIPT_SEGMENT_SELECT = {
  id: true,
  startTime: true,
  endTime: true,
  text: true,
  editedText: true,
  confidence: true,
  speaker: {
    select: { speakerLabel: true, inferredName: true, userRenamedTo: true },
  },
} as const;

/**
 * Best available name for a speaker: an explicit user rename wins over the
 * model's inference, which wins over the raw "Speaker 2" label.
 */
export function speakerName(speaker: TranscriptSegmentRow['speaker']): string | null {
  if (!speaker) return null;
  return speaker.userRenamedTo ?? speaker.inferredName ?? speaker.speakerLabel;
}

export function serializeTranscriptSegment(row: TranscriptSegmentRow): V1TranscriptSegment {
  return {
    id: row.id,
    startTime: row.startTime,
    endTime: row.endTime,
    // effectiveText is the single rule for edited-vs-ASR text across every
    // export path (roadmap 31 · H4). Do not inline `editedText ?? text` here.
    text: effectiveText(row),
    edited: row.editedText !== null,
    speaker: speakerName(row.speaker),
    confidence: row.confidence,
  };
}

// ── action items ─────────────────────────────────────────────────────────────

export interface V1ActionItem {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string | null;
  dueDate: string | null;
  /** The phrase the due date was parsed from, e.g. "end of week". */
  dueDateRaw: string | null;
  confidence: number | null;
  owner: string | null;
  createdAt: string;
}

export interface ActionItemRow {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string | null;
  dueDate: Date | null;
  dueDateRaw: string | null;
  confidence: number | null;
  createdAt: Date;
  ownerEntity: { name: string } | null;
}

export const ACTION_ITEM_SELECT = {
  id: true,
  title: true,
  description: true,
  status: true,
  priority: true,
  dueDate: true,
  dueDateRaw: true,
  confidence: true,
  createdAt: true,
  ownerEntity: { select: { name: true } },
} as const;

export function serializeActionItem(row: ActionItemRow): V1ActionItem {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    dueDate: row.dueDate?.toISOString() ?? null,
    dueDateRaw: row.dueDateRaw,
    confidence: row.confidence,
    owner: row.ownerEntity?.name ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

// ── tasks ────────────────────────────────────────────────────────────────────

export interface V1Task {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string | null;
  dueDate: string | null;
  projectId: string | null;
  createdAt: string;
}

export interface TaskRow {
  id: string;
  userTitle: string | null;
  userNotes: string | null;
  userStatus: string;
  userPriority: string | null;
  userDueDate: Date | null;
  projectId: string | null;
  createdAt: Date;
}

export function serializeTask(row: TaskRow): V1Task {
  return {
    id: row.id,
    title: row.userTitle ?? 'Untitled task',
    description: row.userNotes,
    status: row.userStatus,
    priority: row.userPriority,
    dueDate: row.userDueDate?.toISOString() ?? null,
    projectId: row.projectId,
    createdAt: row.createdAt.toISOString(),
  };
}

// ── pagination ───────────────────────────────────────────────────────────────

export const MAX_PAGE_SIZE = 100;
export const DEFAULT_PAGE_SIZE = 25;

export interface V1Page<T> {
  data: T[];
  /** Pass back as `?cursor=` to fetch the next page; null on the last page. */
  nextCursor: string | null;
  hasMore: boolean;
}

/**
 * Turn an over-fetched row list into a page.
 *
 * Callers must `take: limit + 1` — the extra row is what proves another page
 * exists without a second COUNT query.
 */
export function paginate<Row extends { id: string }, Out>(
  rows: Row[],
  limit: number,
  serialize: (row: Row) => Out,
): V1Page<Out> {
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  return {
    data: page.map(serialize),
    nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
    hasMore,
  };
}
