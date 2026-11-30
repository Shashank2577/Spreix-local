/**
 * Backend OutboxItem row → UI OutboxItem, and the rules the outbox UI acts on.
 *
 * Kept free of React so the status mapping — the thing that once told users a
 * failed email had been "Sent" (go-live finding 92) — is unit-tested directly.
 *
 * Backend ↔ UI status mapping (transition rules: lib/validations/agentic.ts):
 *   discarded                       → rejected
 *   document  pending               → awaiting_approval
 *   document  approved | sent       → approved   (documents have no delivery
 *                                                 channel; nothing was "sent")
 *   deliverable pending             → awaiting_approval
 *   deliverable approved, lease live→ sending
 *   deliverable approved, failure   → failed     (deliveryError or a partial
 *                                                 task export; retryable)
 *   deliverable approved, no error  → awaiting_approval (approved, never sent)
 *   deliverable sent                → sent       (only a delivery that
 *                                                 succeeded writes 'sent')
 */

import {
  OUTBOX_DELIVERY_LEASE_MS,
  outboxIsDeliverable,
} from '@/lib/validations/agentic';
import { validateRecipients } from '@/lib/outbox/recipients';
import type {
  OutboxConnection,
  OutboxDestinationType,
  OutboxFilterTab,
  OutboxItem,
  OutboxItemStatus,
  OutboxRecipient,
  OutboxTask,
  TaskExportProvider,
} from './types';

/** The backend row shape (the subset the UI needs). */
export interface ApiOutboxItem {
  id: string;
  type: string;
  status: 'pending' | 'approved' | 'sent' | 'discarded';
  title: string;
  content: string;
  payload: Record<string, unknown> | null;
  recordingId: string | null;
  createdAt: string;
  updatedAt: string;
  sentAt?: string | null;
  deliveryStartedAt?: string | null;
  deliveryError?: string | null;
  /** An auto-run rule produced this draft (GET /api/outbox, spec 001). */
  automatic?: boolean;
  agent?: { id: string; name: string } | null;
  recording?: { id: string; title: string | null } | null;
}

const PROVIDER_BY_TYPE: Record<string, { type: OutboxDestinationType; provider: string }> = {
  document: { type: 'notion', provider: 'Document' },
  email_draft: { type: 'email', provider: 'Email draft' },
  task_export: { type: 'linear', provider: 'Task export' },
  slack_post: { type: 'slack', provider: 'Slack post' },
  notion_post: { type: 'notion', provider: 'Notion post' },
};

/** The connection a draft of this kind needs before it can be delivered. */
const CONNECTION_BY_TYPE: Record<string, OutboxConnection> = {
  slack_post: 'slack',
  notion_post: 'notion',
};

export function requiredConnection(item: Pick<OutboxItem, 'backendType'>): OutboxConnection | null {
  return CONNECTION_BY_TYPE[item.backendType] ?? null;
}

export const TASK_PROVIDERS: readonly TaskExportProvider[] = ['linear', 'todoist'];

/** payload extras written by the task_export push (roadmap 50 · W3). */
interface TaskExportPayload {
  tasks?: Array<{
    title?: string;
    description?: string;
    dueDate?: string;
    ownerName?: string;
    priority?: string;
  }>;
  exportTarget?: { provider?: string; projectId?: string };
  exportResults?: Array<{
    index?: number;
    ok?: boolean;
    externalUrl?: string;
    error?: string;
  }>;
}

/** payload extras written by email delivery (spec 001): who was mailed, and what happened. */
interface EmailPayload {
  subject?: string;
  to?: string;
  recipients?: Array<{ email?: string; name?: string; external?: boolean; unsubscribed?: boolean }>;
  sendResults?: Array<{ email?: string; ok?: boolean; skipped?: string; error?: string }>;
}

/** payload extras of a Slack / Notion post. */
interface PostPayload {
  destination?: { channelId?: string; parentId?: string; label?: string };
  postResult?: { ok?: boolean; externalUrl?: string; error?: string };
}

