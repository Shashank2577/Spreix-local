'use client';

/**
 * UnifiedSearchPanel — single search box that returns three streams:
 *  • sources: documents + recordings (Postgres name match)
 *  • vectors: Onyx semantic chunks, each linked to its meeting (at the
 *             passage's timestamp) or document
 *  • facts:   Cognee entity-graph facts
 *
 * Drops into a project page or the home page. Sources and passages come from
 * GET /api/search as you type (no LLM involved). The answer is an LLM call that
 * costs an AI action, so it is fetched only when the user asks, from
 * POST /api/search/ask. The entity graph only helps that answer find material;
 * its facts are never shown as findings on their own (they have no source).
 */

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Search, FileText, Video, MessageSquareQuote, Quote, Loader2 } from 'lucide-react';
import { apiGet, apiPost, ApiClientError } from '@/lib/api-client';
import { Badge } from '@/components/ui/v2/badge';
import { passageHref, type PassageHit } from '@/lib/search/passages';
import { GroundedAnswer } from '@/components/grounding/GroundedAnswer';
import type { GroundedAnswer as GroundedAnswerData } from '@/lib/grounding/types';

interface SourceHit {
  kind: 'document' | 'recording';
  id: string;
  title: string;
  projectId?: string | null;
  createdAt?: string;
}
interface SearchResponse {
  sources: SourceHit[];
  vectors: PassageHit[];
}
interface AskResponse {
  answer: GroundedAnswerData;
}
type AnswerState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'done'; answer: GroundedAnswerData }
  | { status: 'error'; message: string; upgradeUrl?: string };

interface Props {
  projectId?: string | null;
  placeholder?: string;
}

export function UnifiedSearchPanel({ projectId, placeholder }: Props) {
  const [q, setQ] = useState('');
  const [data, setData] = useState<SearchResponse | null>(null);
  const [isLoading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [answer, setAnswer] = useState<AnswerState>({ status: 'idle' });
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The query the answer belongs to; a reply for an older query is dropped.
  const answerQuery = useRef('');

  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current);
    if (q.trim().length < 2) {
      setData(null);
      return;
    }
    debounce.current = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const url = new URLSearchParams({ q });
        if (projectId) url.set('projectId', projectId);
        const res = await apiGet<SearchResponse>(`/api/search?${url.toString()}`);
        setData(res);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Search failed');
      } finally {
        setLoading(false);
      }
    }, 300);
    return () => {
      if (debounce.current) clearTimeout(debounce.current);
    };
  }, [q, projectId]);

  async function askProject() {
    const query = q.trim();
    if (!projectId) return;
    answerQuery.current = query;
    setAnswer({ status: 'loading' });
    try {
      const res = await apiPost<AskResponse>('/api/search/ask', { q: query, projectId });
      if (answerQuery.current !== query) return;
      setAnswer({ status: 'done', answer: res.answer });
    } catch (e) {
      if (answerQuery.current !== query) return;
      const quota =
        e instanceof ApiClientError && e.status === 402
          ? (e.body as { quota?: { upgradeUrl?: string } } | undefined)?.quota
          : undefined;
      setAnswer({
        status: 'error',
        message: e instanceof Error ? e.message : 'Could not answer that',
        upgradeUrl: quota?.upgradeUrl,
      });
    }
  }

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
        <input
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            // An answer belongs to the query it was asked for; a new query starts over.
            answerQuery.current = '';
            setAnswer({ status: 'idle' });
          }}
          placeholder={placeholder ?? 'Search across meetings, documents, and decisions…'}
          className="w-full rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-3 text-sm placeholder:text-gray-400 focus:border-gray-500 focus:outline-none"
        />
        {isLoading && (
          <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-gray-400" />
        )}
      </div>

      {error && (
        <div className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
      )}

      {data && (
        <div className="grid gap-4 md:grid-cols-3">
          <Column title="Sources" icon={<FileText className="h-4 w-4" />}>
            {data.sources.length === 0 ? (
              <Empty />
            ) : (
              <ul className="space-y-2">
                {data.sources.map((s) => (
                  <li key={`${s.kind}-${s.id}`} className="text-sm">
                    <Link
                      href={
                        s.kind === 'document'
                          ? `/v2/documents/${s.id}`
                          : `/v2/recordings/${s.id}`
                      }
                      className="flex items-center gap-2 text-gray-800 hover:text-gray-950"
                    >
                      {s.kind === 'document' ? (
                        <FileText className="h-3.5 w-3.5 text-gray-400" />
                      ) : (
                        <Video className="h-3.5 w-3.5 text-gray-400" />
                      )}
                      <span className="truncate">{s.title}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Column>

          <Column title="Passages" icon={<Quote className="h-4 w-4" />}>
            {data.vectors.length === 0 ? (
              <Empty hint="No vector hits (Onyx may be off)." />
            ) : (
              <ul className="space-y-3">
                {data.vectors.slice(0, 5).map((v, i) => (
                  <li key={`${v.documentId}-${i}`} className="text-sm">
                    <Link href={passageHref(v)} className="block hover:text-gray-950">
                      {v.sourceTitle && (
                        <p className="truncate text-[11px] font-medium text-gray-500">
                          {v.sourceTitle}
                        </p>
                      )}
                      <p className="line-clamp-3 text-gray-700">{v.content}</p>
                    </Link>
                    <Badge variant="outline" className="mt-1 text-[10px]">
                      score {v.score.toFixed(2)}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </Column>

          {projectId && (
            <Column title="Answer" icon={<MessageSquareQuote className="h-4 w-4" />}>
              <AnswerColumn state={answer} onAsk={askProject} />
            </Column>
          )}
        </div>
      )}
    </div>
  );
}

function AnswerColumn({ state, onAsk }: { state: AnswerState; onAsk: () => void }) {
  if (state.status === 'idle') {
    return (
      <div className="space-y-1.5">
        <button
          type="button"
          onClick={onAsk}
          className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-800 hover:bg-gray-50"
        >
          Get a sourced answer
        </button>
        <p className="text-[11px] text-gray-500">
          Uses 1 AI action. Every statement is checked against your meetings and documents.
        </p>
      </div>
    );
  }
  if (state.status === 'loading') {
    return (
      <p className="flex items-center gap-2 text-sm text-gray-500">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking your meetings…
      </p>
    );
  }
  if (state.status === 'error') {
    return (
      <div className="space-y-1 text-sm text-red-700" role="alert">
        <p>{state.message}</p>
        {state.upgradeUrl && (
          <Link href={state.upgradeUrl} className="font-medium underline">
            Upgrade
          </Link>
        )}
      </div>
    );
  }
  return (
    <div className="text-sm text-gray-800">
      <GroundedAnswer answer={state.answer} />
    </div>
  );
}

function Column({
  title,
  icon,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-gray-200 p-4">
      <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
        {icon}
        {title}
      </div>
      {children}
    </div>
  );
}

function Empty({ hint }: { hint?: string }) {
  return (
    <p className="text-sm text-gray-400">{hint ?? 'No results.'}</p>
  );
}
