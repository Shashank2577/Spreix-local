/**
 * Typed client for the NEW native endpoints (docs/handoff/backend/02-*.md, 03-consent.md; contract:
 * docs/handoff/backend/openapi-native.yaml). Every non-2xx answer becomes an ApiProblem; nothing is swallowed and
 * nothing resolves successfully on a failure.
 */
import { apiFetch } from '@/lib/http';
import { errorCode, errorText } from '@/actions/rest';

export class ApiProblem extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | null,
    readonly context?: Record<string, unknown>,
    readonly upgradeUrl?: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'ApiProblem';
  }
  /** Worth retrying later without any user action. */
  get retryable(): boolean {
    return this.status === 0 || this.status === 408 || this.status === 429 || this.status >= 500;
  }
}

export async function request<T>(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<{ data: T; headers: Headers; status: number }> {
  let res: Response;
  try {
    res = await apiFetch(path, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    throw new ApiProblem(`Could not reach the server (${e instanceof Error ? e.message : String(e)})`, 0, null);
  }
  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok) {
    const quota = res.status === 402 ? (json as { quota?: { upgradeUrl?: string } } | null)?.quota : undefined;
    const ctx = (json as { error?: { context?: Record<string, unknown> } } | null)?.error?.context;
    throw new ApiProblem(
      errorText(json) ?? `Request failed (HTTP ${res.status})`,
      res.status,
      res.status === 402 ? 'QUOTA_EXCEEDED' : errorCode(json),
      ctx,
      quota?.upgradeUrl,
      Number(res.headers.get('retry-after')) || undefined,
    );
  }
  if (!json || !('data' in json)) throw new ApiProblem(`The server answered ${res.status} without data`, res.status, null);
  return { data: json.data as T, headers: res.headers, status: res.status };
}

export interface NativeRecordingRequest {
  clientRecordingId: string;
  source: 'mobile' | 'desktop';
  title?: string;
  startedAt: string;
  contentType: string;
  projectId?: string | null;
  device?: { platform?: 'ios' | 'android' | 'mac' | 'windows'; appVersion?: string; osVersion?: string };
}
export interface ConsentRequest {
  method: 'in_app_notice' | 'in_person_attested';
  status: 'posted';
  message: string;
  noticeVersion: string;
  locale?: string;
  audienceCount?: number;
  noticedAt: string;
}
export interface UploadInfo { uploadId: string; partSizeBytes: number; maxParts: number; state: 'uploading' }
export interface PartStatus { partNumber: number; size: number; etag: string }
export interface UploadStatus { state: string; uploadId?: string; partSizeBytes?: number; parts: PartStatus[] }
export interface PresignedPart { url: string; expiresAt: string }

export interface NativeApi {
  createRecording(req: NativeRecordingRequest): Promise<{ id: string; status: string }>;
  recordConsent(recordingId: string, req: ConsentRequest): Promise<void>;
  uploadInit(recordingId: string, totalBytes?: number): Promise<UploadInfo>;
  uploadParts(recordingId: string, partNumbers: number[]): Promise<Record<string, PresignedPart>>;
  uploadStatus(recordingId: string): Promise<UploadStatus>;
  uploadComplete(recordingId: string, parts: Array<{ partNumber: number; etag: string }>, durationMs: number): Promise<{ id: string; status: string }>;
  uploadAbort(recordingId: string): Promise<void>;
}

const enc = encodeURIComponent;
export const nativeApi: NativeApi = {
  createRecording: async (req) => (await request<{ recording: { id: string; status: string } }>('POST', '/api/recordings/native', req)).data.recording,
  recordConsent: async (id, req) => void (await request('POST', `/api/recordings/${enc(id)}/consent`, req)),
  uploadInit: async (id, totalBytes) => (await request<UploadInfo>('POST', `/api/recordings/${enc(id)}/upload/init`, totalBytes ? { totalBytes } : {})).data,
  uploadParts: async (id, partNumbers) => (await request<{ urls: Record<string, PresignedPart> }>('POST', `/api/recordings/${enc(id)}/upload/parts`, { partNumbers })).data.urls,
  uploadStatus: async (id) => (await request<UploadStatus>('GET', `/api/recordings/${enc(id)}/upload/status`)).data,
  uploadComplete: async (id, parts, durationMs) => (await request<{ recording: { id: string; status: string } }>('POST', `/api/recordings/${enc(id)}/upload/complete`, { parts, durationMs })).data.recording,
  uploadAbort: async (id) => void (await request('POST', `/api/recordings/${enc(id)}/upload/abort`)),
};
