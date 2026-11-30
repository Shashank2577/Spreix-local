'use client';

import { Menu, Search } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/v2/button';
import { ThemeToggle } from './theme-toggle';
import { NotificationBell } from './notifications/NotificationBell';
import { UserMenu, type UserMenuProps } from './user-menu';

interface TopbarProps {
  user: UserMenuProps;
  eyebrow?: string;
  title?: string;
  /** Trigger for the mobile sidebar sheet (hidden on lg+). */
  onOpenMobileNav?: () => void;
  /** Trigger for the cmd palette. */
  onOpenCommand?: () => void;
  /** Action buttons rendered on the right (above the user menu on desktop). */
  actions?: ReactNode;
}

export function Topbar({
  user,
  eyebrow,
  title,
  onOpenMobileNav,
  onOpenCommand,
  actions,
}: TopbarProps) {
  return (
    <header className="pb-4">
      {/* Control bar. Its own row at every width so the heading below can never sit
          under it (the heading used to share this row, and on a phone the controls
          overlapped it). */}
      <div className="flex items-center justify-between gap-2">
        {onOpenMobileNav && (
          <Button
            variant="ghost"
            size="icon-sm"
            className="lg:hidden"
            aria-label="Open navigation"
            onClick={onOpenMobileNav}
          >
            <Menu className="h-4 w-4" />
          </Button>
        )}

      {/* Search trigger (desktop) */}
      <button
        type="button"
        onClick={onOpenCommand}
        className="hidden h-8 flex-1 max-w-[360px] items-center gap-2 rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-1)] px-3 text-[13px] text-[var(--ink-3)] transition-colors hover:text-[var(--ink-1)] focus-visible:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-glow)] md:flex"
      >
        <Search className="h-3.5 w-3.5" />
        <span className="flex-1 text-left">Search recordings, threads, people…</span>
        <span className="flex gap-0.5 font-v2-mono text-[10px]">
          <kbd className="rounded border border-b-2 border-[var(--line)] bg-[var(--surface-1)] px-1 py-0.5">⌘</kbd>
          <kbd className="rounded border border-b-2 border-[var(--line)] bg-[var(--surface-1)] px-1 py-0.5">K</kbd>
        </span>
      </button>

      {/* Right cluster: actions + theme + bell + user */}
      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        {/* Search on a phone: the box above is hidden below md (spec 004, FR-034). */}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Search"
          className="border border-[var(--line)] text-[var(--ink-2)] hover:text-[var(--ink-1)] md:hidden"
          onClick={onOpenCommand}
        >
          <Search className="h-3.5 w-3.5" />
        </Button>
        {/* Page actions (Upload, Schedule bot…) live in the page body on a phone; the
            bar keeps only menu, search, theme, bell and avatar there. */}
        {actions && <div className="hidden items-center gap-1.5 md:flex">{actions}</div>}
        <ThemeToggle />
        {/* The bell. The sidebar carries it from lg up (the sidebar is `hidden lg:flex`);
            below that this is the only one, so there is exactly one working bell at every
            width. This slot used to be an inert button with a hard-coded badge. */}
        <div className="lg:hidden">
          <NotificationBell />
        </div>
        <UserMenu {...user} />
      </div>
      </div>

      {(eyebrow || title) && (
        <div className="min-w-0 pt-3 sm:pt-4">
          {eyebrow && (
            <p className="truncate text-[12px] font-medium uppercase leading-[16px] tracking-[0.04em] text-[var(--ink-3)]">
              {eyebrow}
            </p>
          )}
          {title && (
            <h1 className="font-v2-serif text-[24px] font-medium leading-[30px] tracking-tight text-[var(--ink-1)] [overflow-wrap:anywhere] sm:text-[36px] sm:leading-[42px]">
              {title}
            </h1>
          )}
        </div>
      )}
    </header>
  );
}
