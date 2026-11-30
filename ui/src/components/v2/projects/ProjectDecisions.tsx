'use client';

/**
 * Decisions - the project's decision log (spec 005, Story 3). What each meeting
 * or document settled, grouped by where it was decided (newest first), with a
 * status that says whether it still stands: Active, Superseded (a later decision
 * replaced it) or Contradicted (a later one conflicts with it). Each decision
 * carries the words it rests on and a "said at" link into the meeting. Open
 * actions are the tasks people saved.
 */

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  decisionsKey,
  evidenceHref,
  fetchDecisions,
  fetchItems,
  formatTimestamp,
  groupDecisions,
  isOpen,
  itemText,
  itemsKey,
  longDate,
  type DecisionStatus,
  type ProjectDecision,
  type ProjectItem,
} from './project-data';

type Filter = 'all' | DecisionStatus;

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'superseded', label: 'Superseded' },
  { value: 'contradicted', label: 'Contradicted' },
];

/** The status is always text; colour only reinforces it. */
const STATUS: Record<DecisionStatus, { label: string; cls: string }> = {
  active: { label: 'Active', cls: 'border-[var(--positive)] text-[var(--positive)]' },
  superseded: { label: 'Superseded', cls: 'border-[var(--ink-3)] text-[var(--ink-2)]' },
  contradicted: { label: 'Contradicted', cls: 'border-[var(--danger)] text-[var(--danger)]' },
};

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';

function StatusBadge({ status }: { status: DecisionStatus }) {
  const { label, cls } = STATUS[status];
  return (
    <span className={`inline-block rounded-full border px-2 text-[12px] leading-[16px] font-medium ${cls}`} data-decision-status={status}>
      {label}
    </span>
  );
}

function Decision({ decision, meetingId }: { decision: ProjectDecision; meetingId: string | null }) {
  const replacement =
    decision.status === 'superseded' ? decision.supersededBy : decision.status === 'contradicted' ? decision.contradictedBy : null;
  const relationLabel = decision.status === 'superseded' ? 'Replaced by' : 'Conflicts with';
  const evidence = decision.evidence.slice(0, 2);

  return (
    <li className="py-4" data-decision-id={decision.id}>
      <StatusBadge status={decision.status} />
      <p
        className="mt-2 text-[15px] leading-[22px] text-[var(--ink-1)]"
        style={decision.status === 'active' ? undefined : { color: 'var(--ink-2)' }}
      >
        {decision.statement}
      </p>

      {decision.status !== 'active' && (
        <div className="mt-2 border-l-2 border-[var(--line)] pl-3 text-[13px] leading-[18px] text-[var(--ink-2)]">
          {replacement ? (
            <p>
              <span className="font-medium text-[var(--ink-1)]">{relationLabel}:</span> {replacement.statement}
            </p>
          ) : (
            <p data-replacement-missing>
              {decision.status === 'superseded' ? 'Replaced, but the replacement is no longer available.' : 'Conflicts with a later statement that is no longer available.'}
            </p>
          )}
          {decision.relationNote && <p className="mt-1">{decision.relationNote}</p>}
        </div>
      )}

      {evidence.length > 0 ? (
        <div className="mt-3 space-y-3">
          {evidence.map((e, i) => {
            const at = formatTimestamp(e.timestamp);
            return (
              <figure key={`${e.segmentId ?? 'q'}-${i}`} className="border-l-2 border-[var(--line)] pl-3">
                <blockquote className="text-[13px] leading-[18px] text-[var(--ink-2)]">&ldquo;{e.quote}&rdquo;</blockquote>
                {meetingId && (
                  <figcaption className="mt-1 text-[12px] leading-[16px] text-[var(--ink-3)]">
                    <Link
                      href={evidenceHref(meetingId, e)}
                      className={`rounded-[var(--r-sm)] underline-offset-4 hover:text-[var(--ink-1)] hover:underline ${FOCUS}`}
                      aria-label={at ? `Said at ${at}, open the meeting at that moment` : 'Open the meeting'}
                    >
                      {at ? (
                        <>
                          said at <span className="font-mono text-[13px] leading-[18px]">{at}</span>
                        </>
                      ) : (
                        'Open the meeting'
                      )}
                    </Link>
                  </figcaption>
                )}
              </figure>
            );
          })}
        </div>
      ) : (
        <p className="mt-2 text-[12px] leading-[16px] text-[var(--ink-3)]">No quote recorded for this decision.</p>
      )}
    </li>
  );
}

