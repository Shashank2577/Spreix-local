'use client';

export const dynamic = 'force-dynamic';

/**
 * V2 Documents — /v2/documents
 *
 * Lists user-uploaded documents with an inline uploader. Project filter via
 * ?projectId=… is honored. Extraction status auto-refreshes via the poll inside
 * use-documents.
 */

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { PageShell } from '@/components/v2/page-shell';
import { useAuth } from '@/hooks/use-auth';
import { useDocuments } from '@/hooks/use-documents';
import { DocumentUploader, DocumentList } from '@/components/v2/documents';
import { PageSkeleton } from '@/components/v2/loading-skeletons';

function V2DocumentsPageInner() {
  const { isLoading: authLoading, user } = useAuth();
  const params = useSearchParams();
  const projectId = params.get('projectId');

  const { documents, isLoading, addLocal, removeLocal } = useDocuments({
    projectId,
  });

  if (authLoading || !user) {
    return <PageSkeleton />;
  }

  return (
    <PageShell
      user={{
        name: user.name ?? '',
        email: user.email ?? '',
        onSettings: () => {},
      }}
      eyebrow="Knowledge"
      title="Documents"
    >
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-6">
        <DocumentUploader
          projectId={projectId}
          onUploaded={(doc) =>
            addLocal({
              ...doc,
              description: null,
              characterCount: null,
            })
          }
        />

        {isLoading ? (
          <div className="text-sm text-gray-500">Loading documents…</div>
        ) : (
          <DocumentList
            documents={documents}
            onDeleted={removeLocal}
            emptyHint="Upload PDFs, slide decks, contracts, or notes. They'll be indexed and linked to your meetings."
          />
        )}
      </div>
    </PageShell>
  );
}

export default function V2DocumentsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <V2DocumentsPageInner />
    </Suspense>
  );
}
