'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { fetchMeetings, meetingsKey, relativeTime } from './project-data';

function duration(seconds: number | null): string | null {
  if (!seconds) return null;
  const m = Math.round(seconds / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

export function ProjectMeetings({ projectId }: { projectId: string }) {
  const { data, isLoading, error } = useQuery({
    queryKey: meetingsKey(projectId),
    queryFn: () => fetchMeetings(projectId),
  });

  if (isLoading) return <p className="text-[15px] leading-[22px] text-[var(--ink-3)]">Loading meetings…</p>;
  if (error) return <p className="text-[15px] leading-[22px] text-[var(--danger)]">Meetings did not load. Reload to try again.</p>;
  if (!data || data.length === 0) {
    return (
      <p className="text-[15px] leading-[22px] text-[var(--ink-2)]">
        No meetings in this project yet. Move a meeting into the project from its recording page, and it appears here.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
      {data.map((m) => (
        <li key={m.id}>
          <Link
            href={`/v2/recordings/${m.id}`}
            className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-1 py-4 hover:text-[var(--ink-1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-glow)] rounded-[var(--r-sm)]"
          >
            <span className="min-w-0 truncate text-[15px] leading-[22px] text-[var(--ink-1)]">{m.title || 'Untitled meeting'}</span>
            <span className="text-xs text-[var(--ink-3)] whitespace-nowrap">{relativeTime(m.createdAt)}</span>
            <span className="col-span-2 text-xs text-[var(--ink-3)]">
              {[m.platform, duration(m.durationSeconds), m.status].filter(Boolean).join(' · ')}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
