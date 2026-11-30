'use client';

/**
 * V2 command palette (⌘K).
 *
 * Two modes: empty query → page navigation; typed query (≥2 chars,
 * debounced 250ms) → global cross-project search against
 * GET /api/search/global (roadmap 30 · G4): recordings, projects,
 * documents, transcript passages. Server errors degrade to nav-only.
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from '@/components/ui/v2/command';
import { FileText, FolderClosed, Loader2, Video, Image as ImageIcon } from 'lucide-react';
import { NAV_ITEMS } from './nav-items';
import type { GlobalHits as GlobalSearchResponse } from '@/lib/search/global-search';
import { momentHref, passageHref } from '@/lib/search/passages';

function formatMomentTime(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GlobalSearchResponse | null>(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    document.addEventListener('keydown', down);
    return () => document.removeEventListener('keydown', down);
  }, [open, onOpenChange]);

  // Reset search state whenever the palette closes.
  useEffect(() => {
    if (!open) {
      setQuery('');
      setResults(null);
      setSearching(false);
    }
  }, [open]);

  // Debounced global search.
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await spreixFetch(`/api/search/global?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        setResults(res.ok ? await res.json() : null);
      } catch {
        if (!controller.signal.aborted) setResults(null);
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 250);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [query]);

  const main = NAV_ITEMS.filter((i) => i.section === 'main');
  const workspace = NAV_ITEMS.filter((i) => i.section === 'workspace');

  const go = (href: string) => {
    onOpenChange(false);
    router.push(href);
  };

  const showSearch = query.trim().length >= 2;
  const hasHits =
    !!results &&
    (results.recordings.length > 0 ||
      results.projects.length > 0 ||
      results.documents.length > 0 ||
      results.vectors.length > 0 ||
      results.moments.length > 0);

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} shouldFilter={!showSearch}>
      <CommandInput
        placeholder="Search or jump to…"
        value={query}
        onValueChange={setQuery}
      />
      <CommandList>
        {showSearch && searching && !results && (
          <div className="flex items-center gap-2 px-4 py-6 text-sm text-[var(--ink-3)]">
            <Loader2 className="h-4 w-4 animate-spin" />
            Searching…
          </div>
        )}

        {showSearch && results?.recordings.length ? (
          <CommandGroup heading="Meetings">
            {results.recordings.map((r) => (
              <CommandItem key={r.id} onSelect={() => go(`/v2/recordings/${r.id}`)}>
                <Video className="h-4 w-4" />
                <span className="truncate">{r.title}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}

        {showSearch && results?.projects.length ? (
          <CommandGroup heading="Projects">
            {results.projects.map((p) => (
              <CommandItem key={p.id} onSelect={() => go(`/v2/projects/${p.id}`)}>
                <FolderClosed className="h-4 w-4" />
                <span className="truncate">{p.name}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}

        {showSearch && results?.documents.length ? (
          <CommandGroup heading="Documents">
            {results.documents.map((d) => (
              <CommandItem key={d.id} onSelect={() => go(`/v2/documents/${d.id}`)}>
                <FileText className="h-4 w-4" />
                <span className="truncate">{d.name}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}

        {showSearch && results?.vectors.length ? (
          <CommandGroup heading="From transcripts">
            {results.vectors.slice(0, 5).map((v, i) => (
              <CommandItem
                key={`${v.documentId}-${i}`}
                onSelect={() => go(passageHref(v))}
              >
                {v.source === 'recording' ? (
                  <Video className="h-4 w-4 shrink-0" />
                ) : (
                  <FileText className="h-4 w-4 shrink-0" />
                )}
                <span className="truncate">
                  {v.sourceTitle && (
                    <span className="text-[var(--ink-3)]">
                      {v.sourceTitle}
                      {v.startSeconds !== null ? ` · ${formatMomentTime(v.startSeconds * 1000)}` : ''}
                      {' · '}
                    </span>
                  )}
                  {v.content.slice(0, 120)}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}

        {showSearch && results?.moments.length ? (
          <CommandGroup heading="Screen moments">
            {results.moments.map((m, i) => (
              <CommandItem
                key={`${m.recordingId}-${i}`}
                onSelect={() => go(momentHref(m))}
              >
                <ImageIcon className="h-4 w-4 shrink-0" />
                <span className="truncate">
                  <span className="text-[var(--ink-3)]">{formatMomentTime(m.timestampMs)} · </span>
                  {m.caption}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}

        {showSearch && !searching && !hasHits && <CommandEmpty>No results found.</CommandEmpty>}

        {!showSearch && (
          <>
            <CommandEmpty>No results found.</CommandEmpty>
            <CommandGroup heading="Navigate">
              {main.map((item) => {
                const Icon = item.icon;
                return (
                  <CommandItem key={item.href} onSelect={() => go(item.href)}>
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                    <CommandShortcut>↵</CommandShortcut>
                  </CommandItem>
                );
              })}
            </CommandGroup>
            <CommandSeparator />
            <CommandGroup heading="Workspace">
              {workspace.map((item) => {
                const Icon = item.icon;
                return (
                  <CommandItem key={item.href} onSelect={() => go(item.href)}>
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </>
        )}
      </CommandList>
    </CommandDialog>
  );
}
