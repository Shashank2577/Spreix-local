/**
 * Onyx (post-Danswer) headless RAG client.
 *
 * Verified against onyx-dot-app/onyx 2026 API (the rebrand removed many
 * Danswer-era endpoints — see commit history). The real endpoints we use:
 *
 *   POST /onyx-api/ingestion         — upsert one document
 *   DELETE /onyx-api/ingestion/{id}  — remove
 *   POST /search                     — query for top-k chunks
 *
 * All three require an admin API key on `Authorization: Bearer on_xxx`.
 * The key is created out-of-band by inserting an `api_key` row in Onyx's
 * postgres — Onyx's `/admin/api-key` endpoint is paywalled behind their
 * Business tier even on self-host. See deploy notes.
 *
 * Gated behind `ONYX_ENABLED=true`; when off, the existing pgvector path
 * is used. Onyx outages never throw into the caller — chat still falls back to
 * pgvector — but they are no longer SILENT: search and ingest return a typed
 * outcome (`{ ok: false, reason }` instead of `[]` / `null`), so a caller can
 * tell "no results" from "Onyx is broken" and say so in its response; every
 * failure is logged and counted in lib/integration-health.ts, which surfaces
 * in GET /api/ready and pages via the monitor after 3 in a row.
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { logger } from '@/lib/logger';
import {
  recordIntegrationFailure,
  recordIntegrationSuccess,
  recordIntegrationUnconfigured,
} from '@/lib/integration-health';

const INTEGRATION = 'onyx';
/** User-facing search must not hang a chat turn on a wedged Onyx. */
const SEARCH_TIMEOUT_MS = 8_000;
/** Ingestion runs in the background; Onyx can be slow to accept large docs. */
const INGEST_TIMEOUT_MS = 30_000;

/** Why an Onyx call produced nothing: callers surface this as `degraded`. */
export interface OnyxFailure {
  ok: false;
  reason: string;
}

export type OnyxSearchOutcome = { ok: true; hits: OnyxSearchResult[] } | OnyxFailure;
export type OnyxIngestOutcome = { ok: true; documentId: string } | OnyxFailure;

function failure(operation: string, err: unknown): OnyxFailure {
  const consecutive = recordIntegrationFailure(INTEGRATION, operation, err);
  logger.warn(`[Onyx] ${operation} failed (${consecutive} consecutive):`, err);
  const reason = err instanceof Error ? err.message : String(err);
  return { ok: false, reason: `onyx ${operation}: ${reason}` };
}

function unconfigured(): OnyxFailure {
  const reason = 'ONYX_ENABLED=true but ONYX_API_URL is not set';
  if (recordIntegrationUnconfigured(INTEGRATION, reason)) logger.error(`[Onyx] ${reason}`);
  return { ok: false, reason };
}

export interface OnyxSearchResult {
  documentId: string;
  content: string;
  score: number;
  metadata: {
    /** Owner stamped at ingest (push-transcript / push-document). */
    userId?: string;
    recordingId?: string;
    projectId?: string;
    documentId?: string;
    documentName?: string;
    chunkIndex?: number;
    speakers?: string[];
    startTime?: number;
    endTime?: number;
  };
}

/** What we POST to /onyx-api/ingestion. */
export interface OnyxIngestionInput {
  /** Stable id we own — Onyx will dedupe + replace by this. */
  documentId: string;
  /** Human-friendly title shown in Onyx UI / chat citations. */
  semanticIdentifier: string;
  /** Full document text — Onyx will chunk + embed it internally. */
  text: string;
  /** Free-form metadata. Values must be string | string[]. */
  metadata?: Record<string, string | string[]>;
  /** Optional URL the user can click in citations. */
  link?: string;
}

export function isOnyxEnabled(): boolean {
  return process.env.ONYX_ENABLED === 'true';
}

function getBaseUrl(): string | null {
  const url = process.env.ONYX_API_URL;
  if (!url) return null;
  return url.replace(/\/$/, '');
}

function getHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const key = process.env.ONYX_API_KEY;
  if (key) {
    headers['Authorization'] = `Bearer ${key}`;
  }
  return headers;
}

// ── Ingestion ─────────────────────────────────────────────────────────────────

interface RawIngestionResult {
  document_id?: string;
  already_existed?: boolean;
}

/**
 * Upsert a document into Onyx. On success returns Onyx's stored document_id
 * (usually our input documentId — Onyx accepts caller-supplied ids); on any
 * failure (network, timeout, 4xx/5xx, unconfigured) a typed failure.
 */
