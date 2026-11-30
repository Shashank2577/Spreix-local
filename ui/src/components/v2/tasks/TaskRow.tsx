'use client';

/**
 * TaskRow — a single row in the tasks table.
 *
 * Columns: checkbox · title · status badge · priority badge · assignee avatar
 *          · due date (red if overdue) · source recording chip · actions menu
 *
 * Design target: redesign/mockups/v2-tasks.html (pending-row pattern)
 *                redesign/mockups/v2-mobile-tasks.html (task-card pattern)
 */

import { MoreHorizontal, Mic } from 'lucide-react';
import { format, isPast, isToday, isTomorrow } from 'date-fns';
import { Checkbox } from '@/components/ui/v2/checkbox';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/v2/dropdown-menu';
import { TableCell, TableRow } from '@/components/ui/v2/table';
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

/* ── helpers ────────────────────────────────────────────────────────────── */

function formatDueDate(iso: string): { label: string; overdue: boolean } {
  const date = new Date(iso);
  if (isToday(date)) return { label: 'Today', overdue: false };
  if (isTomorrow(date)) return { label: 'Tomorrow', overdue: false };
  if (isPast(date)) return { label: format(date, 'MMM d'), overdue: true };
  return { label: format(date, 'MMM d'), overdue: false };
}

const AVATAR_COLOURS = ['#FF5A1F', '#16A34A', '#2563EB', '#D97706', '#DC2626'];
function fallbackColour(id: string): string {
  const idx = id.charCodeAt(0) % AVATAR_COLOURS.length;
  return AVATAR_COLOURS[idx];
}

/* ── component ──────────────────────────────────────────────────────────── */

interface TaskRowProps {
  task: Task;
  onToggleDone?: (id: string) => void;
  onEdit?: (id: string) => void;
  onDelete?: (id: string) => void;
}

export function TaskRow({ task, onToggleDone, onEdit, onDelete }: TaskRowProps) {
  const isDone = task.status === 'done';
  const statusConfig = STATUS_CONFIG[task.status];
  const priorityConfig = PRIORITY_CONFIG[task.priority];

  const due = task.dueDate ? formatDueDate(task.dueDate) : null;

  return (
    <TableRow
      className={cn(
        'group transition-colors',
        isDone && 'opacity-60',
      )}
    >
      {/* Checkbox */}
      <TableCell className="w-10 pr-0">
        <Checkbox
          checked={isDone}
          onCheckedChange={() => onToggleDone?.(task.id)}
          aria-label={isDone ? 'Mark as open' : 'Mark as done'}
          className="rounded-full"
        />
      </TableCell>

      {/* Title + source */}
      <TableCell className="min-w-0 max-w-xs">
        <div>
          <span
            className={cn(
              'text-[13px] font-medium text-[var(--ink-1)] leading-snug',
              isDone && 'line-through text-[var(--ink-3)]',
            )}
          >
            {task.title}
          </span>
          {task.sourceRecordingTitle && (
            <div className="flex items-center gap-1 mt-0.5">
              <Mic className="h-2.5 w-2.5 text-[var(--ink-3)]" />
              <span className="text-[11px] text-[var(--ink-3)] truncate">
                {task.sourceRecordingTitle}
              </span>
            </div>
          )}
        </div>
      </TableCell>

      {/* Status */}
      <TableCell className="hidden sm:table-cell">
        <span
          className={cn(
            'inline-flex items-center text-[11px] font-semibold px-2 py-0.5 rounded-full',
            statusConfig.className,
          )}
        >
          {statusConfig.label}
        </span>
      </TableCell>

      {/* Priority */}
      <TableCell className="hidden md:table-cell">
        <span
          className={cn(
            'inline-flex items-center text-[11px] font-semibold px-2 py-0.5 rounded-full',
            priorityConfig.className,
          )}
        >
          {priorityConfig.label}
        </span>
      </TableCell>

      {/* Assignee */}
      <TableCell className="hidden lg:table-cell">
        {task.assignee ? (
          <span
            title={task.assignee.name}
            className="inline-flex items-center justify-center w-6 h-6 rounded-full text-[10px] font-bold text-white"
            style={{
              background:
                task.assignee.colour ?? fallbackColour(task.assignee.id),
            }}
          >
            {task.assignee.initials}
          </span>
        ) : (
          <span className="text-[12px] text-[var(--ink-3)]">—</span>
        )}
      </TableCell>

      {/* Due date */}
      <TableCell className="hidden sm:table-cell whitespace-nowrap">
        {due ? (
          <span
            className={cn(
              'text-[12px] font-medium',
              due.overdue
                ? 'text-[var(--danger)]'
                : 'text-[var(--ink-2)]',
            )}
          >
            {due.label}
          </span>
        ) : (
          <span className="text-[12px] text-[var(--ink-3)]">—</span>
        )}
      </TableCell>

      {/* Sync chips */}
      <TableCell className="hidden lg:table-cell">
        {task.syncedTo && task.syncedTo.length > 0 && (
          <div className="flex gap-1">
            {task.syncedTo.map((dest) => (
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
        )}
      </TableCell>

      {/* Actions */}
      <TableCell className="w-10 pl-0">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className={cn(
                'p-1 rounded opacity-0 group-hover:opacity-100 focus:opacity-100',
                'text-[var(--ink-3)] hover:text-[var(--ink-1)] transition-opacity',
                'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]',
              )}
              aria-label="Task actions"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-40">
            <DropdownMenuItem onClick={() => onEdit?.(task.id)}>
              Edit
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => onToggleDone?.(task.id)}
            >
              {isDone ? 'Reopen' : 'Mark done'}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => onDelete?.(task.id)}
              className="text-[var(--danger)]"
            >
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </TableCell>
    </TableRow>
  );
}
