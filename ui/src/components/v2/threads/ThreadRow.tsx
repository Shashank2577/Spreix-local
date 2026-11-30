'use client';

import { useRouter } from 'next/navigation';
import { cn } from '@/lib/utils';
import type { Thread } from './ThreadList';

interface ThreadRowProps {
  thread: Thread;
  isActive?: boolean;
}

export function ThreadRow({ thread, isActive = false }: ThreadRowProps) {
  const router = useRouter();
  const isResolved = thread.status === 'resolved';
  const hasUnread = thread.unreadCount > 0;

  return (
    <button
      type="button"
      aria-label={`Open thread: ${thread.title}`}
      onClick={() => router.push(`/v2/threads/${thread.id}`)}
      className={cn(
        'group w-full rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-1)] p-4',
        'text-left transition-colors hover:bg-[var(--surface-2)]',
        isActive && 'border-[var(--accent)] bg-[var(--surface-2)]',
        isResolved && 'opacity-60',
      )}
    >
      <div className="flex items-start gap-3">
        {/* Unread indicator dot */}
        <div className="mt-1.5 w-2 shrink-0">
          {hasUnread && (
            <span
              className="block h-2 w-2 rounded-full bg-[var(--accent)]"
              aria-label={`${thread.unreadCount} unread`}
            />
          )}
        </div>

        {/* Body */}
        <div className="min-w-0 flex-1">
          {/* Title + badge row */}
          <div className="mb-1 flex items-start justify-between gap-2">
            <h3
              className={cn(
                'text-sm font-medium leading-snug text-[var(--ink-1)]',
                hasUnread && 'font-semibold',
              )}
            >
              {thread.title}
            </h3>

            {/* Status badge / unread count */}
            {isResolved ? (
              <span className="shrink-0 rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[10px] font-bold text-[#15803D] dark:bg-[#14532D] dark:text-[#86EFAC]">
                Resolved
              </span>
            ) : hasUnread ? (
              <span className="shrink-0 rounded-full bg-[#DBEAFE] px-2 py-0.5 text-[10px] font-bold text-[#1D4ED8] dark:bg-[#1E3A5F] dark:text-[#93C5FD]">
                {thread.unreadCount} new
              </span>
            ) : null}
          </div>

          {/* Last message preview */}
          {thread.lastMessagePreview && !isResolved && (
            <p className="mb-1.5 truncate text-[12px] text-[var(--ink-3)]">
              {thread.lastMessagePreview}
            </p>
          )}

          {/* Meta row */}
          <div className="flex items-center gap-2">
            {/* Avatar stack */}
            <div className="flex -space-x-1.5">
              {thread.participants.slice(0, 3).map((p) => (
                <span
                  key={p.id}
                  title={p.name}
                  style={{ backgroundColor: p.color }}
                  className="flex h-5 w-5 items-center justify-center rounded-full border border-[var(--surface-1)] text-[9px] font-bold text-white"
                >
                  {p.initials.charAt(0)}
                </span>
              ))}
            </div>

            {/* Reply count + time */}
            <span className="text-[11px] text-[var(--ink-3)]">
              {thread.replyCount} {thread.replyCount === 1 ? 'reply' : 'replies'} · {thread.relativeTime}
            </span>
          </div>

          {/* Linked recording chip */}
          <div className="mt-2 inline-flex items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--surface-2)] px-1.5 py-0.5 text-[10px] text-[var(--ink-3)]">
            <span className="opacity-60">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M15 10l4.553-2.276A1 1 0 0 1 21 8.723v6.554a1 1 0 0 1-1.447.894L15 14M3 8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8z"/>
              </svg>
            </span>
            {thread.linkedRecordingTitle} · {thread.linkedRecordingDate}
          </div>
        </div>
      </div>
    </button>
  );
}
