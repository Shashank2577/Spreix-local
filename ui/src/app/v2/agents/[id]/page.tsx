'use client';

/**
 * Agent detail page.
 *
 * Route: /v2/agents/[id]
 * Design target: redesign/mockups/v2-agent-output.html
 *
 * Data:
 *  - Agent metadata: GET /api/agents/[id]        → wired via useQuery
 *  - Run history:    GET /api/agents/[id]/runs   → wired via useQuery (newest first)
 *  - Run again:      POST /api/agents/[id]/run exists but REQUIRES a recordingId
 *                    owned by the user — no recording picker exists on this page,
 *                    so the button stays disabled with an explanatory tooltip
 *                    until a picker is built.
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { use } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Play, Info } from 'lucide-react';
import { PageShell } from '@/components/v2/page-shell';
import { PageSkeleton } from '@/components/v2/loading-skeletons';
import { Button } from '@/components/ui/v2/button';
import { useV2UserContext } from '@/components/v2/UserContext';
import {
  RunHistoryList,
  type AgentRunListItem,
} from '@/components/v2/agent-output';
import { QueryErrorNotice } from '@/components/v2/query-error-notice';
import { V2NotFound } from '@/components/v2/route-states';
import { ApiClientError, isNotFoundError } from '@/lib/api-client';

/* ── API shapes ──────────────────────────────────────────────────────────── */

interface ApiAgent {
  id: string;
  name: string;
  description: string | null;
  type: string;
  categories: string[];
  prompt: string;
  icon: string;
  isSystem: boolean;
}

interface ApiAgentRunRow {
  id: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  durationMs: number | null;
  output: unknown;
  errorMessage: string | null;
  createdAt: string;
  startedAt: string | null;
  recording?: { id: string; title: string } | null;
}

/* backend status → UI status (see components/v2/agent-output/types.ts) */
function mapStatus(status: ApiAgentRunRow['status']): AgentRunListItem['status'] {
  switch (status) {
    case 'completed':
      return 'success';
    case 'failed':
      return 'failed';
    default:
      return 'running'; // queued and running both present as in-flight
  }
}

function adaptRun(row: ApiAgentRunRow): AgentRunListItem {
  const output = (row.output ?? {}) as { title?: string; contentPreview?: string };
  return {
    id: row.id,
    recordingTitle:
      row.recording?.title ??
      output.title ??
      // queued runs may not have a recording attached yet
      'Recording unavailable',
    startedAt: row.startedAt ?? row.createdAt,
    status: mapStatus(row.status),
    duration: row.durationMs != null ? Math.round(row.durationMs / 1000) : 0,
    outputPreview: output.contentPreview ?? '',
  };
}

async function fetchRuns(agentId: string): Promise<AgentRunListItem[]> {
  const res = await spreixFetch(`/api/agents/${agentId}/runs?page=1&pageSize=50`);
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error?.message ?? 'Failed to fetch run history');
  return ((body?.data ?? []) as ApiAgentRunRow[]).map(adaptRun);
}

/* ── stats helpers ───────────────────────────────────────────────────────── */

function computeStats(items: AgentRunListItem[]) {
  const total = items.length;
  const succeeded = items.filter((r) => r.status === 'success').length;
  const successRate =
    total === 0 ? '—' : `${Math.round((succeeded / total) * 100)}%`;
  return { total, successRate };
}

/* ── page ────────────────────────────────────────────────────────────────── */

interface AgentDetailPageProps {
  params: Promise<{ id: string }>;
}

