/**
 * Recording-consent evidence: the shape shared by the bot's consent webhook,
 * the recording detail API, the public v1 API and the recording page.
 *
 * The bot posts a notice in the meeting chat when it starts recording and
 * reports the outcome (posted or failed) to /api/webhooks/recording-consent,
 * which stores one RecordingConsentNotice row per attempt. This module turns
 * those rows into the single answer a customer, an auditor or a meeting
 * participant actually needs: were the people in this meeting told?
 *
 * It never infers a notice that was not recorded. A recording with no rows —
 * including every recording made before notices existed — reads as
 * "not notified", because that is what the evidence says.
 */

import { z } from 'zod';

export const CONSENT_METHODS = ['meeting_chat'] as const;
export const CONSENT_STATUSES = ['posted', 'failed'] as const;

export type ConsentMethod = (typeof CONSENT_METHODS)[number];
export type ConsentStatus = (typeof CONSENT_STATUSES)[number];

/** Body the meeting-bot POSTs (HMAC-signed) after each notice attempt. */
export const consentNoticePayloadSchema = z.object({
  recordingId: z.string().uuid(),
  method: z.enum(CONSENT_METHODS),
  status: z.enum(CONSENT_STATUSES),
  platform: z.string().max(50).optional(),
  botName: z.string().max(255).optional(),
  message: z.string().min(1).max(2000),
  audienceCount: z.number().int().min(0).max(100_000).nullable().optional(),
  error: z.string().max(2000).optional(),
  noticedAt: z.string().datetime({ offset: true }),
});

export type ConsentNoticePayload = z.infer<typeof consentNoticePayloadSchema>;

export interface ConsentNoticeView {
  method: string;
  status: string;
  platform?: string | null;
  botName?: string | null;
  message: string;
  audienceCount?: number | null;
  error?: string | null;
  noticedAt: Date | string;
}

/**
 *  - notified        a notice was posted in the meeting
 *  - failed          the bot tried and could not post one
 *  - not_notified    the bot recorded with no notice on record
 *  - pending         the bot has not started recording yet
 *  - not_applicable  no bot was present (uploaded / imported file)
 */
export type ConsentState = 'notified' | 'failed' | 'not_notified' | 'pending' | 'not_applicable';

export interface ConsentSummary {
  state: ConsentState;
  /** When the first successful notice was posted. */
  notifiedAt: string | null;
  notices: Array<{
    method: string;
    status: string;
    message: string;
    audienceCount: number | null;
    error: string | null;
    noticedAt: string;
  }>;
}

function iso(d: Date | string): string {
  return typeof d === 'string' ? new Date(d).toISOString() : d.toISOString();
}

export function summarizeConsent(input: {
  source?: string | null;
  status?: string | null;
  notices?: ConsentNoticeView[] | null;
}): ConsentSummary {
  const notices = [...(input.notices ?? [])]
    .sort((a, b) => new Date(a.noticedAt).getTime() - new Date(b.noticedAt).getTime())
    .map((n) => ({
      method: n.method,
      status: n.status,
      message: n.message,
      audienceCount: n.audienceCount ?? null,
      error: n.error ?? null,
      noticedAt: iso(n.noticedAt),
    }));

  const posted = notices.find((n) => n.status === 'posted');
  if (posted) return { state: 'notified', notifiedAt: posted.noticedAt, notices };
  if (notices.length > 0) return { state: 'failed', notifiedAt: null, notices };

  // No bot in the room (uploaded file), or the bot was never let in — nothing
  // was recorded from a live meeting, so there was nobody to notify.
  if ((input.source && input.source !== 'bot') || input.status === 'not_admitted') {
    return { state: 'not_applicable', notifiedAt: null, notices };
  }
  if (input.status === 'joining') {
    return { state: 'pending', notifiedAt: null, notices };
  }
  return { state: 'not_notified', notifiedAt: null, notices };
}
