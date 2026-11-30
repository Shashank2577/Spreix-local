/**
 * Shared sidebar navigation definition.
 * Items mirror the v2 mockups' "Shared shell" section.
 */
import {
  Home,
  Calendar,
  Library as LibraryIcon,
  FileText,
  MessagesSquare,
  CheckSquare,
  Inbox,
  FolderKanban,
  Bot,
  BarChart3,
  Settings,
  Shield,
  type LucideIcon,
} from 'lucide-react';
import { isLocal } from '@/lib/local';

export type NavSection = 'main' | 'workspace';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  section: NavSection;
  badge?: { text: string; variant?: 'default' | 'accent' | 'info' | 'warn' };
}

const ALL_NAV_ITEMS: NavItem[] = [
  // The real home is /v2/home. /v2 itself is a component gallery with
  // hardcoded sample data — it was briefly the target of the primary "Home"
  // nav item, so the first thing every customer saw was a design mockup
  // labelled "Shashank Saxena / shashank@spreix.xyz" with a logout button
  // that did not log out.
  { href: '/v2/home', label: 'Home', icon: Home, section: 'main' },
  { href: '/v2/calendar', label: 'Calendar', icon: Calendar, section: 'main' },
  { href: '/v2/library', label: 'Library', icon: LibraryIcon, section: 'main' },
  { href: '/v2/documents', label: 'Documents', icon: FileText, section: 'main' },
  { href: '/v2/threads', label: 'Threads', icon: MessagesSquare, section: 'main' },
  { href: '/v2/tasks', label: 'Tasks', icon: CheckSquare, section: 'main' },
  { href: '/v2/outbox', label: 'Outbox', icon: Inbox, section: 'main' },
  { href: '/v2/projects', label: 'Projects', icon: FolderKanban, section: 'workspace' },
  { href: '/v2/agents', label: 'Agents', icon: Bot, section: 'workspace' },
  { href: '/v2/analytics', label: 'Analytics', icon: BarChart3, section: 'workspace' },
  { href: '/v2/settings', label: 'Settings', icon: Settings, section: 'workspace' },
];

/** Spreix Local (lib/local.ts): only the screens that work on this computer */
const LOCAL_HREFS = new Set(['/v2/home', '/v2/library', '/v2/tasks', '/v2/settings']);
export const NAV_ITEMS: NavItem[] = isLocal() ? ALL_NAV_ITEMS.filter((i) => LOCAL_HREFS.has(i.href)) : ALL_NAV_ITEMS;

/**
 * Shown only to platform admins (see useAuth().isAdmin), so it is not in
 * NAV_ITEMS. The page is where the failed-jobs (DLQ) page is reached from; the
 * /api/admin routes check the role themselves.
 */
export const ADMIN_NAV_ITEM: NavItem = {
  href: '/dashboard/admin',
  label: 'Admin',
  icon: Shield,
  section: 'workspace',
};

/** Look a nav item up by href so callers never depend on array position. */
const navByHref = (href: string): NavItem => {
  const item = ALL_NAV_ITEMS.find((i) => i.href === href);
  if (!item) throw new Error(`nav-items: no NAV_ITEMS entry for ${href}`);
  return item;
};

// Selected by href, not index. The index form was already wrong: it claimed
// NAV_ITEMS[3] was Threads and NAV_ITEMS[4] was Tasks, but those positions are
// Documents and Threads — so the mobile bar shipped Documents instead of Tasks
// and had no Tasks item at all.
export const MOBILE_NAV_ITEMS: NavItem[] = [
  navByHref('/v2/home'),
  navByHref('/v2/library'),
  navByHref('/v2/threads'),
  navByHref('/v2/tasks'),
  navByHref('/v2/settings'),
].filter((i) => !isLocal() || LOCAL_HREFS.has(i.href));
