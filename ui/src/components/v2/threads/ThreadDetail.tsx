'use client';

import { apiFetch as spreixFetch } from '@/lib/http';
import { useMemo, useState } from 'react';
import { ArrowLeft, Check, RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDistanceToNow } from 'date-fns';
import { Button } from '@/components/ui/v2/button';
import { ScrollArea } from '@/components/ui/v2/scroll-area';
import { Skeleton } from '@/components/ui/v2/skeleton';
import { MessageList, type Message } from './MessageList';
import { ComposeBar } from './ComposeBar';
import { LinkedRecordingPanel } from './LinkedRecordingPanel';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/use-auth';
import type { AnswerGrounding, GroundedCitation, ServedStatus } from '@/lib/grounding/types';

/** Shape returned by GET /api/threads/[id] (Thread + messages). */
interface ApiThread {
  id: string;
  title: string;
  status: string; // 'active' | 'archived'
  recordingId: string | null;
  projectId?: string | null;
  createdAt: string;
  updatedAt: string;
  messages?: ApiThreadMessage[];
}

interface ApiThreadMessage {
  id: string;
  threadId: string;
  role: string; // 'user' | 'assistant' | 'system'
  content: string;
  createdAt: string;
  /** Set on verified answers; null on plain messages and agent-run messages. */
  groundingStatus?: ServedStatus | null;
  citations?: GroundedCitation[];
  grounding?: AnswerGrounding | null;
}

const ROLE_COLORS: Record<string, string> = {
  user: '#2563EB',
  assistant: '#7C3AED',
  system: '#6B7280',
};

const ROLE_LABELS: Record<string, string> = {
  user: 'You',
  assistant: 'Spreix agent',
  system: 'System',
};

function toMessage(m: ApiThreadMessage): Message {
  const label = ROLE_LABELS[m.role] ?? m.role;
  return {
    id: m.id,
    threadId: m.threadId,
    author: {
      id: m.role,
      name: label,
      initials: label.slice(0, 1).toUpperCase(),
      color: ROLE_COLORS[m.role] ?? '#6B7280',
    },
    body: m.content,
    groundingStatus: m.groundingStatus ?? null,
    citations: m.citations ?? [],
    coverage: m.grounding?.coverage ?? null,
    createdAt: m.createdAt,
    relativeTime: formatDistanceToNow(new Date(m.createdAt), { addSuffix: true }),
  };
}