export default function AgentDetailPage({ params }: AgentDetailPageProps) {
  const { id } = use(params);
  const v2User = useV2UserContext();

  const {
    data: agentData,
    isLoading: agentLoading,
    error: agentError,
    refetch: refetchAgent,
  } = useQuery<ApiAgent>({
    queryKey: ['agents', id],
    queryFn: async () => {
      const url = `/api/agents/${id}`;
      const res = await spreixFetch(url);
      if (!res.ok) throw new ApiClientError('Could not load this agent', res.status, null, url);
      return res.json();
    },
    retry: (failureCount, err) => !isNotFoundError(err) && failureCount < 1,
    enabled: v2User.isLoaded && !!id,
    staleTime: 60_000,
  });

  const {
    data: listItems = [],
    isLoading: runsLoading,
    error: runsError,
    refetch: refetchRuns,
  } = useQuery({
    queryKey: ['agents', id, 'runs'],
    queryFn: () => fetchRuns(id),
    enabled: v2User.isLoaded && !!id,
    staleTime: 15_000,
  });

  const agentMeta = agentData
    ? { name: agentData.name, description: agentData.description ?? 'No description available.' }
    : { name: id, description: 'Loading…' };

  const { total, successRate } = computeStats(listItems);

  if (!v2User.isLoaded) {
    return (
      <PageShell
        user={{ name: '', email: '', onSettings: () => {} }}
        eyebrow="Agents"
        title="Loading…"
      >
        <PageSkeleton />
      </PageShell>
    );
  }

  if (isNotFoundError(agentError)) return <V2NotFound />;

  return (
    <PageShell
      user={{
        name: v2User.name,
        email: v2User.email,
        avatarUrl: v2User.imageUrl || undefined,
        onSettings: () => {},
      }}
      eyebrow="Agents"
      title={agentLoading ? 'Loading…' : agentMeta.name}
      topbarActions={
        <span
          className="relative inline-flex"
          title={'Pick a meeting to run this agent on — recording picker coming soon'}
        >
          <Button variant="accent" size="sm" className="gap-1.5 pr-3" disabled>
            <Play className="h-3.5 w-3.5" />
            Run again
          </Button>
          <Info className="absolute -right-1 -top-1 h-3 w-3 text-[var(--ink-3)]" />
        </span>
      }
    >
      <div className="pb-24">
        {/* Description — or why it could not be loaded (it used to say
            "Loading…" forever when the request failed). */}
        {agentError ? (
          <QueryErrorNotice
            className="mb-6"
            message={(agentError as Error).message}
            onRetry={() => refetchAgent()}
          />
        ) : (
          <p className="mb-6 max-w-2xl text-[13px] leading-5 text-[var(--ink-2)]">
            {agentMeta.description}
          </p>
        )}

        {/* Metadata: type, system flag, categories */}
        {agentData && (
          <div className="mb-6 flex flex-wrap items-center gap-2">
            {agentData.isSystem && (
              <span className="inline-flex items-center rounded-full border border-[var(--line)] bg-[var(--surface-2)] px-2 py-0.5 text-[11px] uppercase tracking-wide text-[var(--ink-2)]">
                System
              </span>
            )}
            {agentData.type && (
              <span className="inline-flex items-center rounded-full border border-[var(--line)] bg-[var(--surface-2)] px-2 py-0.5 text-[11px] text-[var(--ink-2)]">
                Type: {agentData.type}
              </span>
            )}
            {agentData.categories?.map((c) => (
              <span
                key={c}
                className="inline-flex items-center rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] text-[var(--accent)]"
              >
                {c}
              </span>
            ))}
          </div>
        )}

        {/* Prompt template — the actual instruction the agent runs on every meeting */}
        {agentData?.prompt && (
          <section className="mb-8">
            <h2 className="mb-2 text-[14px] font-semibold text-[var(--ink-1)]">
              Prompt
            </h2>
            <pre className="whitespace-pre-wrap rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--surface-2)] p-4 font-mono text-[12px] leading-5 text-[var(--ink-1)]">
              {agentData.prompt}
            </pre>
          </section>
        )}

        {/* Stats row + Run history — backed by GET /api/agents/[id]/runs */}
        <>
          <div className="mb-6 flex gap-6">
            <div>
              <p className="text-[11px] uppercase tracking-wide text-[var(--ink-3)]">
                Total runs
              </p>
              <p className="text-2xl font-semibold text-[var(--ink-1)]">{total}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wide text-[var(--ink-3)]">
                Success rate
              </p>
              <p className="text-2xl font-semibold text-[var(--ink-1)]">
                {successRate}
              </p>
            </div>
          </div>

          <h2 className="mb-3 text-[14px] font-semibold text-[var(--ink-1)]">
            Run history
          </h2>

          {runsError && (
            <p role="alert" className="mb-4 rounded-[var(--r-md)] border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-3 text-[13px] text-[var(--danger)]">
              {(runsError as Error).message}{' '}
              <button onClick={() => refetchRuns()} className="underline">
                Retry
              </button>
            </p>
          )}

          <RunHistoryList
            agentId={id}
            runs={listItems}
            isLoading={runsLoading}
          />
        </>
      </div>
    </PageShell>
  );
}
