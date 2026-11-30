'use client';

/**
 * GlobalSearchDropdown — org-wide results shown under the Library search box
 * (roadmap 30 · G4). Complements the existing client-side title filter: that
 * filter only narrows the recordings already loaded on the current page;
 * this dropdown reaches across the whole org (any page, any project) via
 * GET /api/search/global?q=.
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { FileText, FolderKanban, Loader2, Video } from 'lucide-react';

interface GlobalSearchResults {
  recordings: { id: string; title: string; projectId: string | null; createdAt: string }[];
  projects: { id: string; name: string }[];
  documents: { id: string; name: string; projectId: string | null }[];
}

const EMPTY: GlobalSearchResults = { recordings: [], projects: [], documents: [] };

interface GlobalSearchDropdownProps {
  query: string;
  /** Called after the user navigates to a result (e.g. to clear the search box). */
  onNavigate?: () => void;
}

export function GlobalSearchDropdown({ query, onNavigate }: GlobalSearchDropdownProps) {
  const [results, setResults] = useState<GlobalSearchResults | null>(null);
  const [isLoading, setLoading] = useState(false);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current);
    const q = query.trim();
    if (q.length < 2) {
      setResults(null);
      setLoading(false);
      return;
    }
    debounce.current = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await spreixFetch(`/api/search/global?q=${encodeURIComponent(q)}&limit=6`);
        if (!res.ok) throw new Error('search failed');
        setResults(await res.json());
      } catch {
        setResults(EMPTY);
      } finally {
        setLoading(false);
      }
    }, 300);
    return () => {
      if (debounce.current) clearTimeout(debounce.current);
    };
  }, [query]);

  if (query.trim().length < 2) return null;

  const hasHits =
    !!results &&
    (results.recordings.length > 0 || results.projects.length > 0 || results.documents.length > 0);

  return (
    <div
      role="listbox"
      aria-label="Workspace search results"
      className="absolute left-0 right-0 top-[calc(100%+4px)] z-30 max-h-80 overflow-y-auto rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-1)] shadow-[var(--elev-2)]"
    >
      {isLoading && !results ? (
        <div className="flex items-center gap-2 px-3 py-3 text-[13px] text-[var(--ink-3)]">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Searching workspace…
        </div>
      ) : !hasHits ? (
        <p className="px-3 py-3 text-[13px] text-[var(--ink-3)]">No matches across the workspace.</p>
      ) : (
        <div className="py-1">
          {results!.recordings.length > 0 && (
            <SearchGroup title="Recordings">
              {results!.recordings.map((r) => (
                <SearchRow
                  key={r.id}
                  href={`/v2/recordings/${r.id}`}
                  icon={Video}
                  label={r.title}
                  onNavigate={onNavigate}
                />
              ))}
            </SearchGroup>
          )}
          {results!.projects.length > 0 && (
            <SearchGroup title="Projects">
              {results!.projects.map((p) => (
                <SearchRow
                  key={p.id}
                  href={`/v2/projects/${p.id}`}
                  icon={FolderKanban}
                  label={p.name}
                  onNavigate={onNavigate}
                />
              ))}
            </SearchGroup>
          )}
          {results!.documents.length > 0 && (
            <SearchGroup title="Documents">
              {results!.documents.map((d) => (
                <SearchRow
                  key={d.id}
                  href={`/v2/documents/${d.id}`}
                  icon={FileText}
                  label={d.name}
                  onNavigate={onNavigate}
                />
              ))}
            </SearchGroup>
          )}
        </div>
      )}
    </div>
  );
}

function SearchGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--ink-4)]">
        {title}
      </p>
      {children}
    </div>
  );
}

function SearchRow({
  href,
  icon: Icon,
  label,
  onNavigate,
}: {
  href: string;
  icon: React.ElementType;
  label: string;
  onNavigate?: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      className="flex items-center gap-2 px-3 py-2 text-[13px] text-[var(--ink-1)] hover:bg-[var(--surface-2)] transition-colors"
    >
      <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--ink-3)]" />
      <span className="truncate">{label}</span>
    </Link>
  );
}
