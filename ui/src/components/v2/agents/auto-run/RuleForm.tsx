'use client';

import { apiFetch as spreixFetch } from '@/lib/http';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/v2/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/v2/select';
import { Input } from '@/components/ui/v2/input';
import { Label } from '@/components/ui/v2/label';
import { Button } from '@/components/ui/v2/button';
import type { KnownSeries, RuleScopeBody, ScopeType } from './types';

interface AgentOption {
  id: string;
  name: string;
  /** Catalogue agents are shared; only they may back an organization-wide rule. */
  isSystem?: boolean;
}

interface ProjectOption {
  id: string;
  name: string;
}

const SCOPE_LABELS: Record<ScopeType, string> = {
  all: 'Every meeting I record',
  project: 'Meetings in a project',
  series: 'A recurring meeting',
  keyword: 'Meetings with a word in the title',
  ai_match: 'Meetings about a topic I describe',
};

interface RuleFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  submitting: boolean;
  error: string | null;
  /** ADMIN/OWNER: may make a rule that covers every member's meetings. */
  canManageOrg?: boolean;
  onSubmit: (body: { agentId: string; scope: RuleScopeBody; organization?: boolean }) => void;
}

/**
 * Creating a rule is one dialog and at most three things to fill in: which
 * agent, which meetings, and (for the last three scopes) the project / series /
 * word. It is on by default; the toggle lives on the rule itself.
 */
