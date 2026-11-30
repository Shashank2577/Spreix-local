'use client';

/**
 * The one visible grounding status of an answer (spec 003, FR-014). Text plus
 * an icon, never colour alone. Renders nothing for messages that are not
 * answers (user messages, agent notes).
 */

import { ShieldAlert, ShieldBan, ShieldCheck, ShieldEllipsis } from 'lucide-react';
import type { ServedStatus } from '@/lib/grounding/types';

const BADGES = {
  fully_grounded: { label: 'Fully grounded', Icon: ShieldCheck, color: '#15803d', hint: 'Every statement is backed by a source below.' },
  partially_grounded: { label: 'Partially grounded', Icon: ShieldAlert, color: '#b45309', hint: 'Some statements are backed by a source; the ones marked unverified are not.' },
  not_grounded: { label: 'Not grounded', Icon: ShieldBan, color: '#b91c1c', hint: 'No source backs this answer.' },
  citations_not_verified: { label: 'Citations not verified', Icon: ShieldEllipsis, color: '#52525b', hint: 'Saved before sources were verified. Treat any quote with caution.' },
} as const;

export function GroundingBadge({ status }: { status: ServedStatus | null | undefined }) {
  if (!status) return null;
  const { label, Icon, color, hint } = BADGES[status];
  return (
    <span
      className="mt-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
      style={{ color, border: `1px solid ${color}`, background: 'transparent' }}
      title={hint}
      data-grounding-status={status}
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
      {label}
    </span>
  );
}