function adaptRecipients(payload: EmailPayload): OutboxRecipient[] {
  const stored = Array.isArray(payload.recipients)
    ? payload.recipients
    : (payload.to ?? '')
        .split(/[;,]/)
        .map((email) => ({ email: email.trim() }))
        .filter((r) => r.email);
  const results = new Map(
    (payload.sendResults ?? []).filter((r) => typeof r?.email === 'string').map((r) => [r.email!.toLowerCase(), r]),
  );
  return stored
    .filter((r): r is { email: string; name?: string; external?: boolean; unsubscribed?: boolean } => typeof r?.email === 'string' && r.email.length > 0)
    .map((r) => {
      const result = results.get(r.email.toLowerCase());
      return {
        email: r.email,
        ...(r.name ? { name: r.name } : {}),
        external: r.external === true,
        unsubscribed: r.unsubscribed === true,
        ...(result
          ? {
              result: {
                ok: result.ok === true,
                ...(result.skipped === 'unsubscribed' ? { skipped: 'unsubscribed' as const } : {}),
                ...(result.error ? { error: result.error } : {}),
              },
            }
          : {}),
      };
    });
}

function adaptTasks(payload: TaskExportPayload): OutboxTask[] {
  const resultByIndex = new Map(
    (payload.exportResults ?? [])
      .filter((result) => typeof result?.index === 'number')
      .map((result) => [result.index as number, result]),
  );

  // exportResults are keyed by the task's index in the UNFILTERED payload
  // array (the server's numbering), so pair each task with its index before
  // dropping untitled ones — filtering first shifted every result after an
  // untitled task onto the wrong task.
  return (payload.tasks ?? [])
    .map((task, index) => ({ task, index }))
    .filter(({ task }) => typeof task?.title === 'string' && task.title.trim().length > 0)
    .map(({ task, index }) => {
      const result = resultByIndex.get(index);
      return {
        title: task.title as string,
        ...(task.description ? { description: task.description } : {}),
        ...(task.dueDate ? { dueDate: task.dueDate } : {}),
        ...(task.ownerName ? { ownerName: task.ownerName } : {}),
        ...(task.priority ? { priority: task.priority } : {}),
        ...(result
          ? {
              result: {
                ok: result.ok === true,
                ...(result.externalUrl ? { externalUrl: result.externalUrl } : {}),
                ...(result.error ? { error: result.error } : {}),
              },
            }
          : {}),
      };
    });
}

function uiStatus(
  row: ApiOutboxItem,
  partiallyDelivered: boolean,
  now: number,
): OutboxItemStatus {
  if (row.status === 'discarded') return 'rejected';
  if (row.status === 'pending') return 'awaiting_approval';

  // A document is approved, never delivered — a legacy 'sent' document row
  // (the old UI chained approved → sent for every type) was not sent anywhere.
  if (!outboxIsDeliverable(row.type)) return 'approved';

  if (row.status === 'sent') return 'sent';

  // approved deliverable: in flight, failed, or approved but never sent.
  const leaseStarted = row.deliveryStartedAt ? Date.parse(row.deliveryStartedAt) : NaN;
  if (!Number.isNaN(leaseStarted) && now - leaseStarted < OUTBOX_DELIVERY_LEASE_MS) {
    return 'sending';
  }
  if (row.deliveryError || partiallyDelivered) return 'failed';
  return 'awaiting_approval';
}

