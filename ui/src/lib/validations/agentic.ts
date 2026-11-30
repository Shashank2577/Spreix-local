/**
 * Zod schemas for the agentic-execution APIs: threads, outbox, agent runs.
 *
 * Follows the conventions in ./index.ts (uuidSchema, paginationSchema).
 */

import { z } from 'zod';
import { uuidSchema, paginationSchema } from './index';

// === Thread Schemas ===

export const threadCreateSchema = z.object({
  title: z.string().min(1).max(500),
  projectId: uuidSchema.optional().nullable(),
  recordingId: uuidSchema.optional().nullable(),
}).strict();

export const threadUpdateSchema = z.object({
  title: z.string().min(1).max(500).optional(),
  status: z.enum(['active', 'archived']).optional(),
}).strict();

export const threadMessageCreateSchema = z.object({
  role: z.enum(['user', 'assistant', 'system']).default('user'),
  content: z.string().min(1),
  metadata: z.record(z.string(), z.unknown()).optional(),
}).strict();

export const threadListQuerySchema = paginationSchema.extend({
  status: z.enum(['active', 'archived']).optional(),
  projectId: uuidSchema.optional(),
  recordingId: uuidSchema.optional(),
}).strict();

// === Outbox Schemas ===

export const OUTBOX_STATUSES = ['pending', 'approved', 'sent', 'discarded'] as const;
export const OUTBOX_TYPES = ['document', 'email_draft', 'task_export', 'slack_post', 'notion_post'] as const;

export const outboxListQuerySchema = paginationSchema.extend({
  status: z.enum(OUTBOX_STATUSES).optional(),
  // The page's tabs (lib/outbox/view.ts): what waits for the owner, what is finished,
  // what was rejected. Combines with every other filter.
  view: z.enum(['pending', 'done', 'rejected']).optional(),
  type: z.enum(OUTBOX_TYPES).optional(),
  // Spec 001 FR-017: narrow the review queue by agent, meeting, or by whether
  // an auto-run rule (rather than a person pressing Run) produced the draft.
  agentId: uuidSchema.optional(),
  recordingId: uuidSchema.optional(),
  auto: z.enum(['true', 'false']).optional(),
}).strict();

/**
 * Outbox types whose → 'sent' hop delivers something outside Spreix (Resend
 * email, Linear/Todoist tasks, a Slack or Notion post). A 'document' has no
 * delivery channel: approving it is the final step, so it can never
 * legitimately be 'sent'.
 */
export const OUTBOX_DELIVERABLE_TYPES = ['email_draft', 'task_export', 'slack_post', 'notion_post'] as const;

/**
 * How long a delivery may hold its lease (OutboxItem.deliveryStartedAt) before
 * another request may assume it crashed and retry. Every outbound provider
 * call is bounded well inside this, so a live delivery never outlasts it.
 */
export const OUTBOX_DELIVERY_LEASE_MS = 10 * 60 * 1000;

export function outboxIsDeliverable(type: string): boolean {
  return (OUTBOX_DELIVERABLE_TYPES as readonly string[]).includes(type);
}

// Allowed status transitions: pending → approved | sent | discarded,
// approved → sent | discarded. Terminal states don't move. pending → sent is
// "approve & send" in ONE request, so a failed delivery can never be left
// behind a separately-committed approval.
const OUTBOX_TRANSITIONS: Record<string, string[]> = {
  pending: ['approved', 'sent', 'discarded'],
  approved: ['sent', 'discarded'],
  sent: [],
  discarded: [],
};

export function outboxTransitionAllowed(from: string, to: string, type: string): boolean {
  if (to === 'sent' && !outboxIsDeliverable(type)) return false;
  return (OUTBOX_TRANSITIONS[from] ?? []).includes(to);
}

/** Connectors a task_export item can be pushed to (roadmap 50 · W3). */
export const TASK_EXPORT_PROVIDERS = ['linear', 'todoist'] as const;

export const outboxUpdateSchema = z.object({
  status: z.enum(OUTBOX_STATUSES),
  // task_export only: which connector receives the tasks on approved → sent.
  // Persisted into payload on the first attempt so a retry can omit it.
  exportTarget: z.object({
    provider: z.enum(TASK_EXPORT_PROVIDERS),
    projectId: z.string().min(1).max(255).optional(),
  }).optional(),
}).strict();

// === Outbox draft edits (spec 001 FR-013) ===
//
// PUT /api/outbox/[id]/draft. One shape per kind, discriminated on `type`, each
// .strict(): the client cannot set `external` (computed on read), `status`,
// `payload` or anything else the server owns.

export const MAX_DRAFT_TASKS = 50;
export const MAX_POST_CHARS = 4000;
const MAX_DRAFT_CONTENT = 200_000;

const draftRecipientSchema = z.object({
  email: z.string().trim().min(1).max(254),
  name: z.string().trim().max(255).optional(),
}).strict();

const draftTaskSchema = z.object({
  title: z.string().trim().min(1, 'Every task needs a title').max(500),
  description: z.string().max(5000).optional(),
  dueDate: z.string().max(40).optional(),
  ownerName: z.string().max(255).optional(),
  priority: z.string().max(40).optional(),
}).strict();

const postDestinationSchema = z.object({
  channelId: z.string().trim().min(1).max(255).optional(),
  parentId: z.string().trim().min(1).max(255).optional(),
  label: z.string().trim().max(255).optional(),
}).strict();

export const outboxDraftEditSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('document'),
    title: z.string().trim().min(1).max(500),
    content: z.string().max(MAX_DRAFT_CONTENT),
  }).strict(),
  z.object({
    type: z.literal('email_draft'),
    recipients: z.array(draftRecipientSchema).max(50),
    subject: z.string().trim().min(1, 'Subject is required').max(500),
    content: z.string().max(MAX_DRAFT_CONTENT),
  }).strict(),
  z.object({
    type: z.literal('task_export'),
    tasks: z.array(draftTaskSchema).max(MAX_DRAFT_TASKS),
    exportTarget: z.object({
      provider: z.enum(TASK_EXPORT_PROVIDERS),
      projectId: z.string().min(1).max(255).optional(),
    }).strict().optional(),
  }).strict(),
  z.object({
    type: z.literal('slack_post'),
    content: z.string().min(1, 'Write something to post').max(MAX_POST_CHARS),
    destination: postDestinationSchema,
  }).strict(),
  z.object({
    type: z.literal('notion_post'),
    content: z.string().min(1, 'Write something to post').max(MAX_POST_CHARS),
    destination: postDestinationSchema,
  }).strict(),
]);

export type OutboxDraftEdit = z.infer<typeof outboxDraftEditSchema>;

// === Agent Run Schemas ===

const jsonValueSchema: z.ZodType<unknown> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(jsonValueSchema),
    z.record(z.string(), jsonValueSchema),
  ])
);

export const agentRunCreateSchema = z.object({
  recordingId: uuidSchema,
  projectId: uuidSchema.optional().nullable(),
  input: z.object({
    additionalContext: z.string().max(20_000).optional(),
    threadId: uuidSchema.optional(),
  }).passthrough().optional(),
}).strict();

export const agentRunListQuerySchema = paginationSchema.extend({
  status: z.enum(['queued', 'running', 'completed', 'failed']).optional(),
}).strict();
