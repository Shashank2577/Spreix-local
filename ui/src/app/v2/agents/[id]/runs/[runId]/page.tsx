'use client';

/**
 * Run output page.
 *
 * Route: /v2/agents/[id]/runs/[runId]
 * Design target: redesign/mockups/v2-agent-output.html
 *
 * Data — wired to the real backend:
 *   GET /api/agents/[id]/runs/[runId] → run detail, scoped to both agentId
 *   and userId (404 if the run doesn't belong to this user/agent pair).
 *
 * The generation core produces ONE document per run, so the run's `output`
 * JSON ({documentId,title,contentPreview}) is synthesized into a single
 * OutputBlock. Destinations come from run.outboxItems mapped to
 * DestinationItem; a run with none renders the panel's built-in empty state.
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { use } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PageShell } from '@/components/v2/page-shell';
import { PageSkeleton } from '@/components/v2/loading-skeletons';
import { useAuth } from '@/hooks/use-auth';
import {
  RunOutputHeader,
  OutputBlockList,
  DestinationsPanel,
  type AgentRun,
  type DestinationItem,
} from '@/components/v2/agent-output';

/* ── API shape (from GET /api/agents/[id]/runs/[runId]) ─────────────────── */

interface ApiRunDetail {
  id: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  input: unknown;
  output:
    | { documentId?: string; title?: string; contentPreview?: string }
    | null;
  errorMessage: string | null;
  startedAt: string | null;
  completedAt: string | null;
  durationMs: number | null;
  createdAt: string;
  agent: { id: string; name: string; icon: string; type: string };
  recording: { id: string; title: string } | null;
  outboxItems: Array<{
    id: string;
    title: string;
    type: string;
    status: string;
  }>;
}

/* backend outbox status → UI destination status */
function mapDestinationStatus(
  status: string
): DestinationItem['status'] {
  switch (status) {
    case 'sent':
      return 'sent';
    case 'failed':
      return 'failed';
    default:
      return 'queued'; // pending and approved are still in flight
  }
}

function adaptRun(row: ApiRunDetail): {
  run: AgentRun;
  destinations: DestinationItem[];
} {
  const startedAt = row.startedAt ?? row.createdAt;
  const output = row.output ?? {};

  // One document per run today → one OutputBlock synthesised from the
  // run's output JSON. When agents grow multi-block outputs this mapping
  // expands instead of changing shape.
  const blocks =
    row.status === 'completed'
      ? [
          {
            id: `${row.id}-output`,
            type: 'summary' as const,
            title: output.title ?? 'Agent output',
            content:
              output.contentPreview ??
              '_The full document is available in your Library._',
            destinations: [],
          },
        ]
      : [];

  const run: AgentRun = {
    id: row.id,
    agentId: row.agent.id,
    agentName: row.agent.name,
    recordingId: row.recording?.id ?? '',
    recordingTitle: row.recording?.title ?? 'Recording unavailable',
    status:
      row.status === 'completed'
        ? 'success'
        : row.status === 'failed'
          ? 'failed'
          : 'running',
    startedAt,
    duration:
      row.durationMs != null ? Math.round(row.durationMs / 1000) : 0,
    outputBlocks: blocks,
  };

  const destinations: DestinationItem[] = (row.outboxItems ?? []).map(
    (item) => ({
      id: item.id,
      destination: item.title,
      channel: item.type,
      status: mapDestinationStatus(item.status),
    })
  );

  return { run, destinations };
}

async function fetchRun(id: string, runId: string): Promise<ApiRunDetail> {
  const res = await spreixFetch(`/api/agents/${id}/runs/${runId}`);
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error?.message ?? 'Failed to fetch run');
  return body.data;
}

/* ── not available state ─────────────────────────────────────────────────── */

function RunNotAvailable({ message }: { message: string }) {
  return (
    <div className="py-20 text-center">
      <p className="text-[14px] text-[var(--ink-3)]">{message}</p>
    </div>
  );
}

/* ── page ────────────────────────────────────────────────────────────────── */

interface RunOutputPageProps {
  params: Promise<{ id: string; runId: string }>;
}

export default function RunOutputPage({ params }: RunOutputPageProps) {
  const { id, runId } = use(params);
  const { isLoading: authLoading, user, logout } = useAuth();

  const {
    data: runData,
    isLoading: runLoading,
    error: runError,
    refetch,
  } = useQuery({
    queryKey: ['agents', id, 'runs', runId],
    queryFn: () => fetchRun(id, runId),
    enabled: !!id && !!runId,
    staleTime: 15_000,
    retry: false, // 404s (wrong user/agent pairing) shouldn't retry 3×
  });

  const adapted = runData ? adaptRun(runData) : null;

  if (authLoading || (!adapted && runLoading)) {
    return (
      <PageShell
        user={{ name: '', email: '', onSettings: () => {}, onLogout: () => logout() }}
        eyebrow="Agents"
        title="Loading…"
      >
        <PageSkeleton />
      </PageShell>
    );
  }

  const userName = user?.name ?? user?.email ?? '';

  return (
    <PageShell
      user={{
        name: userName,
        email: user?.email ?? '',
        onSettings: () => {},
        onLogout: () => logout(),
      }}
      eyebrow="Agents"
      title={adapted ? `${adapted.run.agentName} · run output` : 'Run output'}
    >
      <div className="pb-24">
        {!adapted ? (
          runError ? (
            <>
              <p role="alert" className="mx-auto max-w-md rounded-[var(--r-md)] border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-3 text-center text-[13px] text-[var(--danger)]">
                {(runError as Error).message}{' '}
                <button onClick={() => refetch()} className="underline">
                  Retry
                </button>
              </p>
              <RunNotAvailable message="This run may not exist, or it belongs to another meeting." />
            </>
          ) : (
            <RunNotAvailable message="Run data not available." />
          )
        ) : (
          <>
            {/* Header */}
            <RunOutputHeader run={adapted.run} />

            {/* Desktop: 2-col grid; mobile: single column */}
            <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-8">
              {/* Left: output blocks (takes remaining width) */}
              <div className="min-w-0 flex-1">
                <OutputBlockList blocks={adapted.run.outputBlocks} />
              </div>

              {/* Right: destinations panel (sticky on desktop, Sheet on mobile).
                  Empty list renders the panel's own empty state. */}
              <DestinationsPanel destinations={adapted.destinations} />
            </div>
          </>
        )}
      </div>
    </PageShell>
  );
}
