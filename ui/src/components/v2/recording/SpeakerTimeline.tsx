'use client';

// ── types ────────────────────────────────────────────────────────────────────

export interface SpeakerTimelineEntry {
  id: string;
  name: string;
  speakingTimeSeconds?: number;
  color: string; // hex or css color
}

interface SpeakerTimelineProps {
  speakers: SpeakerTimelineEntry[];
  /** Total meeting duration in seconds — used to compute talk-time widths */
  durationSeconds?: number | null;
}

// ── color palette (deterministic from speaker index) ──────────────────────────

const SPEAKER_COLORS = [
  '#E26B5E',
  '#5BA178',
  '#7B8AC9',
  '#A88D5B',
  '#9A9A8E',
  '#C97BB8',
  '#5BB8C9',
  '#C9A85B',
];

export function speakerColor(index: number): string {
  return SPEAKER_COLORS[index % SPEAKER_COLORS.length];
}

// ── helpers ──────────────────────────────────────────────────────────────────

function pct(value: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((value / total) * 100);
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

// ── component ────────────────────────────────────────────────────────────────

/**
 * SpeakerTimeline — horizontal colour-coded talk-time bar + speaker chips.
 *
 * This is visual-only in Slice 1 (static proportional widths from
 * speakingTimeSeconds; no real-time seek integration).
 * Seek-to-speaker-segment is deferred to the polish phase.
 */
export function SpeakerTimeline({ speakers, durationSeconds }: SpeakerTimelineProps) {
  if (!speakers || speakers.length === 0) return null;

  // Compute total speaking time for proportional widths
  const totalSpeaking = speakers.reduce((acc, s) => acc + (s.speakingTimeSeconds ?? 0), 0);
  const totalForPct = totalSpeaking > 0 ? totalSpeaking : (durationSeconds ?? 1);

  return (
    <div
      className="rounded-[var(--r-md)] p-4 space-y-3"
      style={{
        background: 'var(--surface-1)',
        border: '1px solid var(--line)',
      }}
    >
      <p
        className="text-[11px] font-medium uppercase tracking-wide"
        style={{ color: 'var(--ink-3)', fontFamily: 'var(--font-v2-sans)' }}
      >
        Who said what, and when
      </p>

      {/* Segmented bar */}
      <div
        className="w-full overflow-hidden flex gap-0.5"
        style={{ height: 14, borderRadius: 'var(--r-sm)' }}
      >
        {speakers.map((speaker, i) => {
          const width = totalSpeaking > 0
            ? pct(speaker.speakingTimeSeconds ?? 0, totalForPct)
            : Math.floor(100 / speakers.length);
          return (
            <div
              key={speaker.id}
              title={`${speaker.name} · ${width}%`}
              style={{
                width: `${width}%`,
                background: speaker.color || speakerColor(i),
                opacity: 0.85,
                borderRadius: 3,
                flexShrink: 0,
                minWidth: 4,
              }}
            />
          );
        })}
      </div>

      {/* Speaker chips */}
      <div className="flex flex-wrap gap-2 pt-1">
        {speakers.map((speaker, i) => {
          const spkPct = totalSpeaking > 0
            ? pct(speaker.speakingTimeSeconds ?? 0, totalForPct)
            : Math.floor(100 / speakers.length);
          const color = speaker.color || speakerColor(i);
          return (
            <div
              key={speaker.id}
              className="flex items-center gap-1.5 rounded-[var(--r-pill)] px-2.5 py-1 cursor-pointer transition-colors"
              style={{
                background: 'var(--surface-2)',
                fontFamily: 'var(--font-v2-sans)',
                fontSize: 12,
                color: 'var(--ink-2)',
              }}
              title={`${speaker.name} · ${spkPct}% talk time`}
            >
              {/* Avatar */}
              <span
                className="inline-flex items-center justify-center rounded-full text-white shrink-0"
                style={{
                  width: 20,
                  height: 20,
                  fontSize: 9,
                  fontWeight: 600,
                  background: color,
                }}
              >
                {initials(speaker.name)}
              </span>
              <span style={{ color: 'var(--ink-2)' }}>{speaker.name}</span>
              <span style={{ color: 'var(--ink-3)', fontFamily: 'var(--font-v2-mono)', fontSize: 11 }}>
                · {spkPct}%
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
