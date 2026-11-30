'use client';

import Link from 'next/link';
import { CheckSquare, Circle, CheckCircle2 } from 'lucide-react';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/v2/card';
import { Badge } from '@/components/ui/v2/badge';
import { ScrollArea } from '@/components/ui/v2/scroll-area';
import { Skeleton } from '@/components/ui/v2/skeleton';
import { EmptyState } from '@/components/v2/empty-state';
import { cn } from '@/lib/utils';

export interface ActivityTask {
  id: string;
  title: string;
  /** e.g. "From Q3 product review · due Fri" */
  meta?: string;
  status: 'pending' | 'in_progress' | 'completed' | string;
  /** e.g. "Due Fri" | "Today" | "Mon" | "Overdue" */
  dueLabel?: string;
  dueVariant?: 'warn' | 'danger' | 'default' | 'info';
}

interface RecentActivityProps {
  tasks: ActivityTask[];
  totalOpen?: number;
  isLoading?: boolean;
}

function TaskRow({ task }: { task: ActivityTask }) {
  const isDone = task.status === 'completed';

  function StatusIcon() {
    if (isDone)
      return <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--positive)]" />;
    if (task.status === 'in_progress')
      return (
        <div className="flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border border-[var(--accent)]">
          <div className="h-2 w-2 rounded-[1px] bg-[var(--accent)]" />
        </div>
      );
    return (
      <div className="h-4 w-4 shrink-0 cursor-pointer rounded-[4px] border border-[var(--ink-3)] transition-colors hover:border-[var(--ink-1)]" />
    );
  }

  return (
    <div
      className={cn(
        'flex items-center gap-2.5 border-b border-[var(--line-2)] px-3 py-2.5 transition-colors last:border-b-0 hover:bg-[var(--surface-2)]',
        isDone && 'opacity-60',
      )}
    >
      <StatusIcon />
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            'text-[13px] font-medium text-[var(--ink-1)]',
            isDone && 'line-through',
          )}
        >
          {task.title}
        </p>
        {task.meta && (
          <p className="mt-0.5 text-[11px] text-[var(--ink-3)]">{task.meta}</p>
        )}
      </div>
      {task.dueLabel && (
        <Badge
          variant={task.dueVariant ?? 'default'}
          className="shrink-0 text-[10.5px]"
        >
          {task.dueLabel}
        </Badge>
      )}
    </div>
  );
}

function TaskSkeleton() {
  return (
    <div className="flex items-center gap-2.5 border-b border-[var(--line-2)] px-3 py-2.5 last:border-b-0">
      <Skeleton className="h-4 w-4 rounded-[4px]" />
      <div className="flex flex-1 flex-col gap-1.5">
        <Skeleton className="h-3 w-2/3" />
        <Skeleton className="h-2.5 w-1/2" />
      </div>
      <Skeleton className="h-4 w-12 rounded-full" />
    </div>
  );
}

export function RecentActivity({
  tasks,
  totalOpen,
  isLoading = false,
}: RecentActivityProps) {
  const headerLabel =
    totalOpen !== undefined ? `Your tasks · ${totalOpen} open` : 'Your tasks';

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between p-4 pb-2">
        <CardTitle className="font-v2-serif text-[16px] font-medium">
          {headerLabel}
        </CardTitle>
        <Link
          href="/v2/tasks"
          className="text-[12.5px] font-medium text-[var(--accent)] hover:underline"
        >
          All tasks →
        </Link>
      </CardHeader>

      <CardContent className="p-0">
        {isLoading ? (
          <div>
            {Array.from({ length: 4 }).map((_, i) => (
              <TaskSkeleton key={i} />
            ))}
          </div>
        ) : tasks.length === 0 ? (
          <div className="px-3 pb-3">
            <EmptyState
              icon={CheckSquare}
              title="All caught up"
              description="Tasks extracted from your meetings will appear here."
            />
          </div>
        ) : (
          <ScrollArea className="max-h-[320px]">
            <div>
              {tasks.map((task) => (
                <TaskRow key={task.id} task={task} />
              ))}
            </div>
          </ScrollArea>
        )}
      </CardContent>
    </Card>
  );
}
