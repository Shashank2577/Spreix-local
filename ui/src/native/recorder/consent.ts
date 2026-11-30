/**
 * The recording notice shown before the app records people (docs/handoff/backend/03-consent.md).
 *
 * PLACEHOLDER WORDING: the owner deferred the real text and per-jurisdiction rules. The mechanism is final (shown first,
 * acknowledged explicitly, stored verbatim with its version on the server); only these strings change later. Bumping
 * NOTICE_VERSION when the text changes is what lets the evidence say which wording was shown.
 */
import type { ConsentRequest } from '@/native/upload/api';

export const NOTICE_VERSION = 'v0-placeholder-2026-10';
export const NOTICE_TITLE = 'Tell everyone you are recording';
export const NOTICE_BODY =
  'Spreix will record and transcribe this conversation. Before you start, tell everyone who is present that it is being recorded, and stop if anyone objects.';
export const NOTICE_CHECKBOX = 'I have told everyone present that this conversation is being recorded.';

/** What the server stores as the proof text for an acknowledgement given BEFORE recording. */
export const NOTICE_MESSAGE = `${NOTICE_BODY} ${NOTICE_CHECKBOX}`;

export const ATTESTATION_VERSION = 'v0-placeholder-attest-2026-10';
export const ATTESTATION_MESSAGE = 'I confirm that everyone present was told this conversation was being recorded.';

export function acknowledgedBeforeRecording(now: Date, locale?: string): ConsentRequest {
  return {
    method: 'in_app_notice',
    status: 'posted',
    message: NOTICE_MESSAGE,
    noticeVersion: NOTICE_VERSION,
    noticedAt: now.toISOString(),
    ...(locale ? { locale } : {}),
  };
}

/** For a recording that was recovered after a crash and whose original acknowledgement is unknown. Weaker evidence, labelled as such. */
export function attestedAfterTheFact(now: Date, locale?: string): ConsentRequest {
  return {
    method: 'in_person_attested',
    status: 'posted',
    message: ATTESTATION_MESSAGE,
    noticeVersion: ATTESTATION_VERSION,
    noticedAt: now.toISOString(),
    ...(locale ? { locale } : {}),
  };
}
