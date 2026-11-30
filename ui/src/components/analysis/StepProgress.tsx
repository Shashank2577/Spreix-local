import { apiFetch as spreixFetch } from '@/lib/http';
import React, { useEffect, useState, useRef } from 'react';

interface Step {
  stepNumber: number;
  stepId: string;
  name: string;
  description?: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  startedAt?: string | null;
  completedAt?: string | null;
  durationMs?: number | null;
  error?: string | null;
  resultCount?: number | null;
}

interface ProgressResponse {
  analysisId: string;
  status: string;
  currentStep?: number | null;
  totalSteps: number;
  completedSteps: number;
  failedSteps: number;
  progressPercent: number;
  steps: Step[];
  isComplete: boolean;
  isFailed: boolean;
  isProcessing: boolean;
  currentStepName?: string | null;
}

// "Stuck" must mean "no progress", not "been running a long time". This used to
// be a 20-minute wall-clock cap on the poll loop, which declared a perfectly
// healthy 2-hour meeting's analysis wedged — and that was pure artefact of the
// steps never advancing (the only writer marked all seven complete at the very
// end), so the component saw a flat 0% for the whole run. Now that insightstream
// reports each step as it happens, a long analysis legitimately takes longer
// than 20 minutes while still making visible progress.
//
// So the trigger is a stalled SIGNATURE — the set of step statuses — not elapsed
// time. A run that keeps changing steps is never flagged, however long it runs.
const STUCK_TIMEOUT_MS = 8 * 60 * 1000; // 8 minutes with zero step change

/** Identifies the step state; a change here is real progress. */
function progressSignature(p: ProgressResponse | null): string {
  if (!p) return '';
  return p.steps.map((s) => `${s.stepNumber}:${s.status}`).join('|');
}

export default function StepProgress({ analysisId }: { analysisId: string }) {
  const [progress, setProgress] = useState<ProgressResponse | null>(null);
  const [isDeleted, setIsDeleted] = useState(false);
  const [isStuck, setIsStuck] = useState(false);
  const lastChangeRef = useRef<number>(Date.now());
  const lastSignatureRef = useRef<string>('');

  useEffect(() => {
    let stopped = false;
    let timeoutId: NodeJS.Timeout | null = null;
    let notFoundCount = 0;
    lastChangeRef.current = Date.now();
    lastSignatureRef.current = '';

    // Adaptive polling interval based on progress percentage
    function getPollingInterval(progressPercent: number): number {
      if (progressPercent > 90) return 3000;   // Near completion: poll every 3s
      if (progressPercent >= 10) return 10000;  // Mid progress: poll every 10s
      return 5000;                               // Early progress (<10%): poll every 5s
    }

    const scheduleNextPoll = (intervalMs: number) => {
      if (!stopped) {
        timeoutId = setTimeout(fetchProgress, intervalMs);
      }
    };

    async function fetchProgress() {
      try {
        const res = await spreixFetch(`/api/analyses/${analysisId}/progress`);

        // Handle 404 - analysis was deleted (likely during retry)
        if (res.status === 404) {
          notFoundCount++;
          // After 2 consecutive 404s, mark as deleted and stop polling
          // This gives time for the page to reload with new analysis
          if (notFoundCount >= 2) {
            console.log(`Analysis ${analysisId} not found (deleted during retry), stopping polling`);
            setIsDeleted(true);
            return; // Stop polling
          }
          scheduleNextPoll(5000);
          return;
        }

        if (!res.ok) throw new Error('Failed to fetch progress');

        // Reset not found counter on success
        notFoundCount = 0;

        const data = await res.json() as ProgressResponse;
        if (!stopped) {
          setProgress(data);

          // Reset the stall clock whenever the step state actually moves.
          const signature = progressSignature(data);
          if (signature !== lastSignatureRef.current) {
            lastSignatureRef.current = signature;
            lastChangeRef.current = Date.now();
            setIsStuck(false);
          }

          // Stop polling if analysis is complete or failed
          if (data.isComplete || data.isFailed) {
            console.log(`Analysis ${analysisId} reached final state: ${data.status}, stopping polling`);
            return; // Stop polling
          }

          // Only give up once the step state has been frozen long enough to be
          // genuinely wedged — and keep polling afterwards regardless, so a
          // late-arriving step update still recovers the UI.
          if (Date.now() - lastChangeRef.current > STUCK_TIMEOUT_MS) {
            setIsStuck(true);
          }

          // Schedule next poll with adaptive interval
          scheduleNextPoll(getPollingInterval(data.progressPercent));
        }
      } catch (err) {
        console.error('Error fetching progress', err);
        // On error, retry after 5s
        scheduleNextPoll(5000);
      }
    }

    fetchProgress();

    return () => {
      stopped = true;
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    };
  }, [analysisId]);

  // Show nothing if analysis was deleted (page will reload with new analysis)
  if (isDeleted) {
    return (
      <div className="text-sm text-gray-500 italic">
        Analysis restarting...
      </div>
    );
  }

  // Show the stall notice once the step state has frozen (see STUCK_TIMEOUT_MS)
  if (isStuck) {
    return (
      <div className="space-y-3">
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg">
          <div className="flex items-center gap-2 mb-2">
            <svg className="w-5 h-5 text-amber-600" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
            </svg>
            <span className="font-medium text-amber-800">Analysis appears stuck</span>
          </div>
          <p className="text-sm text-amber-700 mb-3">
            No step has advanced in the last {STUCK_TIMEOUT_MS / 60000} minutes. The analysis may have
            hit an issue — it may still finish on its own.
          </p>
          <button
            onClick={() => window.location.reload()}
            className="px-3 py-1.5 text-sm bg-amber-600 text-white rounded hover:bg-amber-700 transition-colors"
          >
            Refresh & Check Status
          </button>
        </div>
        {progress && (
          <div className="text-xs text-gray-500">
            Last known progress: {progress.progressPercent}% — {progress.currentStepName || 'Unknown step'}
          </div>
        )}
      </div>
    );
  }

  if (!progress) return <div>Loading progress...</div>;

  return (
    <div className="space-y-2">
      <div className="text-sm text-gray-600">Progress: {progress.progressPercent}%</div>
      <div className="grid grid-cols-1 gap-2">
        {progress.steps.map((step) => (
          <div key={step.stepId} className="p-2 border rounded flex items-center justify-between">
            <div>
              <div className="font-medium">{step.stepNumber}. {step.name}</div>
              <div className="text-xs text-gray-500">{step.description}</div>
            </div>
            <div className="text-sm">
              {step.status === 'completed' && <span className="text-green-600">Completed</span>}
              {step.status === 'processing' && <span className="text-blue-600">Processing</span>}
              {step.status === 'pending' && <span className="text-gray-600">Pending</span>}
              {step.status === 'failed' && <span className="text-red-600">Failed</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
