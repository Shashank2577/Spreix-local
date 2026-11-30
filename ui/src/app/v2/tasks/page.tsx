'use client';

/**
 * V2 Tasks page.
 *
 * Route: /v2/tasks
 * Design target: redesign/mockups/v2-tasks.html (desktop)
 *                redesign/mockups/v2-mobile-tasks.html (mobile)
 *
 * Data: GET /api/tasks  → { tasks: TaskItem[], total, pagination }
 *
 * Shape transform: TaskItem (from /api/tasks) → Task (component type).
 * Key differences:
 *  - API `status` is 'pending'/'in_progress'/'completed'/'cancelled' but
 *    component expects 'open'/'in_progress'/'done'/'overdue'. Map accordingly.
 *  - API has no `assignee` object — the `owner` field is a meeting participant,
 *    not a workspace user. Map owner → assignee if present.
 *  - API `priority` can be null — default to 'medium'.
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { useMemo, useCallback, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { PageShell } from '@/components/v2/page-shell';
import { PageSkeleton } from '@/components/v2/loading-skeletons';
import { EmptyState } from '@/components/v2/empty-state';
import { Button } from '@/components/ui/v2/button';
import { useV2UserContext } from '@/components/v2/UserContext';
import { TasksToolbar } from '@/components/v2/tasks/TasksToolbar';
import { TasksTable } from '@/components/v2/tasks/TasksTable';
import { MobileTaskCard } from '@/components/v2/tasks/MobileTaskCard';
import { AddTaskModal } from '@/components/v2/tasks/AddTaskModal';
import { EditTaskSheet } from '@/components/v2/tasks/EditTaskSheet';
import type { Task, TaskStatus, TaskPriority } from '@/components/v2/tasks/types';
import type { TasksFilters } from '@/components/v2/tasks/TasksToolbar';
/* ── API shape (from GET /api/tasks) ────────────────────────────────────── */

interface ApiTaskOwner {
  id: string;
  name: string;
  type: string;
}

interface ApiTask {
  id: string;
  title: string;
  status: string;
  priority: string | null;
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
  source: 'ai_extracted' | 'manual';
  recording: { id: string; title: string | null; platform: string | null } | null;
  owner: ApiTaskOwner | null;
  project: { id: string; name: string; color: string | null } | null;
}

interface TasksApiResponse {
  tasks: ApiTask[];
  total: number;
}

/* ── Transform helpers ──────────────────────────────────────────────────── */

function toTaskStatus(apiStatus: string, dueDate: string | null): TaskStatus {
  if (apiStatus === 'completed' || apiStatus === 'done' || apiStatus === 'cancelled') return 'done';
  if (apiStatus === 'in_progress') return 'in_progress';
  if (dueDate && new Date(dueDate) < new Date()) return 'overdue';
  return 'open';
}

function toTaskPriority(apiPriority: string | null): TaskPriority {
  if (apiPriority === 'high') return 'high';
  if (apiPriority === 'low') return 'low';
  return 'medium';
}

const OWNER_COLOURS = ['#FF5A1F', '#16A34A', '#2563EB', '#D97706', '#7C3AED'];

