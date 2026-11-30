'use client';

import Link from 'next/link';
import { describeReason } from '@/lib/agents/autorun/reasons';
import type { OrgSummaryData } from './types';

const Stat = ({ label, value }: { label: string; value: number }) => (
  <div className="rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-1)] px-3 py-2.5">
    <p className="text-[11px] uppercase tracking-wide text-[var(--ink-3)]">{label}</p>
    <p className="mt-0.5 text-[20px] font-semibold tabular-nums text-[var(--ink-1)]">{value}</p>
  </div>
);

/**
 * The organization's auto-run totals for a month. Counts and AI actions only: it
 * never shows a meeting, a member, a recipient or a draft, so an admin can see
 * what agents cost without reading anyone's meetings.
 */
export function OrgSummary({ summary }: { summary: OrgSummaryData }) {
  const { totals } = summary;
  return (
    <div className="flex flex-col gap-6">
      {!summary.autonomousAgents.enabled && (
        <p role="status" className="rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-2)] px-4 py-3 text-[13px] text-[var(--ink-1)]">
          Autonomous agents are switched off, so nothing runs by itself.{' '}
          <Link href="/v2/settings?section=features" className="text-[var(--accent)] underline-offset-2 hover:underline">
            Switch them on in Settings
          </Link>
          .
        </p>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Runs" value={totals.runs} />
        <Stat label="AI actions used" value={totals.aiActions} />
        <Stat label="Drafts sent" value={totals.draftsSent} />
        <Stat label="Drafts waiting" value={totals.draftsWaiting} />
        <Stat label="Completed" value={totals.completed} />
        <Stat label="Skipped" value={totals.skipped} />
        <Stat label="Failed" value={totals.failed} />
        <Stat label="Nothing to draft" value={totals.nothingToDraft} />
      </div>

      <section aria-labelledby="by-agent">
        <h3 id="by-agent" className="mb-2 text-[13px] font-semibold text-[var(--ink-1)]">By agent</h3>
        {summary.byAgent.length === 0 ? (
          <p className="text-[13px] text-[var(--ink-3)]">No automatic runs this month.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {summary.byAgent.map((a) => (
              <li key={a.agentId ?? 'custom'} className="flex flex-wrap items-baseline gap-x-3 rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-1)] px-3 py-2 text-[13px]">
                <span className="font-medium text-[var(--ink-1)]">{a.agentName}</span>
                <span className="text-[var(--ink-3)]">{a.runs} run{a.runs === 1 ? '' : 's'} · {a.aiActions} AI action{a.aiActions === 1 ? '' : 's'} · {a.draftsSent} sent</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="by-rule">
        <h3 id="by-rule" className="mb-2 text-[13px] font-semibold text-[var(--ink-1)]">By rule</h3>
        {summary.byRule.length === 0 ? (
          <p className="text-[13px] text-[var(--ink-3)]">No rule has fired this month.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {summary.byRule.map((r) => (
              <li key={r.ruleId} className="flex flex-wrap items-baseline gap-x-3 rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-1)] px-3 py-2 text-[13px]">
                <span className="break-words font-medium text-[var(--ink-1)]">{r.label}</span>
                <span className="text-[var(--ink-3)]">{r.runs} run{r.runs === 1 ? '' : 's'} · {r.aiActions} AI action{r.aiActions === 1 ? '' : 's'}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {summary.byReason.length > 0 && (
        <section aria-labelledby="by-reason">
          <h3 id="by-reason" className="mb-2 text-[13px] font-semibold text-[var(--ink-1)]">Why runs did not produce a draft</h3>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {summary.byReason.map((r) => {
              const said = describeReason(r.reason);
              return (
                <li key={r.reason} className="rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-1)] px-3 py-2 text-[13px] text-[var(--ink-2)]">
                  <span className="mr-2 font-semibold tabular-nums text-[var(--ink-1)]">{r.count}</span>
                  {said.message}
                  {said.action && (
                    <>
                      {' '}
                      <Link href={said.action.href} className="text-[var(--accent)] underline-offset-2 hover:underline">
                        {said.action.label}
                      </Link>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
