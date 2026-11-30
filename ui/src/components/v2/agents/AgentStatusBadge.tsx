'use client';

/**
 * AgentStatusBadge
 *
 * Renders a colour-coded status indicator for an agent's last run.
 * Uses the v2 Badge primitive from @/components/ui/v2/badge.
 */

import { Badge } from '@/components/ui/v2/badge';
import type { AgentRunStatus } from './types';

interface AgentStatusBadgeProps {
  status: AgentRunStatus;
  /** Optional className for additional spacing/layout overrides */
  className?: string;
}

const STATUS_CONFIG: Record<
  AgentRunStatus,
  { label: string; variant: 'positive' | 'danger' | 'info' | 'default' }
> = {
  success: { label: 'Success', variant: 'positive' },
  failed: { label: 'Failed', variant: 'danger' },
  running: { label: 'Running', variant: 'info' },
  idle: { label: 'Idle', variant: 'default' },
};

export function AgentStatusBadge({ status, className }: AgentStatusBadgeProps) {
  const { label, variant } = STATUS_CONFIG[status];

  return (
    <Badge
      variant={variant}
      className={className}
      aria-label={`Agent status: ${label}`}
    >
      {/* Animated dot for running state */}
      {status === 'running' && (
        <span
          className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--info)] animate-pulse"
          aria-hidden="true"
        />
      )}
      {label}
    </Badge>
  );
}
