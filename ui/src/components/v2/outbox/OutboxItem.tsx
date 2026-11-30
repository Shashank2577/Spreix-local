'use client';

/**
 * OutboxItem
 *
 * Single row in the outbox list.
 * Displays: checkbox, destination icon, title, source chip, timestamp,
 * status badge, and Approve / Edit / Reject action buttons.
 *
 * Keyboard support:
 *   Space  — toggle checkbox selection
 *   Enter  — open detail sheet
 */

import { useRef, type KeyboardEvent } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { Pencil, CheckCheck, X, RotateCcw } from 'lucide-react';
import { Checkbox } from '@/components/ui/v2/checkbox';
import { Badge } from '@/components/ui/v2/badge';
import { Button } from '@/components/ui/v2/button';
import { Skeleton } from '@/components/ui/v2/skeleton';
import { DestinationIcon } from './DestinationIcon';
import { isOutboxActionable } from './adapt';
import { cn } from '@/lib/utils';
import type { OutboxItem as OutboxItemType } from './types';

/* ── status badge helper ──────────────────────────────────────────────────── */

function statusBadge(status: OutboxItemType['status']) {
  switch (status) {
    case 'awaiting_approval':
      return <Badge variant="warn">Awaiting</Badge>;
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

/* ── component ────────────────────────────────────────────────────────────── */

interface OutboxItemProps {
  item: OutboxItemType;
  isSelected: boolean;
  onSelectToggle: (id: string) => void;
  onOpen: (item: OutboxItemType) => void;
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
  onRestore?: (id: string) => void;
}

export function OutboxItemRow({
  item,
  isSelected,
  onSelectToggle,
  onOpen,
  onApprove,
  onReject,
  onRestore,
}: OutboxItemProps) {
  const rowRef = useRef<HTMLDivElement>(null);
  // A failed delivery (an email Resend rejected, a task export that partly
  // failed) stays actionable so the user can retry it.
  const isActionable = isOutboxActionable(item);
  const isDrafting = item.status === 'drafting';

  const draftedAgo = formatDistanceToNow(new Date(item.draftedAt), {
    addSuffix: true,
  });

  function handleRowKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Enter') {
      onOpen(item);
    }
    if (e.key === ' ') {
      e.preventDefault();
      onSelectToggle(item.id);
    }
  }

  // Two-line preview of content
  const preview = item.content
    .split('\n')
    .filter(Boolean)
    .slice(0, 2)
    .join(' ')
    .slice(0, 140);

  return (
    <div
      ref={rowRef}
      role="row"
      tabIndex={0}
      aria-selected={isSelected}
      onKeyDown={handleRowKeyDown}
      onClick={() => onOpen(item)}
      className={cn(
        'group relative flex cursor-pointer items-start gap-3 border-b border-[var(--line)] px-4 py-3.5 transition-colors last:border-b-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)]',
        isSelected
          ? 'bg-[var(--accent-soft)]'
          : 'hover:bg-[var(--surface-2)]',
      )}
    >
      {/* Checkbox — stop propagation so clicking it doesn't open the sheet */}
      <div
        className="mt-0.5 shrink-0"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <Checkbox
          checked={isSelected}
          onCheckedChange={() => onSelectToggle(item.id)}
          aria-label={`Select ${item.title}`}
          className="h-4 w-4"
        />
      </div>

      {/* Destination icon */}
      <div className="mt-0.5 shrink-0">
        <DestinationIcon type={item.type} />
      </div>

      {/* Main content */}
      <div className="min-w-0 flex-1">
        {/* Title row */}
        <div className="flex items-start justify-between gap-2">
          <p className="text-[13px] font-medium leading-5 text-[var(--ink-1)]">
            {item.title}
          </p>
          <div className="flex shrink-0 items-center gap-1.5">
            {item.automatic && <Badge variant="accent">Automatic</Badge>}
            {statusBadge(item.status)}
          </div>
        </div>

        {/* Content preview — a task export lists its tasks instead. */}
        {item.tasks ? (
          <ul className="mt-0.5 flex flex-col gap-px">
            {item.tasks.slice(0, 3).map((task, index) => (
              <li
                key={`${index}-${task.title}`}
                className="truncate text-[12px] leading-[18px] text-[var(--ink-3)]"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'mr-1',
                    task.result?.ok
                      ? 'text-[var(--positive)]'
                      : task.result
                        ? 'text-[var(--danger)]'
                        : 'text-[var(--ink-3)]',
                  )}
                >
                  {task.result?.ok ? '✓' : task.result ? '✕' : '•'}
                </span>
                {task.title}
                {task.ownerName && (
                  <span className="text-[var(--ink-3)]"> — {task.ownerName}</span>
                )}
              </li>
            ))}
            {item.tasks.length > 3 && (
              <li className="text-[11px] text-[var(--ink-3)]">
                +{item.tasks.length - 3} more
              </li>
            )}
          </ul>
        ) : (
          <p className="mt-0.5 line-clamp-2 text-[12px] leading-[18px] text-[var(--ink-3)]">
            {item.email ? (
              <span className="font-medium text-[var(--ink-2)]">
                To: {item.email.to || 'no recipient set'} —{' '}
              </span>
            ) : null}
            {preview}
            {item.content.length > 140 && '…'}
          </p>
        )}

        {/* A failed delivery says why, right on the row. */}
        {item.status === 'failed' && item.deliveryError && (
          <p role="status" className="mt-1 line-clamp-2 text-[12px] leading-[18px] text-[var(--danger)]">
            Not sent: {item.deliveryError}
          </p>
        )}

        {/* Meta row */}
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
          {/* Source chip */}
          <span className="inline-flex items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--surface-2)] px-2 py-px text-[10px] font-medium text-[var(--ink-2)]">
            {item.sourceRecording.title}
          </span>
          {item.agent && (
            <span className="text-[11px] text-[var(--ink-3)]">{item.agent.name}</span>
          )}
          {(item.recipients ?? []).some((r) => r.external) && (
            <Badge variant="warn" className="h-4 text-[10px]">External</Badge>
          )}
          {item.sizeMeta && (
            <span className="text-[11px] text-[var(--ink-3)]">
              {item.sizeMeta}
            </span>
          )}
          <span className="ml-auto text-[11px] text-[var(--ink-3)]">
            {draftedAgo}
          </span>
        </div>
      </div>

      {/* Action buttons — shown on hover or when item is pending/rejected */}
      {(isActionable || (item.status === 'rejected' && onRestore)) && (
        <div
          className={cn(
            'ml-1 flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-center',
            // On mobile always show; on desktop show on hover
            'sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100',
            // If selected, always show
            isSelected && 'sm:opacity-100',
          )}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
          role="group"
          aria-label="Item actions"
        >
          {item.status === 'rejected' ? (
            /* Restore — only rendered when the parent wires it */
            <Button
              variant="outline"
              size="sm"
              onClick={() => onRestore?.(item.id)}
              aria-label={`Restore ${item.title}`}
              title="Restore to awaiting approval"
              className="gap-1"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Restore</span>
            </Button>
          ) : (
            <>
              {/* Approve */}
              <Button
                variant="accent"
                size="sm"
                disabled={isDrafting}
                onClick={() => onApprove(item.id)}
                title={
                  isDrafting
                    ? 'Still drafting…'
                    : item.tasks
                      ? 'Review the tasks and choose where to export them'
                      : item.email
                        ? 'Approve & send'
                        : 'Approve'
                }
                aria-label={`${item.status === 'failed' ? 'Retry' : 'Approve'} ${item.title}`}
                className="gap-1"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">
                  {item.status === 'failed' ? 'Retry' : item.tasks ? 'Export' : 'Approve'}
                </span>
              </Button>

              {/* Edit */}
              <Button
                variant="secondary"
                size="icon-sm"
                onClick={() => onOpen(item)}
                aria-label={`Edit ${item.title}`}
                title="Edit draft"
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>

              {/* Reject */}
              <Button
                variant="outline"
                size="icon-sm"
                onClick={() => onReject(item.id)}
                aria-label={`Reject ${item.title}`}
                title="Reject"
                className="text-[var(--danger)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/* ── skeleton ─────────────────────────────────────────────────────────────── */

export function OutboxItemSkeleton() {
  return (
    <div className="flex items-start gap-3 border-b border-[var(--line)] px-4 py-3.5 last:border-b-0">
      <Skeleton className="mt-0.5 h-4 w-4 rounded" />
      <Skeleton className="mt-0.5 h-7 w-7 rounded-full" />
      <div className="flex flex-1 flex-col gap-1.5">
        <div className="flex items-start justify-between gap-2">
          <Skeleton className="h-3.5 w-2/3" />
          <Skeleton className="h-4 w-16 rounded-full" />
        </div>
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-4/5" />
        <div className="flex gap-2">
          <Skeleton className="h-4 w-28 rounded-full" />
          <Skeleton className="h-4 w-16" />
        </div>
      </div>
      <div className="flex gap-1.5">
        <Skeleton className="h-7 w-20 rounded-[var(--r-sm)]" />
        <Skeleton className="h-7 w-7 rounded-[var(--r-sm)]" />
        <Skeleton className="h-7 w-7 rounded-[var(--r-sm)]" />
      </div>
    </div>
  );
}
