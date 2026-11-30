'use client';

/**
 * V2 Settings — Audit log (admin+).
 *
 * Data: GET /api/org/audit-log?limit=&cursor=&action=
 *
 * Rows are append-only and survive the deletion of the user or org they
 * describe; the actor is shown by the email captured when the event happened.
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { AlertCircle, ScrollText, Loader2 } from 'lucide-react';

interface AuditEntry {
  id: string;
  createdAt: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  userId: string | null;
  actorEmail: string | null;
  ipAddress: string | null;
  details: Record<string, unknown> | null;
}

const FILTERS: Array<{ value: string; label: string }> = [
  { value: '', label: 'All events' },
  { value: 'recording.', label: 'Recordings' },
  { value: 'apikey.', label: 'API keys' },
  { value: 'org.', label: 'Organization & members' },
  { value: 'account.', label: 'Accounts (export / delete)' },
  { value: 'retention.', label: 'Retention sweeps' },
];

function describeDetails(details: AuditEntry['details']): string {
  if (!details || typeof details !== 'object') return '';
  return Object.entries(details)
    .filter(([, v]) => v !== null && v !== undefined && typeof v !== 'object')
    .slice(0, 4)
    .map(([k, v]) => `${k}: ${String(v)}`)
    .join(' · ');
}

interface AuditPage {
  entries: AuditEntry[];
  nextCursor: string | null;
}

async function fetchAuditPage(action: string, cursor: string | null): Promise<AuditPage> {
  const qs = new URLSearchParams({ limit: '50' });
  if (action) qs.set('action', action);
  if (cursor) qs.set('cursor', cursor);
  const res = await spreixFetch(`/api/org/audit-log?${qs.toString()}`, { cache: 'no-store' });
  if (res.status === 403) throw new Error('Admin access is required to view the audit log.');
  if (!res.ok) throw new Error('Could not load the audit log');
  return (await res.json()) as AuditPage;
}

export function AuditLogSection() {
  const [filter, setFilter] = useState('');
  const query = useInfiniteQuery({
    queryKey: ['org', 'audit-log', filter],
    queryFn: ({ pageParam }) => fetchAuditPage(filter, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    retry: false,
  });

  const entries = query.data?.pages.flatMap((p) => p.entries) ?? null;
  const error = query.error?.message ?? null;
  const loading = query.isFetching;
  const cursor = query.hasNextPage;

  return (
    <section aria-labelledby="audit-heading" className="max-w-4xl">
      <h2 id="audit-heading" className="text-base font-semibold text-[var(--ink-1)] mb-1 flex items-center gap-2">
        <ScrollText className="h-4 w-4" /> Audit log
      </h2>
      <p className="text-sm text-[var(--ink-3)] mb-4">
        Security-relevant activity in this workspace: recording deletions, API keys, member and
        role changes, data exports, account and organization deletions, retention sweeps and
        recording notices. Entries cannot be edited or removed.
      </p>

      <div className="mb-4 flex items-center gap-2">
        <label htmlFor="audit-filter" className="text-[13px] text-[var(--ink-2)]">
          Show
        </label>
        <select
          id="audit-filter"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="rounded-lg border border-[var(--line)] bg-transparent px-2.5 py-1.5 text-[13px] text-[var(--ink-1)]"
        >
          {FILTERS.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-[var(--danger)] bg-[var(--danger-soft)] p-4">
          <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--danger)]">
            <AlertCircle className="h-4 w-4" />
            {error}
          </div>
        </div>
      )}

      {entries && entries.length === 0 && !error && !loading && (
        <p className="text-[13px] text-[var(--ink-3)]">No events recorded yet.</p>
      )}

      {entries && entries.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-[var(--line)]">
          <table className="w-full text-left text-[12.5px]">
            <thead className="bg-[var(--surface-2)] text-[var(--ink-3)]">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">When</th>
                <th scope="col" className="px-3 py-2 font-medium">Event</th>
                <th scope="col" className="px-3 py-2 font-medium">Actor</th>
                <th scope="col" className="px-3 py-2 font-medium">Details</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id} className="border-t border-[var(--line)] align-top">
                  <td className="px-3 py-2 whitespace-nowrap text-[var(--ink-2)]">
                    {new Date(e.createdAt).toLocaleString()}
                  </td>
                  <td className="px-3 py-2 font-mono text-[var(--ink-1)]">{e.action}</td>
                  <td className="px-3 py-2 text-[var(--ink-2)]">
                    {e.actorEmail ?? (e.userId ? 'deleted user' : 'system')}
                  </td>
                  <td className="px-3 py-2 text-[var(--ink-3)]">{describeDetails(e.details)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {cursor && (
        <button
          type="button"
          onClick={() => void query.fetchNextPage()}
          disabled={loading}
          className="mt-3 inline-flex items-center gap-2 rounded-lg border border-[var(--line)] px-3 py-1.5 text-[13px] text-[var(--ink-2)] disabled:opacity-50"
        >
          {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Load more
        </button>
      )}
    </section>
  );
}
