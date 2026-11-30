'use client';

/**
 * SharePreview
 *
 * A static visual mockup of what the shared recording view looks like to
 * someone who has received the link but is not yet authenticated.
 *
 * This is intentionally display-only — no API calls required.
 * The transcript lines are blurred to communicate gated access.
 */

import { Eye, Lock } from 'lucide-react';

interface SharePreviewProps {
  recordingTitle: string;
  recordingDate?: string;
  durationMin?: number;
  attendeeCount?: number;
}

const MOCK_TRANSCRIPT_LINES = [
  { speaker: 'Shashank', text: "Let's kick off with the launch timeline." },
  { speaker: 'Maya', text: 'Marketing campaign is staged and ready to go.' },
  { speaker: 'Sam', text: 'Found a regression in the new onboarding flow.' },
];

export function SharePreview({
  recordingTitle,
  recordingDate = 'May 13, 2026',
  durationMin = 62,
  attendeeCount = 5,
}: SharePreviewProps) {
  return (
    <section
      aria-label="Share preview"
      className="rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--surface-1)] p-5"
    >
      <div className="mb-4 flex items-center gap-2">
        <Eye className="h-4 w-4 shrink-0 text-[var(--ink-3)]" />
        <h2 className="text-[13px] font-semibold text-[var(--ink-1)]">
          Preview — what viewers see
        </h2>
      </div>

      {/* Simulated public view card */}
      <div className="overflow-hidden rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-0)]">
        {/* Simulated topbar */}
        <div className="flex items-center gap-2 border-b border-[var(--line)] bg-[var(--surface-1)] px-4 py-2.5">
          <div className="flex h-5 w-5 items-center justify-center rounded-md bg-[var(--accent)] text-[10px] font-bold text-[var(--on-accent)]">
            S
          </div>
          <span className="text-[12px] font-semibold text-[var(--ink-1)]">
            spreix
          </span>
          <span className="ml-auto rounded-full bg-[rgba(255,90,31,0.12)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
            Shared recording
          </span>
        </div>

        {/* Simulated content */}
        <div className="px-4 pb-4 pt-3">
          <p className="mb-1 text-[11px] text-[var(--ink-3)]">
            {recordingDate} · {durationMin} min · {attendeeCount} attendees
          </p>
          <h3 className="mb-3 text-[16px] font-semibold leading-tight text-[var(--ink-1)]">
            {recordingTitle}
          </h3>

          {/* Blurred transcript lines */}
          <div className="mb-3 space-y-1.5">
            {MOCK_TRANSCRIPT_LINES.map((line, i) => (
              <div key={i} className="flex gap-2">
                <span className="w-16 shrink-0 text-[11px] font-medium text-[var(--ink-3)]">
                  {line.speaker}
                </span>
                {i === 0 ? (
                  <span className="text-[12px] text-[var(--ink-2)]">
                    {line.text}
                  </span>
                ) : (
                  <span
                    className="select-none text-[12px] text-[var(--ink-2)]"
                    style={{ filter: 'blur(4px)', userSelect: 'none' }}
                    aria-hidden="true"
                  >
                    {line.text}
                  </span>
                )}
              </div>
            ))}
            <div
              className="select-none text-[11px] text-[var(--ink-3)]"
              style={{ filter: 'blur(3px)' }}
              aria-hidden="true"
            >
              … transcript continues · {durationMin} min
            </div>
          </div>

          {/* Request access CTA */}
          <div className="rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-1)] p-3 text-center">
            <div className="mb-1.5 flex justify-center">
              <Lock className="h-4 w-4 text-[var(--ink-3)]" />
            </div>
            <p className="mb-2 text-[12px] text-[var(--ink-2)]">
              Full transcript and AI analysis are gated.
            </p>
            <button
              type="button"
              disabled
              aria-label="Request access (preview only)"
              className="rounded-[var(--r-sm)] bg-[var(--ink-1)] px-4 py-1.5 text-[12px] font-semibold text-[var(--surface-1)] opacity-80 cursor-default"
            >
              Request access
            </button>
          </div>
        </div>
      </div>

      <p className="mt-2.5 text-[11px] text-[var(--ink-3)]">
        This is a visual preview only. Actual shared view may differ slightly.
      </p>
    </section>
  );
}
