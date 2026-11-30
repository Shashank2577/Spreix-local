'use client';

/**
 * V2 Project workspace — /v2/projects/[id]
 *
 * A project is the unit the product is built around: the meetings, documents
 * and decisions about one piece of work, and a way to ask across all of them.
 * The workspace opens on a Brief (where things stand, what needs attention),
 * and every other section is one step away:
 *
 *   Brief      what this project is about now
 *   Ask        grounded questions across the project's material
 *   Meetings   every meeting filed here
 *   Decisions  decided, open actions, risks, and what changed later
 *   Documents  files attached to the project
 *   Knowledge  the generated wiki, the entity graph, and search
 *
 * Desktop: a section list on the left. Phone: the same list as a scrollable row.
 */

import { spreixLocationHref } from '@/native/web-links';
import { use, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { ArrowLeft } from 'lucide-react';
import { PageShell } from '@/components/v2/page-shell';
import { PageSkeleton } from '@/components/v2/loading-skeletons';
import { QueryErrorNotice } from '@/components/v2/query-error-notice';
import { V2NotFound } from '@/components/v2/route-states';
import { TabsContent } from '@/components/ui/v2/tabs';
import { useAuth } from '@/hooks/use-auth';
import { apiGet, isNotFoundError } from '@/lib/api-client';
import { ProjectDocumentsPanel } from '@/components/projects/ProjectDocumentsPanel';
import { ProjectChatPanel } from '@/components/projects/ProjectChatPanel';
import { UnifiedSearchPanel } from '@/components/v2/search/UnifiedSearchPanel';
import { WikiPanel } from '@/components/v2/projects/WikiPanel';
import { ProjectBrief } from '@/components/v2/projects/ProjectBrief';
import { ProjectMeetings } from '@/components/v2/projects/ProjectMeetings';
import { ProjectDecisions } from '@/components/v2/projects/ProjectDecisions';

// The graph (cytoscape) is the heaviest client dependency here. It is only
// fetched when the Knowledge → Graph view is opened.
const GraphPanel = dynamic(
  () => import('@/components/v2/projects/GraphPanel').then((m) => m.GraphPanel),
  { ssr: false, loading: () => <div className="h-[480px] animate-pulse rounded-[var(--r-md)] bg-[var(--surface-2)]" /> },
);

interface PageProps {
  params: Promise<{ id: string }>;
}

type Section = 'brief' | 'ask' | 'meetings' | 'decisions' | 'documents' | 'knowledge';
type KnowledgeView = 'wiki' | 'graph' | 'search';

const SECTIONS: { value: Section; label: string }[] = [
  { value: 'brief', label: 'Brief' },
  { value: 'ask', label: 'Ask' },
  { value: 'meetings', label: 'Meetings' },
  { value: 'decisions', label: 'Decisions' },
  { value: 'documents', label: 'Documents' },
  { value: 'knowledge', label: 'Knowledge' },
];

const KNOWLEDGE_VIEWS: { value: KnowledgeView; label: string }[] = [
  { value: 'wiki', label: 'Summary' },
  { value: 'graph', label: 'Entities' },
  { value: 'search', label: 'Search' },
];

/**
 * Older links used ?tab=… (chat, conflicts, wiki, graph, search, documents).
 * Map them onto the sections so bookmarks and notifications still land well.
 */
function resolveSection(section: string | null, tab: string | null, viewParam: string | null): { section: Section; view: KnowledgeView } {
  const key = section ?? tab ?? '';
  // ?view= picks the Knowledge view; the old ?tab=graph/search links carry it in the tab itself.
  const requested = viewParam ?? (key === 'graph' || key === 'search' ? key : null);
  const view: KnowledgeView = requested === 'graph' ? 'graph' : requested === 'search' ? 'search' : 'wiki';
  switch (key) {
    case 'ask': case 'chat': return { section: 'ask', view };
    case 'meetings': return { section: 'meetings', view };
    case 'decisions': case 'conflicts': return { section: 'decisions', view };
    case 'documents': return { section: 'documents', view };
    case 'knowledge': case 'wiki': case 'graph': case 'search': return { section: 'knowledge', view };
    default: return { section: 'brief', view: 'wiki' };
  }
}

interface ProjectResponse {
  id: string;
  name: string;
  description: string | null;
  status: string;
  color: string | null;
  _count?: { recordings?: number; savedItems?: number };
}

export async function fetchProject(id: string): Promise<ProjectResponse> {
  const response = await apiGet<{ data: ProjectResponse }>(`/api/projects/${id}`);
  return response.data;
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export default function V2ProjectDetailPage({ params }: PageProps) {
  const { id } = use(params);
  const searchParams = useSearchParams();
  const router = useRouter();
  const initial = resolveSection(searchParams.get('section'), searchParams.get('tab'), searchParams.get('view'));

  const [section, setSection] = useState<Section>(initial.section);
  const [view, setView] = useState<KnowledgeView>(initial.view);

  // Keep the address bar in step with the section, so a view can be shared.
  useEffect(() => {
    const url = new URL(spreixLocationHref());
    url.searchParams.delete('tab');
    url.searchParams.set('section', section);
    if (section === 'knowledge') url.searchParams.set('view', view);
    else url.searchParams.delete('view');
    router.replace(`${url.pathname}${url.search}`, { scroll: false });
  }, [section, view, router]);

  const { isLoading: authLoading, user } = useAuth();
  const { data: project, isLoading, error, refetch } = useQuery({
    queryKey: ['v2-project', id],
    queryFn: () => fetchProject(id),
    enabled: !!user,
    retry: (failureCount, err) => !isNotFoundError(err) && failureCount < 1,
  });

  if (authLoading || !user || isLoading) return <PageSkeleton />;

  if (isNotFoundError(error)) return <V2NotFound />;
  if (error) {
    return (
      <PageShell user={{ name: user.name ?? '', email: user.email ?? '', onSettings: () => {} }} title="Project">
        <QueryErrorNotice message="Could not load this project." onRetry={() => refetch()} />
      </PageShell>
    );
  }

  const name = project?.name ?? 'Project';
  const meetings = project?._count?.recordings ?? 0;
  const savedItems = project?._count?.savedItems ?? 0;

  return (
    <PageShell
      user={{ name: user.name ?? '', email: user.email ?? '', onSettings: () => {} }}
      title={name}
    >
      <div className="mx-auto w-full max-w-[1280px] pb-24 md:pb-10">
        <Link
          href="/v2/projects"
          className="inline-flex items-center gap-1.5 rounded-[var(--r-sm)] text-sm text-[var(--ink-2)] hover:text-[var(--ink-1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-glow)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          All projects
        </Link>

        <header className="mt-4 max-w-2xl">
          {project?.description && (
            <p className="text-[15px] leading-6 text-[var(--ink-2)]">{project.description}</p>
          )}
          <p className="mt-2 text-xs tabular-nums text-[var(--ink-3)]">
            {plural(meetings, 'meeting', 'meetings')}
            <span aria-hidden="true"> · </span>
            {plural(savedItems, 'saved item', 'saved items')}
          </p>
        </header>

        {/* Sections are one row of tabs, not a side column: the page keeps the
            full width for content (redesign/04-design-system.md, three-column limit). */}
        <nav aria-label="Project sections" className="-mx-3 mt-8 overflow-x-auto border-b border-[var(--line)] px-3 sm:-mx-6 sm:px-6 md:mx-0 md:px-0">
          <ul className="flex gap-6">
            {SECTIONS.map((s) => {
              const active = section === s.value;
              return (
                <li key={s.value} className="shrink-0">
                  <button
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setSection(s.value)}
                    className={[
                      '-mb-px block whitespace-nowrap border-b-2 pb-3 text-[15px] leading-[22px] transition-colors',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-glow)] rounded-t-[var(--r-sm)]',
                      active
                        ? 'border-[var(--ink-1)] font-medium text-[var(--ink-1)]'
                        : 'border-transparent text-[var(--ink-3)] hover:text-[var(--ink-1)]',
                    ].join(' ')}
                  >
                    {s.label}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="mt-8">
            {section === 'brief' && (
              <ProjectBrief
                projectId={id}
                onOpenSection={(target) => {
                  if (target === 'knowledge') setView('wiki');
                  setSection(target);
                }}
              />
            )}
            {section === 'ask' && (
              // One scroll region on a phone: the thread fills the space under
              // the header and the composer stays at the bottom of it.
              <div className="flex h-[calc(100dvh-13rem)] min-h-[28rem] flex-col md:h-[70vh]">
                <ProjectChatPanel projectId={id} className="h-full min-h-0 flex-1" />
              </div>
            )}
            {section === 'meetings' && <ProjectMeetings projectId={id} />}
            {section === 'decisions' && <ProjectDecisions projectId={id} />}
            {section === 'documents' && <ProjectDocumentsPanel projectId={id} />}
            {section === 'knowledge' && (
              <TabsPrimitive.Root value={view} onValueChange={(v) => setView(v as KnowledgeView)}>
                <TabsPrimitive.List aria-label="Knowledge views" className="-mx-3 flex gap-6 overflow-x-auto border-b border-[var(--line)] px-3 sm:mx-0 sm:px-0">
                  {KNOWLEDGE_VIEWS.map((v) => (
                    <TabsPrimitive.Trigger
                      key={v.value}
                      value={v.value}
                      className="-mb-px shrink-0 whitespace-nowrap border-b-2 border-transparent pb-3 text-sm text-[var(--ink-3)] transition-colors hover:text-[var(--ink-1)] data-[state=active]:border-[var(--ink-1)] data-[state=active]:font-medium data-[state=active]:text-[var(--ink-1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-glow)] rounded-t-[var(--r-sm)]"
                    >
                      {v.label}
                    </TabsPrimitive.Trigger>
                  ))}
                </TabsPrimitive.List>
                <TabsContent value="wiki" className="pt-6"><WikiPanel projectId={id} /></TabsContent>
                <TabsContent value="graph" className="pt-6"><GraphPanel projectId={id} /></TabsContent>
                <TabsContent value="search" className="pt-6">
                  <UnifiedSearchPanel projectId={id} placeholder={`Search within ${name}…`} />
                </TabsContent>
              </TabsPrimitive.Root>
            )}
        </div>
      </div>
    </PageShell>
  );
}
