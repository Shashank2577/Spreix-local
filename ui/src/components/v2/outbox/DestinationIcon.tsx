'use client';

/**
 * DestinationIcon
 *
 * Renders a 28×28 circular icon + optional label for a given destination type.
 * Colors and labels mirror the v2-outbox.html and v2-mobile-outbox.html mockups.
 */

import { cn } from '@/lib/utils';
import type { OutboxDestinationType } from './types';

const DESTINATION_CONFIG: Record<
  OutboxDestinationType,
  { bg: string; fg: string; letter: string; label: string }
> = {
  slack: { bg: '#4A154B', fg: '#fff', letter: 'S', label: 'Slack' },
  linear: { bg: '#5E6AD2', fg: '#fff', letter: 'L', label: 'Linear' },
  todoist: { bg: '#E44332', fg: '#fff', letter: 'T', label: 'Todoist' },
  notion: { bg: '#000000', fg: '#fff', letter: 'N', label: 'Notion' },
  email: { bg: '#EA4335', fg: '#fff', letter: '@', label: 'Email' },
  github: { bg: '#24292F', fg: '#fff', letter: 'G', label: 'GitHub' },
  jira: { bg: '#0052CC', fg: '#fff', letter: 'J', label: 'Jira' },
  other: { bg: '#56564E', fg: '#fff', letter: '↗', label: 'Other' },
};

interface DestinationIconProps {
  type: OutboxDestinationType;
  /** Show a text label beside the icon. */
  showLabel?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}

export function DestinationIcon({
  type,
  showLabel = false,
  size = 'sm',
  className,
}: DestinationIconProps) {
  const config = DESTINATION_CONFIG[type] ?? DESTINATION_CONFIG.other;
  const dim = size === 'md' ? 36 : 28;

  const icon = (
    <span
      aria-hidden="true"
      className={cn(
        'inline-grid shrink-0 place-items-center rounded-full font-bold leading-none',
        size === 'md' ? 'text-[14px]' : 'text-[12px]',
      )}
      style={{
        width: dim,
        height: dim,
        background: config.bg,
        color: config.fg,
      }}
    >
      {config.letter}
    </span>
  );

  if (!showLabel) return icon;

  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      {icon}
      <span className="text-[13px] font-medium text-[var(--ink-2)]">
        {config.label}
      </span>
    </span>
  );
}

/** Returns the human-readable provider label. */
export function destinationLabel(type: OutboxDestinationType): string {
  return DESTINATION_CONFIG[type]?.label ?? 'Other';
}
