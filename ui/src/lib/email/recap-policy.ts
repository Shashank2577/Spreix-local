/**
 * Who receives a meeting's post-meeting recap.
 *
 * Two layers decide it, and the stricter one wins:
 *
 *   1. The ORGANIZATION policy (Organization.settings.recapRecipients), set by
 *      an owner/admin:
 *        all_participants  everyone with an email on the meeting (the default)
 *        internal_only     only people inside the organization
 *        owner_only        nobody but the person whose meeting it is
 *      plus Organization.settings.recapIncludeLink (default true): whether
 *      recipients other than the owner get a link to the shared recording, or
 *      only the summary inline.
 *   2. The meeting OWNER's own opt-out (User.settings.notifications
 *      .emailParticipants, default true): a person can keep their meetings'
 *      recaps to themselves even when the organization allows more.
 *
 * Both are read with a code default so an organization or user that never
 * stored the key behaves as "all participants, with a link" — that is the
 * whole point of the default flip: existing accounts change behaviour without
 * a data migration. The old `notifications.shareWithParticipants` key is
 * deliberately NOT read: the settings API wrote it as an explicit `false` for
 * everyone who ever saved a notification preference, so a stored `false`
 * cannot be told apart from "never chose".
 */

export const RECAP_RECIPIENT_MODES = ['all_participants', 'internal_only', 'owner_only'] as const;
export type RecapRecipientMode = (typeof RECAP_RECIPIENT_MODES)[number];

export interface RecapPolicy {
  recipients: RecapRecipientMode;
  includeLink: boolean;
}

export const DEFAULT_RECAP_POLICY: RecapPolicy = {
  recipients: 'all_participants',
  includeLink: true,
};

export function isRecapRecipientMode(value: unknown): value is RecapRecipientMode {
  return typeof value === 'string' && (RECAP_RECIPIENT_MODES as readonly string[]).includes(value);
}

/** The organization's policy from Organization.settings; anything unrecognised falls back to the default. */
export function readRecapPolicy(orgSettings: unknown): RecapPolicy {
  const settings =
    orgSettings && typeof orgSettings === 'object' ? (orgSettings as Record<string, unknown>) : {};
  return {
    recipients: isRecapRecipientMode(settings.recapRecipients)
      ? settings.recapRecipients
      : DEFAULT_RECAP_POLICY.recipients,
    includeLink:
      typeof settings.recapIncludeLink === 'boolean'
        ? settings.recapIncludeLink
        : DEFAULT_RECAP_POLICY.includeLink,
  };
}

/** Whether the meeting owner lets their recaps go to other people. Only an explicit `false` opts out. */
export function readEmailParticipantsPref(userSettings: unknown): boolean {
  if (!userSettings || typeof userSettings !== 'object') return true;
  const notifications = (userSettings as Record<string, unknown>).notifications;
  if (!notifications || typeof notifications !== 'object') return true;
  return (notifications as Record<string, unknown>).emailParticipants !== false;
}
