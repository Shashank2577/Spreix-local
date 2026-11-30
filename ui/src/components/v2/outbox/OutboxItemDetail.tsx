'use client';

/**
 * OutboxItemDetail
 *
 * Right-side Sheet that opens when the user clicks an outbox row.
 * Shows the full draft, its destination, the source meeting (and the agent
 * and rule that produced it when it ran automatically), and Approve / Reject.
 *
 * While a draft is pending it is editable: the subject, the recipients
 * (flagged External / Unsubscribed by the server), the body, and a post's
 * destination, and a task export's list (reword or remove a task, add one, pick
 * the tool). "Save draft" calls PUT /api/outbox/[id]/draft; approving a
 * draft with unsaved edits saves them first, in the same click, so what is
 * sent is exactly what is on screen. Nothing leaves Spreix until the owner
 * approves (spec 001 FR-012).
 */

import { useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { ExternalLink, Calendar, Plus, X } from 'lucide-react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/v2/sheet';
import { Button } from '@/components/ui/v2/button';
import { Textarea } from '@/components/ui/v2/textarea';
import { Badge } from '@/components/ui/v2/badge';
import { Separator } from '@/components/ui/v2/separator';
import { Input } from '@/components/ui/v2/input';
import { DestinationIcon } from './DestinationIcon';
import { RecipientEditor } from './RecipientEditor';
import {
  buildDraftEdit,
  initialDraftState,
  isDraftSendable,
  isEditableDraft,
  isOutboxActionable,
  requiredConnection,
  tasksChanged,
  type DraftState,
} from './adapt';
import type { OutboxItem, TaskExportProvider } from './types';

export interface OutboxApproveOptions {
  /** Unsaved edits, saved by the page immediately before the approval. */
  draftEdit?: Record<string, unknown>;
  /** task_export only — which connector receives the tasks (roadmap 50 · W3). */
  exportTarget?: { provider: TaskExportProvider; projectId?: string };
}

interface OutboxItemDetailProps {
  item: OutboxItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onApprove: (id: string, options?: OutboxApproveOptions) => void;
  onReject: (id: string) => void;
  /** Saves the owner's edits (PUT /api/outbox/[id]/draft). */
  onSaveDraft?: (id: string, edit: Record<string, unknown>) => void;
  isSaving?: boolean;
  /** Task connectors this user has connected; empty disables the export. */
  taskConnectors?: readonly TaskExportProvider[];
  /** Every provider the user has connected - decides whether a Slack/Notion post can go out. */
  connectedProviders?: ReadonlySet<string>;
}

const POST_LABEL = { slack_post: 'Slack', notion_post: 'Notion' } as const;
const POST_TARGET = { slack_post: 'channel', notion_post: 'database' } as const;
const POST_MAX = { slack_post: 4000, notion_post: 2000 } as const;

const PROVIDER_LABEL: Record<TaskExportProvider, string> = {
  linear: 'Linear',
  todoist: 'Todoist',
};

function statusBadge(status: OutboxItem['status']) {
  switch (status) {
    case 'awaiting_approval':
      return <Badge variant="warn">Awaiting approval</Badge>;
    case 'drafting':
      return <Badge variant="default">Drafting</Badge>;
    case 'approved':
      return <Badge variant="positive">Approved</Badge>;
    case 'sending':
      return <Badge variant="default">Sending…</Badge>;
    case 'sent':
      return <Badge variant="positive">Sent</Badge>;
    case 'rejected':
      return <Badge variant="danger">Rejected</Badge>;
    case 'failed':
      return <Badge variant="danger">Failed</Badge>;
    default:
      return null;
  }
}

export function OutboxItemDetail({
  item,
  open,
  onOpenChange,
  onApprove,
  onReject,
  onSaveDraft,
  isSaving = false,
  taskConnectors = [],
  connectedProviders,
}: OutboxItemDetailProps) {
  // Initialised per item: the page renders this with key={item.id}, so a
  // different item remounts with fresh state (no syncing effect needed).
  const saved: DraftState | null = item ? initialDraftState(item) : null;
  const [draft, setDraft] = useState<DraftState>(
    saved ?? { recipients: [], subject: '', content: '', destination: '', tasks: [] },
  );
  const [isEditing, setIsEditing] = useState(false);
  // Keep a previously used target; otherwise pre-select the only sensible one.
  const [exportProvider, setExportProvider] = useState<TaskExportProvider | ''>(
    item?.taskTarget?.provider ?? taskConnectors[0] ?? '',
  );

  if (!item) return null;

  const isActionable = isOutboxActionable(item);
  const isDrafting = item.status === 'drafting';
  const readOnly = !isActionable;
  // The server only accepts edits to a pending draft; a failed delivery waiting
  // for a retry is shown as it was approved.
  const editable = isEditableDraft(item);
  const postType = item.backendType === 'slack_post' || item.backendType === 'notion_post' ? item.backendType : null;
  const dirty =
    saved !== null &&
    (draft.content !== saved.content ||
      draft.subject !== saved.subject ||
      draft.destination !== saved.destination ||
      tasksChanged(saved.tasks, draft.tasks) ||
      draft.recipients.map((r) => r.email).join('\n') !== saved.recipients.map((r) => r.email).join('\n'));
  const draftEdit = editable && dirty ? buildDraftEdit(item, draft, exportProvider) : null;
  const sendable = isDraftSendable(item, draft);
  const needsConnection = requiredConnection(item);
  const missingConnection =
    needsConnection !== null && connectedProviders !== undefined && !connectedProviders.has(needsConnection);
  // While the draft is editable the list on screen is the owner's working copy;
  // afterwards it is the stored list, with the outcome of each export attempt.
  const tasks = item.tasks;
  const shownTaskCount = editable ? draft.tasks.length : (tasks ?? []).length;
  const failedCount = (tasks ?? []).filter((t) => t.result && !t.result.ok).length;
  const exportedCount = (tasks ?? []).filter((t) => t.result?.ok).length;
  const canExport = !tasks || exportProvider !== '';

  const draftedAgo = formatDistanceToNow(new Date(item.draftedAt), {
    addSuffix: true,
  });
  const sourceDate = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(item.sourceRecording.date));

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex w-full max-w-[520px] flex-col gap-0 p-0 sm:max-w-[520px]"
      >
        {/* Header */}
        <SheetHeader className="border-b border-[var(--line)] px-5 py-4">
          <div className="flex items-start gap-3">
            <DestinationIcon type={item.type} size="md" />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <SheetTitle className="text-left text-[15px] leading-snug">
                {item.title}
              </SheetTitle>
              <div className="flex items-center gap-2">
                {statusBadge(item.status)}
                <span className="text-[11px] text-[var(--ink-3)]">
                  drafted {draftedAgo}
                </span>
              </div>
            </div>
          </div>
        </SheetHeader>

        {/* Scrollable body */}
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-5 py-4">
          {/* A failed delivery: say plainly that nothing went out, and why. */}
          {item.status === 'failed' && (
            <p
              role="alert"
              className="rounded-[var(--r-md)] border border-[var(--danger)] bg-[var(--danger-soft)] px-3 py-2.5 text-[12px] text-[var(--danger)]"
            >
              {item.tasks ? 'Not every task was exported.' : 'This was not sent.'}
              {item.deliveryError ? ` ${item.deliveryError}` : ''} Fix the cause and retry below.
            </p>
          )}

          {/* Destination */}
          <section>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-widest text-[var(--ink-3)]">
              Destination
            </p>
            <div className="flex items-center gap-2 rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2.5">
              <DestinationIcon type={item.type} size="sm" />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="text-[13px] font-medium text-[var(--ink-1)]">
                  {item.destination.provider}
                </span>
                <span className="text-[12px] text-[var(--ink-2)]">
                  {item.destination.label}
                </span>
              </div>
              {item.destination.externalUrl && (
                <a
                  href={item.destination.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 text-[var(--accent)] hover:opacity-80"
                  aria-label="Open in external tool"
                >
                  <ExternalLink className="h-4 w-4" />
                </a>
              )}
            </div>
          </section>

          {/* Email (roadmap 32 · I1; spec 001 FR-015): subject and recipients,
              each recipient flagged by the server. */}
          {item.email && (
            <section>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-widest text-[var(--ink-3)]">
                Send to
              </p>
              <RecipientEditor
                recipients={draft.recipients}
                known={item.recipients ?? []}
                editable={editable}
                onChange={(recipients) => setDraft((d) => ({ ...d, recipients }))}
              />
              <p className="mb-1 mt-3 text-[11px] font-semibold uppercase tracking-widest text-[var(--ink-3)]">
                Subject
              </p>
              {editable ? (
                <Input
                  value={draft.subject}
                  onChange={(e) => setDraft((d) => ({ ...d, subject: e.target.value }))}
                  maxLength={500}
                  aria-label="Subject"
                  className="h-8 text-[13px]"
                />
              ) : (
                <p className="text-[13px] text-[var(--ink-1)]">{item.email.subject}</p>
              )}
              {(item.recipients ?? []).some((r) => r.external) && (
                <p className="mt-2 text-[11px] text-[var(--ink-3)]">
                  Some recipients are outside your workspace. They will receive this email only when you approve it.
                </p>
              )}
            </section>
          )}

          {/* Slack / Notion post (spec 001 FR-011): where it goes, and whether it can. */}
          {postType && (
            <section>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-widest text-[var(--ink-3)]">
                {POST_LABEL[postType]} {POST_TARGET[postType]}
              </p>
              {editable ? (
                <Input
                  value={draft.destination}
                  onChange={(e) => setDraft((d) => ({ ...d, destination: e.target.value }))}
                  placeholder={`${POST_TARGET[postType]} id (blank uses your connection's default)`}
                  aria-label={`${POST_LABEL[postType]} ${POST_TARGET[postType]} id`}
                  className="h-8 text-[13px]"
                />
              ) : (
                <p className="text-[13px] text-[var(--ink-1)]">{item.destination.label}</p>
              )}
              {missingConnection && (
                <p role="status" className="mt-2 text-[11px] text-[var(--danger)]">
                  Connect {POST_LABEL[postType]} in Settings → Integrations to post this. It stays here until you do.
                </p>
              )}
            </section>
          )}

          {/* Task export (roadmap 50 · W3): where the tasks go, and what
              happened to each one on the last attempt. */}
          {tasks && (
            <section>
              <div className="mb-1.5 flex items-center justify-between">
                <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--ink-3)]">
                  Tasks ({shownTaskCount})
                </p>
                {exportedCount > 0 && (
                  <span className="text-[11px] text-[var(--ink-3)]">
                    {exportedCount} exported
                    {failedCount > 0 ? `, ${failedCount} failed` : ''}
                  </span>
                )}
              </div>

              <label className="mb-2 flex items-center gap-2">
                <span className="text-[12px] text-[var(--ink-2)]">Export to</span>
                <select
                  value={exportProvider}
                  onChange={(e) => setExportProvider(e.target.value as TaskExportProvider | '')}
                  disabled={taskConnectors.length === 0 || readOnly}
                  className="rounded-[var(--r-sm)] border border-[var(--line)] bg-[var(--surface-2)] px-2 py-1 text-[12px] text-[var(--ink-1)] disabled:opacity-60"
                  aria-label="Export target"
                >
                  <option value="">Choose a connector…</option>
                  {taskConnectors.map((provider) => (
                    <option key={provider} value={provider}>
                      {PROVIDER_LABEL[provider]}
                    </option>
                  ))}
                </select>
              </label>
              {taskConnectors.length === 0 && (
                <p className="mb-2 text-[11px] text-[var(--danger)]">
                  Connect Linear or Todoist in Settings → Integrations to export these tasks.
                </p>
              )}

              {editable && (
                <ul className="flex flex-col gap-1.5" aria-label="Tasks to export">
                  {draft.tasks.map((task, index) => (
                    <li
                      // The list is edited in place and positions are what the server stores, so the index is the identity.
                      key={index}
                      className="flex items-center gap-2 rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-2)] px-2 py-1.5"
                    >
                      <Input
                        value={task.title}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            tasks: d.tasks.map((t, i) => (i === index ? { ...t, title: e.target.value } : t)),
                          }))
                        }
                        maxLength={500}
                        aria-label={`Task ${index + 1}`}
                        className="h-8 flex-1 text-[13px]"
                      />
                      <button
                        type="button"
                        onClick={() => setDraft((d) => ({ ...d, tasks: d.tasks.filter((_, i) => i !== index) }))}
                        aria-label={`Remove task ${index + 1}: ${task.title || 'untitled'}`}
                        className="shrink-0 rounded-[var(--r-sm)] p-1 text-[var(--ink-3)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                  {draft.tasks.length === 0 && (
                    <li role="status" className="text-[11px] text-[var(--danger)]">
                      No tasks left to export. Add one, or reject this draft.
                    </li>
                  )}
                  <li>
                    <button
                      type="button"
                      onClick={() => setDraft((d) => ({ ...d, tasks: [...d.tasks, { title: '' }] }))}
                      disabled={draft.tasks.length >= 50}
                      className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent)] hover:underline disabled:opacity-60"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add a task
                    </button>
                  </li>
                </ul>
              )}

              {!editable && (
              <ul className="flex flex-col gap-1.5">
                {tasks.map((task, index) => (
                  <li
                    key={`${index}-${task.title}`}
                    className="rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[13px] leading-snug text-[var(--ink-1)]">
                        {task.title}
                      </span>
                      {task.result &&
                        (task.result.ok ? (
                          <Badge variant="positive">Exported</Badge>
                        ) : (
                          <Badge variant="danger">Failed</Badge>
                        ))}
                    </div>
                    {(task.ownerName || task.dueDate || task.priority) && (
                      <p className="mt-0.5 text-[11px] text-[var(--ink-3)]">
                        {[
                          task.ownerName,
                          task.dueDate ? `due ${task.dueDate.slice(0, 10)}` : null,
                          task.priority,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}
                    {task.result?.error && (
                      <p className="mt-1 text-[11px] text-[var(--danger)]">{task.result.error}</p>
                    )}
                    {task.result?.externalUrl && (
                      <a
                        href={task.result.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-flex items-center gap-1 text-[11px] text-[var(--accent)] hover:underline"
                      >
                        Open <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </li>
                ))}
              </ul>
              )}
            </section>
          )}

          <Separator />

          {/* Source recording */}
          <section>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-widest text-[var(--ink-3)]">
              Source recording
            </p>
            <div className="flex items-center gap-2.5 rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2.5">
              <Calendar className="h-4 w-4 shrink-0 text-[var(--ink-3)]" />
              <div className="flex min-w-0 flex-col">
                <span className="text-[13px] font-medium text-[var(--ink-1)]">
                  {item.sourceRecording.title}
                </span>
                <span className="text-[12px] text-[var(--ink-3)]">{sourceDate}</span>
              </div>
            </div>
            {item.agent && (
              <p className="mt-1.5 flex items-center gap-1.5 text-[12px] text-[var(--ink-2)]">
                {item.automatic && <Badge variant="accent">Automatic</Badge>}
                {item.automatic ? `Written by ${item.agent.name} when the meeting finished` : `Written by ${item.agent.name}`}
              </p>
            )}
          </section>

          <Separator />

          {/* Draft content */}
          <section className="flex flex-1 flex-col gap-2">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--ink-3)]">
                Draft content
              </p>
              {editable && !tasks && (
                <button
                  onClick={() => setIsEditing((e) => !e)}
                  className="text-[12px] font-medium text-[var(--accent)] hover:underline"
                >
                  {isEditing ? 'Done editing' : 'Edit'}
                </button>
              )}
            </div>

            {isEditing && editable ? (
              <Textarea
                value={draft.content}
                onChange={(e) => setDraft((d) => ({ ...d, content: e.target.value }))}
                maxLength={postType ? POST_MAX[postType] : undefined}
                className="min-h-[200px] font-[var(--f-mono)] text-[12px] leading-relaxed"
                aria-label="Edit draft content"
              />
            ) : (
              <div className="whitespace-pre-wrap rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-2)] px-3 py-3 font-[var(--f-mono)] text-[12px] leading-relaxed text-[var(--ink-2)]">
                {draft.content}
              </div>
            )}

            <p className="text-[11px] text-[var(--ink-3)]">
              {postType ? `${draft.content.length} / ${POST_MAX[postType]} characters` : item.sizeMeta}
              {dirty && editable ? ' · unsaved changes' : ''}
            </p>
          </section>
        </div>

        {/* Actions footer */}
        {isActionable && (
          <div className="flex items-center justify-between border-t border-[var(--line)] px-5 py-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => onReject(item.id)}
              className="text-[var(--danger)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
            >
              Reject
            </Button>
            <div className="flex gap-2">
              {editable && dirty && draftEdit && onSaveDraft && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={isSaving}
                  onClick={() => {
                    setIsEditing(false);
                    onSaveDraft(item.id, draftEdit);
                  }}
                >
                  {isSaving ? 'Saving…' : 'Save draft'}
                </Button>
              )}
              <Button
                variant="accent"
                size="sm"
                disabled={isDrafting || !canExport || !sendable || missingConnection || isSaving}
                onClick={() =>
                  onApprove(item.id, {
                    ...(draftEdit ? { draftEdit } : {}),
                    ...(tasks && exportProvider ? { exportTarget: { provider: exportProvider } } : {}),
                  })
                }
                title={
                  isDrafting
                    ? 'Still drafting — wait until ready'
                    : !canExport
                      ? 'Choose where these tasks should go'
                      : missingConnection
                        ? 'Connect the destination in Settings → Integrations first'
                        : !sendable
                          ? item.email
                            ? 'Add a recipient who has not unsubscribed, and a subject'
                            : tasks
                              ? 'Keep at least one task, and give every task a title'
                              : 'Write something to post'
                          : undefined
                }
              >
                {tasks
                  ? failedCount > 0
                    ? `Retry ${failedCount} task${failedCount === 1 ? '' : 's'}`
                    : `Export ${shownTaskCount} task${shownTaskCount === 1 ? '' : 's'}`
                  : item.email || postType
                    ? item.status === 'failed'
                      ? 'Retry send'
                      : postType
                        ? 'Approve & post'
                        : 'Approve & send'
                    : 'Approve'}
              </Button>
            </div>
          </div>
        )}

        {item.status === 'sent' && item.sentAt && (
          <div className="border-t border-[var(--line)] px-5 py-4 text-center text-[12px] text-[var(--positive)]">
            Sent{' '}
            {formatDistanceToNow(new Date(item.sentAt), { addSuffix: true })}
          </div>
        )}

        {item.status === 'approved' && item.approvedAt && (
          <div className="border-t border-[var(--line)] px-5 py-4 text-center text-[12px] text-[var(--positive)]">
            Approved{' '}
            {formatDistanceToNow(new Date(item.approvedAt), { addSuffix: true })}
          </div>
        )}

        {item.status === 'sending' && (
          <div className="border-t border-[var(--line)] px-5 py-4 text-center text-[12px] text-[var(--ink-2)]">
            Sending — this updates when delivery finishes.
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
