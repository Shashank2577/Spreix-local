/**
 * Why did the bot stop recording? The terminal lifecycle.v1 event carries a
 * completion_reason, persisted on Recording.endReason (migration
 * 20261008200001). Every clean end maps to the same `processing` status, so
 * this is the only place the page can say "everyone had left" rather than
 * leaving the user to wonder whether the recording was cut short by a fault.
 *
 * 'stopped' is stored only when the user asked for the stop (Recording.stopRequestedAt);
 * any other SIGTERM-driven end is 'stopped_by_system' (lib/bot-lifecycle-transitions.ts).
 *
 * Only reasons that explain an END of a recording are labelled here. Join
 * failures (never admitted, declined, could not authenticate) keep their own
 * wording through Recording.errorMessage and the BotFailureNotice.
 */

export interface EndReasonNotice {
  /** The short headline, e.g. "Meeting ended". */
  label: string;
  /** One sentence of context, always safe to show. */
  detail: string;
}

const NOTICES: Record<string, EndReasonNotice> = {
  left_alone: {
    label: 'Bot left: everyone else had left',
    detail: 'The bot was the only participant for several minutes, so it left and saved the recording.',
  },
  startup_alone: {
    label: 'Bot left: no one else was in the meeting',
    detail: 'Nobody joined the meeting, so the bot left and saved what it had.',
  },
  evicted: {
    label: 'Removed by host',
    detail: 'A participant removed the bot from the meeting. Everything recorded up to that point was saved.',
  },
  meeting_ended: {
    label: 'Meeting ended',
    detail: 'The host ended the meeting, so the bot left right away and saved the recording.',
  },
  max_bot_time_exceeded: {
    label: 'Time limit reached',
    detail: 'The bot reached the maximum recording length, left the meeting and saved everything up to that point.',
  },
  stopped: {
    label: 'Stopped by you',
    detail: 'You stopped the recording. The bot left the meeting and saved what it had.',
  },
  // Not requested by the user: a deploy or restart, a safety timeout reaping a stuck bot, or the
  // hosting platform replacing its machine. The bot still left cleanly and saved what it had.
  stopped_by_system: {
    label: 'Stopped by Spreix',
    detail:
      "The recording was ended by Spreix, not by you (a restart, maintenance or a safety timeout). The bot left the meeting and saved what it had.",
  },
};

/** The notice for a stored endReason, or null when there is none to show (unknown, or a join failure). */
export function endReasonNotice(reason: string | null | undefined): EndReasonNotice | null {
  if (!reason) return null;
  // hasOwn, not `in`/index: 'constructor' and 'toString' must not resolve to a notice.
  return Object.hasOwn(NOTICES, reason) ? NOTICES[reason] : null;
}
