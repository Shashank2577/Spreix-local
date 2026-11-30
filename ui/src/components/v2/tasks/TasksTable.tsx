'use client';

/**
 * TasksTable — shadcn Table wrapping TaskRows.
 *
 * Features: group-by-status toggle · loading skeleton · empty state.
 *
 * Design target: redesign/mockups/v2-tasks.html (card list on desktop)
 */

import { useState } from 'react';
import { ClipboardList, Layers } from 'lucide-react';
import { Skeleton } from '@/components/ui/v2/skeleton';
import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/v2/table';
import { EmptyState } from '@/components/v2/empty-state';
import { TaskRow } from './TaskRow';
import { type Task, type TaskStatus } from './types';
import { cn } from '@/lib/utils';

/* ── skeleton ───────────────────────────────────────────────────────────── */

function TaskRowSkeleton() {
  return (
    <TableRow>
      <td className="w-10 pr-0 py-3 pl-4">
        <Skeleton className="w-4 h-4 rounded-full" />
      </td>
      <td className="py-3 px-3">
        <Skeleton className="h-3.5 w-48 rounded" />
        <Skeleton className="h-2.5 w-28 rounded mt-1.5" />
      </td>
      <td className="hidden sm:table-cell py-3 px-3">
        <Skeleton className="h-4 w-16 rounded-full" />
      </td>
      <td className="hidden md:table-cell py-3 px-3">
        <Skeleton className="h-4 w-14 rounded-full" />
      </td>
      <td className="hidden lg:table-cell py-3 px-3">
        <Skeleton className="w-6 h-6 rounded-full" />
      </td>
      <td className="hidden sm:table-cell py-3 px-3">
        <Skeleton className="h-3.5 w-12 rounded" />
      </td>
      <td className="hidden lg:table-cell py-3 px-3">
        <Skeleton className="h-5 w-5 rounded" />
      </td>
      <td className="w-10 pl-0 py-3 pr-4" />
    </TableRow>
  );
}

/* ── group header ───────────────────────────────────────────────────────── */

const STATUS_ORDER: TaskStatus[] = ['overdue', 'open', 'in_progress', 'done'];

const STATUS_LABELS: Record<TaskStatus, string> = {
  overdue: 'Overdue',
  open: 'Open',
  in_progress: 'In progress',
  done: 'Done',
};

/* ── component ──────────────────────────────────────────────────────────── */

interface TasksTableProps {
  tasks: Task[];
  isLoading?: boolean;
  onToggleDone?: (id: string) => void;
  onEdit?: (id: string) => void;
  onDelete?: (id: string) => void;
}

export function TasksTable({
  tasks,
  isLoading = false,
  onToggleDone,
  onEdit,
  onDelete,
}: TasksTableProps) {
  const [groupByStatus, setGroupByStatus] = useState(false);

  /* ── empty / loading ──────────────────────────────────────────────────── */

  if (isLoading) {
    return (
      <div className="rounded-[var(--r-lg)] border border-[var(--line)] overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10 pr-0" />
              <TableHead>Task</TableHead>
              <TableHead className="hidden sm:table-cell">Status</TableHead>
              <TableHead className="hidden md:table-cell">Priority</TableHead>
              <TableHead className="hidden lg:table-cell">Assignee</TableHead>
              <TableHead className="hidden sm:table-cell">Due</TableHead>
              <TableHead className="hidden lg:table-cell">Synced</TableHead>
              <TableHead className="w-10 pl-0" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {[0, 1, 2, 3, 4].map((i) => (
              <TaskRowSkeleton key={i} />
            ))}
          </TableBody>
        </Table>
      </div>
    );
  }

  if (tasks.length === 0) {
    return (
      <EmptyState
        icon={ClipboardList}
        title="No tasks"
        description="Tasks extracted from your meetings will appear here."
      />
    );
  }

  /* ── group by status ────────────────────────────────────────────────────── */

  function renderRows() {
    if (!groupByStatus) {
      return tasks.map((task) => (
        <TaskRow
          key={task.id}
          task={task}
          onToggleDone={onToggleDone}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      ));
    }

    const groups = STATUS_ORDER.map((status) => ({
      status,
      items: tasks.filter((t) => t.status === status),
    })).filter((g) => g.items.length > 0);

    return groups.flatMap(({ status, items }) => [
      <TableRow key={`group-${status}`} className="bg-[var(--surface-2)]">
        <td
          colSpan={8}
          className="py-1.5 px-4 text-[11px] font-bold uppercase tracking-wide text-[var(--ink-3)]"
        >
          {STATUS_LABELS[status]} · {items.length}
        </td>
      </TableRow>,
      ...items.map((task) => (
        <TaskRow
          key={task.id}
          task={task}
          onToggleDone={onToggleDone}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      )),
    ]);
  }

  /* ── render ─────────────────────────────────────────────────────────────── */

  return (
    <div className="flex flex-col gap-2">
      {/* Group toggle */}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setGroupByStatus((v) => !v)}
          className={cn(
            'flex items-center gap-1.5 px-2 py-1 text-[11px] font-semibold rounded',
            'border border-[var(--line)] transition-colors',
            groupByStatus
              ? 'bg-[var(--ink-1)] text-[var(--surface-0)] border-[var(--ink-1)]'
              : 'text-[var(--ink-3)] hover:bg-[var(--surface-2)]',
          )}
        >
          <Layers className="h-3 w-3" />
          Group by status
        </button>
      </div>

      <div className="rounded-[var(--r-lg)] border border-[var(--line)] overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10 pr-0" />
              <TableHead>Task</TableHead>
              <TableHead className="hidden sm:table-cell">Status</TableHead>
              <TableHead className="hidden md:table-cell">Priority</TableHead>
              <TableHead className="hidden lg:table-cell">Assignee</TableHead>
              <TableHead className="hidden sm:table-cell">Due</TableHead>
              <TableHead className="hidden lg:table-cell">Synced</TableHead>
              <TableHead className="w-10 pl-0" />
            </TableRow>
          </TableHeader>
          <TableBody>{renderRows()}</TableBody>
        </Table>
      </div>
    </div>
  );
}
