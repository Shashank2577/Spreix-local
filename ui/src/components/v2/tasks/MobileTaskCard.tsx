'use client';

/**
 * MobileTaskCard — card layout for tasks on mobile (< 640 px).
 *
 * Same data as TaskRow but stacked vertically.
 *
 * Design target: redesign/mockups/v2-mobile-tasks.html (task-card pattern)
 */

import { Mic } from 'lucide-react';
import { format, isPast, isToday, isTomorrow } from 'date-fns';
import { type Task, type TaskStatus, type TaskPriority } from './types';
import { cn } from '@/lib/utils';

/* ── badge configs ──────────────────────────────────────────────────────── */

const STATUS_CONFIG: Record<TaskStatus, { label: string; className: string }> =
  {
    open: {
      label: 'Open',
      className: 'bg-[var(--surface-2)] text-[var(--ink-2)]',
    },
    in_progress: {
      label: 'In progress',
      className:
        'bg-[#DBEAFE] text-[#1D4ED8] dark:bg-[#1E3A5F] dark:text-[#93C5FD]',
    },
    done: {
      label: 'Done',
      className:
        'bg-[#DCFCE7] text-[#15803D] dark:bg-[#14532D] dark:text-[#86EFAC]',
    },
    overdue: {
      label: 'Overdue',
      className:
        'bg-[#FEE2E2] text-[#B91C1C] dark:bg-[#450A0A] dark:text-[#FCA5A5]',
    },
  };

const PRIORITY_CONFIG: Record<
  TaskPriority,
  { label: string; className: string }
> = {
  high: {
    label: 'High',
    className:
      'bg-[#FEE2E2] text-[#B91C1C] dark:bg-[#450A0A] dark:text-[#FCA5A5]',
  },
  medium: {
    label: 'Medium',
    className:
      'bg-[#FEF3C7] text-[#B45309] dark:bg-[#451A03] dark:text-[#FCD34D]',
  },
  low: {
    label: 'Low',
    className: 'bg-[var(--surface-2)] text-[var(--ink-3)]',
  },
};

const SYNC_COLOURS: Record<string, string> = {
  linear: '#5E6AD2',
  notion: '#000',
  jira: '#0052CC',
  asana: '#F06A6A',
};

const SYNC_LABELS: Record<string, string> = {
  linear: 'L',
  notion: 'N',
  jira: 'J',
  asana: 'A',
};

const AVATAR_COLOURS = ['#FF5A1F', '#16A34A', '#2563EB', '#D97706', '#DC2626'];
function fallbackColour(id: string): string {
  const idx = id.charCodeAt(0) % AVATAR_COLOURS.length;
  return AVATAR_COLOURS[idx];
}

function formatDueDate(iso: string): { label: string; overdue: boolean } {
  const date = new Date(iso);
  if (isToday(date)) return { label: 'Today', overdue: false };
  if (isTomorrow(date)) return { label: 'Tomorrow', overdue: false };
  if (isPast(date)) return { label: format(date, 'MMM d'), overdue: true };
  return { label: format(date, 'MMM d'), overdue: false };
}

/* ── component ──────────────────────────────────────────────────────────── */

interface MobileTaskCardProps {
  task: Task;
  onToggleDone?: (id: string) => void;
}

export function MobileTaskCard({ task, onToggleDone }: MobileTaskCardProps) {
  const isDone = task.status === 'done';
  const statusConfig = STATUS_CONFIG[task.status];
  const priorityConfig = PRIORITY_CONFIG[task.priority];
  const due = task.dueDate ? formatDueDate(task.dueDate) : null;

  return (
    <div
      className={cn(
        'rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-1)] p-3.5',
        isDone && 'opacity-60',
      )}
    >
      <div className="flex items-start gap-2.5">
        {/* Circular checkbox */}
        <button
          type="button"
          onClick={() => onToggleDone?.(task.id)}
          aria-label={isDone ? 'Reopen task' : 'Mark task done'}
          className={cn(
            'mt-0.5 w-[18px] h-[18px] rounded-full border-[1.5px] flex-shrink-0',
            'flex items-center justify-center transition-colors',
            isDone
              ? 'bg-[var(--positive)] border-[var(--positive)]'
              : 'border-[var(--ink-3)]',
          )}
        >
          {isDone && (
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--surface-0)]" />
          )}
        </button>

        {/* Body */}
        <div className="flex-1 min-w-0">
          {/* Title */}
          <p
            className={cn(
              'text-[13px] font-medium text-[var(--ink-1)] leading-snug',
              isDone && 'line-through text-[var(--ink-3)]',
            )}
          >
            {task.title}
          </p>

          {/* Source recording */}
          {task.sourceRecordingTitle && (
            <div className="flex items-center gap-1 mt-1">
              <Mic className="h-2.5 w-2.5 text-[var(--ink-3)]" />
              <span className="text-[11px] text-[var(--ink-3)] truncate">
                {task.sourceRecordingTitle}
              </span>
            </div>
          )}

          {/* Meta row */}
          <div className="flex items-center flex-wrap gap-1.5 mt-2">
            {/* Status */}
            <span
              className={cn(
                'inline-flex items-center text-[11px] font-semibold px-2 py-0.5 rounded-full',
                statusConfig.className,
              )}
            >
              {statusConfig.label}
            </span>

            {/* Priority */}
            <span
              className={cn(
                'inline-flex items-center text-[11px] font-semibold px-2 py-0.5 rounded-full',
                priorityConfig.className,
              )}
            >
              {priorityConfig.label}
            </span>

            {/* Due date */}
            {due && (
              <span
                className={cn(
                  'text-[11px] font-medium',
                  due.overdue
                    ? 'text-[var(--danger)]'
                    : 'text-[var(--ink-3)]',
                )}
              >
                {due.label}
              </span>
            )}

            {/* Assignee */}
            {task.assignee && (
              <span
                title={task.assignee.name}
                className="inline-flex items-center justify-center w-5 h-5 rounded-full text-[9px] font-bold text-white ml-auto"
                style={{
                  background:
                    task.assignee.colour ?? fallbackColour(task.assignee.id),
                }}
              >
                {task.assignee.initials}
              </span>
            )}

            {/* Sync icons */}
            {task.syncedTo?.map((dest) => (
              <span
                key={dest}
                title={dest}
                className="inline-flex items-center justify-center w-5 h-5 rounded text-[11px] font-bold text-white"
                style={{ background: SYNC_COLOURS[dest] ?? '#888' }}
              >
                {SYNC_LABELS[dest] ?? dest[0].toUpperCase()}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
