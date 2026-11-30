'use client';

import { isLocal } from '@/lib/local';
import Link from 'next/link';
import { Upload, Calendar, Search, Bot } from 'lucide-react';
import { Button } from '@/components/ui/v2/button';

const ACTIONS = [
  {
    label: 'New recording',
    shortcut: '⌘N',
    icon: Bot,
    href: isLocal() ? '/record' : '/v2/calendar',
    variant: 'accent' as const,
  },
  {
    label: 'Upload recording',
    shortcut: '⌘U',
    icon: Upload,
    href: '/v2/library',
    variant: 'secondary' as const,
  },
  {
    label: 'Open calendar',
    shortcut: '⌘C',
    icon: Calendar,
    href: '/v2/calendar',
    variant: 'secondary' as const,
  },
  {
    label: 'Search meetings',
    shortcut: '⌘K',
    icon: Search,
    href: '/v2/library',
    variant: 'ghost' as const,
  },
] as const;

export function QuickActions() {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {ACTIONS.filter((a) => !isLocal() || /New recording|Search/.test(a.label)).map((action) => (
        <Button key={action.label} variant={action.variant} size="sm" asChild>
          <Link href={action.href}>
            <action.icon className="h-3.5 w-3.5" />
            {action.label}
            <kbd className="ml-1 hidden rounded border border-[var(--line)] px-1 py-0.5 font-v2-mono text-[10px] text-[var(--ink-3)] sm:inline-block">
              {action.shortcut}
            </kbd>
          </Link>
        </Button>
      ))}
    </div>
  );
}
