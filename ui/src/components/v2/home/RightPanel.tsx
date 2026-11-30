'use client';

import { isLocal } from '@/lib/local';
import Link from 'next/link';
import { Bot, Upload, Search, Calendar } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/v2/card';
import { cn } from '@/lib/utils';

/* ── Activity Feed ─────────────────────────────────────────────────────── */

/**
 * Activity feed items.
 * NOTE: No dedicated activity-feed endpoint exists today. This renders
 * static placeholder data. See slice1-questions.md for the required endpoint.
 */
export interface ActivityItem {
  id: string;
  html: string;
  /** CSS color for dot */
  dotColor: string;
}

function ActivityFeed({ items }: { items: ActivityItem[] }) {
  return (
    <Card>
      <CardHeader className="p-4 pb-2">
        <CardTitle className="text-[11px] font-semibold uppercase tracking-[0.03em] text-[var(--ink-2)]">
          Recent activity
        </CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-0 flex flex-col">
        {items.length === 0 ? (
          <p className="text-[12px] text-[var(--ink-3)] py-1">No recent activity.</p>
        ) : (
          items.map((item, i) => (
            <div
              key={item.id}
              className={cn(
                'flex gap-2 py-2 text-[12px] leading-[18px] text-[var(--ink-2)] transition-colors hover:text-[var(--ink-1)]',
                i < items.length - 1 && 'border-b border-[var(--line-2)]',
              )}
            >
              <span
                className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ background: item.dotColor }}
              />
              {/* Render as plain text — items are short strings, never user HTML */}
              <span>{item.html}</span>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}

/* ── Active Threads ─────────────────────────────────────────────────────── */

/**
 * Thread items.
 * NOTE: The Thread model is a Slice 4 backend item. Renders static placeholders.
 */
export interface ThreadItem {
  id: string;
  title: string;
  meta: string;
}

function ActiveThreads({ threads }: { threads: ThreadItem[] }) {
  return (
    <Card>
      <CardHeader className="p-4 pb-2">
        <CardTitle className="text-[11px] font-semibold uppercase tracking-[0.03em] text-[var(--ink-2)]">
          Active threads
        </CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-0 flex flex-col">
        {threads.map((t, i) => (
          <Link
            key={t.id}
            href="/v2/threads"
            className={cn(
              'py-2 transition-colors hover:text-[var(--ink-1)]',
              i < threads.length - 1 && 'border-b border-[var(--line-2)]',
            )}
          >
            <p className="text-[12px] font-medium leading-4 text-[var(--ink-1)]">
              {t.title}
            </p>
            <p className="mt-0.5 text-[10px] text-[var(--ink-3)]">{t.meta}</p>
          </Link>
        ))}
      </CardContent>
    </Card>
  );
}

/* ── Quick Actions ───────────────────────────────────────────────────────── */

const QUICK_SHORTCUTS = [
  {
    label: 'New recording',
    shortcut: '⌘N',
    icon: Bot,
    href: isLocal() ? '/record' : '/v2/calendar',
  },
  {
    label: 'Search all meetings',
    shortcut: '⌘K',
    icon: Search,
    href: '/v2/library',
  },
  {
    label: 'Upload recording',
    shortcut: '⌘U',
    icon: Upload,
    href: '/v2/library',
  },
  {
    label: 'Open calendar',
    shortcut: '⌘C',
    icon: Calendar,
    href: '/v2/calendar',
  },
] as const;

function QuickShortcuts() {
  return (
    <Card>
      <CardHeader className="p-4 pb-2">
        <CardTitle className="text-[11px] font-semibold uppercase tracking-[0.03em] text-[var(--ink-2)]">
          Quick actions
        </CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-0 flex flex-col gap-0.5">
        {QUICK_SHORTCUTS.filter((s) => !isLocal() || /New recording|Search/.test(s.label)).map((s) => (
          <Link
            key={s.label}
            href={s.href}
            className="flex items-center gap-2 rounded-[var(--r-sm)] px-2.5 py-2 text-[12px] text-[var(--ink-2)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--ink-1)]"
          >
            <s.icon className="h-3.5 w-3.5 shrink-0" />
            <span className="flex-1">{s.label}</span>
            <kbd className="rounded border border-[var(--line)] px-1 py-0.5 font-v2-mono text-[10px] text-[var(--ink-3)]">
              {s.shortcut}
            </kbd>
          </Link>
        ))}
      </CardContent>
    </Card>
  );
}

/* ── Team Presence ──────────────────────────────────────────────────────── */

export interface TeamMember {
  userId: string;
  name: string;
  avatarUrl: string;
  isOnline: boolean;
  lastSeen: string;
}

export interface TeamPresenceData {
  members: TeamMember[];
}

function TeamPresence({ presence }: { presence: TeamPresenceData }) {
  // Online members first, then offline
  const sorted = [...presence.members].sort((a, b) => {
    if (a.isOnline === b.isOnline) return a.name.localeCompare(b.name);
    return a.isOnline ? -1 : 1;
  });

  return (
    <Card>
      <CardHeader className="p-4 pb-2">
        <CardTitle className="text-[11px] font-semibold uppercase tracking-[0.03em] text-[var(--ink-2)]">
          Team online
        </CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-0 flex flex-col gap-1.5">
        {sorted.map((member, i) => (
          <div
            key={member.userId}
            className={cn(
              'flex items-center gap-2 py-1.5 text-[12px]',
              i < sorted.length - 1 && 'border-b border-[var(--line-2)]',
            )}
          >
            {/* Presence dot */}
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{
                background: member.isOnline ? 'var(--positive)' : 'var(--ink-4)',
              }}
            />
            <span
              className="flex-1 truncate"
              style={{ color: member.isOnline ? 'var(--ink-1)' : 'var(--ink-3)' }}
            >
              {member.name}
            </span>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

/* ── RightPanel (composed) ───────────────────────────────────────────────── */

interface RightPanelProps {
  activityItems: ActivityItem[];
  threads: ThreadItem[];
  /** Live team presence from GET /api/team/presence (polled every 30s). */
  presence?: TeamPresenceData;
}

/**
 * Sticky right panel. Only shown on 1280px+ (hidden via CSS class on parent).
 * Content: team presence (if data available), recent activity feed, active threads, quick shortcuts.
 *
 * NOTE: Activity feed and threads are placeholder data (no backend endpoints).
 * See slice1-questions.md.
 */
export function RightPanel({ activityItems, threads, presence }: RightPanelProps) {
  return (
    <aside className="hidden xl:flex w-[300px] shrink-0 flex-col gap-4 self-start sticky top-4 max-h-[calc(100vh-2rem)] overflow-y-auto pb-8">
      {presence && presence.members.length > 0 && (
        <TeamPresence presence={presence} />
      )}
      <ActivityFeed items={activityItems} />
      {threads.length > 0 && <ActiveThreads threads={threads} />}
      <QuickShortcuts />
    </aside>
  );
}