function useThread(threadId: string) {
  return useQuery({
    queryKey: ['thread', threadId],
    queryFn: async () => {
      const res = await spreixFetch(`/api/threads/${threadId}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Failed to load thread');
      return body?.data as ApiThread | null;
    },
  });
}

interface ThreadDetailProps {
  threadId: string;
}

export function ThreadDetail({ threadId }: ThreadDetailProps) {
  const { data: thread, isLoading } = useThread(threadId);
  const queryClient = useQueryClient();
  const [resolving, setResolving] = useState(false);
  const [sending, setSending] = useState(false);
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);
  const { user } = useAuth();

  const messages = useMemo<Message[]>(
    () => (thread?.messages ?? []).map(toMessage),
    [thread],
  );

  if (isLoading) {
    return <ThreadDetailSkeleton />;
  }

  if (!thread) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center py-20 text-[13px] text-[var(--ink-3)]">
        <p className="mb-3">Thread not found.</p>
        <Link href="/v2/threads" className="text-[var(--accent)] hover:underline">
          ← Back to threads
        </Link>
      </div>
    );
  }

  const isArchived = thread.status === 'archived';
  const replyCount = messages.length;

  async function handleToggleResolve() {
    setResolving(true);
    try {
      await spreixFetch(`/api/threads/${threadId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: isArchived ? 'active' : 'archived' }),
      });
      await queryClient.invalidateQueries({ queryKey: ['thread', threadId] });
      await queryClient.invalidateQueries({ queryKey: ['threads'] });
    } finally {
      setResolving(false);
    }
  }

  async function handleSend(text: string) {
    setSending(true);
    try {
      await spreixFetch(`/api/threads/${threadId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'user', content: text }),
      });
      await queryClient.invalidateQueries({ queryKey: ['thread', threadId] });
      await queryClient.invalidateQueries({ queryKey: ['threads'] });
    } finally {
      setSending(false);
    }
  }

  async function handleAsk(question: string) {
    setAsking(true);
    setAskError(null);
    try {
      const res = await spreixFetch(`/api/threads/${threadId}/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        const message = typeof body?.error === 'string' ? body.error : body?.error?.message;
        setAskError(message ?? 'Spreix could not answer that. Try again.');
      }
      // Whatever happened, show what the thread now holds.
      await queryClient.invalidateQueries({ queryKey: ['thread', threadId] });
      await queryClient.invalidateQueries({ queryKey: ['threads'] });
    } catch {
      setAskError('Spreix could not answer that. Try again.');
    } finally {
      setAsking(false);
    }
  }

  const canAsk = !!(thread.recordingId || thread.projectId);

  const yourInitials = (user?.name ?? user?.email ?? 'You')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');

  return (
    /* Two-panel layout on desktop: message feed | recording context */
    <div className="flex min-h-0 flex-1 gap-6 pb-6">

      {/* ── Left: Message feed column ─────────────────────────────────────── */}
      <div className="flex min-w-0 flex-1 flex-col">

        {/* Back link (mobile) + thread header */}
        <div className="mb-4 flex items-start gap-3">
          <Link
            href="/v2/threads"
            className="mt-0.5 shrink-0 rounded-[var(--r-sm)] border border-[var(--line)] p-1.5 text-[var(--ink-3)] hover:bg-[var(--surface-2)] hover:text-[var(--ink-1)] lg:hidden"
            aria-label="Back to threads"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>

          <div className="min-w-0 flex-1">
            {/* Thread title */}
            <h2 className="font-v2-serif text-xl font-bold leading-snug text-[var(--ink-1)] sm:text-2xl">
              {thread.title}
            </h2>

            {/* Linked recording chip — shown on mobile (right panel hidden) */}
            {thread.recordingId && (
              <div className="mt-1.5 flex flex-wrap items-center gap-2 lg:hidden">
                <div className="inline-flex items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--surface-2)] px-2 py-0.5 text-[11px] text-[var(--ink-3)]">
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M15 10l4.553-2.276A1 1 0 0 1 21 8.723v6.554a1 1 0 0 1-1.447.894L15 14M3 8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8z"/>
                  </svg>
                  Linked recording
                </div>
              </div>
            )}

            {/* Participants + archive */}
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {/* Avatar stack — you plus any agent voices in the thread */}
                <div className="flex -space-x-1.5">
                  <span
                    title="You"
                    style={{ backgroundColor: ROLE_COLORS.user }}
                    className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-[var(--surface-0)] text-[10px] font-bold text-white"
                  >
                    {yourInitials.charAt(0) || 'Y'}
                  </span>
                  {messages.some((m) => m.author.id === 'assistant') && (
                    <span
                      title="Spreix agent"
                      style={{ backgroundColor: ROLE_COLORS.assistant }}
                      className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-[var(--surface-0)] text-[10px] font-bold text-white"
                    >
                      S
                    </span>
                  )}
                </div>
                <span className="text-[11px] text-[var(--ink-3)]">
                  {replyCount} {replyCount === 1 ? 'reply' : 'replies'}
                </span>
              </div>

              {/* Archive / Reopen button */}
              <Button
                variant="secondary"
                size="sm"
                disabled={resolving}
                onClick={handleToggleResolve}
                className={cn(isArchived && 'text-[var(--positive)]')}
              >
                {isArchived ? (
                  <>
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reopen
                  </>
                ) : (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Archive
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>

        {/* Separator */}
        <hr className="border-[var(--line)]" />

        {/* Messages — scrollable */}
        <ScrollArea className="flex-1 py-2">
          <MessageList threadId={threadId} messages={messages} isLoading={isLoading} />
        </ScrollArea>

        {/* Compose bar */}
        {!isArchived && (
          <div className="mt-3">
            <ComposeBar
              threadId={threadId}
              disabled={sending || asking}
              onSend={handleSend}
              onAsk={canAsk ? handleAsk : undefined}
            />
            {asking && (
              <p className="mt-1.5 text-center text-[11px] text-[var(--ink-3)]" role="status">
                Spreix is reading the sources…
              </p>
            )}
            {askError && (
              <p className="mt-1.5 text-center text-[11px] text-[var(--negative,#b91c1c)]" role="alert">
                {askError}
              </p>
            )}
            <p className="mt-1.5 text-center text-[11px] text-[var(--ink-3)]">
              ⌘↵ to send{canAsk ? ' · ⌘⇧↵ to ask Spreix' : ''}
            </p>
          </div>
        )}

        {isArchived && (
          <div className="mt-3 rounded-[var(--r-md)] bg-[#DCFCE7] px-4 py-2.5 text-center text-[12px] font-medium text-[#15803D] dark:bg-[#14532D] dark:text-[#86EFAC]">
            This thread is archived. Reopen it to add more replies.
          </div>
        )}
      </div>

      {/* ── Right: Linked recording panel (desktop only) ──────────────────── */}
      {thread.recordingId && (
        <aside className="hidden w-72 shrink-0 flex-col gap-4 lg:flex xl:w-80">
          <LinkedRecordingPanel
            recordingId={thread.recordingId}
            className="sticky top-4"
          />
        </aside>
      )}
    </div>
  );
}

function ThreadDetailSkeleton() {
  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="space-y-2">
        <Skeleton className="h-7 w-2/3" />
        <Skeleton className="h-5 w-40 rounded-md" />
        <div className="flex items-center justify-between">
          <Skeleton className="h-6 w-32 rounded-full" />
          <Skeleton className="h-8 w-20 rounded-[var(--r-sm)]" />
        </div>
      </div>
      <hr className="border-[var(--line)]" />
      <div className="flex flex-col gap-5">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="flex items-start gap-3">
            <Skeleton className="h-8 w-8 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3 w-32" />
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-4/5" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