function OpenActions({ items }: { items: ProjectItem[] }) {
  if (items.length === 0) {
    return <p className="text-[15px] leading-[22px] text-[var(--ink-2)]">No open actions. Save a task from a meeting to track it here.</p>;
  }
  return (
    <ul className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
      {items.map((item) => (
        <li key={item.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
          <span className="min-w-0 text-[15px] leading-[22px] text-[var(--ink-1)]">{itemText(item)}</span>
          <span className="text-[12px] leading-[16px] text-[var(--ink-3)]">
            {item.recording ? `${item.recording.title || 'Untitled meeting'} · ` : ''}
            saved {longDate(item.createdAt)}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function ProjectDecisions({ projectId }: { projectId: string }) {
  const decisions = useQuery({ queryKey: decisionsKey(projectId), queryFn: () => fetchDecisions(projectId) });
  const items = useQuery({ queryKey: itemsKey(projectId), queryFn: () => fetchItems(projectId) });
  const [filter, setFilter] = useState<Filter>('all');

  const groups = useMemo(
    () => groupDecisions((decisions.data ?? []).filter((d) => filter === 'all' || d.status === filter)),
    [decisions.data, filter],
  );

  if (decisions.isLoading || items.isLoading) {
    return <p className="text-[15px] leading-[22px] text-[var(--ink-3)]">Loading decisions…</p>;
  }
  if (decisions.error || items.error) {
    return <p className="text-[15px] leading-[22px] text-[var(--danger)]">Decisions did not load. Reload to try again.</p>;
  }

  const actions = (items.data ?? []).filter(isOpen);
  const total = groups.reduce((n, g) => n + g.decisions.length, 0);

  return (
    <div className="space-y-12">
      <section aria-labelledby="decisions-heading">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="decisions-heading" className="text-[12px] leading-[16px] font-medium text-[var(--ink-3)]">
            Decisions <span className="tabular-nums">{total}</span>
          </h2>
          <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-2">
            {FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                aria-pressed={filter === f.value}
                onClick={() => setFilter(f.value)}
                className={[
                  'rounded-full border px-3 py-1 text-[12px] leading-[16px] transition-colors',
                  FOCUS,
                  filter === f.value
                    ? 'border-[var(--ink-1)] bg-[var(--ink-1)] text-[var(--surface-0)]'
                    : 'border-[var(--line)] text-[var(--ink-2)] hover:text-[var(--ink-1)]',
                ].join(' ')}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {groups.length === 0 ? (
          <p className="mt-6 text-[15px] leading-[22px] text-[var(--ink-2)]">
            {filter === 'all'
              ? 'No decisions yet. They are picked up from this project’s meetings once a meeting has been analysed.'
              : `No ${filter} decisions in this project.`}
          </p>
        ) : (
          <div className="mt-6 space-y-8">
            {groups.map((g) => (
              <section key={g.key} aria-label={g.title}>
                <header className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-[var(--line)] pb-2">
                  {g.href ? (
                    <Link href={g.href} className={`rounded-[var(--r-sm)] font-v2-serif text-[18px] leading-[24px] text-[var(--ink-1)] underline-offset-4 hover:underline ${FOCUS}`}>
                      {g.title}
                    </Link>
                  ) : (
                    <h3 className="font-v2-serif text-[18px] leading-[24px] text-[var(--ink-1)]">{g.title}</h3>
                  )}
                  <span className="text-[12px] leading-[16px] tabular-nums text-[var(--ink-3)]">
                    {g.kind === 'document' ? 'Document · ' : ''}
                    {g.date ? `${longDate(g.date)} · ` : ''}
                    {g.decisions.length} {g.decisions.length === 1 ? 'decision' : 'decisions'}
                  </span>
                </header>
                <ul className="divide-y divide-[var(--line)]">
                  {g.decisions.map((d) => (
                    <Decision key={d.id} decision={d} meetingId={d.recording?.id ?? null} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="actions-heading">
        <h2 id="actions-heading" className="text-[12px] leading-[16px] font-medium text-[var(--ink-3)]">
          Open actions <span className="tabular-nums">{actions.length}</span>
        </h2>
        <div className="mt-3">
          <OpenActions items={actions} />
        </div>
      </section>
    </div>
  );
}
