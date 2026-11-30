'use client';

import Link from 'next/link';
import { AlertCircle } from 'lucide-react';
import type { AutoRunRule } from './types';

/**
 * Shown above the rules when the organization's autonomous-agents switch is off:
 * the rules exist but nothing runs, and the person should know why without
 * reading every row.
 */
export function PausedBanner({ rules, canManage = false }: { rules: AutoRunRule[]; canManage?: boolean }) {
  const off = rules.filter((r) => r.pausedReason === 'autonomous_agents_off').length;
  if (off === 0) return null;
  return (
    <div
      role="status"
      className="mb-4 flex items-start gap-3 rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-2)] px-4 py-3 text-[13px] text-[var(--ink-1)]"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ink-3)]" aria-hidden="true" />
      <div className="min-w-0">
        <p className="font-medium">Autonomous agents are off for your organization</p>
        <p className="mt-0.5 text-[var(--ink-2)]">
          {off === 1 ? 'The rule is' : `${off} rules are`} saved but nothing will run until{' '}
          {canManage ? 'you switch' : 'an admin switches'} autonomous agents on in{' '}
          <Link href="/v2/settings?section=features" className="text-[var(--accent)] underline-offset-2 hover:underline">
            Settings
          </Link>
          . Meetings that finish while it is off are not run afterwards.
        </p>
      </div>
    </div>
  );
}
