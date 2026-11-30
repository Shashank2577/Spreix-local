/**
 * Shared REST API + webhook reference content (roadmap 40 · J3).
 *
 * One source for both settings surfaces — the v1 api-docs page and the v2
 * WebhooksSection — so the documented endpoint list, error codes and
 * verification snippet cannot say two different things in two places.
 *
 * The verification snippet is covered by signature.test.ts: the constants it
 * quotes (header name, tolerance) are asserted against the real
 * implementation, so a change to the scheme fails the build rather than
 * silently leaving customers with wrong instructions.
 */

import { DEFAULT_TOLERANCE_SECONDS, DELIVERY_HEADER, SIGNATURE_HEADER } from './signature';
import { describeRetryWindow, WEBHOOK_LOG_RETENTION_DAYS } from './schedule';
import { RATE_LIMIT_PER_MINUTE } from '@/lib/api-v1/rate-limit-constants';
import { MAX_PAGE_SIZE } from '@/lib/api-v1/serializers';
import { logger } from '@/lib/logger';

export interface ApiEndpointDoc {
  method: 'GET' | 'POST';
  path: string;
  /** Which key permission the endpoint requires. */
  scope: 'read' | 'write';
  description: string;
}

export const V1_ENDPOINTS: ApiEndpointDoc[] = [
  {
    method: 'GET',
    path: '/api/v1/meetings',
    scope: 'read',
    description:
      'List meetings, newest first. Query: limit (1–100), cursor, projectId, createdAfter, createdBefore.',
  },
  {
    method: 'GET',
    path: '/api/v1/meetings/{id}',
    scope: 'read',
    description: 'One meeting with its summary and participants.',
  },
  {
    method: 'GET',
    path: '/api/v1/meetings/{id}/transcript',
    scope: 'read',
    description:
      'Timed, speaker-attributed segments. Corrected text is returned when a segment was edited.',
  },
  {
    method: 'GET',
    path: '/api/v1/meetings/{id}/action-items',
    scope: 'read',
    description: 'AI-extracted action items. Query: status (pending|in_progress|completed).',
  },
  {
    method: 'GET',
    path: '/api/v1/search?q=',
    scope: 'read',
    description: 'Search meetings, projects, documents, transcript passages and facts.',
  },
  {
    method: 'POST',
    path: '/api/v1/tasks',
    scope: 'write',
    description:
      'Create a task. Body: title, description?, status?, priority?, dueDate?, projectId?, meetingId?.',
  },
  {
    method: 'POST',
    path: '/api/v1/meetings/join',
    scope: 'write',
    description:
      'Send the recording bot into a live meeting. Body: meetingUrl, botName?, timezone?. 402 when the plan quota is exhausted.',
  },
];

export interface ErrorCodeDoc {
  status: number;
  code: string;
  meaning: string;
}

export const V1_ERROR_CODES: ErrorCodeDoc[] = [
  { status: 401, code: 'unauthorized', meaning: 'Missing, malformed, revoked or expired key.' },
  { status: 403, code: 'forbidden', meaning: 'The key lacks the permission this endpoint needs.' },
  { status: 404, code: 'not_found', meaning: 'No such resource, or it belongs to another user.' },
  { status: 402, code: 'quota_exceeded', meaning: 'The plan quota is exhausted. Includes a quota block.' },
  { status: 422, code: 'invalid_request', meaning: 'The request parsed but a value is unusable.' },
  { status: 429, code: 'rate_limited', meaning: 'Per-key rate limit exceeded. Honour Retry-After.' },
  { status: 502, code: 'upstream_error', meaning: 'A service this endpoint depends on failed.' },
];

/** The auth example; `appUrl` is this environment's APP_URL (never a hosted default). */
export function authSnippet(appUrl: string): string {
  return `curl ${appUrl.replace(/\/+$/, '')}/api/v1/meetings?limit=10 \\
  -H "Authorization: Bearer sk_your_api_key_here"`;
}

export const ERROR_ENVELOPE_SNIPPET = `{
  "error": {
    "code": "not_found",
    "message": "Meeting not found"
  }
}`;

