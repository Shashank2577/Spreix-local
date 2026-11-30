'use client';

/**
 * ProjectLedger — the project list as a ledger of rows, not a card grid.
 *
 * A project is a working file: meetings, documents and decisions gathered
 * under one name. Each row answers "what is this and when did it last move"
 * in one glance, and reads the same on a phone and a desktop.
 */

import Link from 'next/link';
import { FolderPlus } from 'lucide-react';
import { Skeleton } from '@/components/ui/v2/skeleton';
import { EmptyState } from '@/components/v2/empty-state';
import { Button } from '@/components/ui/v2/button';

export interface LedgerProject {
  id: string;
  name: string;
  description: string | null;
  updatedAt: string;
  _count: { savedItems: number; recordings: number };
}

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

function lastMoved(iso: string): string {
  const days = Math.round((Date.parse(iso) - Date.now()) / 86_400_000);
  if (Math.abs(days) < 1) {
    const hours = Math.round((Date.parse(iso) - Date.now()) / 3_600_000);
    return Math.abs(hours) < 1 ? 'just now' : relative.format(hours, 'hour');
  }
  return relative.format(days, 'day');
}

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

interface ProjectLedgerProps {
  projects: LedgerProject[];
  isLoading: boolean;
  onNewProject: () => void;
}

export function ProjectLedger({ projects, isLoading, onNewProject }: ProjectLedgerProps) {
  if (isLoading) {
    return (
      <div className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
        {[0, 1, 2].map((i) => (
          <div key={i} className="space-y-2 py-5">
            <Skeleton className="h-6 w-1/2 rounded" />
            <Skeleton className="h-4 w-3/4 rounded" />
          </div>
        ))}
      </div>
    );
  }

  if (projects.length === 0) {
    return (
      <EmptyState
        icon={FolderPlus}
        title="No projects yet"
        description="A project gathers the meetings, documents and decisions about one piece of work, so you can ask across all of them at once."
        action={<Button variant="accent" onClick={onNewProject}>Create a project</Button>}
      />
    );
  }

  return (
    <ul className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
      {projects.map((p) => (
        <li key={p.id}>
          <Link
            href={`/v2/projects/${p.id}`}
            className="group grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-1.5 py-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-glow)] rounded-[var(--r-sm)]"
          >
            <h2 className="min-w-0 truncate font-v2-serif text-[22px] leading-7 text-[var(--ink-1)] group-hover:underline underline-offset-4 decoration-[var(--line)]">
              {p.name}
            </h2>
            <p className="self-start whitespace-nowrap pt-1 text-right text-xs text-[var(--ink-3)]">
              {lastMoved(p.updatedAt)}
            </p>
            {p.description && (
              <p className="col-span-2 line-clamp-2 text-sm text-[var(--ink-2)] sm:col-span-1">
                {p.description}
              </p>
            )}
            <p className="col-span-2 text-xs tabular-nums text-[var(--ink-3)]">
              {count(p._count.recordings, 'meeting', 'meetings')}
              <span aria-hidden="true"> · </span>
              {count(p._count.savedItems, 'saved item', 'saved items')}
            </p>
          </Link>
        </li>
      ))}
    </ul>
  );
}
