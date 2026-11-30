/**
 * Outbox domain types — the UI view of the OutboxItem Prisma model, produced
 * from GET /api/outbox rows by adapt.ts.
 */

export type OutboxDestinationType =
  | 'slack'
  | 'linear'
  | 'todoist'
  | 'notion'
  | 'email'
  | 'github'
  | 'jira'
  | 'other';

/** Connectors a task_export item can be pushed to (roadmap 50 · W3). */
export type TaskExportProvider = 'linear' | 'todoist';

/**
 * One task in a task_export item's payload, plus the outcome of the last
 * export attempt when there has been one.
 */
export interface OutboxTask {
  title: string;
  description?: string;
  /** ISO date string. */
  dueDate?: string;
  ownerName?: string;
  priority?: string;
  /** Absent until the item has been exported at least once. */
  result?: {
    ok: boolean;
    externalUrl?: string;
    error?: string;
  };
}

export type OutboxItemStatus =
  | 'drafting'
  | 'awaiting_approval'
  /** A document the user approved. Documents are never "sent" anywhere. */
  | 'approved'
  /** A delivery is in flight (the server holds the delivery lease). */
  | 'sending'
  /** Delivered — the server only writes this after delivery succeeded. */
  | 'sent'
  | 'rejected'
  /** A delivery failed; deliveryError says why, and it can be retried. */
  | 'failed';

/** 'done' lists everything finished: delivered items and approved documents. */
export type OutboxFilterTab = 'all' | 'pending' | 'done' | 'rejected';

/** What happened to one recipient of an email on the last delivery attempt. */
export interface OutboxRecipientResult {
  ok: boolean;
  /** The address had unsubscribed, so it was not mailed (not a failure). */
  skipped?: 'unsubscribed';
  error?: string;
}

/** One recipient of an email draft. `external` and `unsubscribed` come from the server. */
export interface OutboxRecipient {
  email: string;
  name?: string;
  /** Outside the owner's workspace (their domain and their colleagues' domains). */
  external: boolean;
  /** Has opted out of Spreix meeting emails; it will not be mailed. */
  unsubscribed: boolean;
  /** Absent until a delivery has been attempted. */
  result?: OutboxRecipientResult;
}

/** Connections a draft can need before it can be delivered. */
export type OutboxConnection = 'slack' | 'notion';

/** Maps directly onto the future OutboxItem Prisma model fields. */
export interface OutboxItem {
  id: string;
  type: OutboxDestinationType;
  status: OutboxItemStatus;
  /** The raw backend type: 'document' | 'email_draft' | 'task_export' | 'slack_post' | 'notion_post'. */
  backendType: string;
  /** The raw backend status ('approved' is not "sent" — see adapt.ts). */
  backendStatus: 'pending' | 'approved' | 'sent' | 'discarded';
  /** Short heading shown in the row — e.g. "Slack: post decision to #design-review" */
  title: string;
  /** Markdown/plaintext draft content */
  content: string;
  /** Destination details for display */
  destination: {
    provider: string;
    /** e.g. "#design-review", "Atlas project", "Atlas Weekly", "team@company.com" */
    label: string;
    /** Optional deep-link url once sent */
    externalUrl?: string;
  };
  /** The source recording that generated this draft */
  sourceRecording: {
    id: string;
    title: string;
    date: string; // ISO
  };
  /** Word count or size hint shown in sub-text */
  sizeMeta?: string;
  /** ISO timestamp when this item became ready */
  draftedAt: string;
  /** Populated after approval */
  approvedAt?: string;
  /** Populated only after a delivery actually succeeded. */
  sentAt?: string;
  /** Why the last delivery attempt failed (status 'failed'). */
  deliveryError?: string;
  /** True when an auto-run rule produced this draft rather than a person pressing Run. */
  automatic: boolean;
  /** The agent that wrote the draft. */
  agent?: { id: string; name: string };
  /** Present for type 'email': recipient + subject (roadmap 32 · I1). */
  email?: { to: string; subject: string };
  /** Email drafts: who it goes to, each flagged by the server. */
  recipients?: OutboxRecipient[];
  /** Slack / Notion drafts: the channel or database id chosen, if any. */
  destinationId?: string;
  /** Present for a task_export item: the tasks to push (roadmap 50 · W3). */
  tasks?: OutboxTask[];
  /** The connector chosen on a previous export attempt, if any. */
  taskTarget?: { provider: TaskExportProvider; projectId?: string };
}

/** The badge on each tab, for the owner's whole outbox (GET /api/outbox meta.counts). */
export type OutboxCounts = Record<OutboxFilterTab, number>;

/** The choices in the filter bar, for the whole outbox (GET /api/outbox meta.facets). */
export interface OutboxFacets {
  kinds: string[];
  agents: Array<{ id: string; name: string }>;
  meetings: Array<{ id: string; title: string }>;
  anyAutomatic: boolean;
}
