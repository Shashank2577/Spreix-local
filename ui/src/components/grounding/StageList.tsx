'use client';

/**
 * The live progress of an answer (spec 005, C4): the stages the server reports
 * while it works, in order. Finished stages get a check, the current one a
 * spinner. Replaces the bare "thinking..." line. It is a polite live region, so
 * a screen reader hears each step once.
 */

import { Check, Loader2 } from 'lucide-react';
import type { StageEvent } from '@/lib/ui-streaming/sse-client';

export function StageList({ stages }: { stages: StageEvent[] }) {
  if (stages.length === 0) {
    return (
      <p className="flex items-center gap-2 text-[13px] leading-[18px]" style={{ color: 'var(--ink-3, #71717a)' }} role="status">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        Getting started
      </p>
    );
  }
  return (
    <ol className="space-y-1" aria-live="polite" aria-label="Progress" data-stage-list>
      {stages.map((stage, i) => {
        const current = i === stages.length - 1;
        return (
          <li key={stage.id} className="flex items-start gap-2 text-[13px] leading-[18px]" style={{ color: current ? 'var(--ink-1, #09090b)' : 'var(--ink-3, #71717a)' }}>
            {current ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>
              {stage.label}
              {stage.detail ? <span style={{ color: 'var(--ink-3, #71717a)' }}> - {stage.detail}</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