export function adaptOutboxItem(row: ApiOutboxItem, now: number = Date.now()): OutboxItem {
  const mapped = PROVIDER_BY_TYPE[row.type] ?? { type: 'other' as const, provider: row.type };
  const payload = (row.payload ?? {}) as {
    destination?: string | PostPayload['destination'];
  } & EmailPayload & PostPayload & TaskExportPayload;
  const wordCount = row.content.trim() ? row.content.trim().split(/\s+/).length : 0;

  // email_draft (roadmap 32 · I1, spec 001 FR-015): the recipients with the
  // server's external / unsubscribed flags and, after a delivery attempt, each
  // address's own outcome.
  const recipients = row.type === 'email_draft' ? adaptRecipients(payload) : undefined;
  const email =
    row.type === 'email_draft' && (payload.subject || recipients)
      ? { to: (recipients ?? []).map((r) => r.email).join(', '), subject: payload.subject ?? row.title }
      : undefined;

  // task_export (roadmap 50 · W3): the task list and, once pushed, the
  // per-task outcome. The destination icon follows the chosen connector.
  const tasks = row.type === 'task_export' ? adaptTasks(payload) : undefined;
  const targetProvider = TASK_PROVIDERS.find((p) => p === payload.exportTarget?.provider);
  const taskTarget =
    row.type === 'task_export' && targetProvider
      ? {
          provider: targetProvider,
          ...(payload.exportTarget?.projectId
            ? { projectId: payload.exportTarget.projectId }
            : {}),
        }
      : undefined;

  // slack_post / notion_post (spec 001 FR-011): where it goes, and the link once it went.
  const isPost = row.type === 'slack_post' || row.type === 'notion_post';
  const postDestination = isPost && typeof payload.destination === 'object' ? payload.destination : undefined;
  const postLabel =
    postDestination?.label || postDestination?.channelId || postDestination?.parentId || "Your connection's default";

  const partiallyDelivered =
    (tasks ?? []).some((task) => task.result && !task.result.ok) ||
    (recipients ?? []).some((r) => r.result && !r.result.ok && r.result.skipped !== 'unsubscribed') ||
    (isPost && payload.postResult?.ok === false);
  const status = uiStatus(row, partiallyDelivered, now);
  // sentAt only ever describes a delivery that happened. Rows sent before the
  // column existed were backfilled from updatedAt by the migration.
  const sentAt = status === 'sent' ? (row.sentAt ?? row.updatedAt) : undefined;
  const failureReason =
    status === 'failed'
      ? row.deliveryError || (isPost ? payload.postResult?.error : undefined) || undefined
      : undefined;

  return {
    id: row.id,
    type: taskTarget?.provider ?? mapped.type,
    backendType: row.type,
    backendStatus: row.status,
    status,
    title: row.title,
    content: row.content,
    destination: {
      provider: mapped.provider,
      label: email
        ? email.to || 'No recipient set'
        : tasks
          ? `${tasks.length} task${tasks.length === 1 ? '' : 's'}${taskTarget ? ` → ${taskTarget.provider}` : ''}`
          : isPost
            ? postLabel
            : (typeof payload.destination === 'string' ? payload.destination : undefined) ?? 'Review in Spreix',
      ...(isPost && payload.postResult?.ok && payload.postResult.externalUrl
        ? { externalUrl: payload.postResult.externalUrl }
        : {}),
    },
    sourceRecording: {
      id: row.recordingId ?? '',
      title: row.recording?.title || (row.recordingId ? 'Linked recording' : 'No linked recording'),
      date: row.createdAt,
    },
    automatic: row.automatic === true,
    ...(row.agent ? { agent: { id: row.agent.id, name: row.agent.name } } : {}),
    sizeMeta: `${wordCount} words`,
    draftedAt: row.createdAt,
    ...(row.status !== 'pending' && row.status !== 'discarded' ? { approvedAt: row.updatedAt } : {}),
    ...(sentAt ? { sentAt } : {}),
    ...(failureReason ? { deliveryError: failureReason } : {}),
    ...(email ? { email } : {}),
    ...(recipients ? { recipients } : {}),
    ...(postDestination?.channelId || postDestination?.parentId
      ? { destinationId: postDestination.channelId || postDestination.parentId }
      : {}),
    ...(tasks ? { tasks } : {}),
    ...(taskTarget ? { taskTarget } : {}),
  };
}

/** Items the user can still act on — including a delivery that failed. */
export function isOutboxActionable(item: Pick<OutboxItem, 'status'>): boolean {
  return (
    item.status === 'awaiting_approval' ||
    item.status === 'drafting' ||
    item.status === 'failed'
  );
}

/** Items that are finished: delivered, or (documents) approved. */
export function isOutboxDone(item: Pick<OutboxItem, 'status'>): boolean {
  return item.status === 'sent' || item.status === 'approved';
}

/**
 * The single PATCH the primary action sends. A deliverable goes straight to
 * 'sent' (the server approves and delivers in one request, so a failed
 * delivery can't hide behind a separately-committed approval); a document is
 * approved, because there is nothing to send.
 */
export function approveTransition(item: Pick<OutboxItem, 'backendType'>): 'sent' | 'approved' {
  return outboxIsDeliverable(item.backendType) ? 'sent' : 'approved';
}

/* ── editing (spec 001 FR-013, FR-030) ────────────────────────────────────── */

/** What the detail sheet lets the owner change; the server validates the same fields again. */
export interface DraftState {
  recipients: Array<{ email: string; name?: string; unsubscribed?: boolean }>;
  subject: string;
  content: string;
  /** The Slack channel id or Notion database id; empty means the connection's default. */
  destination: string;
  /** task_export: the tasks that will be created, as the owner has trimmed and reworded them. */
  tasks: DraftTask[];
}

/** One task of a task_export draft: what the server stores (never the last export's outcome). */
export type DraftTask = Pick<OutboxTask, 'title' | 'description' | 'dueDate' | 'ownerName' | 'priority'>;

function draftTask(task: OutboxTask): DraftTask {
  return {
    title: task.title,
    ...(task.description ? { description: task.description } : {}),
    ...(task.dueDate ? { dueDate: task.dueDate } : {}),
    ...(task.ownerName ? { ownerName: task.ownerName } : {}),
    ...(task.priority ? { priority: task.priority } : {}),
  };
}

