import { isLocal } from '@/lib/local';
/**
 * What the live page says for each recording status.
 *
 * The page used to treat every non-live status as "over" and print
 * "Recording ended. The full analysis is being generated." — forever — for a
 * bot that failed, was never admitted, or a recording that was deleted
 * (go-live finding 100). Every RecordingStatus now has its own wording, and
 * the two bot failures offer a retry.
 */

import type { RecordingStatus } from '@/types/prisma-enums';

export interface LiveStatusView {
  /** Header pill. */
  badge: string;
  tone: 'live' | 'neutral' | 'danger';
  /** Status line above the feed. */
  line: string;
  /** Still joining/recording: the clock ticks and the feed streams. */
  inFlight: boolean;
  /** The meeting produced (or will produce) an analysis worth opening. */
  hasAnalysis: boolean;
  /** The bot never recorded: offer to send it again. */
  canRetry: boolean;
}

const VIEWS: Record<RecordingStatus, LiveStatusView> = {
  joining: {
    badge: 'Joining',
    tone: 'live',
    line: 'Bot is joining the meeting — transcript starts once recording begins.',
    inFlight: true,
    hasAnalysis: false,
    canRetry: false,
  },
  recording: {
    badge: 'Live',
    tone: 'live',
    line: isLocal() ? 'Transcribing on this computer as people talk. The final transcript, summary and action items follow when you stop.' : 'Streaming transcript while the bot records. Interim — the final transcript lands after the meeting.',
    inFlight: true,
    hasAnalysis: false,
    canRetry: false,
  },
  processing: {
    badge: 'Ended',
    tone: 'neutral',
    line: 'Recording ended. The full analysis is being generated.',
    inFlight: false,
    hasAnalysis: true,
    canRetry: false,
  },
  completed: {
    badge: 'Ended',
    tone: 'neutral',
    line: 'Recording ended. The analysis is ready.',
    inFlight: false,
    hasAnalysis: true,
    canRetry: false,
  },
  failed: {
    badge: 'Failed',
    tone: 'danger',
    line: 'The bot could not record this meeting.',
    inFlight: false,
    hasAnalysis: false,
    canRetry: true,
  },
  not_admitted: {
    badge: 'Not admitted',
    tone: 'danger',
    line: 'The bot was not let into the meeting, so nothing was recorded.',
    inFlight: false,
    hasAnalysis: false,
    canRetry: true,
  },
  deleted: {
    badge: 'Deleted',
    tone: 'neutral',
    line: 'This recording was deleted.',
    inFlight: false,
    hasAnalysis: false,
    canRetry: false,
  },
};

const CONNECTING: LiveStatusView = {
  badge: 'Connecting',
  tone: 'neutral',
  line: 'Connecting to the meeting…',
  inFlight: true,
  hasAnalysis: false,
  canRetry: false,
};

/**
 * @param status  the freshest known Recording.status (stream, else snapshot)
 * @param ended   the stream reported a terminal status
 */
export function liveStatusView(status: string | null, ended: boolean): LiveStatusView {
  // hasOwn, not `in`: 'constructor' / 'toString' are "in" every object literal.
  if (status && Object.hasOwn(VIEWS, status)) return VIEWS[status as RecordingStatus];
  // Unknown or not-yet-known status: if the stream already closed, the
  // meeting is over but we can't say how — point at the recording page.
  return ended ? VIEWS.processing : CONNECTING;
}

/**
 * What to tell the user when the bot never recorded (failed / not_admitted):
 * the stored reason, else the status's own line. null for every other status —
 * there is nothing to retry. Shared by the live page and the recording page.
 */
export function botFailureMessage(
  status: string | null,
  errorMessage: string | null | undefined,
): string | null {
  const view = liveStatusView(status, true);
  if (!view.canRetry) return null;
  return errorMessage?.trim() || view.line;
}
