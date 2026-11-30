'use client';

import { useRouter } from 'next/navigation';
import { Bell } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/v2/popover';
import { cn } from '@/lib/utils';
import { useNotifications, type Notification } from '@/hooks/use-notifications';

function formatRelative(iso: string): string {
  const then = new Date(iso).getTime();
  const diff = Math.max(0, Date.now() - then);
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return 'just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} min ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} hr${hr > 1 ? 's' : ''} ago`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day} day${day > 1 ? 's' : ''} ago`;
  return new Date(iso).toLocaleDateString();
}

export function NotificationBell() {
  const router = useRouter();
  const { notifications, unreadCount, markRead, markAllRead } = useNotifications();

  const handleClick = (n: Notification) => {
    if (!n.read) markRead(n.id);
    if (n.link) router.push(n.link);
  };

  const badgeText = unreadCount > 99 ? '99+' : String(unreadCount);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
          className={cn(
            'relative grid h-7 w-7 place-items-center rounded-md text-[var(--ink-2)] transition-colors',
            'hover:bg-[var(--surface-2)] hover:text-[var(--ink-1)]',
          )}
        >
          <Bell className="h-3.5 w-3.5" />
          {unreadCount > 0 && (
            <span
              className={cn(
                'absolute -right-0.5 -top-0.5 grid min-w-[14px] place-items-center rounded-full bg-[var(--danger,#ef4444)] px-1 text-[9px] font-semibold leading-[14px] text-[var(--on-danger)]',
              )}
            >
              {badgeText}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-[360px] p-0"
      >
        <div className="flex items-center justify-between border-b border-[var(--line)] px-3 py-2.5">
          <span className="text-[13px] font-semibold text-[var(--ink-1)]">Notifications</span>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => markAllRead()}
              className="text-[11px] font-medium text-[var(--accent)] hover:underline"
            >
              Mark all read
            </button>
          )}
        </div>
        <div className="max-h-[420px] overflow-y-auto">
          {notifications.length === 0 ? (
            <div className="px-3 py-8 text-center text-[12px] text-[var(--ink-3)]">
              No notifications
            </div>
          ) : (
            <ul className="divide-y divide-[var(--line)]">
              {notifications.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => handleClick(n)}
                    className={cn(
                      'flex w-full items-start gap-2.5 px-3 py-2.5 text-left transition-colors',
                      'hover:bg-[var(--surface-2)]',
                    )}
                  >
                    <span
                      aria-hidden
                      className={cn(
                        'mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full',
                        n.read ? 'bg-transparent' : 'bg-[var(--accent)]',
                      )}
                    />
                    <div className="min-w-0 flex-1">
                      <p className={cn(
                        'text-[12.5px] leading-snug',
                        n.read ? 'font-medium text-[var(--ink-2)]' : 'font-semibold text-[var(--ink-1)]',
                      )}>
                        {n.title}
                      </p>
                      {/* One block per line of the body (a contradiction alert is "Earlier: ..." then
                          "Later: ..."): the two statements are separate lines by structure, not by
                          whatever the CSS does with a newline character. */}
                      <p className="mt-0.5 line-clamp-6 text-[11.5px] leading-snug text-[var(--ink-2)]">
                        {n.body.split('\n').map((line, i) => (
                          <span key={i} className="block">
                            {line}
                          </span>
                        ))}
                      </p>
                      <p className="mt-1 text-[10.5px] text-[var(--ink-3)]">
                        {formatRelative(n.createdAt)}
                      </p>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
