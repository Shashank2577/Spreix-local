'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/v2/sheet';
import { Badge } from '@/components/ui/v2/badge';
import { cn } from '@/lib/utils';
import { NAV_ITEMS, ADMIN_NAV_ITEM } from './nav-items';
import { useAuth } from '@/hooks/use-auth';

interface MobileSidebarSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const badgeVariantMap = {
  default: 'default',
  accent: 'accent',
  info: 'info',
  warn: 'warn',
} as const;

export function MobileSidebarSheet({ open, onOpenChange }: MobileSidebarSheetProps) {
  const pathname = usePathname();
  const { isAdmin } = useAuth();
  const isActive = (href: string) =>
    href === '/v2' ? pathname === '/v2' : pathname === href || pathname.startsWith(`${href}/`);

  const main = NAV_ITEMS.filter((i) => i.section === 'main');
  const workspace = [...NAV_ITEMS.filter((i) => i.section === 'workspace'), ...(isAdmin ? [ADMIN_NAV_ITEM] : [])];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="left" className="flex flex-col gap-1 p-3 sm:max-w-xs">
        <SheetHeader className="px-1 pb-2">
          <SheetTitle className="flex items-center gap-2">
            <div className="grid h-[26px] w-[26px] place-items-center rounded-lg bg-[var(--accent)] font-v2-serif text-[14px] font-bold leading-none text-[var(--on-accent)]">
              S
            </div>
            spreix
          </SheetTitle>
        </SheetHeader>

        <nav className="flex flex-col gap-0.5" aria-label="Main">
          {main.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => onOpenChange(false)}
                className={cn(
                  'flex h-9 items-center gap-2.5 rounded-[8px] px-2 text-[13px] font-medium text-[var(--ink-2)]',
                  'hover:bg-[var(--surface-2)] hover:text-[var(--ink-1)]',
                  isActive(item.href) && 'bg-[var(--surface-2)] text-[var(--ink-1)]',
                )}
              >
                <Icon className="h-4 w-4 opacity-80" />
                <span className="flex-1">{item.label}</span>
                {item.badge && (
                  <Badge variant={badgeVariantMap[item.badge.variant ?? 'default']}>
                    {item.badge.text}
                  </Badge>
                )}
              </Link>
            );
          })}
        </nav>

        <p className="px-2 pb-1 pt-3 text-[10px] font-medium uppercase tracking-widest text-[var(--ink-3)]">
          Workspace
        </p>
        <nav className="flex flex-col gap-0.5" aria-label="Workspace">
          {workspace.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => onOpenChange(false)}
                className={cn(
                  'flex h-9 items-center gap-2.5 rounded-[8px] px-2 text-[13px] font-medium text-[var(--ink-2)]',
                  'hover:bg-[var(--surface-2)] hover:text-[var(--ink-1)]',
                  isActive(item.href) && 'bg-[var(--surface-2)] text-[var(--ink-1)]',
                )}
              >
                <Icon className="h-4 w-4 opacity-80" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </SheetContent>
    </Sheet>
  );
}
