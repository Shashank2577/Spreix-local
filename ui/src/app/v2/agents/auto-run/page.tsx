'use client';

/**
 * Auto-run: choose which agents run by themselves when a meeting's analysis
 * finishes (Rules), see what they did and what it cost (Activity), and - for
 * admins - the organization's totals (Organization). Their drafts wait in the
 * outbox for approval.
 *
 * Route: /v2/agents/auto-run
 * Data: GET/POST /api/agent-autorun/rules, PATCH/DELETE /api/agent-autorun/rules/[id],
 *       GET /api/agent-autorun/activity, GET /api/agent-autorun/activity/org
 * (specs/001-agent-autorun-outbox/contracts/rest-api.md).
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { PageShell } from '@/components/v2/page-shell';
import { PageSkeleton } from '@/components/v2/loading-skeletons';
import { QueryErrorNotice } from '@/components/v2/query-error-notice';
import { Button } from '@/components/ui/v2/button';
import { useV2UserContext } from '@/components/v2/UserContext';
import {
  ActivityTable,
  OrgSummary,
  PausedBanner,
  RuleForm,
  RulesTable,
  type AutoRunRule,
  type RuleScopeBody,
} from '@/components/v2/agents/auto-run';
import {
  ACTIVITY_QUERY_KEY,
  ORG_SUMMARY_QUERY_KEY,
  RULES_QUERY_KEY,
  type ActivityPageData,
  type ActivityRow,
  type OrgSummaryData,
} from '@/components/v2/agents/auto-run/types';
import { describeWaiting, periodKey, periodOptions } from '@/components/v2/agents/auto-run/activity-format';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/v2/tabs';

async function readError(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    return body.error?.message ?? fallback;
  } catch {
    return fallback;
  }
}

export default function AutoRunPage() {
  const user = useV2UserContext();
  const queryClient = useQueryClient();
  const [formOpen, setFormOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [tab, setTab] = useState<'rules' | 'activity' | 'organization'>('rules');
  const [period, setPeriod] = useState(() => periodKey(new Date()));
  const [statusFilter, setStatusFilter] = useState('');
  const [agentFilter, setAgentFilter] = useState('');
  const [activityPage, setActivityPage] = useState(1);

  const rulesQuery = useQuery<AutoRunRule[]>({
    queryKey: RULES_QUERY_KEY,
    enabled: user.isLoaded,
    staleTime: 15_000,
    queryFn: async () => {
      const res = await spreixFetch('/api/agent-autorun/rules');
      if (!res.ok) throw new Error(await readError(res, 'Could not load your auto-run rules'));
      return ((await res.json()) as { data: AutoRunRule[] }).data;
    },
  });
  const rules = rulesQuery.data ?? [];

  // Admins (and owners) may manage the switch and organization-wide rules; the flags API says who.
  const orgFlags = useQuery<{ canManage: boolean }>({
    queryKey: ['org', 'flags', 'can-manage'],
    enabled: user.isLoaded,
    staleTime: 60_000,
    queryFn: async () => {
      const res = await spreixFetch('/api/org/flags');
      if (!res.ok) return { canManage: false };
      const body = (await res.json()) as { canManage?: boolean };
      return { canManage: body.canManage === true };
    },
  });
  const canManageOrg = orgFlags.data?.canManage === true;
  const periods = periodOptions(new Date());

  const activityQuery = useQuery<ActivityPageData>({
    queryKey: [...ACTIVITY_QUERY_KEY, period, statusFilter, agentFilter, activityPage],
    enabled: user.isLoaded && tab === 'activity',
    staleTime: 15_000,
    queryFn: async () => {
      const params = new URLSearchParams({ period, page: String(activityPage), pageSize: '25' });
      if (statusFilter) params.set('status', statusFilter);
      if (agentFilter) params.set('agentId', agentFilter);
      const res = await spreixFetch(`/api/agent-autorun/activity?${params}`);
      if (!res.ok) throw new Error(await readError(res, 'Could not load activity'));
      const body = (await res.json()) as {
        data: ActivityRow[];
        meta?: { total?: number; waiting?: number; oldestWaitingAt?: string | null; aiActionsTotal?: number };
      };
      return {
        rows: body.data,
        total: body.meta?.total ?? body.data.length,
        waiting: body.meta?.waiting ?? 0,
        oldestWaitingAt: body.meta?.oldestWaitingAt ?? null,
        aiActionsTotal: body.meta?.aiActionsTotal ?? 0,
      };
    },
  });
  const agentOptions = useQuery<Array<{ id: string; name: string }>>({
    queryKey: ['agents', 'options'],
    enabled: user.isLoaded && tab === 'activity',
    staleTime: 60_000,
    queryFn: async () => {
      const res = await spreixFetch('/api/agents');
      if (!res.ok) return [];
      return ((await res.json()) as Array<{ id: string; name: string }>).map((a) => ({ id: a.id, name: a.name }));
    },
  });
  const orgSummary = useQuery<OrgSummaryData>({
    queryKey: [...ORG_SUMMARY_QUERY_KEY, period],
    enabled: user.isLoaded && tab === 'organization' && canManageOrg,
    staleTime: 15_000,
    queryFn: async () => {
      const res = await spreixFetch(`/api/agent-autorun/activity/org?period=${period}`);
      if (!res.ok) throw new Error(await readError(res, 'Could not load the organization summary'));
      return ((await res.json()) as { data: OrgSummaryData }).data;
    },
  });

  const createRule = useMutation({
    mutationFn: async (body: { agentId: string; scope: RuleScopeBody; organization?: boolean }) => {
      const res = await spreixFetch('/api/agent-autorun/rules', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(await readError(res, 'Could not create the rule'));
    },
    onSuccess: () => {
      setFormOpen(false);
      setFormError(null);
      void queryClient.invalidateQueries({ queryKey: RULES_QUERY_KEY });
      toast.success('Rule created', { description: 'It applies to meetings that finish from now on.' });
    },
    onError: (err: Error) => setFormError(err.message),
  });

  const toggleRule = useMutation({
    mutationFn: async ({ rule, enabled }: { rule: AutoRunRule; enabled: boolean }) => {
      setBusyId(rule.id);
      const res = await spreixFetch(`/api/agent-autorun/rules/${rule.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ enabled }),
      });
      if (!res.ok) throw new Error(await readError(res, 'Could not update the rule'));
    },
    onSettled: () => {
      setBusyId(null);
      void queryClient.invalidateQueries({ queryKey: RULES_QUERY_KEY });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteRule = useMutation({
    mutationFn: async (rule: AutoRunRule) => {
      setBusyId(rule.id);
      const res = await spreixFetch(`/api/agent-autorun/rules/${rule.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(await readError(res, 'Could not delete the rule'));
    },
    onSettled: () => {
      setBusyId(null);
      void queryClient.invalidateQueries({ queryKey: RULES_QUERY_KEY });
    },
    onSuccess: () => toast.success('Rule deleted', { description: 'Drafts it already made are untouched.' }),
    onError: (err: Error) => toast.error(err.message),
  });

  if (!user.isLoaded) {
    return (
      <PageShell user={{ name: '', email: '', onSettings: () => {} }} eyebrow="Workspace" title="Auto-run">
        <PageSkeleton />
      </PageShell>
    );
  }

  return (
    <>
      <PageShell
        user={{ name: user.name, email: user.email, avatarUrl: user.imageUrl, onSettings: () => {} }}
        eyebrow="AI Agents"
        title="Auto-run"
        topbarActions={
          <Button
            variant="accent"
            size="sm"
            className="gap-1.5"
            onClick={() => {
              setFormError(null);
              setFormOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            New rule
          </Button>
        }
      >
        <div className="pb-24">
          <p className="mb-5 max-w-xl text-[13px] leading-5 text-[var(--ink-2)]">
            Choose which agents run by themselves after a meeting is processed. Each result waits in your{' '}
            <Link href="/v2/outbox" className="text-[var(--accent)] underline-offset-2 hover:underline">
              outbox
            </Link>{' '}
            as a draft: nothing is sent or posted until you approve it. Rules only apply to meetings that finish after
            you turn them on.
          </p>

          <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)} className="mb-4">
            <TabsList className="h-auto gap-0.5 bg-transparent p-0">
              <TabsTrigger value="rules" className="h-8 px-3 text-[12px] data-[state=active]:bg-[var(--surface-2)] data-[state=active]:shadow-none">Rules</TabsTrigger>
              <TabsTrigger value="activity" className="h-8 px-3 text-[12px] data-[state=active]:bg-[var(--surface-2)] data-[state=active]:shadow-none">Activity</TabsTrigger>
              {canManageOrg && (
                <TabsTrigger value="organization" className="h-8 px-3 text-[12px] data-[state=active]:bg-[var(--surface-2)] data-[state=active]:shadow-none">Organization</TabsTrigger>
              )}
            </TabsList>
          </Tabs>

          {tab === 'rules' && (
            <>
          {rulesQuery.isError ? (
            <QueryErrorNotice message={(rulesQuery.error as Error).message} onRetry={() => rulesQuery.refetch()} />
          ) : rulesQuery.isLoading ? (
            <PageSkeleton />
          ) : (
            <>
              <PausedBanner rules={rules} canManage={canManageOrg} />
              {rules.length === 0 ? (
                <div className="rounded-[var(--r-md)] border border-dashed border-[var(--line)] px-4 py-10 text-center">
                  <p className="text-[14px] font-medium text-[var(--ink-1)]">No auto-run rules yet</p>
                  <p className="mx-auto mt-1 max-w-sm text-[13px] text-[var(--ink-2)]">
                    Pick an agent and the meetings it should cover, and its drafts will be waiting after each one.
                  </p>
                  <Button variant="accent" size="sm" className="mt-4" onClick={() => setFormOpen(true)}>
                    Create your first rule
                  </Button>
                </div>
              ) : (
                <RulesTable
                  rules={rules}
                  busyId={busyId}
                  onToggle={(rule, enabled) => toggleRule.mutate({ rule, enabled })}
                  onDelete={(rule) => deleteRule.mutate(rule)}
                />
              )}
            </>
          )}
            </>
          )}

          {tab !== 'rules' && (
            <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="Filter activity">
              <select
                aria-label="Month"
                value={period}
                onChange={(e) => {
                  setPeriod(e.target.value);
                  setActivityPage(1);
                }}
                className="h-8 rounded-[var(--r-sm)] border border-[var(--line)] bg-[var(--surface-2)] px-2 text-[12px] text-[var(--ink-1)]"
              >
                {periods.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </select>
              {tab === 'activity' && (
                <>
                  <select
                    aria-label="Outcome"
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value);
                      setActivityPage(1);
                    }}
                    className="h-8 rounded-[var(--r-sm)] border border-[var(--line)] bg-[var(--surface-2)] px-2 text-[12px] text-[var(--ink-1)]"
                  >
                    <option value="">Every outcome</option>
                    <option value="completed">Draft ready</option>
                    <option value="skipped">Skipped</option>
                    <option value="failed">Failed</option>
                    <option value="nothing_to_draft">Nothing to draft</option>
                    <option value="pending">Running</option>
                  </select>
                  <select
                    aria-label="Agent"
                    value={agentFilter}
                    onChange={(e) => {
                      setAgentFilter(e.target.value);
                      setActivityPage(1);
                    }}
                    className="h-8 max-w-[12rem] rounded-[var(--r-sm)] border border-[var(--line)] bg-[var(--surface-2)] px-2 text-[12px] text-[var(--ink-1)]"
                  >
                    <option value="">Every agent</option>
                    {(agentOptions.data ?? []).map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </>
              )}
            </div>
          )}

          {tab === 'activity' &&
            (activityQuery.isError ? (
              <QueryErrorNotice message={(activityQuery.error as Error).message} onRetry={() => activityQuery.refetch()} />
            ) : activityQuery.isLoading || !activityQuery.data ? (
              <PageSkeleton />
            ) : (
              <>
                <p role="status" className="mb-3 text-[13px] text-[var(--ink-2)]">
                  {activityQuery.data.total} run{activityQuery.data.total === 1 ? '' : 's'} · {activityQuery.data.aiActionsTotal} AI action
                  {activityQuery.data.aiActionsTotal === 1 ? '' : 's'} used
                  {describeWaiting(activityQuery.data.waiting, activityQuery.data.oldestWaitingAt)
                    ? ` · ${describeWaiting(activityQuery.data.waiting, activityQuery.data.oldestWaitingAt)}`
                    : ''}
                </p>
                {activityQuery.data.rows.length === 0 ? (
                  <div className="rounded-[var(--r-md)] border border-dashed border-[var(--line)] px-4 py-10 text-center text-[13px] text-[var(--ink-2)]">
                    Nothing has run on its own in this period.
                  </div>
                ) : (
                  <ActivityTable rows={activityQuery.data.rows} />
                )}
                {activityQuery.data.total > 25 && (
                  <div className="mt-4 flex items-center justify-between text-[12px] text-[var(--ink-3)]">
                    <Button variant="ghost" size="sm" disabled={activityPage <= 1} onClick={() => setActivityPage((p) => p - 1)}>
                      Newer
                    </Button>
                    <span>
                      Page {activityPage} of {Math.ceil(activityQuery.data.total / 25)}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={activityPage >= Math.ceil(activityQuery.data.total / 25)}
                      onClick={() => setActivityPage((p) => p + 1)}
                    >
                      Older
                    </Button>
                  </div>
                )}
              </>
            ))}

          {tab === 'organization' &&
            canManageOrg &&
            (orgSummary.isError ? (
              <QueryErrorNotice message={(orgSummary.error as Error).message} onRetry={() => orgSummary.refetch()} />
            ) : orgSummary.isLoading || !orgSummary.data ? (
              <PageSkeleton />
            ) : (
              <OrgSummary summary={orgSummary.data} />
            ))}
        </div>
      </PageShell>

      <RuleForm
        open={formOpen}
        onOpenChange={setFormOpen}
        submitting={createRule.isPending}
        error={formError}
        canManageOrg={canManageOrg}
        onSubmit={(body) => createRule.mutate(body)}
      />
    </>
  );
}
