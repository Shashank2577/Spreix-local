'use client';

/**
 * V2 Projects page.
 *
 * Route: /v2/projects
 * Data:  GET /api/projects?status=active → { data: ApiProject[] }
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FolderPlus } from 'lucide-react';
import { PageShell } from '@/components/v2/page-shell';
import { PageSkeleton } from '@/components/v2/loading-skeletons';
import { EmptyState } from '@/components/v2/empty-state';
import { Button } from '@/components/ui/v2/button';
import { useV2UserContext } from '@/components/v2/UserContext';
import { ProjectLedger, type LedgerProject } from '@/components/v2/projects/ProjectLedger';
import { AddProjectModal } from '@/components/v2/projects/AddProjectModal';

interface ProjectsApiResponse {
  data: LedgerProject[];
}

export default function ProjectsPage() {
  const v2User = useV2UserContext();
  const queryClient = useQueryClient();
  const [addProjectOpen, setAddProjectOpen] = useState(false);
  const { data, isLoading, error } = useQuery<ProjectsApiResponse>({
    queryKey: ['projects', { status: 'active' }],
    queryFn: async () => {
      const res = await spreixFetch('/api/projects?status=active&pageSize=50');
      if (!res.ok) throw new Error('Failed to fetch projects');
      return res.json();
    },
    enabled: v2User.isLoaded,
    staleTime: 30_000,
  });

  if (!v2User.isLoaded) {
    return (
      <PageShell user={{ name: '', email: '', onSettings: () => {} }} title="Projects">
        <PageSkeleton />
      </PageShell>
    );
  }

  return (
    <>
      <PageShell
        user={{
          name: v2User.name,
          email: v2User.email,
          avatarUrl: v2User.imageUrl || undefined,
          onSettings: () => {},
        }}
        title="Projects"
        topbarActions={
          <Button
            variant="accent"
            size="sm"
            className="gap-1.5"
            onClick={() => setAddProjectOpen(true)}
          >
            <FolderPlus className="h-3.5 w-3.5" />
            New project
          </Button>
        }
      >
        <div className="mx-auto w-full max-w-3xl pb-24 md:pb-6">
          {error ? (
            <EmptyState
              icon={FolderPlus}
              title="Projects did not load"
              description="The request failed. Reload the page to try again."
              action={<Button onClick={() => window.location.reload()}>Reload</Button>}
            />
          ) : (
            <ProjectLedger
              projects={data?.data ?? []}
              isLoading={isLoading}
              onNewProject={() => setAddProjectOpen(true)}
            />
          )}
        </div>
      </PageShell>
      <AddProjectModal
        open={addProjectOpen}
        onOpenChange={setAddProjectOpen}
        onCreated={() => queryClient.invalidateQueries({ queryKey: ['projects'] })}
      />
    </>
  );
}
