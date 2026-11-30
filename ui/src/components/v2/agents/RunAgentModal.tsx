'use client';

/**
 * RunAgentModal
 *
 * A 3-step wizard dialog for running an agent on a recording:
 *   Step 1 — Select agent (list + search, radio selection)
 *   Step 2 — Select recording (search → GET /api/recordings?pageSize=10&q=)
 *   Step 3 — Select output destinations (Slack / Linear / Notion / Email toggles)
 *
 * On Confirm: calls generateDocument(recordingId, agentId) server action.
 * Destinations are collected for UX but not yet routed to integrations
 * — they will be consumed by a future POST /api/agents/[id]/run when integrations land.
 *
 * Design reference: redesign/mockups/v2-run-agent.html
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { generateDocument } from '@/app/actions/agents';
import { describeReason } from '@/lib/agents/autorun/reasons';
import { Search, Check } from 'lucide-react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/v2/dialog';
import { Button } from '@/components/ui/v2/button';
import { Input } from '@/components/ui/v2/input';
import { Switch } from '@/components/ui/v2/switch';
import { Label } from '@/components/ui/v2/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/v2/radio-group';
import { ScrollArea } from '@/components/ui/v2/scroll-area';
import { Badge } from '@/components/ui/v2/badge';
import { Skeleton } from '@/components/ui/v2/skeleton';
import type { Agent, OutputDestination, RunStep } from './types';

// ── types ─────────────────────────────────────────────────────────────────────

interface RecordingOption {
  id: string;
  title: string;
  date: string;
}

// ── destination config ────────────────────────────────────────────────────────

const DESTINATION_CONFIG: {
  id: OutputDestination;
  label: string;
  icon: string;
  description: string;
}[] = [
  { id: 'slack', label: 'Slack', icon: '💬', description: 'Post to a channel' },
  { id: 'linear', label: 'Linear', icon: '🔷', description: 'Create issues' },
  { id: 'notion', label: 'Notion', icon: '📄', description: 'Append to a page' },
  { id: 'email', label: 'Email', icon: '📧', description: 'Send to attendees' },
];

// ── step indicator ────────────────────────────────────────────────────────────

function StepDots({ current }: { current: RunStep }) {
  return (
    <div className="flex items-center gap-2 justify-center mb-1" aria-label={`Step ${current} of 3`}>
      {([1, 2, 3] as RunStep[]).map((s) => (
        <span
          key={s}
          className={`
            inline-block h-1.5 rounded-full transition-all duration-200
            ${s === current
              ? 'w-6 bg-[var(--accent)]'
              : s < current
              ? 'w-1.5 bg-[var(--positive)]'
              : 'w-1.5 bg-[var(--surface-2)]'
            }
          `}
          aria-hidden="true"
        />
      ))}
    </div>
  );
}

// ── component ─────────────────────────────────────────────────────────────────

interface RunAgentModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** If provided, pre-selects this agent on Step 1 */
  preSelectedAgentId?: string | null;
  /** Agent list from the parent — avoids an extra fetch inside the modal */
  agents?: Agent[];
}

