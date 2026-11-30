'use client';

/**
 * V2 Agents page.
 *
 * Route: /v2/agents
 * Design target: redesign/mockups/v2-agents.html (desktop)
 *                redesign/mockups/v2-mobile-agents.html (mobile)
 *                redesign/mockups/v2-run-agent.html (run wizard)
 *
 * ──────────────────────────────────────────────────────────────────────────
 * DATA STATUS
 * ──────────────────────────────────────────────────────────────────────────
 *
 * Agents list: GET /api/agents (live).
 * Reset defaults: POST /api/agents/reset-defaults — re-seeds system agents from AGENT_TEMPLATES.
 *
 * Agent toggle: PATCH /api/agents/[id] { enabled: boolean } — not yet wired.
 * TODO: Wire toggle mutation.
 *
 * AgentRun history:  No endpoint yet — see MOCK_AGENT_RUNS in mock-data.ts.
 * TODO: GET /api/agent-runs
 *
 * AgentTemplate list: No endpoint yet — see MOCK_AGENT_TEMPLATES in mock-data.ts.
 * TODO: GET /api/agent-templates
 *
 * RunAgentModal Step 2: Wired to GET /api/recordings?pageSize=10&q= (real endpoint).
 * RunAgentModal Confirm: Wired to generateDocument(recordingId, agentId) server action.
 * ──────────────────────────────────────────────────────────────────────────
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { useState, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { Bot, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { PageShell } from '@/components/v2/page-shell';
import { PageSkeleton } from '@/components/v2/loading-skeletons';
import { Button } from '@/components/ui/v2/button';
import { useV2UserContext } from '@/components/v2/UserContext';
import {
  AgentsGrid,
  RunAgentModal,
  type Agent,
} from '@/components/v2/agents';
import type { AgentCategory } from '@/components/v2/agents/types';
import { QueryErrorNotice } from '@/components/v2/query-error-notice';

// ── API → V2 type adapter ─────────────────────────────────────────────────────
// /api/agents returns raw Prisma rows whose shape (type, categories) doesn't
// line up with the V2 Agent type (category, enabled, lastRunAt, ...). Map here
// so the page is type-safe and the cards don't crash on undefined fields.

interface ApiAgent {
  id: string;
  name: string;
  description: string | null;
  type: string;
  categories: string[];
  icon: string | null;
  isSystem: boolean;
}

// Map a DB `type` (sales/hr/scrum/...) to one of the five V2 category buckets
// used for badge colour + icon background. Unknown types fall back to "custom".
function toV2Category(type: string): AgentCategory {
  switch (type) {
    case 'general':
    case 'product':
    case 'project':
    case 'operations':
    case 'leadership':
    case 'finance':
    case 'marketing':
    case 'sales':
      return 'analysis';
    case 'scrum':
    case 'technical':
    case 'engineering':
      return 'extraction';
    case 'hr':
    case 'legal':
      return 'drafting';
    case 'coaching':
      return 'coaching';
    default:
      return 'custom';
  }
}

function adaptAgent(a: ApiAgent): Agent {
  return {
    id: a.id,
    name: a.name,
    description: a.description ?? '',
    icon: a.icon ?? '🤖',
    category: toV2Category(a.type),
    enabled: true,
    isSystem: a.isSystem,
    lastRunAt: null,
    lastRunStatus: 'idle',
    runCount: 0,
    tags: a.categories ?? [],
  };
}

// ── page component ─────────────────────────────────────────────────────────────

export default function AgentsPage() {
  const user = useV2UserContext();
  const queryClient = useQueryClient();

  // ── agents data ───────────────────────────────────────────────────────────
  const {
    data: agentsData,
    isLoading,
    error: agentsError,
    refetch: refetchAgents,
  } = useQuery<Agent[]>({
    queryKey: ['agents'],
    queryFn: async () => {
      const res = await spreixFetch('/api/agents');
      if (!res.ok) throw new Error('Could not load your agents');
      const raw = (await res.json()) as ApiAgent[];
      return raw.map(adaptAgent);
    },
    enabled: user.isLoaded,
    staleTime: 60_000,
  });
  const agents: Agent[] = agentsData ?? [];

  // ── run modal state ────────────────────────────────────────────────────────
  const [modalOpen, setModalOpen] = useState(false);
  const [preSelectedAgentId, setPreSelectedAgentId] = useState<string | null>(null);

  // ── reset-defaults inline confirm (native confirm() froze a browser
  // session and violates this codebase's no-native-dialog convention — see
  // ClipDialog's "Revoke? Yes/Cancel" pattern) ──────────────────────────────
  const [confirmingReset, setConfirmingReset] = useState(false);

  // ── handlers ───────────────────────────────────────────────────────────────

  const handleQuickRun = useCallback((agentId: string) => {
    setPreSelectedAgentId(agentId);
    setModalOpen(true);
  }, []);

  const handleOpenRunModal = useCallback(() => {
    setPreSelectedAgentId(null);
    setModalOpen(true);
  }, []);

  // ── reset defaults ─────────────────────────────────────────────────────────
  const resetDefaults = useMutation({
    mutationFn: async () => {
      const res = await spreixFetch('/api/agents/reset-defaults', { method: 'POST' });
      // The system catalogue is shared by every customer — resetting it is a
      // platform-admin action, so a regular user gets a 403 here.
      if (res.status === 403) throw new Error('Only platform admins can restore the built-in agents');
      if (!res.ok) throw new Error('Could not reset default agents');
      return res.json() as Promise<{ created: number; updated: number }>;
    },
    onSuccess: ({ created, updated }) => {
      queryClient.invalidateQueries({ queryKey: ['agents'] });
      toast.success('Default agents restored', {
        description: `${created} created, ${updated} updated`,
      });
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });

  const handleResetDefaults = useCallback(() => {
    if (resetDefaults.isPending) return;
    setConfirmingReset(true);
  }, [resetDefaults.isPending]);

  const confirmResetDefaults = useCallback(() => {
    setConfirmingReset(false);
    resetDefaults.mutate();
  }, [resetDefaults]);

  // ── auth loading guard ────────────────────────────────────────────────────

  if (!user.isLoaded) {
    return (
      <PageShell
        user={{ name: '', email: '', onSettings: () => {} }}
        eyebrow="Workspace"
        title="AI Agents"
      >
        <PageSkeleton />
      </PageShell>
    );
  }

  const activeCount = agents.filter((a) => a.enabled).length;

  // ── render ────────────────────────────────────────────────────────────────

  return (
    <>
      <PageShell
        user={{
          name: user.name,
          email: user.email,
          avatarUrl: user.imageUrl,
          onSettings: () => {},
        }}
        eyebrow="Workspace"
        title={agents.length > 0 ? `AI Agents · ${activeCount} active` : 'AI Agents'}
        topbarActions={
          <div className="flex items-center gap-2">
            {confirmingReset ? (
              <div
                className="flex items-center gap-2 rounded-[var(--r-md)] px-2.5 py-1.5"
                style={{ background: 'var(--surface-2)', border: '1px solid var(--line)' }}
              >
                <span className="text-[12px] whitespace-nowrap" style={{ color: 'var(--ink-2)' }}>
                  Restore the built-in system agents?
                </span>
                <Button
                  variant="accent"
                  size="sm"
                  onClick={confirmResetDefaults}
                  disabled={resetDefaults.isPending}
                >
                  Confirm
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmingReset(false)}
                  disabled={resetDefaults.isPending}
                >
                  Cancel
                </Button>
              </div>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                onClick={handleResetDefaults}
                disabled={resetDefaults.isPending}
              >
                {resetDefaults.isPending ? 'Resetting…' : 'Reset defaults'}
              </Button>
            )}
            <Button asChild variant="secondary" size="sm" className="gap-1.5">
              <Link href="/v2/agents/auto-run">
                <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                Auto-run
              </Link>
            </Button>
            <Button
              variant="accent"
              size="sm"
              onClick={handleOpenRunModal}
              className="gap-1.5"
            >
              <Bot className="h-3.5 w-3.5" aria-hidden="true" />
              Run agent
            </Button>
          </div>
        }
      >
        <div className="pb-24">
          {/* Page description */}
          {agents.length > 0 && (
            <p className="mb-5 max-w-xl text-[13px] leading-5 text-[var(--ink-2)]">
              {agents.length} context-aware AI agent{agents.length !== 1 ? 's' : ''} analyse every meeting. Each
              agent processes a specific type of insight and drafts results to your
              chosen destinations.
            </p>
          )}

          {/* Agent grid — a failed load must not look like "no agents". */}
          {agentsError ? (
            <QueryErrorNotice
              message={(agentsError as Error).message}
              onRetry={() => refetchAgents()}
            />
          ) : (
            <AgentsGrid
              agents={agents}
              isLoading={isLoading}
              onQuickRun={handleQuickRun}
            />
          )}
        </div>
      </PageShell>

      {/* Run wizard */}
      <RunAgentModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        preSelectedAgentId={preSelectedAgentId}
        agents={agents}
      />
    </>
  );
}
