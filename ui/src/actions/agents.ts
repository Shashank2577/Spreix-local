/**
 * REST replacement for app/actions/agents.ts (server action), limited to the five
 * functions the shipped v2 pages call. Return shapes match the server action's.
 */
import type { Agent, GeneratedDocument } from '@/types/prisma-enums';
import { callRest, failureMessage, jsonPost, missingEndpoint, quotaFields } from '@/actions/rest';

export type AgentData = {
  name: string;
  description?: string;
  type: string;
  prompt: string;
  icon?: string;
  configuration?: Record<string, unknown>;
};

type Failure = { success: false; error: string; code?: 'QUOTA_EXCEEDED'; upgradeUrl?: string };

/** EXISTS: GET /api/agents (array) */
export async function getAgents(): Promise<{ success: true; data: Agent[] } | Failure> {
  const r = await callRest<Agent[]>('/api/agents');
  if (!r.ok || !Array.isArray(r.body)) return { success: false, error: failureMessage(r, 'Failed to fetch agents') };
  return { success: true, data: r.body };
}

/** EXISTS: GET /api/generated-documents?recordingId= ({ success, data }) */
export async function getGeneratedDocuments(
  recordingId: string,
): Promise<{ success: true; data: (GeneratedDocument & { agent: Agent })[] } | Failure> {
  const r = await callRest<{ data?: (GeneratedDocument & { agent: Agent })[] }>(
    `/api/generated-documents?recordingId=${encodeURIComponent(recordingId)}`,
  );
  if (!r.ok || !r.body?.data) return { success: false, error: failureMessage(r, 'Failed to fetch documents') };
  return { success: true, data: r.body.data };
}

/** NEW (docs/handoff/backend/06-document-generation.md §2): POST /api/recordings/:id/generate-document -> { data: { document, wasTruncated } } */
export async function generateDocument(
  recordingId: string,
  agentId: string,
  additionalContext?: string,
): Promise<{ success: true; data: GeneratedDocument | null; wasTruncated?: boolean } | Failure> {
  const endpoint = `/api/recordings/${encodeURIComponent(recordingId)}/generate-document`;
  const r = await callRest<{ data?: { document?: GeneratedDocument; wasTruncated?: boolean } }>(
    endpoint,
    jsonPost({ agentId, ...(additionalContext ? { additionalContext } : {}) }),
  );
  const quota = quotaFields(r);
  if (quota) return { success: false, ...quota };
  const missing = missingEndpoint(r, 'POST /api/recordings/:id/generate-document');
  if (missing) return { success: false, error: missing };
  if (!r.ok) return { success: false, error: failureMessage(r, 'Failed to generate document') };
  const document = r.body?.data?.document;
  if (!document) return { success: false, error: 'Server reported success but returned no document' };
  return { success: true, data: document, wasTruncated: r.body?.data?.wasTruncated };
}

/** NEW (06 §3): GET /api/recordings/:id/suggested-agent -> { data: { agentId } } */
export async function suggestBestAgent(recordingId: string): Promise<{ success: true; agentId: string } | Failure> {
  const r = await callRest<{ data?: { agentId?: string } }>(
    `/api/recordings/${encodeURIComponent(recordingId)}/suggested-agent`,
  );
  const missing = missingEndpoint(r, 'GET /api/recordings/:id/suggested-agent');
  if (missing) return { success: false, error: missing };
  const agentId = r.body?.data?.agentId;
  if (!r.ok || !agentId) return { success: false, error: failureMessage(r, 'No agent suggestion') };
  return { success: true, agentId };
}