/** The editable fields as the server last saved them. */
export function initialDraftState(
  item: Pick<OutboxItem, 'recipients' | 'email' | 'content' | 'title' | 'destinationId' | 'tasks'>,
): DraftState {
  return {
    recipients: (item.recipients ?? []).map((r) => ({
      email: r.email,
      ...(r.name ? { name: r.name } : {}),
      unsubscribed: r.unsubscribed,
    })),
    subject: item.email?.subject ?? item.title,
    content: item.content,
    destination: item.destinationId ?? '',
    tasks: (item.tasks ?? []).map(draftTask),
  };
}

/** Whether the owner changed the task list (a different count, order or wording). */
export function tasksChanged(saved: readonly DraftTask[], current: readonly DraftTask[]): boolean {
  return JSON.stringify(saved) !== JSON.stringify(current);
}

/** The server refuses edits to anything but a pending draft (a failed retry included). */
export function isEditableDraft(item: Pick<OutboxItem, 'backendStatus' | 'status'>): boolean {
  return item.backendStatus === 'pending' && item.status !== 'drafting';
}

/**
 * The body of PUT /api/outbox/[id]/draft for this item. A task export carries the
 * trimmed task list and the chosen connector, so what the owner sees is what is
 * exported (spec 001 FR-013, FR-030).
 */
export function buildDraftEdit(
  item: Pick<OutboxItem, 'backendType' | 'title'>,
  draft: DraftState,
  exportProvider: TaskExportProvider | '' = '',
): Record<string, unknown> | null {
  switch (item.backendType) {
    case 'document':
      return { type: 'document', title: item.title, content: draft.content };
    case 'email_draft':
      return {
        type: 'email_draft',
        recipients: draft.recipients.map((r) => ({ email: r.email.trim(), ...(r.name ? { name: r.name } : {}) })),
        subject: draft.subject.trim(),
        content: draft.content,
      };
    case 'task_export':
      return {
        type: 'task_export',
        tasks: draft.tasks.map((t) => ({ ...t, title: t.title.trim() })),
        ...(exportProvider ? { exportTarget: { provider: exportProvider } } : {}),
      };
    case 'slack_post':
    case 'notion_post': {
      const id = draft.destination.trim();
      const key = item.backendType === 'slack_post' ? 'channelId' : 'parentId';
      return { type: item.backendType, content: draft.content, destination: id ? { [key]: id } : {} };
    }
    default:
      return null;
  }
}

/**
 * Whether approving this draft as edited can succeed: an email needs a subject
 * and at least one address that is valid and has not unsubscribed; a post needs
 * text; a task export needs at least one task, each with a title. Mirrors the server, which is what actually enforces it.
 */
export function isDraftSendable(item: Pick<OutboxItem, 'backendType'>, draft: DraftState): boolean {
  if (item.backendType === 'email_draft') {
    if (!draft.subject.trim()) return false;
    const { valid } = validateRecipients(draft.recipients);
    const unsubscribed = new Set(draft.recipients.filter((r) => r.unsubscribed).map((r) => r.email.trim().toLowerCase()));
    return valid.some((r) => !unsubscribed.has(r.email));
  }
  if (item.backendType === 'slack_post' || item.backendType === 'notion_post') {
    return draft.content.trim().length > 0;
  }
  if (item.backendType === 'task_export') {
    return draft.tasks.length > 0 && draft.tasks.every((t) => t.title.trim().length > 0);
  }
  return true;
}

/* ── filters (spec 001 FR-017) ────────────────────────────────────────────── */

export interface OutboxFilters {
  type?: string;
  agentId?: string;
  recordingId?: string;
  automaticOnly?: boolean;
}

/** Rows per request; the page asks for the next ones with "Show more". */
export const OUTBOX_PAGE_SIZE = 50;

/**
 * The query string for GET /api/outbox. The tab and every filter are part of the
 * request, so they apply to the whole outbox and not just the rows already loaded.
 */
export function outboxQuery(tab: OutboxFilterTab, filters: OutboxFilters, page: number): string {
  const params = new URLSearchParams({ page: String(page), pageSize: String(OUTBOX_PAGE_SIZE) });
  if (tab !== 'all') params.set('view', tab);
  if (filters.type) params.set('type', filters.type);
  if (filters.agentId) params.set('agentId', filters.agentId);
  if (filters.recordingId) params.set('recordingId', filters.recordingId);
  if (filters.automaticOnly) params.set('auto', 'true');
  return params.toString();
}
