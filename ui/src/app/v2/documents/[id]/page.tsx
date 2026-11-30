'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, FileText, ExternalLink, RefreshCw } from 'lucide-react';
import { PageShell } from '@/components/v2/page-shell';
import { PageSkeleton } from '@/components/v2/loading-skeletons';
import { Badge } from '@/components/ui/v2/badge';
import { Button } from '@/components/ui/v2/button';
import { useAuth } from '@/hooks/use-auth';
import { apiGet, apiPost } from '@/lib/api-client';

interface PageProps {
  params: Promise<{ id: string }>;
}

interface DocDetail {
  id: string;
  name: string;
  description: string | null;
  mimeType: string;
  sizeBytes: number;
  projectId: string | null;
  sourceRecordingId: string | null;
  extractionStatus: string;
  extractionError: string | null;
  characterCount: number | null;
  createdAt: string;
  signedUrl: string;
  onyxDocumentId: string | null;
  graphitiEpisodeId: string | null;
}

/** The passage a citation points at (GET /api/documents/:id/chunks/:index). */
interface CitedPassage {
  chunkIndex: number;
  text: string;
  pageStart: number | null;
  pageEnd: number | null;
  section: string | null;
}

/** "Page 7 · Regions", or null when the document recorded no location (processed before spec 003 or no structure). */
function describeLocation(p: CitedPassage): string | null {
  const page =
    p.pageStart === null
      ? null
      : p.pageEnd !== null && p.pageEnd !== p.pageStart
        ? `Pages ${p.pageStart}-${p.pageEnd}`
        : `Page ${p.pageStart}`;
  const parts = [page, p.section].filter((x): x is string => !!x);
  return parts.length > 0 ? parts.join(' · ') : null;
}

/** A plain non-negative integer in `?chunk=`; anything else means "no cited passage". */
function parseChunk(raw: string | null): number | null {
  return raw !== null && /^\d{1,9}$/.test(raw) ? Number(raw) : null;
}

export default function V2DocumentDetailPage({ params }: PageProps) {
  const { id } = use(params);
  const { isLoading: authLoading, user } = useAuth();
  const [doc, setDoc] = useState<DocDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const chunk = parseChunk(useSearchParams().get('chunk'));
  const [passage, setPassage] = useState<CitedPassage | null>(null);
  const [passageError, setPassageError] = useState<string | null>(null);
  const [reprocess, setReprocess] = useState<'idle' | 'sending' | 'queued' | 'failed'>('idle');

  useEffect(() => {
    apiGet<{ document: DocDetail }>(`/api/documents/${id}`)
      .then((r) => setDoc(r.document))
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load'));
  }, [id]);

  // The cited passage, when this page was opened from an answer's source.
  useEffect(() => {
    setPassage(null);
    setPassageError(null);
    if (chunk === null) return;
    apiGet<{ data: CitedPassage }>(`/api/documents/${id}/chunks/${chunk}`)
      .then((r) => setPassage(r.data))
      .catch((e) => setPassageError(e instanceof Error ? e.message : 'Failed to load the cited passage'));
  }, [id, chunk]);

  const requestReprocess = async () => {
    setReprocess('sending');
    try {
      await apiPost(`/api/documents/${id}/reprocess`);
      setReprocess('queued');
    } catch {
      setReprocess('failed');
    }
  };

  if (authLoading || !user) return <PageSkeleton />;

  return (
    <PageShell
      user={{
        name: user.name ?? '',
        email: user.email ?? '',
        onSettings: () => {},
      }}
      eyebrow="Knowledge"
      title={doc?.name ?? 'Document'}
    >
      <div className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        <Link href="/v2/documents" className="inline-flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900">
          <ArrowLeft className="h-4 w-4" /> All documents
        </Link>

        {error && (
          <div className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
        )}

        {doc && (
          <div className="rounded-lg border border-gray-200 p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <FileText className="mt-1 h-6 w-6 text-gray-400" />
                <div>
                  <h1 className="text-lg font-semibold text-gray-900">{doc.name}</h1>
                  {doc.description && <p className="mt-1 text-sm text-gray-600">{doc.description}</p>}
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{doc.mimeType}</Badge>
                    <Badge variant="outline">{(doc.sizeBytes / 1024).toFixed(1)} KB</Badge>
                    <Badge variant={doc.extractionStatus === 'ready' ? 'positive' : 'info'}>
                      {doc.extractionStatus}
                    </Badge>
                    {doc.characterCount ? (
                      <Badge variant="outline">
                        {doc.characterCount.toLocaleString()} characters indexed
                      </Badge>
                    ) : null}
                  </div>
                </div>
              </div>
              <Button asChild variant="outline" size="sm">
                <a href={doc.signedUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="mr-1 h-4 w-4" /> Open original
                </a>
              </Button>
            </div>

            {doc.extractionError && (
              <div className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
                Extraction error: {doc.extractionError}
              </div>
            )}

            {chunk !== null && (
              <section
                aria-label="Cited passage"
                data-testid="cited-passage"
                data-cited="true"
                className="mt-6 rounded-md border border-amber-300 bg-amber-50 px-4 py-3"
              >
                <h2 className="text-xs font-semibold uppercase tracking-wide text-amber-800">Cited passage</h2>
                {passage ? (
                  <>
                    <p className="mt-1 text-xs text-amber-900" data-testid="cited-passage-location">
                      {describeLocation(passage) ?? 'Location not available'}
                    </p>
                    <p className="mt-2 whitespace-pre-wrap text-sm text-gray-900">{passage.text}</p>
                  </>
                ) : passageError ? (
                  <p className="mt-2 text-sm text-red-700">{passageError}</p>
                ) : (
                  <p className="mt-2 text-sm text-gray-600">Loading the passage…</p>
                )}
                {passage && describeLocation(passage) === null && doc.extractionStatus === 'ready' && (
                  <p className="mt-2 text-xs text-gray-600">
                    This document was processed before page numbers were recorded. Re-process it to add them.
                  </p>
                )}
              </section>
            )}

            {doc.extractionStatus === 'ready' && (
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-md bg-gray-50 px-4 py-3 text-sm text-gray-600">
                <span>This document is indexed and searchable across your project.</span>
                <span className="flex items-center gap-2">
                  {reprocess === 'queued' && <span role="status">Queued. Reload in a minute.</span>}
                  {reprocess === 'failed' && (
                    <span role="alert" className="text-red-700">
                      Could not start re-processing.
                    </span>
                  )}
                  <Button variant="outline" size="sm" onClick={requestReprocess} disabled={reprocess === 'sending' || reprocess === 'queued'}>
                    <RefreshCw className="mr-1 h-4 w-4" /> Re-process
                  </Button>
                </span>
              </div>
            )}

            {/* Indexing status — green chip = indexed, grey = not yet. */}
            <div className="mt-4 flex flex-wrap items-center gap-2 text-[12px]">
              <span className="text-gray-500">Indexed in:</span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 ${
                  (doc.characterCount ?? 0) > 0
                    ? 'bg-green-50 text-green-800 ring-1 ring-green-200'
                    : 'bg-gray-100 text-gray-500'
                }`}
              >
                <span aria-hidden>●</span>
                pgvector {(doc.characterCount ?? 0) > 0 ? '✓' : '—'}
              </span>
            </div>
          </div>
        )}
      </div>
    </PageShell>
  );
}
