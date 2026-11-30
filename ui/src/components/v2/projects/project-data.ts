/**
 * Data for the project workspace. One place that knows which endpoint answers
 * which question about a project, so the sections stay small.
 *
 *   meetings   → GET /api/recordings?projectId=…       (the project's meetings)
 *   items      → GET /api/saved-items?projectId=…      (decisions, risks, actions)
 *   wiki       → GET /api/projects/:id/wiki            (the generated summary)
 *   decisions  → GET /api/projects/:id/decisions       (the decision log, spec 005 C3)
 */

import { apiGet } from '@/lib/api-client';

export interface ProjectMeeting {
  id: string;
  title: string | null;
  status: string;
  createdAt: string;
  durationSeconds: number | null;
  platform: string | null;
}

export interface ProjectItem {
  id: string;
  itemType: string;
  status: string | null;
  createdAt: string;
  recording: { id: string; title: string | null } | null;
  sourceTask: { title: string; description: string | null; dueDate: string | null } | null;
  sourceInsight: { type: string; content: string } | null;
}

export type ItemKind = 'decision' | 'risk' | 'action' | 'other';

export function itemKind(item: ProjectItem): ItemKind {
  if (item.itemType === 'task') return 'action';
  const insight = item.sourceInsight?.type?.toLowerCase();
  if (insight === 'decision') return 'decision';
  if (insight === 'risk') return 'risk';
  return 'other';
}

export function itemText(item: ProjectItem): string {
  return item.sourceTask?.title || item.sourceInsight?.content || '(untitled)';
}

export function isOpen(item: ProjectItem): boolean {
  if (itemKind(item) !== 'action') return false;
  return item.status !== 'done' && item.status !== 'completed' && item.status !== 'dismissed';
}

/**
 * A finding from a meeting's analysis (decision, risk, blocker, agreement, key
 * point…). These exist for every analysed meeting, whether or not anyone saved them.
 */
export interface ProjectInsight {
  id: string;
  type: string;
  content: string;
  severity: string | null;
  confidence: number | null;
  createdAt: string;
  recording: { id: string; title: string | null; createdAt: string } | null;
  /** Transcript quotes the finding rests on. Empty means it has no citation. */
  evidence: { quote: string; timestamp: number | null; segmentId: string | null }[];
}

