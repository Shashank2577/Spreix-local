'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { PanelLeftClose, PanelLeftOpen, Command, Plus } from 'lucide-react';
import { SendNotetakerModal } from './send-notetaker-modal';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/v2/badge';
import { Button } from '@/components/ui/v2/button';
import { ThemeToggle } from './theme-toggle';
import { NotificationBell } from './notifications/NotificationBell';
import { NAV_ITEMS, ADMIN_NAV_ITEM, type NavItem } from './nav-items';
import { useAuth } from '@/hooks/use-auth';
import { isLocal } from '@/lib/local';

interface SidebarProps {
  className?: string;
  /** Triggered when the user clicks the search shortcut. Parent owns the modal. */
  onOpenCommand?: () => void;
  /** Optional live-meeting indicator displayed near the bottom. */
  live?: { title: string; subtitle?: string } | null;
}

const badgeVariantMap = {
  default: 'default',
  accent: 'accent',
  info: 'info',
  warn: 'warn',
} as const;

function NavLink({ item, collapsed, active }: { item: NavItem; collapsed: boolean; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group relative flex h-8 items-center gap-2.5 rounded-[8px] px-2 text-[13px] font-medium text-[var(--ink-2)] transition-colors duration-[var(--dur-fast)] ease-[var(--ease-out)]',
        'hover:bg-[var(--surface-2)] hover:text-[var(--ink-1)]',
        active && 'bg-[var(--surface-2)] text-[var(--ink-1)]',
        collapsed && 'justify-center',
      )}
    >
      {active && (
        <span
          aria-hidden
          className="absolute -left-px top-1.5 bottom-1.5 w-0.5 rounded-full bg-[var(--accent)]"
        />
      )}
      <Icon className="h-4 w-4 shrink-0 opacity-80" />
      {!collapsed && (
        <>
          <span className="truncate">{item.label}</span>
          {item.badge && (
            <Badge
              variant={badgeVariantMap[item.badge.variant ?? 'default']}
              className="ml-auto"
            >
              {item.badge.text}
            </Badge>
          )}
        </>
      )}
    </Link>
  );
}

export function Sidebar({ className, onOpenCommand, live }: SidebarProps) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [notetakerOpen, setNotetakerOpen] = useState(false);
  const { isAdmin } = useAuth();

  const isActive = (href: string) => {
    // No special case for '/v2' is needed (or wanted) any more: Home points at
    // /v2/home, which the prefix match below already handles. The old
    // `pathname === '/v2'` branch meant that on the real home page NO nav item
    // highlighted at all.
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const main = NAV_ITEMS.filter((i) => i.section === 'main');
  const workspace = [...NAV_ITEMS.filter((i) => i.section === 'workspace'), ...(isAdmin ? [ADMIN_NAV_ITEM] : [])];

  return (
    <aside
      data-collapsed={collapsed}
      className={cn(
        'sticky top-0 z-10 hidden h-screen shrink-0 flex-col gap-1 border-r border-[var(--line)] bg-[var(--surface-0)] px-2 py-4 lg:flex',
        collapsed ? 'w-[var(--sidebar-collapsed-w)]' : 'w-[var(--sidebar-w)]',
        className,
      )}
      style={{
        transition: 'width var(--dur-normal) var(--ease-out)',
      }}
    >
      {/* Brand */}
      <div className={cn('flex items-center gap-2 px-2 pb-3 pt-1', collapsed && 'justify-center')}>
        <div className="grid h-[26px] w-[26px] shrink-0 place-items-center rounded-lg bg-[var(--accent)] font-v2-serif text-[14px] font-bold leading-none text-[var(--on-accent)]">
          S
        </div>
        {!collapsed && (
          <>
            <span className="font-v2-serif text-[15px] font-semibold leading-none tracking-tight text-[var(--ink-1)]">
              spreix
            </span>
            <div className="ml-auto flex items-center gap-1">
              <NotificationBell />
              <ThemeToggle />
            </div>
          </>
        )}
      </div>

      {/* Main nav */}
      <nav className="flex flex-col gap-0.5" aria-label="Main">
        {main.map((item) => (
          <NavLink key={item.href} item={item} collapsed={collapsed} active={isActive(item.href)} />
        ))}
      </nav>

      {/* Workspace */}
      {!collapsed && (
        <p className="px-2 pb-1 pt-3 text-[10px] font-medium uppercase tracking-widest text-[var(--ink-3)]">
          Workspace
        </p>
      )}
      <nav className="flex flex-col gap-0.5" aria-label="Workspace">
        {workspace.map((item) => (
          <NavLink key={item.href} item={item} collapsed={collapsed} active={isActive(item.href)} />
        ))}
      </nav>

      {/* Live indicator */}
      {live && !collapsed && (
        <div className="mt-2 flex items-center gap-2 rounded-[var(--r-md)] bg-[var(--accent-soft)] px-3 py-2.5 text-[12px] font-medium text-[var(--accent)]">
          <span
            aria-hidden
            className="h-1.5 w-1.5 animate-v2-pulse rounded-full bg-[var(--live)]"
          />
          <div className="flex flex-col leading-tight">
            <span>{live.title}</span>
            {live.subtitle && (
              <span className="text-[11px] font-normal text-[var(--ink-2)]">
                {live.subtitle}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Send notetaker */}
      <div className="mt-3">
        {isLocal() ? (
          <Button variant="accent" size="sm" asChild className={cn('w-full gap-1.5', collapsed && 'px-0 justify-center')}>
            <Link href="/record" data-testid="local-record-nav"><Plus className="h-3.5 w-3.5 shrink-0" />{!collapsed && 'Record'}</Link>
          </Button>
        ) : <Button
          variant="accent"
          size="sm"
          onClick={() => setNotetakerOpen(true)}
          className={cn('w-full gap-1.5', collapsed && 'px-0 justify-center')}
        >
          <Plus className="h-3.5 w-3.5 shrink-0" />
          {!collapsed && 'Send notetaker'}
        </Button>}
      </div>

      <SendNotetakerModal open={notetakerOpen} onOpenChange={setNotetakerOpen} />

      {/* Spacer */}
      <div className="flex-1" />

      {/* Command palette shortcut */}
      {!collapsed && (
        <button
          type="button"
          onClick={onOpenCommand}
          className="flex items-center justify-between rounded-[var(--r-md)] border border-dashed border-[var(--line)] px-2.5 py-2 text-[12px] text-[var(--ink-3)] transition-colors hover:bg-[var(--surface-1)] hover:text-[var(--ink-1)]"
        >
          <span className="flex items-center gap-1.5">
            <Command className="h-3 w-3" />
            Search or do anything
          </span>
          <span className="flex gap-0.5 font-v2-mono text-[10px] text-[var(--ink-2)]">
            <kbd className="rounded border border-b-2 border-[var(--line)] bg-[var(--surface-1)] px-1 py-0.5">
              ⌘
            </kbd>
            <kbd className="rounded border border-b-2 border-[var(--line)] bg-[var(--surface-1)] px-1 py-0.5">
              K
            </kbd>
          </span>
        </button>
      )}

      {/* Collapse toggle */}
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={() => setCollapsed((c) => !c)}
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        className={cn('mt-1', collapsed ? 'mx-auto' : 'self-end')}
      >
        {collapsed ? <PanelLeftOpen className="h-3.5 w-3.5" /> : <PanelLeftClose className="h-3.5 w-3.5" />}
      </Button>
    </aside>
  );
}