function toTask(t: ApiTask, idx: number): Task {
  const initials = (t.owner?.name ?? 'U')
    .split(' ')
    .map((w) => w[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return {
    id: t.id,
    title: t.title,
    status: toTaskStatus(t.status, t.dueDate),
    priority: toTaskPriority(t.priority),
    assignee: t.owner
      ? {
          id: t.owner.id,
          name: t.owner.name,
          initials,
          colour: OWNER_COLOURS[idx % OWNER_COLOURS.length],
        }
      : undefined,
    dueDate: t.dueDate ?? undefined,
    sourceRecordingId: t.recording?.id,
    sourceRecordingTitle: t.recording?.title ?? undefined,
    projectId: t.project?.id,
    projectName: t.project?.name,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

/* ── filter / sort logic ────────────────────────────────────────────────── */

const PRIORITY_ORDER: Record<string, number> = { high: 0, medium: 1, low: 2 };

function applyFilters(tasks: Task[], filters: TasksFilters): Task[] {
  let result = tasks;

  if (filters.statusFilter !== 'all') {
    result = result.filter((t) => t.status === filters.statusFilter);
  }
  if (filters.priorityFilter !== 'all') {
    result = result.filter((t) => t.priority === filters.priorityFilter);
  }
  if (filters.assigneeId) {
    result = result.filter((t) => t.assignee?.id === filters.assigneeId);
  }
  if (filters.search.trim()) {
    const q = filters.search.toLowerCase();
    result = result.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.sourceRecordingTitle?.toLowerCase().includes(q),
    );
  }

  switch (filters.sortKey) {
    case 'dueDate':
      result = [...result].sort((a, b) => {
        if (!a.dueDate) return 1;
        if (!b.dueDate) return -1;
        return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
      });
      break;
    case 'priority':
      result = [...result].sort(
        (a, b) =>
          (PRIORITY_ORDER[a.priority] ?? 1) - (PRIORITY_ORDER[b.priority] ?? 1),
      );
      break;
    case 'title':
      result = [...result].sort((a, b) => a.title.localeCompare(b.title));
      break;
    case 'createdAt':
    default:
      result = [...result].sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
      break;
  }

  return result;
}

/* ── page component ─────────────────────────────────────────────────────── */

export default function TasksPage() {
  const v2User = useV2UserContext();
  const queryClient = useQueryClient();
  const [addTaskOpen, setAddTaskOpen] = useState(false);
  const [editTask, setEditTask] = useState<Task | null>(null);

  const [filters, setFilters] = useState<TasksFilters>({
    statusFilter: 'all',
    priorityFilter: 'all',
    assigneeId: '',
    search: '',
    sortKey: 'dueDate',
  });

  const { data, isLoading, error } = useQuery<TasksApiResponse>({
    queryKey: ['tasks', { pageSize: 100 }],
    queryFn: async () => {
      const res = await spreixFetch('/api/tasks?pageSize=100');
      if (!res.ok) throw new Error('Failed to fetch tasks');
      return res.json();
    },
    enabled: v2User.isLoaded,
    staleTime: 30_000,
  });

  const tasks = useMemo<Task[]>(
    () => (data?.tasks ?? []).map((t, idx) => toTask(t, idx)),
    [data],
  );

  /* ── derived ────────────────────────────────────────────────────────────── */

  const filteredTasks = useMemo(
    () => applyFilters(tasks, filters),
    [tasks, filters],
  );

  const assignees = useMemo(() => {
    const seen = new Map<string, string>();
    for (const t of tasks) {
      if (t.assignee) seen.set(t.assignee.id, t.assignee.name);
    }
    return Array.from(seen.entries()).map(([id, name]) => ({ id, name }));
  }, [tasks]);

  const counts = useMemo(
    () => ({
      all: tasks.length,
      open: tasks.filter((t) => t.status === 'open').length,
      in_progress: tasks.filter((t) => t.status === 'in_progress').length,
      done: tasks.filter((t) => t.status === 'done').length,
      overdue: tasks.filter((t) => t.status === 'overdue').length,
    }),
    [tasks],
  );

  /* ── mutations (optimistic) ─────────────────────────────────────────────── */

  const handleToggleDone = useCallback(
    async (id: string) => {
      const task = tasks.find((t) => t.id === id);
      if (!task) return;
      const newStatus = task.status === 'done' ? 'pending' : 'completed';
      await spreixFetch(`/api/tasks/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
    [tasks, queryClient],
  );

  const handleDelete = useCallback(
    async (id: string) => {
      await spreixFetch(`/api/tasks/${id}`, { method: 'DELETE' });
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
    [queryClient],
  );

  /* ── auth guard ─────────────────────────────────────────────────────────── */

  if (!v2User.isLoaded) {
    return (
      <PageShell
        user={{ name: '', email: '', onSettings: () => {} }}
        eyebrow="Tasks"
        title="Loading…"
      >
        <PageSkeleton />
      </PageShell>
    );
  }

  const openCount = counts.open + counts.overdue + counts.in_progress;

  /* ── render ─────────────────────────────────────────────────────────────── */

  return (
    <>
    <PageShell
      user={{
        name: v2User.name,
        email: v2User.email,
        avatarUrl: v2User.imageUrl || undefined,
        onSettings: () => {},
      }}
      eyebrow="Tasks"
      title={openCount > 0 ? `Your tasks · ${openCount} open` : 'Your tasks'}
      topbarActions={
        <Button
          variant="accent"
          size="sm"
          className="gap-1.5"
          onClick={() => setAddTaskOpen(true)}
        >
          <Plus className="h-3.5 w-3.5" />
          Add task
        </Button>
      }
    >
      <div className="pb-24 flex flex-col gap-5">
        {error ? (
          <EmptyState
            icon={Plus}
            title="Failed to load tasks"
            description="Something went wrong fetching your tasks. Please try again."
            action={<Button onClick={() => window.location.reload()}>Retry</Button>}
          />
        ) : (
          <>
            {/* Toolbar */}
            <TasksToolbar
              filters={filters}
              onFiltersChange={setFilters}
              assignees={assignees}
              counts={counts}
            />

            {/* Mobile card list (< sm) */}
            <div className="flex flex-col gap-2 sm:hidden">
              {isLoading
                ? Array.from({ length: 4 }).map((_, i) => (
                    <div
                      key={i}
                      className="h-20 rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-2)] animate-pulse"
                    />
                  ))
                : filteredTasks.map((task) => (
                    <MobileTaskCard
                      key={task.id}
                      task={task}
                      onToggleDone={handleToggleDone}
                    />
                  ))}
            </div>

            {/* Desktop table (>= sm) */}
            <div className="hidden sm:block">
              <TasksTable
                tasks={filteredTasks}
                isLoading={isLoading}
                onToggleDone={handleToggleDone}
                onEdit={(id) => {
                  const t = tasks.find((t) => t.id === id);
                  if (t) setEditTask(t);
                }}
                onDelete={handleDelete}
              />
            </div>
          </>
        )}
      </div>
    </PageShell>

    <AddTaskModal
      open={addTaskOpen}
      onOpenChange={setAddTaskOpen}
      onCreated={() => queryClient.invalidateQueries({ queryKey: ['tasks'] })}
    />
    <EditTaskSheet
      task={editTask}
      open={editTask !== null}
      onOpenChange={(open) => { if (!open) setEditTask(null); }}
      onSaved={() => queryClient.invalidateQueries({ queryKey: ['tasks'] })}
    />
    </>
  );
}
