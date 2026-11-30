'use client';

/**
 * Search entry for pages that draw their own chrome (spec 004, story 6,
 * contracts/search-entry.md).
 *
 * Pages that render `PageShell` already have the search box, the sidebar button
 * and Cmd/Ctrl+K. A page without the shell (the live meeting page) mounts this
 * instead: a trigger plus the same `CommandPalette`, which registers the Cmd/Ctrl+K
 * shortcut while mounted and searches `GET /api/search/global` (owner-scoped by
 * the server).
 *
 * It owns only the open state. It must never own, wrap or import a data stream
 * such as the live transcript: opening and closing the palette (a Radix dialog)
 * leaves the page, and so the stream, untouched.
 *
 * Closing returns focus to the trigger (contracts/search-entry.md). A Radix dialog
 * only does that for its own DialogTrigger; this palette is opened by an ordinary
 * button, so without the explicit restore below keyboard focus fell to <body>.
 */

import { useCallback, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { Button } from '@/components/ui/v2/button';
import { CommandPalette } from './command-palette';

interface SearchEntryProps {
  /** `icon`: a compact "Search" button (phones, page headers). `box`: the wide search box with the shortcut hint. */
  variant: 'box' | 'icon';
}

export function SearchEntry({ variant }: SearchEntryProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const onOpenChange = useCallback((next: boolean) => {
    setOpen(next);
    // After the dialog has unmounted and Radix has finished with focus.
    if (!next) setTimeout(() => triggerRef.current?.focus(), 0);
  }, []);

  return (
    <>
      {variant === 'icon' ? (
        <Button ref={triggerRef} variant="ghost" size="icon-sm" aria-label="Search" onClick={() => setOpen(true)}>
          <Search className="h-4 w-4" />
        </Button>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setOpen(true)}
          className="flex h-8 w-full max-w-[360px] items-center gap-2 rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-1)] px-3 text-[13px] text-[var(--ink-3)] transition-colors hover:text-[var(--ink-1)] focus-visible:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-glow)]"
        >
          <Search className="h-3.5 w-3.5" />
          <span className="flex-1 text-left">Search recordings, threads, people…</span>
          <span className="flex gap-0.5 font-v2-mono text-[10px]">
            <kbd className="rounded border border-b-2 border-[var(--line)] bg-[var(--surface-1)] px-1 py-0.5">⌘</kbd>
            <kbd className="rounded border border-b-2 border-[var(--line)] bg-[var(--surface-1)] px-1 py-0.5">K</kbd>
          </span>
        </button>
      )}
      <CommandPalette open={open} onOpenChange={onOpenChange} />
    </>
  );
}