/** 1:43:05 for 6185 s, 05:43 for 343 s. */
export function formatTimestamp(seconds: number | null): string | null {
  if (seconds === null || !Number.isFinite(seconds)) return null;
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mmss = `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return h > 0 ? `${h}:${mmss}` : mmss;
}

/** 13 Oct 2026 — the meeting's date, not the moment the insight was written. */
export function longDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export const insightsKey = (projectId: string) => ['project-insights', projectId] as const;

export async function fetchInsights(projectId: string): Promise<ProjectInsight[]> {
  const res = await apiGet<{ data: ProjectInsight[] }>(`/api/projects/${projectId}/insights`);
  return res.data ?? [];
}

export const meetingsKey = (projectId: string) => ['project-meetings', projectId] as const;
export const itemsKey = (projectId: string) => ['project-items', projectId] as const;
export const wikiKey = (projectId: string) => ['project-wiki', projectId] as const;
export const decisionsKey = (projectId: string) => ['project-decisions', projectId] as const;

export async function fetchMeetings(projectId: string): Promise<ProjectMeeting[]> {
  const res = await apiGet<{ data: ProjectMeeting[] }>(
    `/api/recordings?projectId=${projectId}&pageSize=50`,
  );
  return res.data ?? [];
}

export async function fetchItems(projectId: string): Promise<ProjectItem[]> {
  const res = await apiGet<{ data: ProjectItem[] }>(
    `/api/saved-items?projectId=${projectId}&pageSize=100`,
  );
  return res.data ?? [];
}

export interface ProjectWiki {
  markdown: string;
  generatedAt: string;
  version: number;
  sourcesUsed: number;
}

export async function fetchWiki(projectId: string): Promise<ProjectWiki | null> {
  const res = await apiGet<{ wiki: { markdown: string; generatedAt: string; version: number; sourcesUsed: number } | null }>(
    `/api/projects/${projectId}/wiki`,
  );
  return res.wiki
    ? { markdown: res.wiki.markdown, generatedAt: res.wiki.generatedAt, version: res.wiki.version, sourcesUsed: res.wiki.sourcesUsed }
    : null;
}

// ── decision log (spec 005, contract C3) ────────────────────────────────────

export type DecisionStatus = 'active' | 'superseded' | 'contradicted';

export interface DecisionEvidence {
  segmentId: string | null;
  timestamp: number | null;
  quote: string;
}

export interface ProjectDecision {
  id: string;
  statement: string;
  decidedAt: string;
  status: DecisionStatus;
  relationNote: string | null;
  evidence: DecisionEvidence[];
  recording: { id: string; title: string | null; createdAt: string } | null;
  document: { id: string; name: string } | null;
  supersededBy: { id: string; statement: string } | null;
  contradictedBy: { id: string; statement: string } | null;
}

export async function fetchDecisions(projectId: string): Promise<ProjectDecision[]> {
  const res = await apiGet<{ data: ProjectDecision[] }>(`/api/projects/${projectId}/decisions`);
  return (res.data ?? []).map((d) => ({ ...d, status: decisionStatus(d.status), evidence: Array.isArray(d.evidence) ? d.evidence : [] }));
}

/** An unknown status reads as active: showing a decision is safer than hiding it. */
export function decisionStatus(value: unknown): DecisionStatus {
  return value === 'superseded' || value === 'contradicted' ? value : 'active';
}

/** Decisions a later one replaced or conflicts with: the brief's "statements changed later". */
export function changedDecisionCount(decisions: readonly ProjectDecision[]): number {
  return decisions.filter((d) => d.status === 'superseded' || d.status === 'contradicted').length;
}

export interface DecisionGroup {
  /** `recording:<id>`, `document:<id>` or `other`. */
  key: string;
  kind: 'meeting' | 'document' | 'other';
  title: string;
  /** The meeting's date, else the earliest decision date. */
  date: string | null;
  /** The meeting or document page, when there is one. */
  href: string | null;
  decisions: ProjectDecision[];
}

/** Decisions grouped by the meeting or document they come from, newest group first. Within a group: in the order said. */
export function groupDecisions(decisions: readonly ProjectDecision[]): DecisionGroup[] {
  const groups = new Map<string, DecisionGroup>();
  for (const d of decisions) {
    const key = d.recording ? `recording:${d.recording.id}` : d.document ? `document:${d.document.id}` : 'other';
    let group = groups.get(key);
    if (!group) {
      group = d.recording
        ? { key, kind: 'meeting', title: d.recording.title || 'Untitled meeting', date: d.recording.createdAt, href: `/v2/recordings/${d.recording.id}`, decisions: [] }
        : d.document
          ? { key, kind: 'document', title: d.document.name, date: d.decidedAt, href: `/v2/documents/${d.document.id}`, decisions: [] }
          : { key, kind: 'other', title: 'Other sources', date: d.decidedAt, href: null, decisions: [] };
      groups.set(key, group);
    }
    group.decisions.push(d);
  }
  const at = (v: string | null) => (v && Number.isFinite(Date.parse(v)) ? Date.parse(v) : 0);
  const firstMoment = (d: ProjectDecision) => d.evidence.find((e) => e.timestamp !== null)?.timestamp ?? Infinity;
  return [...groups.values()]
    .map((g) => ({
      ...g,
      decisions: g.decisions
        .map((d, i) => ({ d, i }))
        .sort((a, b) => firstMoment(a.d) - firstMoment(b.d) || a.i - b.i)
        .map(({ d }) => d),
    }))
    .sort((a, b) => at(b.date) - at(a.date));
}

/** Where "said at" goes: the meeting at that moment (`t` only for a positive second, like every citation link). */
export function evidenceHref(recordingId: string, evidence: Pick<DecisionEvidence, 'timestamp' | 'segmentId'>): string {
  const params: string[] = [];
  if (evidence.timestamp !== null && Number.isFinite(evidence.timestamp) && Math.floor(evidence.timestamp) > 0) params.push(`t=${Math.floor(evidence.timestamp)}`);
  if (evidence.segmentId) params.push(`seg=${encodeURIComponent(evidence.segmentId)}`);
  return `/v2/recordings/${recordingId}${params.length ? `?${params.join('&')}` : ''}`;
}

/** First real paragraph of a wiki, without its heading. */
export function wikiLede(markdown: string): string {
  const paragraph = markdown
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .find((p) => p && !p.startsWith('#') && !p.startsWith('|') && !p.startsWith('-'));
  return (paragraph ?? '').replace(/\[\d+\]/g, '').slice(0, 420);
}

export function relativeTime(iso: string): string {
  const diffMs = Date.parse(iso) - Date.now();
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  const days = Math.round(diffMs / 86_400_000);
  if (Math.abs(days) >= 1) return rtf.format(days, 'day');
  const hours = Math.round(diffMs / 3_600_000);
  if (Math.abs(hours) >= 1) return rtf.format(hours, 'hour');
  return 'just now';
}
