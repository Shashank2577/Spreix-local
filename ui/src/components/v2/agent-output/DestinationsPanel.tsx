'use client';

import { CheckCircle2, Clock, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/v2/button';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/v2/sheet';

/* ── types ──────────────────────────────────────────────────────────────── */

export type DestinationStatus = 'queued' | 'sent' | 'failed';

export interface DestinationItem {
  id: string;
  destination: string; // 'slack' | 'linear' | 'notion' | 'email'
  channel?: string;    // e.g. "#eng-general" or "Sprint 24" board
  status: DestinationStatus;
  sentAt?: string;
}

interface DestinationsPanelProps {
  destinations: DestinationItem[];
}

/* ── status icon ─────────────────────────────────────────────────────────── */

function StatusIcon({ status }: { status: DestinationStatus }) {
  if (status === 'sent') {
    return <CheckCircle2 className="h-4 w-4 shrink-0 text-green-500" />;
  }
  if (status === 'failed') {
    return <XCircle className="h-4 w-4 shrink-0 text-red-500" />;
  }
  return <Clock className="h-4 w-4 shrink-0 text-yellow-500" />;
}

function statusLabel(status: DestinationStatus): string {
  if (status === 'sent')   return 'Sent';
  if (status === 'failed') return 'Failed';
  return 'Queued';
}

/* ── inner list ─────────────────────────────────────────────────────────── */

function DestinationList({ destinations }: { destinations: DestinationItem[] }) {
  if (destinations.length === 0) {
    return (
      <p className="text-[13px] text-[var(--ink-3)] italic">
        No destinations queued for this run.
      </p>
    );
  }

  return (
    <ul className="flex flex-col gap-3">
      {destinations.map((d) => (
        <li key={d.id} className="flex items-start gap-2.5">
          <StatusIcon status={d.status} />
          <div className="min-w-0">
            <p className="text-[13px] font-medium text-[var(--ink-1)] capitalize">
              {d.destination}
            </p>
            {d.channel && (
              <p className="text-[12px] text-[var(--ink-3)] truncate">{d.channel}</p>
            )}
            <p className="text-[11px] text-[var(--ink-3)]">{statusLabel(d.status)}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

/* ── panel ──────────────────────────────────────────────────────────────── */

export function DestinationsPanel({ destinations }: DestinationsPanelProps) {
  return (
    <>
      {/* Desktop: sticky right sidebar */}
      <aside className="hidden lg:block w-56 shrink-0">
        <div className="sticky top-6 rounded-lg border border-[var(--line)] bg-[var(--surface-1)] p-4">
          <h2 className="mb-4 text-[12px] font-semibold uppercase tracking-wider text-[var(--ink-3)]">
            Sending to
          </h2>
          <DestinationList destinations={destinations} />
        </div>
      </aside>

      {/* Mobile: Sheet trigger */}
      <div className="lg:hidden fixed bottom-20 right-4 z-10">
        <Sheet>
          <SheetTrigger asChild>
            <Button variant="secondary" size="sm" className="shadow-md">
              Destinations ({destinations.length})
            </Button>
          </SheetTrigger>
          <SheetContent side="bottom" className="rounded-t-xl pb-8">
            <SheetHeader className="mb-4">
              <SheetTitle className="text-left text-[14px]">Sending to</SheetTitle>
            </SheetHeader>
            <DestinationList destinations={destinations} />
          </SheetContent>
        </Sheet>
      </div>
    </>
  );
}