export function RunAgentModal({
  open,
  onOpenChange,
  preSelectedAgentId,
  agents: agentsProp,
}: RunAgentModalProps) {
  const router = useRouter();
  const [step, setStep] = useState<RunStep>(1);

  // Step 1
  const [agentSearch, setAgentSearch] = useState('');
  const [selectedAgentId, setSelectedAgentId] = useState<string>('');

  // Step 2
  const [recordingSearch, setRecordingSearch] = useState('');
  const [recordings, setRecordings] = useState<RecordingOption[]>([]);
  const [recordingsLoading, setRecordingsLoading] = useState(false);
  const [selectedRecordingId, setSelectedRecordingId] = useState<string>('');

  // Step 3
  const [destinations, setDestinations] = useState<Set<OutputDestination>>(
    new Set(['slack'])
  );

  // Pre-select agent if provided
  useEffect(() => {
    if (open && preSelectedAgentId) {
      setSelectedAgentId(preSelectedAgentId);
    }
  }, [open, preSelectedAgentId]);

  // Reset on close
  useEffect(() => {
    if (!open) {
      setStep(1);
      setAgentSearch('');
      if (!preSelectedAgentId) setSelectedAgentId('');
      setRecordingSearch('');
      setRecordings([]);
      setSelectedRecordingId('');
      setDestinations(new Set(['slack']));
    }
  }, [open, preSelectedAgentId]);

  // Fetch recordings when reaching step 2 or search changes
  const fetchRecordings = useCallback(async (q: string) => {
    setRecordingsLoading(true);
    try {
      const url = `/api/recordings?pageSize=10${q ? `&q=${encodeURIComponent(q)}` : ''}`;
      const res = await spreixFetch(url);
      if (!res.ok) throw new Error('Failed to fetch recordings');
      const data = await res.json();
      // API may return { recordings: [] } or []
      const list: RecordingOption[] = (data.recordings ?? data).map(
        (r: { id: string; title?: string; name?: string; createdAt?: string }) => ({
          id: r.id,
          title: r.title ?? r.name ?? 'Untitled',
          date: r.createdAt
            ? new Date(r.createdAt).toLocaleDateString()
            : '',
        })
      );
      setRecordings(list);
    } catch {
      // Graceful fallback — show empty with message
      setRecordings([]);
    } finally {
      setRecordingsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (step === 2) {
      fetchRecordings(recordingSearch);
    }
  }, [step, recordingSearch, fetchRecordings]);

  // ── derived ────────────────────────────────────────────────────────────────

  const agents: Agent[] = agentsProp ?? [];

  const filteredAgents: Agent[] = agents.filter((a) =>
    a.name.toLowerCase().includes(agentSearch.toLowerCase()) ||
    a.description.toLowerCase().includes(agentSearch.toLowerCase())
  );

  const selectedAgent = agents.find((a) => a.id === selectedAgentId);
  const selectedRecording = recordings.find((r) => r.id === selectedRecordingId);

  // ── actions ────────────────────────────────────────────────────────────────

  function handleNext() {
    if (step < 3) setStep((s) => (s + 1) as RunStep);
  }

  function handleBack() {
    if (step > 1) setStep((s) => (s - 1) as RunStep);
  }

  const [isRunning, setIsRunning] = useState(false);

  async function handleConfirm() {
    if (!selectedAgentId || !selectedRecordingId) return;
    setIsRunning(true);
    try {
      const res = await generateDocument(selectedRecordingId, selectedAgentId);
      if (res.success) {
        toast.success('Agent queued', {
          description: `${selectedAgent?.name ?? 'Agent'} is processing "${selectedRecording?.title ?? 'the recording'}"`,
        });
      } else if ('code' in res && res.code === 'QUOTA_EXCEEDED') {
        // Same plain-language sentence and billing link the activity view uses.
        const { message, action } = describeReason('plan_limit_reached');
        toast.error('Failed to run agent', {
          description: message,
          ...(action ? { action: { label: action.label, onClick: () => router.push(action.href) } } : {}),
        });
      } else {
        toast.error('Failed to run agent', { description: res.error ?? 'Try again later.' });
      }
    } catch {
      toast.error('Unexpected error while running agent');
    } finally {
      setIsRunning(false);
      onOpenChange(false);
    }
  }

  function toggleDestination(dest: OutputDestination) {
    setDestinations((prev) => {
      const next = new Set(prev);
      if (next.has(dest)) {
        next.delete(dest);
      } else {
        next.add(dest);
      }
      return next;
    });
  }

  const canAdvance =
    step === 1
      ? Boolean(selectedAgentId)
      : step === 2
      ? Boolean(selectedRecordingId)
      : destinations.size > 0;

  // ── render ─────────────────────────────────────────────────────────────────

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <StepDots current={step} />
          <DialogTitle className="text-[var(--ink-1)]">
            {step === 1 && 'Select an agent'}
            {step === 2 && 'Choose a recording'}
            {step === 3 && 'Output destinations'}
          </DialogTitle>
          <DialogDescription className="text-[12px] text-[var(--ink-3)]">
            Step {step} of 3
          </DialogDescription>
        </DialogHeader>

        {/* ── Step 1: select agent ─────────────────────────────────────────── */}
        {step === 1 && (
          <div className="flex flex-col gap-3">
            <div className="relative">
              <Search
                className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--ink-3)]"
                aria-hidden="true"
              />
              <Input
                value={agentSearch}
                onChange={(e) => setAgentSearch(e.target.value)}
                placeholder="Search agents…"
                className="pl-8 h-9 text-[13px]"
                aria-label="Search agents"
              />
            </div>

            <ScrollArea className="h-60">
              <RadioGroup
                value={selectedAgentId}
                onValueChange={setSelectedAgentId}
                className="flex flex-col gap-1 pr-2"
              >
                {filteredAgents.length === 0 ? (
                  <p className="py-8 text-center text-[13px] text-[var(--ink-3)]">
                    No agents found
                  </p>
                ) : (
                  filteredAgents.map((agent) => (
                    <Label
                      key={agent.id}
                      htmlFor={`agent-${agent.id}`}
                      className="
                        flex items-center gap-3 rounded-[var(--r-md)] border
                        border-[var(--line)] p-3 cursor-pointer
                        transition-colors hover:bg-[var(--surface-2)]
                        has-[[data-state=checked]]:border-[var(--accent)]
                        has-[[data-state=checked]]:bg-[var(--accent-soft)]
                      "
                    >
                      <RadioGroupItem
                        value={agent.id}
                        id={`agent-${agent.id}`}
                        className="sr-only"
                      />
                      <span
                        className="inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-[8px] bg-[var(--surface-2)] text-base"
                        aria-hidden="true"
                      >
                        {agent.icon}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-[13px] text-[var(--ink-1)]">
                          {agent.name}
                        </p>
                        <p className="text-[11px] text-[var(--ink-3)] truncate">
                          {agent.description}
                        </p>
                      </div>
                      {selectedAgentId === agent.id && (
                        <Check
                          className="h-4 w-4 text-[var(--accent)] flex-shrink-0"
                          aria-hidden="true"
                        />
                      )}
                    </Label>
                  ))
                )}
              </RadioGroup>
            </ScrollArea>
          </div>
        )}

        {/* ── Step 2: select recording ──────────────────────────────────────── */}
        {step === 2 && (
          <div className="flex flex-col gap-3">
            <div className="relative">
              <Search
                className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--ink-3)]"
                aria-hidden="true"
              />
              <Input
                value={recordingSearch}
                onChange={(e) => setRecordingSearch(e.target.value)}
                placeholder="Search recordings…"
                className="pl-8 h-9 text-[13px]"
                aria-label="Search recordings"
              />
            </div>

            <ScrollArea className="h-60">
              <RadioGroup
                value={selectedRecordingId}
                onValueChange={setSelectedRecordingId}
                className="flex flex-col gap-1 pr-2"
              >
                {recordingsLoading ? (
                  Array.from({ length: 4 }).map((_, i) => (
                    <div
                      key={i}
                      className="flex items-center gap-3 rounded-[var(--r-md)] border border-[var(--line)] p-3"
                    >
                      <Skeleton className="h-8 w-8 rounded-[8px]" />
                      <div className="flex-1 space-y-1.5">
                        <Skeleton className="h-3 w-40" />
                        <Skeleton className="h-2.5 w-24" />
                      </div>
                    </div>
                  ))
                ) : recordings.length === 0 ? (
                  <p className="py-8 text-center text-[13px] text-[var(--ink-3)]">
                    No recordings found
                  </p>
                ) : (
                  recordings.map((rec) => (
                    <Label
                      key={rec.id}
                      htmlFor={`rec-${rec.id}`}
                      className="
                        flex items-center gap-3 rounded-[var(--r-md)] border
                        border-[var(--line)] p-3 cursor-pointer
                        transition-colors hover:bg-[var(--surface-2)]
                        has-[[data-state=checked]]:border-[var(--accent)]
                        has-[[data-state=checked]]:bg-[var(--accent-soft)]
                      "
                    >
                      <RadioGroupItem
                        value={rec.id}
                        id={`rec-${rec.id}`}
                        className="sr-only"
                      />
                      <span
                        className="inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-[8px] bg-[var(--surface-2)] text-base"
                        aria-hidden="true"
                      >
                        🎬
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-[13px] text-[var(--ink-1)] truncate">
                          {rec.title}
                        </p>
                        {rec.date && (
                          <p className="text-[11px] text-[var(--ink-3)]">{rec.date}</p>
                        )}
                      </div>
                      {selectedRecordingId === rec.id && (
                        <Check
                          className="h-4 w-4 text-[var(--accent)] flex-shrink-0"
                          aria-hidden="true"
                        />
                      )}
                    </Label>
                  ))
                )}
              </RadioGroup>
            </ScrollArea>
          </div>
        )}

        {/* ── Step 3: output destinations ───────────────────────────────────── */}
        {step === 3 && (
          <div className="flex flex-col gap-3">
            <p className="text-[13px] text-[var(--ink-2)]">
              Agent output will be drafted to these destinations. You approve each
              item in the Outbox before it sends.
            </p>

            <div className="flex flex-col gap-2">
              {DESTINATION_CONFIG.map(({ id, label, icon, description }) => (
                <div
                  key={id}
                  className="
                    flex items-center justify-between gap-3 rounded-[var(--r-md)]
                    border border-[var(--line)] p-3
                    transition-colors hover:bg-[var(--surface-2)]
                  "
                >
                  <div className="flex items-center gap-3">
                    <span
                      className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] bg-[var(--surface-2)] text-base"
                      aria-hidden="true"
                    >
                      {icon}
                    </span>
                    <div>
                      <p className="font-medium text-[13px] text-[var(--ink-1)]">
                        {label}
                      </p>
                      <p className="text-[11px] text-[var(--ink-3)]">{description}</p>
                    </div>
                  </div>
                  <Switch
                    id={`dest-${id}`}
                    checked={destinations.has(id)}
                    onCheckedChange={() => toggleDestination(id)}
                    aria-label={`Send to ${label}`}
                  />
                </div>
              ))}
            </div>

            {/* Summary */}
            <div className="flex flex-wrap gap-1.5 mt-1">
              {destinations.size === 0 ? (
                <p className="text-[12px] text-[var(--ink-3)]">
                  Select at least one destination
                </p>
              ) : (
                Array.from(destinations).map((d) => (
                  <Badge key={d} variant="accent">
                    {DESTINATION_CONFIG.find((c) => c.id === d)?.label ?? d}
                  </Badge>
                ))
              )}
            </div>
          </div>
        )}

        {/* ── Footer ─────────────────────────────────────────────────────────── */}
        <DialogFooter className="flex flex-row items-center justify-between gap-2 pt-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={step === 1 ? () => onOpenChange(false) : handleBack}
          >
            {step === 1 ? 'Cancel' : '← Back'}
          </Button>

          <Button
            variant="accent"
            size="sm"
            onClick={step === 3 ? handleConfirm : handleNext}
            disabled={!canAdvance || isRunning}
          >
            {step === 3 ? (isRunning ? 'Running…' : 'Confirm & run') : 'Next →'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
