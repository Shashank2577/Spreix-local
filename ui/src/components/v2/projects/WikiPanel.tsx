'use client';

/**
 * Project-scoped auto-wiki panel.
 *
 * Renders the project brief (markdown) for one project. Top of the panel:
 * "Last updated X ago" + version dropdown + Regenerate button. Body: a sticky
 * TOC on the left, markdown content on the right. Regenerate is one LLM call
 * over the decision log and meeting summaries; the POST returns when the new
 * version is stored, and the panel reloads it.
 *
 * Matches the visual language of GraphPanel.tsx — same surface tokens,
 * same loading/empty/error states.
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { BookOpen, Loader2, RefreshCw, RotateCw } from 'lucide-react';

interface Section {
  level: number;
  title: string;
  anchor: string;
}

interface Wiki {
  id: string;
  markdown: string;
  sections: Section[];
  generatedAt: string;
  llmCalls: number;
  costUsd: number | null;
  sourcesUsed: number;
  version: number;
}

interface VersionEntry {
  id: string;
  version: number;
  generatedAt: string;
  costUsd: number | null;
  sourcesUsed: number;
  llmCalls: number;
}

interface Props {
  projectId: string;
}

function formatRelative(iso: string): string {
  const then = new Date(iso).getTime();
  const diff = Date.now() - then;
  const min = Math.floor(diff / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} hour${hr === 1 ? '' : 's'} ago`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day} day${day === 1 ? '' : 's'} ago`;
  return new Date(iso).toLocaleDateString();
}

export function WikiPanel({ projectId }: Props) {
  const [wiki, setWiki] = useState<Wiki | null>(null);
  const [versions, setVersions] = useState<VersionEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [regenerating, setRegenerating] = useState(false);
  // Selected version id; null = "latest"
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);

  const loadLatest = async () => {
    setError(null);
    try {
      const [wikiRes, vRes] = await Promise.all([
        spreixFetch(`/api/projects/${projectId}/wiki`),
        spreixFetch(`/api/projects/${projectId}/wiki/versions`),
      ]);
      if (!wikiRes.ok) throw new Error(`HTTP ${wikiRes.status}`);
      const wikiJson = (await wikiRes.json()) as { wiki: Wiki | null };
      const vJson = vRes.ok ? ((await vRes.json()) as { versions: VersionEntry[] }) : { versions: [] };
      setWiki(wikiJson.wiki);
      setVersions(vJson.versions);
      if (wikiJson.wiki) setSelectedVersionId(wikiJson.wiki.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load wiki');
    } finally {
      setLoading(false);
    }
  };

  // Effect Events read the latest projectId / wiki without making them
  // effect dependencies (loadLatest is also the Retry handler, so it stays a
  // plain function).
  const loadLatestFromEffect = useEffectEvent(() => loadLatest());
  const currentWikiId = useEffectEvent(() => wiki?.id ?? null);

  useEffect(() => {
    void loadLatestFromEffect();
  }, [projectId]);

  // Safety net: if a Regenerate left the panel waiting, poll the GET endpoint for ~5 min.
  useEffect(() => {
    if (!regenerating) return;
    const start = Date.now();
    const interval = setInterval(async () => {
      try {
        const res = await spreixFetch(`/api/projects/${projectId}/wiki`);
        if (!res.ok) return;
        const json = (await res.json()) as { wiki: Wiki | null };
        // If a newer version has landed, stop polling.
        if (json.wiki && json.wiki.id !== currentWikiId()) {
          clearInterval(interval);
          setRegenerating(false);
          await loadLatestFromEffect();
        }
      } catch {
        // ignore — keep polling
      }
      // Give up after 5 min — surface a hint, don't lie about progress.
      if (Date.now() - start > 5 * 60_000) {
        clearInterval(interval);
        setRegenerating(false);
        setError(
          'Regeneration is still running in the background — refresh in a minute or two.',
        );
      }
    }, 15_000);
    return () => clearInterval(interval);
  }, [regenerating, projectId]);

  const regenerate = async () => {
    setError(null);
    setRegenerating(true);
    try {
      const res = await spreixFetch(`/api/projects/${projectId}/wiki`, { method: 'POST' });
      if (!res.ok && res.status !== 202) {
        const text = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
      }
      const json = (await res.json().catch(() => null)) as { generated?: boolean; reason?: string } | null;
      if (json?.generated === false) {
        setRegenerating(false);
        setError(
          json.reason === 'no-material'
            ? 'Nothing to write a brief from yet: analyse a meeting in this project first.'
            : 'The brief was not regenerated.',
        );
        return;
      }
      if (json?.generated) {
        setRegenerating(false);
        await loadLatest();
      }
    } catch (e) {
      setRegenerating(false);
      setError(e instanceof Error ? e.message : 'Regeneration failed to start');
    }
  };

  const switchVersion = async (id: string) => {
    setSelectedVersionId(id);
    if (!wiki || id === wiki.id) return;
    // We don't have a per-id GET — easiest path is the versions list already
    // has the metadata; the markdown for older versions would need a route.
    // For now we surface the metadata and a note. (Adding GET /wiki?id=… is
    // a follow-up if users actually use the dropdown often.)
  };

  const activeVersion = useMemo(
    () => versions.find((v) => v.id === selectedVersionId) ?? null,
    [versions, selectedVersionId],
  );
  const viewingOlder = activeVersion && wiki && activeVersion.id !== wiki.id;

  if (loading) {
    return (
      <div className="flex h-[72vh] min-h-[480px] items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface-1)]">
        <div className="flex items-center gap-2 text-sm text-[var(--ink-3)]">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading wiki…
        </div>
      </div>
    );
  }

  if (error && !wiki) {
    return (
      <div className="flex h-[72vh] min-h-[480px] flex-col items-center justify-center gap-2 rounded-lg border border-red-200 bg-red-50 text-sm text-red-700">
        Failed to load wiki: {error}
        <button
          onClick={() => void loadLatest()}
          className="mt-2 inline-flex items-center gap-1 rounded border border-red-300 px-2 py-1 text-xs text-red-700 hover:bg-red-100"
        >
          <RotateCw className="h-3 w-3" /> Retry
        </button>
      </div>
    );
  }

  if (!wiki) {
    return (
      <div className="flex h-[72vh] min-h-[480px] flex-col items-center justify-center gap-3 rounded-lg border border-[var(--line)] bg-[var(--surface-1)] text-center">
        <BookOpen className="h-6 w-6 text-[var(--ink-3)]" />
        <p className="text-sm font-medium text-[var(--ink-1)]">No brief yet</p>
        <p className="max-w-sm text-xs text-[var(--ink-3)]">
          We can write a project brief from this project&apos;s decision log
          and meeting summaries. Takes under a minute.
        </p>
        <button
          onClick={() => void regenerate()}
          disabled={regenerating}
          className="mt-2 inline-flex items-center gap-1 rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--on-accent)] hover:opacity-90 disabled:opacity-50"
        >
          {regenerating ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <RefreshCw className="h-3 w-3" />
          )}
          {regenerating ? 'Generating…' : 'Generate brief'}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-[var(--ink-3)]">
          v{wiki.version} · last updated {formatRelative(wiki.generatedAt)} ·{' '}
          {wiki.sourcesUsed} source{wiki.sourcesUsed === 1 ? '' : 's'}
        </div>
        <div className="flex items-center gap-2">
          {versions.length > 1 && (
            <select
              value={selectedVersionId ?? ''}
              onChange={(e) => void switchVersion(e.target.value)}
              className="rounded border border-[var(--line)] bg-[var(--surface-1)] px-2 py-1 text-xs text-[var(--ink-2)]"
            >
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  v{v.version} — {new Date(v.generatedAt).toLocaleString()}
                </option>
              ))}
            </select>
          )}
          <button
            onClick={() => void regenerate()}
            disabled={regenerating}
            className="inline-flex items-center gap-1 rounded border border-[var(--line)] px-2 py-1 text-xs text-[var(--ink-2)] hover:bg-[var(--surface-2)] disabled:opacity-50"
          >
            {regenerating ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <RefreshCw className="h-3 w-3" />
            )}
            {regenerating ? 'Regenerating…' : 'Regenerate'}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[260px_1fr]">
        {/* TOC */}
        <aside className="rounded-lg border border-[var(--line)] bg-[var(--surface-1)] p-3 text-sm lg:sticky lg:top-4 lg:max-h-[80vh] lg:self-start lg:overflow-y-auto">
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-[var(--ink-3)]">
            Contents
          </p>
          {wiki.sections.length === 0 ? (
            <p className="text-xs text-[var(--ink-3)]">No sections detected.</p>
          ) : (
            <ul className="space-y-1">
              {wiki.sections.map((s, i) => (
                <li
                  key={`${s.anchor}-${i}`}
                  style={{ paddingLeft: `${(s.level - 1) * 8}px` }}
                >
                  <a
                    href={`#${s.anchor}`}
                    className="block truncate text-xs text-[var(--ink-2)] hover:text-[var(--accent)]"
                  >
                    {s.title}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </aside>

        {/* Article */}
        <article className="rounded-lg border border-[var(--line)] bg-[var(--surface-1)] p-6">
          {viewingOlder && (
            <div className="mb-4 rounded border border-[var(--line)] bg-[var(--surface-2)] p-2 text-xs text-[var(--ink-3)]">
              Viewing v{activeVersion!.version} metadata. Full content for
              older versions isn&apos;t loaded inline yet.
            </div>
          )}
          <div className="prose prose-sm max-w-none text-[var(--ink-1)]">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                h1: ({ children, ...props }) => {
                  const text = String(children);
                  const id = text
                    .toLowerCase()
                    .replace(/[^a-z0-9-]+/g, '-')
                    .replace(/^-+|-+$/g, '');
                  return (
                    <h1 id={id} className="mt-6 mb-3 text-2xl font-semibold text-[var(--ink-1)]" {...props}>
                      {children}
                    </h1>
                  );
                },
                h2: ({ children, ...props }) => {
                  const text = String(children);
                  const id = text
                    .toLowerCase()
                    .replace(/[^a-z0-9-]+/g, '-')
                    .replace(/^-+|-+$/g, '');
                  return (
                    <h2 id={id} className="mt-5 mb-2 text-xl font-semibold text-[var(--ink-1)]" {...props}>
                      {children}
                    </h2>
                  );
                },
                h3: ({ children, ...props }) => {
                  const text = String(children);
                  const id = text
                    .toLowerCase()
                    .replace(/[^a-z0-9-]+/g, '-')
                    .replace(/^-+|-+$/g, '');
                  return (
                    <h3 id={id} className="mt-4 mb-2 text-base font-medium text-[var(--ink-1)]" {...props}>
                      {children}
                    </h3>
                  );
                },
                p: ({ children }) => (
                  <p className="mb-3 text-sm leading-relaxed text-[var(--ink-2)]">{children}</p>
                ),
                a: ({ children, href }) => (
                  <a href={href} className="text-[var(--accent)] underline">
                    {children}
                  </a>
                ),
                li: ({ children }) => (
                  <li className="text-sm text-[var(--ink-2)]">{children}</li>
                ),
              }}
            >
              {wiki.markdown}
            </ReactMarkdown>
          </div>
        </article>
      </div>
    </div>
  );
}