export async function onyxIngestDocument(
  input: OnyxIngestionInput,
): Promise<OnyxIngestOutcome> {
  const base = getBaseUrl();
  if (!base) return unconfigured();

  // DocumentBase shape from onyx_api/models.py.
  // We send one TextSection containing the full extracted text — Onyx's own
  // indexing pipeline will chunk + embed it. Pre-chunking on our side would
  // bypass their chunking heuristics, so we don't.
  const body = {
    document: {
      id: input.documentId,
      sections: [
        {
          type: 'text' as const,
          text: input.text,
          link: input.link ?? null,
        },
      ],
      // 'ingestion_api' is the DocumentSource enum value Onyx uses for
      // third-party-API-pushed docs.
      source: 'ingestion_api',
      semantic_identifier: input.semanticIdentifier,
      metadata: input.metadata ?? {},
      doc_updated_at: new Date().toISOString(),
    },
    // DEFAULT_CC_PAIR_ID is 1 — Onyx creates this on alembic migrations.
    cc_pair_id: 1,
  };

  try {
    const res = await spreixFetch(`${base}/onyx-api/ingestion`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(INGEST_TIMEOUT_MS),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      return failure('ingest', new Error(`${input.documentId}: HTTP ${res.status} ${text.slice(0, 200)}`));
    }

    const data = (await res.json()) as RawIngestionResult;
    recordIntegrationSuccess(INTEGRATION, 'ingest');
    return { ok: true, documentId: data.document_id ?? input.documentId };
  } catch (err) {
    return failure('ingest', err);
  }
}

// ── Search ────────────────────────────────────────────────────────────────────

/**
 * The ingest metadata key carrying a document's owner (push-transcript,
 * push-document). Onyx indexes metadata as tags; search filters on it.
 */
const OWNER_TAG_KEY = 'userId';

/** A hit in the current `results` shape. */
interface RawSearchResult {
  citation_id?: number;
  document_id?: string;
  title?: string;
  content?: string;
  semantic_identifier?: string;
  score?: number | null;
  metadata?: Record<string, unknown>;
  blurb?: string;
}

interface RawSearchResponse {
  // Current Onyx returns `results`. Older builds returned `top_documents`
  // (and our client only ever read that one) — which is why search looked
  // permanently empty even though Onyx was returning the right documents all
  // along. Read both so we work either way.
  results?: RawSearchResult[];
  top_documents?: RawSearchResult[];
  llm_indices?: number[];
}

/**
 * Search the Onyx index, returning ONLY the caller's own passages.
 *
 * Onyx holds one shared index for every tenant (one API key, no per-user
 * ACLs). Every document we ingest is stamped with metadata.userId (the
 * recording's / document's owner), and Onyx turns ingested metadata into
 * tags, so the owner is filtered INSIDE Onyx: the request carries
 * `tags: [{tag_key: 'userId', tag_value: owner}]` and retrieval, reranking
 * and the top-N cut happen over the owner's documents only. Filtering only
 * here, after Onyx had already picked its global top-N, meant that as
 * tenants grew a user's own passages were pushed out of that top-N and
 * search/chat quietly returned nothing.
 *
 * Each returned hit is still checked against `ownerUserId` here — the one
 * choke point every caller goes through — so even an Onyx that ignored the
 * tag filter could not leak another tenant's passage. Callers cannot opt out.
 */
