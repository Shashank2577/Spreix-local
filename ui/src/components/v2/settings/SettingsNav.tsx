'use client';

import {
  User,
  Bell,
  Plug,
  CreditCard,
  Users,
  Key,
  CalendarDays,
  BookOpen,
  DollarSign,
  Server,
  ToggleLeft,
  BookA,
  Webhook,
  ShieldCheck,
  ScrollText,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { SettingsSection } from './types';

interface NavItem {
  id: SettingsSection;
  label: string;
  Icon: React.ElementType;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'profile', label: 'Profile', Icon: User },
  { id: 'notifications', label: 'Notifications', Icon: Bell },
  { id: 'integrations', label: 'Integrations', Icon: Plug },
  { id: 'calendar', label: 'Calendar', Icon: CalendarDays },
  { id: 'api', label: 'API keys', Icon: Key },
  { id: 'apiDocs', label: 'API docs', Icon: BookOpen },
  { id: 'apiCosts', label: 'API costs', Icon: DollarSign },
  { id: 'webhooks', label: 'Webhooks', Icon: Webhook },
  { id: 'mcp', label: 'MCP', Icon: Server },
  { id: 'billing', label: 'Billing', Icon: CreditCard },
  { id: 'team', label: 'Team', Icon: Users },
  { id: 'featureFlags', label: 'Feature switches', Icon: ToggleLeft },
  { id: 'vocabulary', label: 'Custom vocabulary', Icon: BookA },
  { id: 'privacy', label: 'Privacy & data', Icon: ShieldCheck },
  { id: 'auditLog', label: 'Audit log', Icon: ScrollText },
];

interface SettingsNavProps {
  active: SettingsSection;
  onChange: (section: SettingsSection) => void;
}

export function SettingsNav({ active, onChange }: SettingsNavProps) {
  return (
    <>
      {/* ── Desktop: left sidebar ─────────────────────────────────────── */}
      <nav
        className="hidden md:flex flex-col gap-0.5 w-48 shrink-0"
        aria-label="Settings navigation"
      >
        {NAV_ITEMS.map(({ id, label, Icon }) => (
          <button
            key={id}
            onClick={() => onChange(id)}
            className={cn(
              'flex items-center gap-2.5 px-3 py-2.5 rounded-md text-sm font-medium transition-colors text-left w-full',
              active === id
                ? 'bg-[var(--surface-2)] text-[var(--ink-1)] font-semibold'
                : 'text-[var(--ink-2)] hover:bg-[var(--surface-2)] hover:text-[var(--ink-1)]',
            )}
            aria-current={active === id ? 'page' : undefined}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {label}
          </button>
        ))}
      </nav>

      {/* ── Mobile: horizontal tab bar / select ──────────────────────── */}
      <div className="md:hidden mb-4">
        {/* Scrollable tab strip */}
        <div
          className="flex gap-1 overflow-x-auto pb-1 scrollbar-none"
          role="tablist"
          aria-label="Settings navigation"
        >
          {NAV_ITEMS.map(({ id, label, Icon }) => (
            <button
              key={id}
              role="tab"
              aria-selected={active === id}
              onClick={() => onChange(id)}
              className={cn(
                'flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors',
                active === id
                  ? 'bg-[var(--surface-2)] text-[var(--ink-1)]'
                  : 'text-[var(--ink-2)] hover:bg-[var(--surface-2)]',
              )}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              {label}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
