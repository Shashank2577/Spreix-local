'use client';

import { apiFetch as spreixFetch } from '@/lib/http';
import { useState, useMemo } from 'react';
import { Search } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { formatDistanceToNow } from 'date-fns';
import { Input } from '@/components/ui/v2/input';
import { EmptyState } from '@/components/v2/empty-state';
import { Skeleton } from '@/components/ui/v2/skeleton';
import { MessagesSquare } from 'lucide-react';
import { ThreadFilterTabs } from './ThreadFilterTabs';
import { ThreadRow } from './ThreadRow';

export type ThreadFilter = 'all' | 'unread' | 'mentions' | 'following';

export interface ThreadParticipant {
  id: string;
  name: string;
  initials: string;
  color: string;
}

export type ThreadStatus = 'open' | 'resolved';

export interface Thread {
  id: string;
  title: string;
  status: ThreadStatus;
  unreadCount: number;
  replyCount: number;
  lastMessagePreview: string;
  lastAuthor: string;
  relativeTime: string;
  participants: ThreadParticipant[];
  linkedRecordingId: string;
  linkedRecordingTitle: string;
  linkedRecordingDate: string;
  createdAt: string;
}

/** Shape returned by GET /api/threads (Thread + _count.messages). */
export interface ApiThread {
  id: string;
  title: string;
  status: string; // 'active' | 'archived' from the API
  recordingId: string | null;
  createdAt: string;
  updatedAt: string;
  _count?: { messages?: number };
}

const AVATAR_COLORS = [
  '#2563EB', '#7C3AED', '#DB2777', '#EA580C',
  '#059669', '#0891B2', '#4F46E5', '#B45309',
];

function initialsFor(seed: string): string {
  return seed
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
}

function colorFor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

/** Map an API thread to the list-row shape the UI components expect. */
export function toThread(t: ApiThread): Thread {
  const replyCount = t._count?.messages ?? 0;
  return {
    id: t.id,
    title: t.title,
    // The API stores 'active' | 'archived'; the row treats archived as
    // resolved (dimmed, no compose).
    status: t.status === 'archived' ? 'resolved' : 'open',
    // No read-state tracking in the backend yet — unread is always 0.
    unreadCount: 0,
    replyCount,
    lastMessagePreview: `${replyCount} ${replyCount === 1 ? 'message' : 'messages'}`,
    lastAuthor: '',
    relativeTime: formatDistanceToNow(new Date(t.updatedAt), { addSuffix: true }),
    // Participant metadata isn't on the Thread model; a single "You"
    // placeholder keeps the avatar stack honest.
    participants: [
      { id: 'you', name: 'You', initials: 'Y', color: colorFor(t.id) },
    ],
    linkedRecordingId: t.recordingId ?? '',
    linkedRecordingTitle: t.recordingId ? 'Linked recording' : 'No linked recording',
    linkedRecordingDate: formatDistanceToNow(new Date(t.createdAt), { addSuffix: true }),
    createdAt: t.createdAt,
  };
}

function useThreads() {
  return useQuery({
    queryKey: ['threads'],
    queryFn: async () => {
      const res = await spreixFetch('/api/threads?pageSize=50');
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Failed to load threads');
      return (body?.data ?? []) as ApiThread[];
    },
    staleTime: 30_000,
  });
}

interface ThreadListProps {
  activeThreadId?: string;
}

export function ThreadList({ activeThreadId }: ThreadListProps) {
  const [filter, setFilter] = useState<ThreadFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const { data, isLoading } = useThreads();
  const threads = useMemo(() => (data ?? []).map(toThread), [data]);

  const unreadCount = useMemo(
    () => threads.filter((t) => t.unreadCount > 0).length,
    [threads],
  );

  const filtered = useMemo<Thread[]>(() => {
    let result = threads;

    if (filter === 'unread') {
      result = result.filter((t) => t.unreadCount > 0);
    } else if (filter === 'mentions' || filter === 'following') {
      // No mention/follow tracking in the backend yet — these filters show
      // all threads rather than silently showing nothing. See ThreadList docs.
      result = threads;
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.linkedRecordingTitle.toLowerCase().includes(q) ||
          t.lastMessagePreview.toLowerCase().includes(q),
      );
    }

    return result;
  }, [threads, filter, searchQuery]);

  return (
    <div className="flex flex-col gap-4">
      {/* Search */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-3)]" />
        <Input
          placeholder="Search threads…"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="pl-8 text-sm"
          aria-label="Search threads"
        />
      </div>

      {/* Filter tabs */}
      <ThreadFilterTabs active={filter} unreadCount={unreadCount} onChange={setFilter} />

      {/* Thread list */}
      {isLoading ? (
        <ThreadListSkeleton />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={MessagesSquare}
          title={
            searchQuery
              ? 'No threads match your search'
              : filter === 'unread'
              ? 'All caught up!'
              : 'No threads yet'
          }
          description={
            searchQuery
              ? 'Try a different search term.'
              : filter === 'unread'
              ? 'You have no unread thread activity.'
              : 'Start a discussion from any recording.'
          }
          className="mt-4"
        />
      ) : (
        <div className="flex flex-col gap-2">
          {filtered.map((thread) => (
            <ThreadRow
              key={thread.id}
              thread={thread}
              isActive={thread.id === activeThreadId}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ThreadListSkeleton() {
  return (
    <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading threads">
      {Array.from({ length: 4 }).map((_, i) => (
        <div
          key={i}
          className="rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-1)] p-4"
        >
          <div className="flex gap-3">
            <Skeleton className="mt-1.5 h-2 w-2 rounded-full" />
            <div className="flex-1 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <Skeleton className="h-3.5 w-2/3" />
                <Skeleton className="h-4 w-14 rounded-full" />
              </div>
              <Skeleton className="h-3 w-4/5" />
              <div className="flex items-center gap-2">
                <Skeleton className="h-5 w-16 rounded-full" />
                <Skeleton className="h-3 w-24" />
              </div>
              <Skeleton className="h-5 w-40 rounded-md" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
