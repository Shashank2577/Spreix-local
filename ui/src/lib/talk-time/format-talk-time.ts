/**
 * Talk-time compaction for the recording-detail bar/card (roadmap P4 · W1
 * item 3). GET /api/recordings/[id]/talk-time returns one row per speaker,
 * unbounded — a meeting with a dozen participants would otherwise render a
 * wall of slivers in a "compact" bar. This caps the segment count, folding
 * the tail into a single "+N more" bucket, and formats durations for display.
 *
 * Pure and framework-free so it's usable from both the v2 bar and the v1
 * card without duplicating the bucketing logic.
 */

export interface TalkTimeSpeakerInput {
  speakerLabel: string;
  displayName: string;
  seconds: number;
  percent: number;
}

export interface CompactTalkTimeSegment {
  key: string;
  label: string;
  seconds: number;
  percent: number;
  durationLabel: string;
}

/** Segments shown individually before the rest collapse into "+N more". */
const MAX_SEGMENTS = 5;

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

/**
 * Compacts a full talk-time breakdown into at most MAX_SEGMENTS display
 * segments. Assumes `speakers` is already sorted descending by seconds, as
 * the /talk-time endpoint returns it — the tail folded into "+N more" is
 * whatever comes after the top (MAX_SEGMENTS - 1) speakers.
 */
export function compactTalkTimeSegments(
  speakers: TalkTimeSpeakerInput[]
): CompactTalkTimeSegment[] {
  if (!speakers || speakers.length === 0) return [];

  const toSegment = (s: TalkTimeSpeakerInput): CompactTalkTimeSegment => ({
    key: s.speakerLabel,
    label: s.displayName,
    seconds: s.seconds,
    percent: s.percent,
    durationLabel: formatDuration(s.seconds),
  });

  if (speakers.length <= MAX_SEGMENTS) {
    return speakers.map(toSegment);
  }

  const top = speakers.slice(0, MAX_SEGMENTS - 1);
  const rest = speakers.slice(MAX_SEGMENTS - 1);
  const restSeconds = rest.reduce((acc, s) => acc + s.seconds, 0);
  const restPercent = Math.round(rest.reduce((acc, s) => acc + s.percent, 0) * 10) / 10;

  return [
    ...top.map(toSegment),
    {
      key: '__others__',
      label: `+${rest.length} more`,
      seconds: restSeconds,
      percent: restPercent,
      durationLabel: formatDuration(restSeconds),
    },
  ];
}