export function RuleForm({ open, onOpenChange, submitting, error, canManageOrg = false, onSubmit }: RuleFormProps) {
  const [agentId, setAgentId] = useState('');
  const [scopeType, setScopeType] = useState<ScopeType>('all');
  const [projectId, setProjectId] = useState('');
  const [seriesId, setSeriesId] = useState('');
  const [keyword, setKeyword] = useState('');
  const [criteria, setCriteria] = useState('');
  const [organization, setOrganization] = useState(false);

  const agents = useQuery<AgentOption[]>({
    queryKey: ['agents', 'options'],
    enabled: open,
    staleTime: 60_000,
    queryFn: async () => {
      const res = await spreixFetch('/api/agents');
      if (!res.ok) throw new Error('Could not load agents');
      return ((await res.json()) as AgentOption[]).map((a) => ({ id: a.id, name: a.name, isSystem: a.isSystem === true }));
    },
  });
  const projects = useQuery<ProjectOption[]>({
    queryKey: ['projects', 'options'],
    enabled: open && scopeType === 'project',
    staleTime: 60_000,
    queryFn: async () => {
      const res = await spreixFetch('/api/projects?status=active&pageSize=50');
      if (!res.ok) throw new Error('Could not load projects');
      const json = (await res.json()) as { data?: ProjectOption[] };
      return (json.data ?? []).map((p) => ({ id: p.id, name: p.name }));
    },
  });
  const series = useQuery<KnownSeries[]>({
    queryKey: ['agent-autorun', 'series'],
    enabled: open,
    staleTime: 60_000,
    queryFn: async () => {
      const res = await spreixFetch('/api/agent-autorun/series');
      if (!res.ok) throw new Error('Could not load recurring meetings');
      return ((await res.json()) as { data: KnownSeries[] }).data;
    },
  });

  // An organization-wide rule uses catalogue agents only and cannot name a recurring series.
  const agentChoices = (agents.data ?? []).filter((a) => !organization || a.isSystem);
  const noSeries = (series.isSuccess && series.data.length === 0) || organization;
  const scopeBody = useMemo<RuleScopeBody | null>(() => {
    switch (scopeType) {
      case 'all':
        return { type: 'all' };
      case 'project':
        return projectId ? { type: 'project', projectId } : null;
      case 'series':
        return seriesId ? { type: 'series', seriesId } : null;
      case 'keyword':
        return keyword.trim() ? { type: 'keyword', keyword: keyword.trim() } : null;
      case 'ai_match':
        return criteria.trim().length >= 3 ? { type: 'ai_match', criteria: criteria.trim() } : null;
    }
  }, [scopeType, projectId, seriesId, keyword, criteria]);
  const canSubmit = !!agentId && !!scopeBody && !submitting;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[min(32rem,calc(100vw-2rem))]">
        <DialogHeader>
          <DialogTitle>New auto-run rule</DialogTitle>
          <DialogDescription>
            When a matching meeting finishes processing, the agent runs by itself and its result waits in your outbox.
            Nothing is sent until you approve it.
          </DialogDescription>
        </DialogHeader>

        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (canSubmit && scopeBody) onSubmit({ agentId, scope: scopeBody, ...(organization ? { organization: true } : {}) });
          }}
        >
          {canManageOrg && (
            <label className="flex items-start gap-2 rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2 text-[13px] text-[var(--ink-1)]">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={organization}
                onChange={(e) => {
                  setOrganization(e.target.checked);
                  // The choices change: a custom agent or a series is not allowed for the whole organization.
                  setAgentId('');
                  if (scopeType === 'series') setScopeType('all');
                }}
              />
              <span>
                Apply to the whole organization
                <span className="block text-[12px] text-[var(--ink-3)]">
                  Runs on every member&apos;s matching meetings. Each draft still goes to the member who owns the
                  meeting, for their approval.
                </span>
              </span>
            </label>
          )}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="autorun-agent">Agent</Label>
            <Select value={agentId} onValueChange={setAgentId}>
              <SelectTrigger id="autorun-agent">
                <SelectValue placeholder={agents.isLoading ? 'Loading agents…' : 'Choose an agent'} />
              </SelectTrigger>
              <SelectContent>
                {agentChoices.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {agents.isError && <p className="text-[12px] text-[var(--danger)]">Could not load your agents.</p>}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="autorun-scope">Run it on</Label>
            <Select value={scopeType} onValueChange={(v) => setScopeType(v as ScopeType)}>
              <SelectTrigger id="autorun-scope">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(SCOPE_LABELS) as ScopeType[]).map((t) => (
                  <SelectItem key={t} value={t} disabled={t === 'series' && noSeries}>
                    {organization && t === 'all' ? 'Every meeting in the organization' : SCOPE_LABELS[t]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {noSeries && (
              <p className="text-[12px] text-[var(--ink-3)]">
                Recurring meetings appear here after your calendar has synced one.
              </p>
            )}
          </div>

          {scopeType === 'project' && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="autorun-project">Project</Label>
              <Select value={projectId} onValueChange={setProjectId}>
                <SelectTrigger id="autorun-project">
                  <SelectValue placeholder={projects.isLoading ? 'Loading projects…' : 'Choose a project'} />
                </SelectTrigger>
                <SelectContent>
                  {(projects.data ?? []).map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {scopeType === 'series' && !noSeries && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="autorun-series">Recurring meeting</Label>
              <Select value={seriesId} onValueChange={setSeriesId}>
                <SelectTrigger id="autorun-series">
                  <SelectValue placeholder={series.isLoading ? 'Loading…' : 'Choose a recurring meeting'} />
                </SelectTrigger>
                <SelectContent>
                  {(series.data ?? []).map((s) => (
                    <SelectItem key={s.seriesId} value={s.seriesId}>
                      {s.label} ({s.occurrences})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {scopeType === 'keyword' && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="autorun-keyword">Word or phrase in the title</Label>
              <Input
                id="autorun-keyword"
                value={keyword}
                maxLength={100}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="e.g. sprint planning"
              />
            </div>
          )}

          {scopeType === 'ai_match' && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="autorun-criteria">Run this agent when the meeting is about...</Label>
              <Input
                id="autorun-criteria"
                value={criteria}
                maxLength={500}
                onChange={(e) => setCriteria(e.target.value)}
                placeholder="e.g. pricing or contract negotiations with a customer"
              />
              <p className="text-[12px] text-[var(--ink-3)]">
                An AI reads the meeting title and summary to decide. When it is unsure it runs the agent; if it is
                unavailable the agent is skipped and the activity view says so.
              </p>
            </div>
          )}

          {error && (
            <p role="alert" className="text-[13px] text-[var(--danger)]">
              {error}
            </p>
          )}

          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" variant="accent" disabled={!canSubmit}>
              {submitting ? 'Creating…' : 'Create rule'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
