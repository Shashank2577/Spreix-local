/** REST replacement for app/actions/analysis.ts (server action). */
import { callRest, failureMessage, quotaFields } from '@/actions/rest';

export type RetryAnalysisResult =
  | { success: true; analysisId: string }
  | { success: false; error: string; code?: 'QUOTA_EXCEEDED'; upgradeUrl?: string };

/** EXISTS: POST /api/recordings/:id/rerun-analysis */
export async function retryAnalysis(recordingId: string): Promise<RetryAnalysisResult> {
  const r = await callRest<{ analysisId?: string }>(
    `/api/recordings/${encodeURIComponent(recordingId)}/rerun-analysis`,
    { method: 'POST' },
  );
  const quota = quotaFields(r);
  if (quota) return { success: false, ...quota };
  if (!r.ok) return { success: false, error: failureMessage(r, 'Failed to restart analysis') };
  if (!r.body?.analysisId) return { success: false, error: 'Server restarted the analysis but returned no analysisId' };
  return { success: true, analysisId: r.body.analysisId };
}
