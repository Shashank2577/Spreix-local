/**
 * Why an automatic run did not produce a draft, in words a person can act on
 * (spec 001 FR-008, SC-005). The codes are what the ledger stores
 * (agent_auto_runs.reason, varchar 60); the activity view, the paused banner and
 * the run modal render describeReason(). A test asserts every code has a
 * message, so a new code cannot ship silent.
 */

export const REASON_CODES = [
  'autonomous_agents_off',
  'plan_limit_reached',
  'per_meeting_cap_reached',
  'agent_unavailable',
  'meeting_deleted',
  'no_transcript',
  'llm_not_configured',
  'generation_failed',
  'enqueue_failed',
  'run_abandoned',
  'nothing_to_draft',
  'connection_missing',
  'router_unavailable',
] as const;

export type ReasonCode = (typeof REASON_CODES)[number];

export interface ReasonDescription {
  message: string;
  /** A place to go to fix it, when there is one. */
  action?: { label: string; href: string };
}

const BILLING_HREF = '/v2/settings?section=billing';

const DESCRIPTIONS: Record<ReasonCode, ReasonDescription> = {
  autonomous_agents_off: {
    message: 'Paused: autonomous agents are switched off for your organization. An admin can turn them on.',
    action: { label: 'Open settings', href: '/v2/settings?section=features' },
  },
  plan_limit_reached: {
    message: 'Skipped: your plan has no AI actions left this month, so the agent did not run.',
    action: { label: 'See billing', href: BILLING_HREF },
  },
  per_meeting_cap_reached: {
    message: 'Skipped: five agents already ran on this meeting, which is the most that run automatically on one meeting.',
  },
  agent_unavailable: {
    message: 'Skipped: this agent was deleted or is no longer available to you, so it could not run.',
    action: { label: 'Review your rules', href: '/v2/agents/auto-run' },
  },
  meeting_deleted: {
    message: 'Skipped: the meeting was deleted before the agent could run.',
  },
  no_transcript: {
    message: 'Skipped: the meeting has no transcript yet, so there was nothing for the agent to read.',
  },
  llm_not_configured: {
    message: 'Failed: no AI provider is configured on this deployment, so the agent could not write a draft. Nothing was charged.',
  },
  generation_failed: {
    message: 'Failed: the AI provider returned an error while writing the draft. Nothing was charged.',
  },
  enqueue_failed: {
    message: 'Failed: the run could not be queued. Nothing was charged; it will be retried.',
  },
  run_abandoned: {
    message: 'Failed: the run was stopped before it finished, because the service was unavailable. Nothing was charged.',
  },
  nothing_to_draft: {
    message: 'The agent ran but found nothing to draft from this meeting. Nothing was charged.',
  },
  connection_missing: {
    message: 'The draft is ready, but the app it posts to is not connected. Connect it before you approve.',
    action: { label: 'Open connections', href: '/v2/settings?section=connections' },
  },
  router_unavailable: {
    message: 'Skipped: the AI that decides whether this meeting fits the rule was unavailable, so the agent did not run. Nothing was charged.',
  },
};

const UNKNOWN: ReasonDescription = {
  message: 'The agent did not produce a draft for this meeting.',
};

export function isReasonCode(value: unknown): value is ReasonCode {
  return typeof value === 'string' && (REASON_CODES as readonly string[]).includes(value);
}

/** Never throws: an old row or a code from a newer deploy still gets a sentence. */
export function describeReason(code: string | null | undefined): ReasonDescription {
  return isReasonCode(code) ? DESCRIPTIONS[code] : UNKNOWN;
}
