'use client';

import { SourceQuote } from '@/components/source-quote/SourceQuote';
import type { SourceQuoteView } from '@/lib/source-quote';

// ── types ────────────────────────────────────────────────────────────────────

export interface ActionItem {
  id: string;
  title: string;
  description?: string | null;
  ownerName?: string | null;
  priority: 'high' | 'medium' | 'low' | null;
  dueDate?: string | null;
  timestamp?: number | null;
  /** Where the task came from: quote, speaker and moment (spec 002). `null`/absent renders nothing. */
  sourceQuote?: SourceQuoteView | null;
  /** status from UserSavedItem or AnalysisTask */
  status?: string | null;
}

interface ActionItemsPanelProps {
  tasks: ActionItem[];
  onTaskClick?: (task: ActionItem) => void;
  /** Jump to a moment in the recording (seconds) and the transcript line it belongs to. */
  onJump?: (_momentSeconds: number, _segmentId: string | null) => void;
}

// ── helpers ──────────────────────────────────────────────────────────────────

function formatDue(dateStr: string | null | undefined): string | null {
  if (!dateStr) return null;
  try {
    return new Date(dateStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  } catch {
    return dateStr;
  }
}

function PriorityBadge({ priority }: { priority: ActionItem['priority'] }) {
  if (!priority || priority === 'low') return null;
  const styles =
    priority === 'high'
      ? { background: 'var(--danger-soft)', color: 'var(--danger)' }
      : { background: 'var(--warn-soft)', color: 'var(--warn)' };
  return (
    <span
      className="inline-flex items-center rounded-[var(--r-pill)] px-2 py-0.5 text-[10.5px] font-medium"
      style={styles}
    >
      {priority.charAt(0).toUpperCase() + priority.slice(1)}
    </span>
  );
}

// ── skeleton ────────────────────────────────────────────────────────────────

export function ActionItemsPanelSkeleton() {
  return (
    <div className="space-y-2">
      {[...Array(4)].map((_, i) => (
        <div
          key={i}
          className="h-14 rounded-[var(--r-lg)] animate-pulse"
          style={{ background: 'var(--surface-2)' }}
        />
      ))}
    </div>
  );
}

// ── component ────────────────────────────────────────────────────────────────

/**
 * ActionItemsPanel — renders the list of AI-extracted action items / tasks.
 *
 * Clicking the title region opens the TaskDetailModal via onTaskClick (existing v4
 * pattern). The source quote sits beside that region, not inside it, so its time
 * button is a real button and never a control nested in a control.
 */
export function ActionItemsPanel({ tasks, onTaskClick, onJump }: ActionItemsPanelProps) {
  if (!tasks || tasks.length === 0) {
    return (
      <div
        className="flex items-center justify-center py-12 text-sm rounded-[var(--r-lg)]"
        style={{
          background: 'var(--surface-1)',
          border: '1px solid var(--line)',
          color: 'var(--ink-3)',
          fontFamily: 'var(--font-v2-sans)',
        }}
      >
        No action items found.
      </div>
    );
  }

  return (
    <div className="space-y-2" style={{ fontFamily: 'var(--font-v2-sans)' }}>
      {tasks.map((task) => (
        <div
          key={task.id}
          className="flex gap-3 p-4 rounded-[var(--r-lg)]"
          style={{
            background: 'var(--surface-1)',
            border: '1px solid var(--line)',
          }}
        >
          {/* Rail */}
          <div
            className="w-[3px] self-stretch rounded-sm shrink-0"
            style={{ background: 'var(--accent)' }}
          />
          {/* Arrow glyph */}
          <span
            className="text-[15px] shrink-0 leading-none mt-0.5"
            style={{ color: 'var(--accent)' }}
          >
            →
          </span>
          {/* Content */}
          <div className="flex-1 min-w-0">
            <div
              className="cursor-pointer transition-colors hover:opacity-90"
              onClick={() => onTaskClick?.(task)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') onTaskClick?.(task);
              }}
            >
              <p
                className="text-[13.5px] leading-[1.4] font-medium"
                style={{ color: 'var(--ink-1)' }}
              >
                {task.title}
              </p>
              <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                {task.ownerName && (
                  <span className="text-[12px]" style={{ color: 'var(--ink-2)' }}>
                    {task.ownerName}
                  </span>
                )}
                {task.dueDate && (
                  <span
                    className="inline-flex items-center rounded-[var(--r-pill)] px-2 py-0.5 text-[10.5px] font-medium"
                    style={{ background: 'var(--warn-soft)', color: 'var(--warn)' }}
                  >
                    Due {formatDue(task.dueDate)}
                  </span>
                )}
                <PriorityBadge priority={task.priority} />
                {task.status && task.status !== 'pending' && (
                  <span
                    className="inline-flex items-center rounded-[var(--r-pill)] px-2 py-0.5 text-[10.5px] font-medium"
                    style={{ background: 'var(--surface-2)', color: 'var(--ink-3)' }}
                  >
                    {task.status}
                  </span>
                )}
              </div>
            </div>
            <SourceQuote view={task.sourceQuote ?? null} onJump={onJump} tone="v2" />
          </div>
        </div>
      ))}
    </div>
  );
}
