'use client';

/**
 * Brief — the front page of a project. Answers, in order: what is this about,
 * what needs my attention, what happened lately. Everything here links to the
 * section that does the detailed work.
 */

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  changedDecisionCount,
  decisionsKey,
  fetchDecisions,
  fetchItems,
  fetchMeetings,
  fetchWiki,
  isOpen,
  itemText,
  itemsKey,
  meetingsKey,
  relativeTime,
  wikiKey,
  wikiLede,
} from './project-data';

interface ProjectBriefProps {
  projectId: string;
  onOpenSection: (section: 'meetings' | 'decisions' | 'knowledge' | 'ask') => void;
}

export function ProjectBrief({ projectId, onOpenSection }: ProjectBriefProps) {
  const meetings = useQuery({ queryKey: meetingsKey(projectId), queryFn: () => fetchMeetings(projectId) });
  const items = useQuery({ queryKey: itemsKey(projectId), queryFn: () => fetchItems(projectId) });
  const wiki = useQuery({ queryKey: wikiKey(projectId), queryFn: () => fetchWiki(projectId) });
  // The decision log (spec 005, C3): "Decisions so far" and "statements changed later" both read it.
  const decisionLog = useQuery({ queryKey: decisionsKey(projectId), queryFn: () => fetchDecisions(projectId) });

  const openActions = (items.data ?? []).filter(isOpen);
  const decisions = (decisionLog.data ?? []).filter((d) => d.status === 'active');
  const recent = (meetings.data ?? []).slice(0, 3);
  const conflictCount = changedDecisionCount(decisionLog.data ?? []);
  const summary = wiki.data ? wikiLede(wiki.data.markdown) : '';

  return (
    <div className="grid gap-10 lg:grid-cols-12">
      <div className="space-y-10 lg:col-span-8">
        <section aria-labelledby="brief-summary">
          <h2 id="brief-summary" className="text-xs font-medium text-[var(--ink-3)]">Where things stand</h2>
          {summary ? (
            <p className="mt-2 text-[17px] leading-[26px] text-[var(--ink-1)]">{summary}</p>
          ) : (
            <p className="mt-2 text-[15px] leading-[22px] text-[var(--ink-2)]">
              No summary yet. A summary is written from this project&apos;s meetings and documents.{' '}
              <button type="button" className="underline underline-offset-4 hover:text-[var(--ink-1)]" onClick={() => onOpenSection('knowledge')}>
                Open the knowledge view
              </button>
              {' '}to generate one.
            </p>
          )}
          {wiki.data && (
            <p className="mt-3 text-xs text-[var(--ink-3)]">
              Written {relativeTime(wiki.data.generatedAt)} from {wiki.data.sourcesUsed}{' '}
              {wiki.data.sourcesUsed === 1 ? 'source' : 'sources'}.
            </p>
          )}
        </section>

        <section aria-labelledby="brief-recent">
          <div className="flex items-baseline justify-between">
            <h2 id="brief-recent" className="text-xs font-medium text-[var(--ink-3)]">Latest meetings</h2>
            <button type="button" className="text-xs text-[var(--ink-2)] underline underline-offset-4 hover:text-[var(--ink-1)]" onClick={() => onOpenSection('meetings')}>
              All meetings
            </button>
          </div>
          {meetings.isLoading ? (
            <p className="mt-3 text-[15px] leading-[22px] text-[var(--ink-3)]">Loading…</p>
          ) : recent.length === 0 ? (
            <p className="mt-3 text-[15px] leading-[22px] text-[var(--ink-2)]">No meetings in this project yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-[var(--line)] border-y border-[var(--line)]">
              {recent.map((m) => (
                <li key={m.id}>
                  <Link href={`/v2/recordings/${m.id}`} className="flex items-baseline justify-between gap-4 py-3 text-[15px] leading-[22px] hover:text-[var(--ink-1)]">
                    <span className="min-w-0 truncate text-[var(--ink-1)]">{m.title || 'Untitled meeting'}</span>
                    <span className="shrink-0 text-xs text-[var(--ink-3)]">{relativeTime(m.createdAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="brief-decisions">
          <div className="flex items-baseline justify-between">
            <h2 id="brief-decisions" className="text-xs font-medium text-[var(--ink-3)]">Decisions so far</h2>
            <button type="button" className="text-xs text-[var(--ink-2)] underline underline-offset-4 hover:text-[var(--ink-1)]" onClick={() => onOpenSection('decisions')}>
              All decisions
            </button>
          </div>
          {decisions.length === 0 ? (
            <p className="mt-3 text-[15px] leading-[22px] text-[var(--ink-2)]">
              No decisions recorded yet. Decisions are picked up from meetings as they are analysed.
            </p>
          ) : (
            <ol className="mt-3 space-y-3">
              {decisions.slice(0, 4).map((d) => (
                <li key={d.id} className="text-[15px] leading-[22px] text-[var(--ink-1)]">
                  {d.statement}
                  {(d.recording || d.document) && (
                    <span className="block text-xs text-[var(--ink-3)]">from {d.recording?.title || d.document?.name || 'a meeting'}</span>
                  )}
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      <aside className="space-y-8 lg:col-span-4 lg:sticky lg:top-8 lg:self-start" aria-label="Needs attention">
        <section>
          <h2 className="text-xs font-medium text-[var(--ink-3)]">Needs attention</h2>
          <dl className="mt-3 space-y-4">
            <div>
              <dt className="sr-only">Open actions</dt>
              <dd>
                <button type="button" onClick={() => onOpenSection('decisions')} className="group text-left">
                  <span className="font-v2-serif text-[36px] leading-[42px] text-[var(--ink-1)] tabular-nums">{openActions.length}</span>
                  <span className="ml-2 text-[15px] leading-[22px] text-[var(--ink-2)] group-hover:text-[var(--ink-1)]">open {openActions.length === 1 ? 'action' : 'actions'}</span>
                </button>
              </dd>
            </div>
            <div>
              <dt className="sr-only">Statements that changed</dt>
              <dd>
                <button type="button" onClick={() => onOpenSection('decisions')} className="group text-left">
                  <span className="font-v2-serif text-[36px] leading-[42px] text-[var(--ink-1)] tabular-nums">{conflictCount}</span>
                  <span className="ml-2 text-[15px] leading-[22px] text-[var(--ink-2)] group-hover:text-[var(--ink-1)]">
                    {conflictCount === 1 ? 'statement changed later' : 'statements changed later'}
                  </span>
                </button>
              </dd>
            </div>
          </dl>
          {openActions.length > 0 && (
            <ul className="mt-5 space-y-2 text-[15px] leading-[22px]">
              {openActions.slice(0, 5).map((a) => (
                <li key={a.id} className="flex gap-2 text-[var(--ink-2)]">
                  <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--ink-3)]" />
                  <span className="min-w-0">{itemText(a)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <button
          type="button"
          onClick={() => onOpenSection('ask')}
          className="w-full rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-1)] px-4 py-3 text-left text-[15px] leading-[22px] text-[var(--ink-2)] transition-colors hover:border-[var(--ink-3)] hover:text-[var(--ink-1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-glow)]"
        >
          Ask a question about this project
        </button>
      </aside>
    </div>
  );
}
