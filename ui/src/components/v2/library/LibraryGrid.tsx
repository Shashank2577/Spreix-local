'use client';

import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/v2/table';
import { Card } from '@/components/ui/v2/card';
import { RecordingCard } from './RecordingCard';
import { RecordingRow } from './RecordingRow';
import type { RecordingListItem } from './types';
import type { ViewMode } from './LibraryToolbar';

interface LibraryGridProps {
  recordings: RecordingListItem[];
  viewMode: ViewMode;
  onDelete?: (id: string, title: string) => void;
  onAssignProject?: (id: string, title: string | null) => void;
  onShare?: (id: string, title: string | null) => void;
}

export function LibraryGrid({ recordings, viewMode, onDelete, onAssignProject, onShare }: LibraryGridProps) {
  if (viewMode === 'list') {
    return (
      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[40%]">Recording</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Duration</TableHead>
              <TableHead>Platform</TableHead>
              <TableHead>Insights</TableHead>
              <TableHead>Attendees</TableHead>
              <TableHead className="text-right w-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {recordings.map((r) => (
              <RecordingRow
                key={r.id}
                recording={r}
                onDelete={onDelete}
                onAssignProject={onAssignProject}
                onShare={onShare}
              />
            ))}
          </TableBody>
        </Table>
      </Card>
    );
  }

  // Grid view
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {recordings.map((r) => (
        <RecordingCard
          key={r.id}
          recording={r}
          onDelete={onDelete}
          onAssignProject={onAssignProject}
          onShare={onShare}
        />
      ))}
    </div>
  );
}