export async function onyxSearch(params: {
  query: string;
  /** The user whose content may be returned. Required: there is no unscoped search. */
  ownerUserId: string;
  /**
   * NOTE: in Onyx these are "document_sets" (names of admin-created sets),
   * not project ids. We don't currently create per-project doc sets. Pass
   * undefined to search across everything the API key can see.
   */
  documentSetIds?: string[];
  topK?: number;
}): Promise<OnyxSearchOutcome> {
  const base = getBaseUrl();
  if (!base) return unconfigured();
  // No owner, nothing the caller may see: never send an unscoped search.
  if (!params.ownerUserId) return { ok: true, hits: [] };

  try {
    const res = await spreixFetch(`${base}/search`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({
        query: params.query,
        document_sets: params.documentSetIds ?? null,
        tags: [{ tag_key: OWNER_TAG_KEY, tag_value: params.ownerUserId }],
      }),
      signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      return failure('search', new Error(`HTTP ${res.status} ${text.slice(0, 200)}`));
    }

    const data = (await res.json()) as RawSearchResponse;
    const top = data.results ?? data.top_documents ?? [];
    const limit = params.topK ?? 15;
    recordIntegrationSuccess(INTEGRATION, 'search');
    const hits = top.map((d) => ({
      // `results` hits omit document_id and carry a per-response citation_id
      // instead. Fall back to it so callers keep a stable key for dedupe and
      // React list rendering rather than every hit sharing ''.
      documentId: d.document_id ?? (d.citation_id != null ? `citation-${d.citation_id}` : ''),
      content: d.content ?? d.blurb ?? '',
      score: typeof d.score === 'number' ? d.score : 0,
      // `results` hits carry the human-readable name as `title`; the older
      // `top_documents` shape used `semantic_identifier`.
      metadata: normalizeMetadata(d.metadata, d.semantic_identifier ?? d.title),
    }));
    // Defence in depth behind the Onyx-side tag filter, applied before the
    // topK cut so a foreign hit could never take an owned hit's place.
    return {
      ok: true,
      hits: hits.filter((h) => h.metadata.userId === params.ownerUserId).slice(0, limit),
    };
  } catch (err) {
    return failure('search', err);
  }
}

function normalizeMetadata(
  raw: Record<string, unknown> | undefined,
  semanticIdentifier: string | undefined,
): OnyxSearchResult['metadata'] {
  const m = (raw ?? {}) as Record<string, unknown>;
  const speakersRaw = m.speakers;
  return {
    userId: typeof m.userId === 'string' ? m.userId : undefined,
    recordingId: typeof m.recordingId === 'string' ? m.recordingId : undefined,
    projectId: typeof m.projectId === 'string' ? m.projectId : undefined,
    documentId: typeof m.documentId === 'string' ? m.documentId : undefined,
    documentName:
      (typeof m.documentName === 'string' ? m.documentName : undefined) ??
      semanticIdentifier,
    chunkIndex: typeof m.chunkIndex === 'number' ? m.chunkIndex : undefined,
    speakers: Array.isArray(speakersRaw)
      ? speakersRaw.filter((s): s is string => typeof s === 'string')
      : undefined,
    startTime: typeof m.startTime === 'number' ? m.startTime : undefined,
    endTime: typeof m.endTime === 'number' ? m.endTime : undefined,
  };
}

// ── Delete ────────────────────────────────────────────────────────────────────

/**
 * Remove a document from the Onyx index. Unlike the push/search helpers this
 * THROWS on failure: it is called from deletion paths (document delete,
 * account/org deletion), where a silently-failed delete means the indexed
 * text of something the user deleted stays searchable. Callers decide how to
 * record the failure. A 404 is success (already gone). When Onyx is not
 * enabled (ONYX_ENABLED != true — compose sets ONYX_API_URL by default even
 * without the Onyx overlay) nothing could have been indexed, so there is
 * nothing to delete and no failure to report.
 */
export async function onyxDeleteDocument(documentId: string): Promise<void> {
  if (!isOnyxEnabled()) return;
  const base = getBaseUrl();
  if (!base) {
    unconfigured();
    return;
  }

  // Failures are recorded for /api/ready (degraded) AND rethrown: the callers
  // are deletion paths that must know the indexed text is still searchable.
  let res: Response;
  try {
    res = await spreixFetch(
      `${base}/onyx-api/ingestion/${encodeURIComponent(documentId)}`,
      { method: 'DELETE', headers: getHeaders(), signal: AbortSignal.timeout(INGEST_TIMEOUT_MS) },
    );
  } catch (err) {
    failure('delete', err);
    throw err;
  }
  if (!res.ok && res.status !== 404) {
    const err = new Error(`[Onyx] delete ${documentId} returned ${res.status}`);
    failure('delete', err);
    throw err;
  }
  recordIntegrationSuccess(INTEGRATION, 'delete');
}

// ── Document set (no-op — kept for callsite compatibility) ────────────────────

/**
 * Onyx document-sets are admin-managed groupings used for ACL. Creating one
 * per project via the ingestion API isn't supported (Business tier only).
 * We rely on document metadata (`projectId`) for filtering at chat time.
 */
export async function onyxCreateDocumentSet(_name: string): Promise<void> {
  // No-op. The previous client tried POST /api/document-set which is also a
  // route Onyx doesn't expose to API-key callers. Keep the export so the
  // callsite in /api/projects/[id] doesn't need to know Onyx changed.
}
