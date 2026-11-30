'use client';

/**
 * OutboxFilters
 *
 * Narrow the review queue by kind, agent and meeting, or to drafts an auto-run
 * rule produced (spec 001 FR-017). The filters are part of the request, so they
 * reach every draft and not only the ones already loaded; the choices come from
 * the server's description of the whole outbox, so picking one does not make the
 * others disappear.
 */

import type { OutboxFilters as Filters } from './adapt';
import type { OutboxFacets } from './types';

const KIND_LABEL: Record<string, string> = {
  document: 'Documents',
  email_draft: 'Emails',
  task_export: 'Task exports',
  slack_post: 'Slack posts',
  notion_post: 'Notion posts',
};

interface OutboxFiltersProps {
  facets: OutboxFacets | null;
  filters: Filters;
  onChange: (next: Filters) => void;
}

const SELECT =
  'h-8 max-w-[11rem] rounded-[var(--r-sm)] border border-[var(--line)] bg-[var(--surface-2)] px-2 text-[12px] text-[var(--ink-1)]';

export function OutboxFilters({ facets, filters, onChange }: OutboxFiltersProps) {
  const active = Boolean(filters.type || filters.agentId || filters.recordingId || filters.automaticOnly);

  // Nothing to choose between yet.
  if (!facets || facets.kinds.length === 0) return null;
  const { kinds, agents, meetings, anyAutomatic } = facets;

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-[var(--line)] px-4 py-2" role="group" aria-label="Filter drafts">
      <select
        aria-label="Kind"
        className={SELECT}
        value={filters.type ?? ''}
        onChange={(e) => onChange({ ...filters, type: e.target.value || undefined })}
      >
        <option value="">All kinds</option>
        {kinds.map((k) => (
          <option key={k} value={k}>
            {KIND_LABEL[k] ?? k}
          </option>
        ))}
      </select>

      {agents.length > 0 && (
        <select
          aria-label="Agent"
          className={SELECT}
          value={filters.agentId ?? ''}
          onChange={(e) => onChange({ ...filters, agentId: e.target.value || undefined })}
        >
          <option value="">All agents</option>
          {agents.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      )}

      {meetings.length > 1 && (
        <select
          aria-label="Meeting"
          className={SELECT}
          value={filters.recordingId ?? ''}
          onChange={(e) => onChange({ ...filters, recordingId: e.target.value || undefined })}
        >
          <option value="">All meetings</option>
          {meetings.map(({ id, title }) => (
            <option key={id} value={id}>
              {title}
            </option>
          ))}
        </select>
      )}

      {anyAutomatic && (
        <label className="flex items-center gap-1.5 text-[12px] text-[var(--ink-2)]">
          <input
            type="checkbox"
            checked={filters.automaticOnly === true}
            onChange={(e) => onChange({ ...filters, automaticOnly: e.target.checked || undefined })}
          />
          Automatic only
        </label>
      )}

      {active && (
        <button type="button" onClick={() => onChange({})} className="text-[12px] font-medium text-[var(--accent)] hover:underline">
          Clear filters
        </button>
      )}
    </div>
  );
}
