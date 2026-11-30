/**
 * Client-side shapes for the auto-run UI. They mirror the REST contract
 * (specs/001-agent-autorun-outbox/contracts/rest-api.md section 1); the server
 * is the source of truth for every derived field (paused reason, canEdit).
 */

export type ScopeType = 'all' | 'project' | 'series' | 'keyword' | 'ai_match';

export type PausedReason = 'disabled' | 'agent_unavailable' | 'project_unavailable' | 'autonomous_agents_off';

export interface AutoRunRule {
  id: string;
  kind: 'personal' | 'organization';
  agent: { id: string | null; name: string; available: boolean };
  scope: {
    type: ScopeType;
    projectId?: string;
    projectName?: string;
    seriesId?: string;
    seriesLabel?: string;
    keyword?: string;
    criteria?: string;
  };
  enabled: boolean;
  enabledAt: string;
  pausedReason: PausedReason | null;
  pausedMessage: string | null;
  missingConnection: 'slack' | 'notion' | null;
  /** The author's name is sent to admins for organization-wide rules only. */
  createdBy: { isMe: boolean; name?: string };
  canEdit: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface KnownSeries {
  seriesId: string;
  label: string;
  lastSeenAt: string;
  occurrences: number;
}

/** The body POSTed to /api/agent-autorun/rules. */
export type RuleScopeBody =
  | { type: 'all' }
  | { type: 'project'; projectId: string }
  | { type: 'series'; seriesId: string }
  | { type: 'keyword'; keyword: string }
  | { type: 'ai_match'; criteria: string };

export const RULES_QUERY_KEY = ['agent-autorun', 'rules'] as const;

/** One row of GET /api/agent-autorun/activity (contracts/rest-api.md section 2). */
export interface ActivityRow {
  id: string;
  meeting: { id: string | null; title: string };
  agent: { id: string | null; name: string };
  rules: Array<{ id: string; label: string }>;
  status: 'pending' | 'completed' | 'nothing_to_draft' | 'skipped' | 'failed';
  reason: string | null;
  message: string;
  action: { label: string; href: string } | null;
  aiActions: number;
  aiActionBreakdown: { run: number; delivery: number };
  draft: { id: string; type: string; status: string; sentAt: string | null; deliveryError: string | null } | null;
  decidedAt: string;
  finishedAt: string | null;
}

export interface ActivityPageData {
  rows: ActivityRow[];
  total: number;
  waiting: number;
  oldestWaitingAt: string | null;
  aiActionsTotal: number;
}

/** GET /api/agent-autorun/activity/org. */
export interface OrgSummaryData {
  period: string;
  totals: {
    runs: number;
    completed: number;
    skipped: number;
    failed: number;
    nothingToDraft: number;
    aiActions: number;
    draftsSent: number;
    draftsWaiting: number;
  };
  byAgent: Array<{ agentId: string | null; agentName: string; runs: number; aiActions: number; draftsSent: number }>;
  byRule: Array<{ ruleId: string; label: string; kind: 'personal' | 'organization'; runs: number; aiActions: number }>;
  byReason: Array<{ reason: string; count: number }>;
  autonomousAgents: { enabled: boolean; canManage: boolean };
}

export const ACTIVITY_QUERY_KEY = ['agent-autorun', 'activity'] as const;
export const ORG_SUMMARY_QUERY_KEY = ['agent-autorun', 'activity', 'org'] as const;
