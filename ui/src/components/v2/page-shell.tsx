'use client';

import { useState, type ReactNode } from 'react';
import { Sidebar } from './sidebar';
import { Topbar } from './topbar';
import { MobileSidebarSheet } from './mobile-sidebar-sheet';
import { MobileBottomNav } from './mobile-bottom-nav';
import { CommandPalette } from './command-palette';
import { useAuth } from '@/hooks/use-auth';
import { ImpersonationBanner } from './impersonation-banner';
import type { UserMenuProps } from './user-menu';

interface PageShellProps {
  user: UserMenuProps;
  eyebrow?: string;
  title?: string;
  /** Optional content rendered before the page body (e.g. breadcrumb). */
  breadcrumb?: ReactNode;
  /** Right-aligned topbar action buttons. */
  topbarActions?: ReactNode;
  /** Live-meeting badge shown near the bottom of the sidebar. */
  live?: { title: string; subtitle?: string } | null;
  children: ReactNode;
}

export function PageShell({
  user,
  eyebrow,
  title,
  breadcrumb,
  topbarActions,
  live,
  children,
}: PageShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  // Real logout by default — pages no longer need to thread `logout` from
  // useAuth themselves; an explicit onLogout still wins when provided.
  const { logout, session } = useAuth();

  return (
    <div className="flex min-h-screen w-full bg-[var(--surface-0)] text-[var(--ink-1)] v2-has-mobile-nav">
      <Sidebar onOpenCommand={() => setCommandOpen(true)} live={live} />

      {/* Top padding is the notch inset on a phone (viewport-fit=cover, set in app/v2/layout.tsx),
          never less than the normal gutter; the bottom nav owns the bottom inset. overflow-x-clip
          keeps a stray wide child from scrolling the page sideways at 320px. */}
      <main className="flex min-w-0 flex-1 flex-col overflow-x-clip px-3 pb-4 pt-[max(var(--s-4),env(safe-area-inset-top))] sm:px-6 sm:pb-5 sm:pt-5 lg:px-7">
        <div className="sticky top-0 z-40 -mx-3 -mt-4 mb-3 sm:-mx-6 sm:-mt-5 lg:-mx-7 empty:hidden">
          <ImpersonationBanner session={session} />
        </div>
        <Topbar
          user={{ onLogout: () => logout(), ...user }}
          eyebrow={eyebrow}
          title={title}
          onOpenMobileNav={() => setMobileOpen(true)}
          onOpenCommand={() => setCommandOpen(true)}
          actions={topbarActions}
        />
        {breadcrumb && <div className="pb-3">{breadcrumb}</div>}
        <div className="flex-1">{children}</div>
      </main>

      <MobileSidebarSheet open={mobileOpen} onOpenChange={setMobileOpen} />
      <MobileBottomNav />
      <CommandPalette open={commandOpen} onOpenChange={setCommandOpen} />
    </div>
  );
}
