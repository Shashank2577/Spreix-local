/**
 * Org webhook event catalogue (roadmap 40 · J2).
 *
 * Event names are a published contract — an endpoint subscribes by exact
 * string, so renaming one silently stops delivering to every existing
 * subscriber. Add new events; never rename or repurpose these.
 */

export const WEBHOOK_EVENTS = [
  /** A meeting finished recording and the file landed in storage. */
  'recording.completed',
  /** The analysis pipeline finished: transcript, summary and tasks exist. */
  'analysis.completed',
  /** A human approved an agent-generated document in the outbox. */
  'agent.document.approved',
] as const;

export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

export function isWebhookEvent(value: string): value is WebhookEvent {
  return (WEBHOOK_EVENTS as readonly string[]).includes(value);
}

/** Human-readable labels for the settings UI. */
export const WEBHOOK_EVENT_LABELS: Record<WebhookEvent, string> = {
  'recording.completed': 'Recording completed',
  'analysis.completed': 'Analysis completed',
  'agent.document.approved': 'Agent document approved',
};

export const WEBHOOK_EVENT_DESCRIPTIONS: Record<WebhookEvent, string> = {
  'recording.completed': 'Fires when a meeting finishes and its recording is stored.',
  'analysis.completed':
    'Fires when transcription, summary and action items are ready for a meeting.',
  'agent.document.approved':
    'Fires when someone approves an agent-generated document in the outbox.',
};

/**
 * The envelope every delivery carries. `data` is event-specific and always an
 * object, so a receiver can add fields without a shape change.
 */
export interface WebhookPayload {
  /** Unique per delivery attempt group — use it to dedupe on the receiver. */
  id: string;
  event: WebhookEvent;
  /** ISO-8601 UTC. When the event happened, not when it was delivered. */
  createdAt: string;
  data: Record<string, unknown>;
}
