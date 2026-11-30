'use client';

import { apiFetch as spreixFetch } from '@/lib/http';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessagesSquare } from 'lucide-react';
import { Button } from '@/components/ui/v2/button';
import { Input } from '@/components/ui/v2/input';
import { Skeleton } from '@/components/ui/v2/skeleton';
import { EmptyState } from '@/components/v2/empty-state';
import { ThreadRow } from '@/components/v2/threads/ThreadRow';
import { toThread, type ApiThread } from '@/components/v2/threads/ThreadList';

/**
 * The meeting page's Threads tab (spec 002 · US4): this meeting's threads, and a
 * one-line form to start another. Replaces the old static placeholder.
 *
 * Threads are listed through `GET /api/threads?recordingId=` (owner-scoped, and
 * a deleted recording lists nothing) and created with `POST /api/threads`.
 */

interface RecordingThreadsPanelProps {
  recordingId: string;
  recordingTitle?: string | null;
  /** While the meeting is still being recorded a thread about it is premature: the form is hidden. */
  status?: string | null;
}

const MAX_TITLE = 500;

async function readError(res: Response, fallback: string): Promise<string> {
  const body = await res.json().catch(() => null);
  return body?.error?.message ?? fallback;
}

export function RecordingThreadsPanel({ recordingId, recordingTitle, status }: RecordingThreadsPanelProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const listKey = ['threads', 'recording', recordingId] as const;
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: listKey,
    queryFn: async () => {
      const res = await spreixFetch(`/api/threads?recordingId=${encodeURIComponent(recordingId)}&pageSize=50`);
      if (!res.ok) throw new Error(await readError(res, 'Failed to load threads'));
      const body = await res.json();
      return (body?.data ?? []) as ApiThread[];
    },
    staleTime: 15_000,
  });

  const start = useMutation({
    mutationFn: async (threadTitle: string) => {
      const res = await spreixFetch('/api/threads', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: threadTitle, recordingId }),
      });
      if (!res.ok) throw new Error(await readError(res, 'Could not start the thread'));
      const body = await res.json();
      return body.data as { id: string };
    },
    onSuccess: async (thread) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['threads'] }),
        queryClient.invalidateQueries({ queryKey: listKey }),
      ]);
      router.push(`/v2/threads/${thread.id}`);
    },
    onError: (err: Error) => setFormError(err.message),
  });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setFormError('Enter a title for the thread.');
      return;
    }
    if (trimmed.length > MAX_TITLE) {
      setFormError(`Keep the title under ${MAX_TITLE} characters.`);
      return;
    }
    setFormError(null);
    start.mutate(trimmed);
  };

  const threads = (data ?? []).map(toThread);
  const canStart = status !== 'recording';

  return (
    <div className="flex flex-col gap-4" style={{ fontFamily: 'var(--font-v2-sans)' }}>
      {isLoading ? (
        <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading threads">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-16 w-full rounded-[var(--r-md)]" />
          ))}
        </div>
      ) : isError ? (
        <div
          role="alert"
          className="flex flex-col items-start gap-2 rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-1)] p-4 text-[13px]"
          style={{ color: 'var(--ink-2)' }}
        >
          <p>{error instanceof Error ? error.message : 'Failed to load threads'}</p>
          <Button type="button" variant="secondary" size="sm" onClick={() => refetch()} disabled={isFetching}>
            Retry
          </Button>
        </div>
      ) : threads.length === 0 ? (
        <EmptyState
          icon={MessagesSquare}
          title="No threads about this meeting yet"
          description={
            canStart
              ? 'Start one to discuss a decision or follow up with your team.'
              : 'You can start a thread once the meeting has ended.'
          }
        />
      ) : (
        <div className="flex flex-col gap-2">
          {threads.map((thread) => (
            <ThreadRow key={thread.id} thread={thread} />
          ))}
        </div>
      )}

      {canStart && (
        <form onSubmit={onSubmit} className="flex flex-col gap-2" noValidate>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              aria-label="Thread title"
              placeholder={`Discuss: ${recordingTitle?.trim() || 'this meeting'}`}
              value={title}
              maxLength={MAX_TITLE}
              onChange={(e) => {
                setTitle(e.target.value);
                if (formError) setFormError(null);
              }}
              disabled={start.isPending}
            />
            <Button type="submit" disabled={start.isPending} className="shrink-0">
              {start.isPending ? 'Starting…' : 'Start thread'}
            </Button>
          </div>
          {formError && (
            <p role="alert" className="text-[12px]" style={{ color: 'var(--danger)' }}>
              {formError}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
