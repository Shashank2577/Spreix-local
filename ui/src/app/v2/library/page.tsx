'use client';

/**
 * V2 Library page — /v2/library
 *
 * Wired to: GET /api/recordings (existing endpoint, same hook as current
 * /dashboard/recordings page). Client-side search + platform filter.
 * Server-side: status filter via existing ?status= param.
 *
 * See slice1-library-report.md for full delta notes.
 */

import { isLocal } from '@/lib/local';
import { useState, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { Video, Upload } from 'lucide-react';

import { PageShell } from '@/components/v2/page-shell';
import { EmptyState } from '@/components/v2/empty-state';

import { Button } from '@/components/ui/v2/button';
import { Badge } from '@/components/ui/v2/badge';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/v2/breadcrumb';
import { TooltipProvider } from '@/components/ui/v2/tooltip';

import {
  LibraryToolbar,
  LibraryGrid,
  ShareDialog,
  UploadDialog,
  FilterPanel,
  MobileFilterSheet,
  GlobalSearchDropdown,
  LibraryGridSkeleton,
  DEFAULT_FILTERS,
  type ViewMode,
  type SortOption,
  type FilterState,
  type RecordingListItem,
} from '@/components/v2/library';

import { useRecordings } from '@/hooks/use-recordings';
import { useV2UserContext } from '@/components/v2/UserContext';
import type { Recording } from '@/types';
import { HIDDEN_STATUSES } from '@/types';

/** Map Recording → RecordingListItem (adds optional badge counts). */
function toListItem(r: Recording): RecordingListItem {
  return {
    id: r.id,
    title: r.title,
    platform: r.platform,
    startedAt: r.startedAt,
    endedAt: r.endedAt,
    durationSeconds: r.durationSeconds,
    status: r.status,
    participantCount: r.participantCount,
    participants: r.participants ?? [],
    projectId: r.projectId,
    project: r.project,
    // TODO: wire decisionCount / actionCount / riskCount once
    //       GET /api/recordings returns aggregated insight counts
    //       (see 04-backend-gaps.md §Library — "optimize to include counts")
    decisionCount: undefined,
    actionCount: undefined,
    riskCount: undefined,
  };
}

/** Sort recordings client-side. */
function sortRecordings(items: RecordingListItem[], sort: SortOption): RecordingListItem[] {
  const copy = [...items];
  switch (sort) {
    case 'date_asc':
      return copy.sort((a, b) => (a.startedAt ?? '').localeCompare(b.startedAt ?? ''));
    case 'title_asc':
      return copy.sort((a, b) =>
        (a.title ?? '').localeCompare(b.title ?? ''),
      );
    case 'duration_desc':
      return copy.sort(
        (a, b) => (b.durationSeconds ?? 0) - (a.durationSeconds ?? 0),
      );
    case 'date_desc':
    default:
      return copy.sort((a, b) => (b.startedAt ?? '').localeCompare(a.startedAt ?? ''));
  }
}

/** Filter recordings by platform and date client-side. */
function applyFilters(items: RecordingListItem[], filters: FilterState): RecordingListItem[] {
  return items.filter((r) => {
    // Platform filter
    if (filters.platforms.length > 0) {
      const label = platformLabel(r.platform ?? '');
      if (!filters.platforms.includes(label as 'Google Meet' | 'Zoom' | 'Teams')) {
        return false;
      }
    }

    // Date filter (client-side for 'this_week'; others are TODO)
    if (filters.dateFilter === 'this_week') {
      if (!r.startedAt) return false;
      const d = new Date(r.startedAt);
      const now = new Date();
      const startOfWeek = new Date(now);
      startOfWeek.setDate(now.getDate() - now.getDay());
      startOfWeek.setHours(0, 0, 0, 0);
      if (d < startOfWeek) return false;
    }

    return true;
  });
}

function platformLabel(p: string): string {
  const map: Record<string, string> = {
    zoom: 'Zoom',
    teams: 'Teams',
    'microsoft-teams': 'Teams',
    'google-meet': 'Google Meet',
    gmeet: 'Google Meet',
  };
  return map[p.toLowerCase()] ?? p;
}

// ── Component ────────────────────────────────────────────────────────────────

export default function V2LibraryPage() {
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [sort, setSort] = useState<SortOption>('date_desc');
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [shareTarget, setShareTarget] = useState<{
    id: string;
    title: string | null;
  } | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);

  const v2User = useV2UserContext();
  const user = {
    name: v2User.name,
    email: v2User.email,
    avatarUrl: v2User.imageUrl || undefined,
    onSettings: () => {},
  };

  const { data, isLoading, error } = useRecordings({ page, pageSize: 48 });

  const allRecordings: RecordingListItem[] = useMemo(
    () =>
      (data?.data ?? [])
        .filter((r) => !HIDDEN_STATUSES.includes(r.status))
        .map(toListItem),
    [data],
  );

  const filtered = useMemo(() => {
    const afterSearch = search
      ? allRecordings.filter((r) =>
          (r.title ?? '').toLowerCase().includes(search.toLowerCase()),
        )
      : allRecordings;
    const afterFilters = applyFilters(afterSearch, filters);
    return sortRecordings(afterFilters, sort);
  }, [allRecordings, search, filters, sort]);

  const totalCount = data?.total ?? 0;
  const hasMore = data?.hasMore ?? false;

  const handleFiltersChange = useCallback((next: Partial<FilterState>) => {
    setFilters((prev) => ({ ...prev, ...next }));
    setPage(1);
  }, []);

  const handleFiltersReset = useCallback(() => {
    setFilters(DEFAULT_FILTERS);
    setPage(1);
  }, []);

  // Active filter chips
  const filterChips = (
    <>
      {filters.platforms.map((p) => (
        <button
          key={p}
          onClick={() =>
            handleFiltersChange({
              platforms: filters.platforms.filter((x) => x !== p),
            })
          }
          className="inline-flex items-center gap-1 rounded-[var(--r-pill)] border border-[var(--line)] bg-[var(--surface-2)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--ink-2)] hover:bg-[var(--surface-2)] transition-colors"
          aria-label={`Remove ${p} filter`}
        >
          {p} ×
        </button>
      ))}
      {filters.dateFilter !== 'all' && (
        <button
          onClick={() => handleFiltersChange({ dateFilter: 'all' })}
          className="inline-flex items-center gap-1 rounded-[var(--r-pill)] border border-[var(--line)] bg-[var(--accent-soft)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--accent)] hover:opacity-80 transition-opacity"
          aria-label="Remove date filter"
        >
          {filters.dateFilter === 'this_week' ? 'This week' : filters.dateFilter} ×
        </button>
      )}
    </>
  );

  return (
    <TooltipProvider>
      <PageShell
        user={user}
        eyebrow="Library"
        title="All recordings"
        topbarActions={isLocal() ? (
          <Button variant="accent" size="sm" asChild>
            <Link href="/record"><Video className="h-3 w-3 mr-1.5" />Record now</Link>
          </Button>
        ) : (
          <Button variant="accent" size="sm" onClick={() => setUploadOpen(true)}>
            <Upload className="h-3 w-3 mr-1.5" />
            Upload
          </Button>
        )}
        breadcrumb={
          <Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem>
                <BreadcrumbLink asChild>
                  <Link href="/v2">Home</Link>
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbPage>Library</BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
        }
      >
        <div className="flex flex-col gap-5 pb-12">
          {/* Count badge */}
          {!isLoading && totalCount > 0 && (
            <div className="flex items-center gap-2">
              <Badge variant="default" className="text-[12px]">
                {totalCount} recording{totalCount !== 1 ? 's' : ''}
              </Badge>
            </div>
          )}

          {/* Toolbar */}
          <LibraryToolbar
            search={search}
            onSearchChange={setSearch}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            sort={sort}
            onSortChange={setSort}
            onOpenFilters={() => setMobileFiltersOpen(true)}
            filterChips={filterChips}
            totalCount={totalCount}
            searchDropdown={
              // Org-wide hits (any project, any page) — complements the
              // client-side title filter above, which only covers the
              // recordings already loaded on this page.
              <GlobalSearchDropdown query={search} onNavigate={() => setSearch('')} />
            }
          />

          {/* Main layout: sidebar + grid */}
          <div className="flex gap-5 items-start">
            {/* Desktop filter sidebar */}
            <FilterPanel
              filters={filters}
              onChange={handleFiltersChange}
              onReset={handleFiltersReset}
              className="hidden md:flex w-52 shrink-0 sticky top-4"
            />

            {/* Content area */}
            <div className="flex-1 min-w-0 flex flex-col gap-4">
              {isLoading ? (
                <LibraryGridSkeleton viewMode={viewMode} />
              ) : error ? (
                <EmptyState
                  icon={Video}
                  title="Failed to load recordings"
                  description="Something went wrong fetching your library. Please try again."
                  action={
                    <Button onClick={() => window.location.reload()}>Retry</Button>
                  }
                />
              ) : filtered.length === 0 ? (
                <EmptyState
                  icon={Video}
                  title={search || filters.platforms.length > 0 || filters.dateFilter !== 'all'
                    ? 'No recordings match your filters'
                    : 'No recordings yet'}
                  description={
                    search || filters.platforms.length > 0 || filters.dateFilter !== 'all'
                      ? 'Try adjusting your search or filters.'
                      : 'Record your first meeting — Spreix will join automatically.'
                  }
                  action={
                    search || filters.platforms.length > 0 || filters.dateFilter !== 'all' ? (
                      <Button variant="ghost" onClick={handleFiltersReset}>
                        Clear filters
                      </Button>
                    ) : (
                      <Button variant="accent" onClick={() => setUploadOpen(true)}>
                        Upload a recording
                      </Button>
                    )
                  }
                />
              ) : (
                <LibraryGrid
                  recordings={filtered}
                  viewMode={viewMode}
                  onShare={(id, title) => setShareTarget({ id, title })}
                />
              )}

              {/* Pagination */}
              {!isLoading && totalCount > 0 && (page > 1 || hasMore) && (
                <div className="flex items-center justify-between border-t border-[var(--line)] pt-4">
                  <p className="text-[13px] text-[var(--ink-3)]">
                    Page {page} of {Math.ceil(totalCount / 48)}
                  </p>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={page === 1}
                    >
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPage((p) => p + 1)}
                      disabled={!hasMore}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Mobile filter sheet */}
        <MobileFilterSheet
          open={mobileFiltersOpen}
          onOpenChange={setMobileFiltersOpen}
          filters={filters}
          onChange={handleFiltersChange}
          onReset={handleFiltersReset}
        />

        {/* Share dialog — create/copy/revoke public links */}
        {shareTarget && (
          <ShareDialog
            isOpen
            onClose={() => setShareTarget(null)}
            recordingId={shareTarget.id}
            recordingTitle={shareTarget.title}
          />
        )}

        {/* Upload dialog — audio/video files through the standard pipeline */}
        <UploadDialog isOpen={uploadOpen} onClose={() => setUploadOpen(false)} />
      </PageShell>
    </TooltipProvider>
  );
}
