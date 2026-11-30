/**
 * How the meeting ended, for a recording the bot DID make: "Bot left:
 * everyone else had left", "Removed by host", "Meeting ended", "Time limit
 * reached", "Stopped by you". Quiet, informational — not a failure notice
 * (BotFailureNotice owns those). Renders nothing when the recording has no
 * stored reason (older recordings, uploads, join failures).
 */

import { Info } from 'lucide-react';
import { endReasonNotice } from '@/lib/recording-end-reason';

interface EndReasonNoticeProps {
  status: string | null | undefined;
  endReason: string | null | undefined;
}

/** Statuses of a recording that exists: the bot was in the meeting and uploaded. */
const RECORDED_STATUSES = new Set(['processing', 'completed']);

export function EndReasonNotice({ status, endReason }: EndReasonNoticeProps) {
  if (!status || !RECORDED_STATUSES.has(status)) return null;
  const notice = endReasonNotice(endReason);
  if (!notice) return null;

  return (
    <div
      role="status"
      data-testid="end-reason-notice"
      className="flex items-start gap-2.5 rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--surface-1)] px-4 py-3"
    >
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ink-3)]" aria-hidden="true" />
      <p className="text-[13px] leading-5 text-[var(--ink-2)]">
        <span className="font-medium text-[var(--ink-1)]">{notice.label}.</span> {notice.detail}
      </p>
    </div>
  );
}