export const RATE_LIMIT_NOTE = `Each API key may make ${RATE_LIMIT_PER_MINUTE} requests per minute. A 429 response carries Retry-After (seconds). List endpoints return at most ${MAX_PAGE_SIZE} rows per page — paginate with the nextCursor value.`;

/**
 * Reference verification code handed to customers.
 *
 * Two details do the real work and are easy to get wrong, so they are called
 * out in the snippet itself: the RAW body must be signed (not re-serialized
 * JSON), and the comparison must be timing-safe.
 */
export const WEBHOOK_VERIFY_SNIPPET = `const crypto = require('crypto');

// Spreix signs: \`\${timestamp}.\${rawBody}\` with HMAC-SHA256.
// Header: ${SIGNATURE_HEADER}: t=<unix seconds>,v1=<hex>
function verifySpreixWebhook(rawBody, header, secret) {
  if (!header) return false;

  const parts = Object.fromEntries(
    header.split(',').map((p) => {
      const i = p.indexOf('=');
      return [p.slice(0, i).trim(), p.slice(i + 1).trim()];
    })
  );

  const timestamp = Number(parts.t);
  if (!Number.isInteger(timestamp)) return false;

  // Reject replays: refuse anything older or newer than ${DEFAULT_TOLERANCE_SECONDS} seconds.
  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - timestamp) > ${DEFAULT_TOLERANCE_SECONDS}) return false;

  const expected = crypto
    .createHmac('sha256', secret)
    .update(\`\${timestamp}.\${rawBody}\`)
    .digest();
  const received = Buffer.from(parts.v1 || '', 'hex');

  if (received.length !== expected.length) return false;
  return crypto.timingSafeEqual(received, expected);
}

// Express: capture the RAW body — re-serializing parsed JSON changes the
// bytes and the signature will never match.
app.post(
  '/spreix-webhook',
  express.raw({ type: 'application/json' }),
  (req, res) => {
    const raw = req.body.toString('utf8');
    if (!verifySpreixWebhook(raw, req.get('${SIGNATURE_HEADER}'), process.env.SPREIX_WEBHOOK_SECRET)) {
      return res.status(400).send('invalid signature');
    }

    const event = JSON.parse(raw);
    logger.info(event.event, event.data);

    // Reply 2xx fast: any other answer counts as a failed attempt and is retried.
    // Dedupe on the ${DELIVERY_HEADER} header (req.get('${DELIVERY_HEADER}')): the same
    // event can arrive more than once, always with the same id.
    res.sendStatus(200);
  }
);`;

/**
 * What Settings → Webhooks tells a customer about retries. Built from
 * ./schedule.ts so the copy cannot drift from the behaviour; asserted in
 * signature.test.ts.
 */
export const WEBHOOK_RETRY_NOTE = `${describeRetryWindow()} Each retry is signed again when it is sent, so the ${DEFAULT_TOLERANCE_SECONDS / 60}-minute freshness check passes at every attempt; do not widen it. Delivery is at least once, so treat the ${DELIVERY_HEADER} header as an idempotency key. If every attempt fails, your workspace owners and admins are notified, and the delivery stays in the delivery log for ${WEBHOOK_LOG_RETENTION_DAYS} days, where you can resend it.`;

export const WEBHOOK_PAYLOAD_SNIPPET = `{
  "id": "b31f0c2e-8a4d-4f21-9c77-5d2f1a0e4b93",
  "event": "analysis.completed",
  "createdAt": "2026-09-05T14:03:11.482Z",
  "data": {
    "meetingId": "0f8c1d3a-6b52-4e19-8f3c-7a9d2e5b1c04",
    "title": "Weekly product sync",
    "durationSeconds": 1832
  }
}`;

/** Documented follow-up, not built (roadmap 40 · J3). */
export const ZAPIER_NOTE =
  'A Zapier app is a planned follow-up. It needs a stable public API URL and an OAuth flow for Zapier to authorize accounts on a user’s behalf — API keys alone are not sufficient for Zapier’s app review. Until then, use these webhooks with Zapier’s "Catch Raw Hook" trigger, which gives you the raw body needed to verify the signature.';
