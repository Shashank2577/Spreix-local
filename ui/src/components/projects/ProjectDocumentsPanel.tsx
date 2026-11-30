'use client';

/**
 * Project-scoped documents panel — works for both V1 and V2 project detail
 * pages. Just composes the shared DocumentUploader + DocumentList components.
 */

import { useDocuments } from '@/hooks/use-documents';
import { DocumentUploader, DocumentList } from '@/components/v2/documents';

interface Props {
  projectId: string;
  hrefBuilder?: (id: string) => string;
}

export function ProjectDocumentsPanel({ projectId, hrefBuilder }: Props) {
  const { documents, isLoading, addLocal, removeLocal } = useDocuments({ projectId });

  return (
    <div className="space-y-4">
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
        <div className="text-sm text-gray-500">Loading…</div>
      ) : (
        <DocumentList
          documents={documents}
          onDeleted={removeLocal}
          hrefBuilder={hrefBuilder}
          emptyHint="No documents in this project yet. Drop a PDF, deck, or contract above to attach it."
        />
      )}
    </div>
  );
}
