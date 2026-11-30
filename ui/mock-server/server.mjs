/**
 * Contract mock of the Spreix backend, for developing the apps before the native endpoints exist.
 *
 * Two kinds of route, marked in the table below:
 *   EXISTS  shapes copied from the REAL handlers in services/web/src/app/api (each names its handler); legacy
 *           shapes included on purpose (bare objects, `{ data, meta }`, etc.).
 *   NEW     the endpoints specified in docs/handoff/backend/*.md and docs/handoff/backend/openapi-native.yaml.
 *           They follow the real envelopes (`{ data }` / `{ error: { code, message } }`) and enforce the stated
 *           edge rules. mock-server/contract.test.ts validates their responses against the OpenAPI document.
 *
 * Honesty rules:
 *  - Every /api route except the public ones needs `Authorization: Bearer <token>`: MOCK_DEVICE_TOKEN (dev shortcut)
 *    or an access token issued by /api/auth/device/token. The unauthenticated body is the REAL production body
 *    (`{"error":{"code":"E2001","message":"Authentication required"}}`, observed on notetaker.spreix.com).
 *  - An unmocked path answers 501 with the path in the body, never an empty 200.
 *  - CORS is explicit, because a native shell is cross-origin to the API.
 *  - State (recordings, participants, mappings, notes, uploads, sessions) is per server instance.
 *  - Mock-only: `/__mock_s3/...` stands in for S3's presigned part URLs.
 */
import { createServer } from 'node:http';
import { createHash, randomBytes, randomUUID } from 'node:crypto';

export const MOCK_DEVICE_TOKEN = 'mock-device-token';

const MIB = 1024 * 1024;
const minutes = (n) => new Date(Date.now() + n * 60_000).toISOString();

const user = {
  userId: 'a0000000-0000-4000-8000-0000000000aa', email: 'priya@example.test', name: 'Priya Nair',
  avatarUrl: null, isDemo: false, isAdmin: false, impersonating: false, realEmail: null,
};

const seedRecordings = () => [
  { id: 'r1', title: 'Pricing review', createdAt: minutes(-60 * 5), durationSeconds: 1480, participantCount: 4, status: 'completed', hasAnalysis: true, platform: 'meet', source: 'bot' },
  { id: 'r2', title: 'Onboarding call: Acme', createdAt: minutes(-60 * 29), durationSeconds: 2210, participantCount: 3, status: 'completed', hasAnalysis: true, platform: 'zoom', source: 'bot' },
  { id: 'r3', title: 'Hallway chat (phone)', createdAt: minutes(-60 * 52), durationSeconds: 640, participantCount: 2, status: 'processing', hasAnalysis: false, platform: null, source: 'mobile' },
];

const tasks = [
  { id: 't1', userTitle: 'Send revised pricing to Acme', userStatus: 'pending', userDueDate: minutes(-60 * 24), sourceTask: { title: 'Send pricing' }, createdAt: minutes(-60 * 30) },
  { id: 't2', userTitle: null, userStatus: 'in_progress', userDueDate: null, sourceTask: { title: 'Draft onboarding checklist' }, createdAt: minutes(-60 * 20) },
];
const upcoming = [
  { id: 'm1', title: 'Weekly sync', scheduledStart: minutes(25), scheduledEnd: minutes(55), platform: 'meet', status: 'scheduled', recordingId: null },
  { id: 'm2', title: 'Design critique', scheduledStart: minutes(60 * 4), scheduledEnd: minutes(60 * 5), platform: 'zoom', status: 'scheduled', recordingId: null },
];
const AGENT_1 = '00000000-0000-4000-8000-000000000301';
const AGENT_2 = '00000000-0000-4000-8000-000000000302';
const agents = [
  { id: AGENT_1, name: 'Meeting minutes', description: 'Formal minutes with decisions and actions', type: 'minutes', icon: 'file-text', isSystem: true, prompt: '', createdAt: minutes(-9999) },
  { id: AGENT_2, name: 'Follow-up email', description: 'Draft a recap email', type: 'email', icon: 'mail', isSystem: true, prompt: '', createdAt: minutes(-9998) },
];

const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
/** Stable ids for tests. Real ids are UUIDs, so the seeds are too (the OpenAPI schemas say format: uuid). */
export const IDS = { sp1: uid(101), sp2: uid(102), sp3: uid(103), pa1: uid(201), pa2: uid(202), pa3: uid(203), agent1: uid(301), agent2: uid(302) };
const [SP1, SP2, SP3, PA1, PA2, PA3] = [IDS.sp1, IDS.sp2, IDS.sp3, IDS.pa1, IDS.pa2, IDS.pa3];

const ANALYSIS_ID = 'an1';
const speakers = [
  { id: SP1, analysisId: ANALYSIS_ID, speakerLabel: 'Speaker 1', inferredName: null, userRenamedTo: null, confidence: 0.4 },
  { id: SP2, analysisId: ANALYSIS_ID, speakerLabel: 'Speaker 2', inferredName: 'Daniel', userRenamedTo: null, confidence: 0.62 },
  { id: SP3, analysisId: ANALYSIS_ID, speakerLabel: 'Speaker 3', inferredName: null, userRenamedTo: null, confidence: null },
];
const segments = [
  [SP1, 2, 14, 'Thanks everyone for joining. Let us start with the pricing proposal for the new tier.'],
  [SP2, 15, 33, 'I think we should keep the starter plan where it is and only move the team plan.'],
  [SP1, 34, 51, 'Agreed. Can someone send the revised numbers to Acme before Friday?'],
  [SP3, 52, 70, 'I can take that. I will send the revised pricing to Acme tomorrow morning.'],
  [SP2, 71, 90, 'Good. Then we revisit the onboarding checklist next week.'],
].map(([speakerId, startTime, endTime, text], i) => ({ id: `seg${i + 1}`, transcriptId: 'tr1', speakerId, startTime, endTime, text, confidence: 0.93 }));

// ── response helpers ────────────────────────────────────────────────────────────
const ok = (data, status = 200, headers) => ({ status, body: { data }, headers });
const fail = (status, code, message, extra = {}) => ({ status, body: { error: { code, message, ...extra } } });
const legacy = (body, status = 200, headers) => ({ status, body, headers });

const json = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
};
const readRaw = (req, limit) => new Promise((resolve, reject) => {
  const chunks = []; let size = 0;
  req.on('data', (c) => { size += c.length; if (size > limit) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => resolve(Buffer.concat(chunks)));
  req.on('error', reject);
});
const parseJson = (buf) => { try { return JSON.parse(buf.toString() || '{}'); } catch { return null; } };
const b64url = (buf) => buf.toString('base64url');
const s256 = (v) => b64url(createHash('sha256').update(v).digest());
const etagOf = (s) => `"${createHash('sha256').update(s).digest('hex').slice(0, 16)}"`;
const isUuid = (s) => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const nameOf = (s) => s.userRenamedTo || s.inferredName || s.speakerLabel;

const ALLOWED_TYPES = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-msvideo', 'audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/webm'];
/** Mirrors lib/media-sniff's job: do the first bytes look like the declared container? */
function sniffMatches(head, type) {
  if (['audio/mp4', 'audio/x-m4a', 'video/mp4', 'video/quicktime'].includes(type)) return head.length >= 8 && head.subarray(4, 8).toString('latin1') === 'ftyp';
  if (['audio/wav', 'audio/x-wav', 'audio/wave'].includes(type)) return head.subarray(0, 4).toString('latin1') === 'RIFF';
  if (type === 'audio/mpeg') return head.subarray(0, 3).toString('latin1') === 'ID3' || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0);
  if (['audio/webm', 'video/webm'].includes(type)) return head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3;
  return true;
}

/** redirect_uri allowlist: exact app scheme, or a loopback address. Never an arbitrary URL. */
const redirectAllowed = (uri) => {
  try {
    const u = new URL(uri);
    if (u.protocol === 'com.spreix.notetaker:') return u.host === 'auth' && u.pathname === '';
    return u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname);
  } catch { return false; }
};

/** Per-instance mutable state. */
function freshState(options) {
  return {
    recordings: seedRecordings(),
    speakers: structuredClone(speakers),
    participants: [
      { id: PA1, recordingId: 'r1', name: 'Priya Nair', email: 'priya@example.test', avatarUrl: null, source: 'calendar', verified: true, speakerId: null, confidence: 0.9 },
      { id: PA2, recordingId: 'r1', name: 'Daniel Ortiz', email: 'daniel@example.test', avatarUrl: null, source: 'calendar', verified: true, speakerId: null, confidence: 0.9 },
      { id: PA3, recordingId: 'r1', name: 'Meera Shah', email: null, avatarUrl: null, source: 'platform', verified: false, speakerId: null, confidence: 0.5 },
    ],
    notes: new Map(),          // recordingId -> { markdown, etag, updatedAt }
    consents: [],              // recording_consent_notices rows
    native: new Map(),         // recordingId -> { clientRecordingId, source, contentType, projectId, state, uploadId, parts: Map(n -> {size, etag, body}) }
    auth: { codes: new Map(), access: new Map(), refresh: new Map(), revokedFamilies: new Set() },
    options,
  };
}

function recordingDetail(state, id) {
  const base = state.recordings.find((r) => r.id === id);
  if (!base) return null;
  const full = id === 'r1';
  return {
    ...base, userId: user.userId, organizationId: 'org1', scheduledMeetingId: null, projectId: base.projectId ?? null, meetingUrl: null, botName: 'Spreix',
    startedAt: base.startedAt ?? base.createdAt, endedAt: minutes(-60 * 5 + 25), storageProvider: 's3', storageBucket: 'b', storageKey: null, storageUrl: null,
    signedUrl: null, sourceUrl: null, fileSizeBytes: base.fileSizeBytes ?? 12_000_000, liveTranscriptEnabled: false, updatedAt: base.createdAt,
    participants: state.participants.filter((p) => p.recordingId === id).map(({ id: pid, name, email, avatarUrl }) => ({ id: pid, name, email, avatarUrl })),
    participantRecords: state.participants.filter((p) => p.recordingId === id),
    consentNotices: state.consents.filter((c) => c.recordingId === id).map(({ method, status, message, audienceCount, noticedAt }) => ({ method, status, message, audienceCount: audienceCount ?? null, error: null, noticedAt })),
    project: undefined,
    analyses: full ? [{
      id: ANALYSIS_ID, userId: user.userId, recordingId: id, fileName: null, fileType: null, mode: 'quick', status: 'completed',
      createdAt: base.createdAt, updatedAt: base.createdAt,
      transcript: { id: 'tr1', analysisId: ANALYSIS_ID, fullText: segments.map((g) => g.text).join(' '), durationSeconds: 1480,
        segments: segments.map((g) => ({ ...g, speaker: state.speakers.find((s) => s.id === g.speakerId) })) },
      speakers: state.speakers,
      summary: { id: 'sm1', analysisId: ANALYSIS_ID, executiveSummary: 'The team agreed to keep the starter plan, change only the team plan, and send revised pricing to Acme.', keyTopics: [{ topic: 'Team plan pricing', importance: 'high', context: 'Only the team plan changes.' }], wordCount: 80 },
      tasks: [{ id: 'tk1', analysisId: ANALYSIS_ID, title: 'Send revised pricing to Acme', description: null, dueDate: null, dueDateRaw: 'Friday', ownerEntityId: null, status: 'pending', priority: 'high', confidence: 0.9, mentionedAt: [], relatedEntityIds: [] }],
      insights: [], highlights: [], entities: [], steps: [], importantSegments: [],
    }] : [],
    _count: { participantRecords: state.participants.filter((p) => p.recordingId === id).length },
  };
}

/** Exactly the participant fields the speakers API exposes (openapi: SpeakerParticipant); not the whole DB row. */
const participantView = ({ id, name, email, avatarUrl, source, verified, speakerId }) => ({ id, name, email, avatarUrl, source, verified, speakerId });

function speakerView(state, s) {
  const mine = segments.filter((g) => g.speakerId === s.id);
  return {
    id: s.id, label: s.speakerLabel, inferredName: s.inferredName, userRenamedTo: s.userRenamedTo, confidence: s.confidence,
    talkTimeSeconds: mine.reduce((n, g) => n + (g.endTime - g.startTime), 0), segmentCount: mine.length,
    sampleSegments: mine.slice(0, 3).map(({ startTime, endTime, text }) => ({ startTime, endTime, text })),
    mappedParticipantId: state.participants.filter((p) => p.speakerId === s.id).sort((a, b) => Number(b.verified) - Number(a.verified))[0]?.id ?? null,
  };
}

/** Owned recording or null. The mock has one user, so ownership is existence. */
const owned = (state, id) => state.recordings.find((r) => r.id === id) ?? null;
const notFoundRecording = () => fail(404, 'E3101', 'Recording not found');

/** Route table: [method, pattern, handler]. `ctx` = { state, url, params, body, headers, req }. */
function buildRoutes() {
  return [
    // ── EXISTS (legacy shapes) ──────────────────────────────────────────────────
    ['GET', '/api/auth/session', () => legacy({ session: user })], // auth/session/route.ts
    ['GET', '/api/stats/dashboard', ({ state }) => legacy({ totalRecordings: state.recordings.length, totalMinutes: 72, liveRecordings: 0, scheduledToday: upcoming.length, storageUsed: 48_000_000, recentRecordings: state.recordings })], // stats/dashboard
    ['GET', '/api/recordings', ({ state }) => legacy({ data: state.recordings, meta: { total: state.recordings.length, page: 1, limit: 5, hasMore: false } })], // recordings/route.ts (paginated())
    ['GET', '/api/saved-items', () => legacy({ data: tasks })], // saved-items
    ['GET', '/api/meetings/scheduled', ({ url }) => { const data = url.searchParams.get('type') === 'past' ? [] : upcoming; return legacy({ data, total: data.length }); }], // meetings/scheduled
    ['GET', '/api/meetings/context', () => legacy({ data: null })], // meetings/context
    ['GET', '/api/team/presence', () => legacy({ members: [] })], // team/presence
    ['GET', '/api/notifications', () => legacy({ notifications: [], unreadCount: 0 })], // notifications
    ['GET', '/api/calendar', () => legacy({ accounts: [] })], // calendar ?action=accounts
    ['GET', '/api/projects', () => legacy({ data: [], total: 0 })], // projects
    ['GET', '/api/apikeys', () => legacy({ keys: [], orgKeys: [], canManageOrgKeys: false })], // apikeys
    ['GET', '/api/recordings/:id', ({ state, params }) => { const r = recordingDetail(state, params.id); return r ? legacy(r) : fail(404, 'E3101', 'Recording not found'); }], // recordings/[id] GET
    ['GET', '/api/recordings/:id/visuals', () => legacy({ data: { visuals: [], speakerSegments: [] } })], // recordings/[id]/visuals
    ['GET', '/api/recordings/:id/talk-time', ({ state }) => { // recordings/[id]/talk-time
      const rows = state.speakers.map((s) => ({ speakerLabel: s.speakerLabel, displayName: nameOf(s), seconds: segments.filter((g) => g.speakerId === s.id).reduce((n, g) => n + g.endTime - g.startTime, 0) }));
      const total = rows.reduce((n, r) => n + r.seconds, 0);
      return legacy({ totalSeconds: total, speakers: rows.map((r) => ({ ...r, percent: Math.round((r.seconds / total) * 100) })) });
    }],
    ['GET', '/api/agents', () => legacy(agents)], // agents/route.ts (array)
    ['GET', '/api/generated-documents', () => legacy({ success: true, data: [] })], // generated-documents
    ['POST', '/api/recordings/:id/rerun-analysis', () => legacy({ success: true, message: 'Analysis restarted', analysisId: 'an2' })], // recordings/[id]/rerun-analysis
    ['GET', '/api/recordings/:id/participants', ({ state, params }) => legacy({ data: state.participants.filter((p) => p.recordingId === params.id) })], // recordings/[id]/participants GET

    // ── NEW: native recordings (02) ─────────────────────────────────────────────
    ['POST', '/api/recordings/native', ({ state, body }) => {
      const b = body ?? {};
      const allowed = ['clientRecordingId', 'source', 'title', 'startedAt', 'contentType', 'projectId', 'device'];
      if (!isUuid(b.clientRecordingId)) return fail(400, 'E1003', 'clientRecordingId must be a UUID', { field: 'clientRecordingId' });
      if (!['mobile', 'desktop'].includes(b.source)) return fail(400, 'E1010', 'source must be mobile or desktop', { field: 'source' });
      if (!ALLOWED_TYPES.includes(b.contentType)) return fail(400, 'E1014', 'Invalid file type', { field: 'contentType' });
      if (Number.isNaN(Date.parse(b.startedAt))) return fail(400, 'E1004', 'startedAt must be an ISO date', { field: 'startedAt' });
      const unknown = Object.keys(b).filter((k) => !allowed.includes(k));
      if (unknown.length) return fail(400, 'E1001', `Unknown field: ${unknown[0]}`, { field: unknown[0] });
      const view = (r, n) => ({ id: r.id, source: n.source, status: r.status, title: r.title, startedAt: r.startedAt, projectId: n.projectId ?? null, contentType: n.contentType, createdAt: r.createdAt });
      const existing = [...state.native.entries()].find(([, n]) => n.clientRecordingId === b.clientRecordingId);
      if (existing) {
        const [id, n] = existing;
        if (n.source !== b.source) return fail(409, 'E3003', 'Resource conflict', { context: { existing: n.source } });
        return ok({ recording: view(state.recordings.find((r) => r.id === id), n) }); // replay: 200, no second quota charge
      }
      if (state.options.quotaExhausted) {
        return legacy({ error: 'Monthly meeting limit reached (3/3) — upgrade to continue.', code: 'QUOTA_EXCEEDED', quota: { kind: 'meeting', plan: 'FREE', limit: 3, used: 3, upgradeUrl: 'https://notetaker.example.test/upgrade' } }, 402);
      }
      const id = randomUUID();
      const startedAt = new Date(b.startedAt).toISOString();
      const rec = { id, title: b.title || `Recording ${startedAt.slice(0, 10)}`, createdAt: new Date().toISOString(), startedAt, durationSeconds: null, participantCount: 0, status: 'processing', hasAnalysis: false, platform: null, source: b.source, projectId: b.projectId ?? null, fileSizeBytes: null };
      state.recordings.unshift(rec);
      const n = { clientRecordingId: b.clientRecordingId, source: b.source, contentType: b.contentType, projectId: b.projectId ?? null, state: 'created', uploadId: null, parts: new Map() };
      state.native.set(id, n);
      return ok({ recording: view(rec, n) }, 201);
    }],
    ['POST', '/api/recordings/:id/consent', ({ state, params, body }) => {
      const rec = owned(state, params.id);
      const n = state.native.get(params.id);
      if (!rec) return notFoundRecording();
      if (!n) return fail(409, 'E3003', 'Consent notices for this recording come from the meeting bot'); // evidence integrity: bot/upload recordings cannot be given client-written notices
      const b = body ?? {};
      if (!['in_app_notice', 'in_person_attested'].includes(b.method)) return fail(400, 'E1010', 'method must be in_app_notice or in_person_attested', { field: 'method' });
      if (b.status !== 'posted') return fail(400, 'E1010', 'status must be "posted"', { field: 'status' });
      if (typeof b.message !== 'string' || !b.message.length || b.message.length > 2000) return fail(400, 'E1001', 'message must be 1-2000 characters', { field: 'message' });
      if (typeof b.noticeVersion !== 'string' || !/^[A-Za-z0-9._-]{1,32}$/.test(b.noticeVersion)) return fail(400, 'E1001', 'noticeVersion is required', { field: 'noticeVersion' });
      const at = Date.parse(b.noticedAt);
      if (Number.isNaN(at)) return fail(400, 'E1004', 'noticedAt must be an ISO date', { field: 'noticedAt' });
      if (Math.abs(at - Date.now()) > 24 * 3600_000) return fail(400, 'E1005', 'noticedAt is more than 24 hours from server time', { field: 'noticedAt' });
      const dup = state.consents.find((c) => c.recordingId === params.id && c.method === b.method && c.noticeVersion === b.noticeVersion && Date.now() - Date.parse(c.createdAt) < 600_000);
      const row = dup ?? { id: randomUUID(), recordingId: params.id, method: b.method, status: 'posted', message: b.message, noticeVersion: b.noticeVersion, locale: b.locale ?? null, audienceCount: b.audienceCount ?? null, noticedAt: new Date(at).toISOString(), createdAt: new Date().toISOString() };
      if (!dup) state.consents.push(row);
      return ok({ id: row.id, recordingId: row.recordingId, method: row.method, status: 'posted', noticedAt: row.noticedAt, createdAt: row.createdAt }, dup ? 200 : 201);
    }],
    ['POST', '/api/recordings/:id/upload/init', ({ state, params, body }) => {
      const n = state.native.get(params.id);
      if (!n || !owned(state, params.id)) return notFoundRecording();
      if (n.state === 'completed') return fail(409, 'E3104', 'Recording already processed');
      if (n.state === 'aborted') return fail(409, 'E3111', 'Upload not initialised');
      if (body?.totalBytes !== undefined && (!Number.isInteger(body.totalBytes) || body.totalBytes < 1 || body.totalBytes > state.options.maxBytes)) return fail(400, 'E1015', 'File too large', { field: 'totalBytes' });
      if (n.state === 'created') {
        if (!state.consents.some((c) => c.recordingId === params.id && c.status === 'posted')) return fail(409, 'E3113', 'Consent required before upload');
        n.state = 'uploading';
        n.uploadId = `mock-upload-${randomUUID().slice(0, 8)}`;
      }
      return ok({ uploadId: n.uploadId, partSizeBytes: state.options.partSizeBytes, maxParts: 64, state: 'uploading' });
    }],
    ['POST', '/api/recordings/:id/upload/parts', ({ state, params, body, req }) => {
      const n = state.native.get(params.id);
      if (!n || !owned(state, params.id)) return notFoundRecording();
      if (n.state !== 'uploading') return fail(409, 'E3111', 'Upload not initialised');
      const nums = body?.partNumbers;
      if (!Array.isArray(nums) || nums.length < 1 || nums.length > 16 || new Set(nums).size !== nums.length || nums.some((x) => !Number.isInteger(x) || x < 1 || x > 64)) {
        return fail(400, 'E3112', 'Upload part invalid', { field: 'partNumbers' });
      }
      const host = req.headers.host;
      const urls = Object.fromEntries(nums.map((x) => [String(x), { url: `http://${host}/__mock_s3/${params.id}/${n.uploadId}/${x}`, expiresAt: new Date(Date.now() + 15 * 60_000).toISOString() }]));
      return ok({ urls });
    }],
    ['GET', '/api/recordings/:id/upload/status', ({ state, params }) => {
      const n = state.native.get(params.id);
      if (!n || !owned(state, params.id)) return notFoundRecording();
      if (n.state === 'completed' || n.state === 'aborted') return ok({ state: n.state, parts: [] });
      return ok({ state: n.state, ...(n.uploadId ? { uploadId: n.uploadId, partSizeBytes: state.options.partSizeBytes } : {}),
        parts: [...n.parts.entries()].sort((a, b) => a[0] - b[0]).map(([partNumber, p]) => ({ partNumber, size: p.size, etag: p.etag })) });
    }],
    ['POST', '/api/recordings/:id/upload/complete', ({ state, params, body }) => {
      const n = state.native.get(params.id);
      const rec = owned(state, params.id);
      if (!n || !rec) return notFoundRecording();
      const result = () => ok({ recording: { id: rec.id, status: 'processing', durationSeconds: rec.durationSeconds ?? 0, fileSizeBytes: rec.fileSizeBytes ?? 0 } });
      if (n.state === 'completed') return result(); // idempotent
      if (n.state !== 'uploading') return fail(409, 'E3111', 'Upload not initialised');
      const parts = body?.parts;
      if (!Array.isArray(parts) || !parts.length || parts.length > 64 || !Number.isInteger(body?.durationMs) || body.durationMs < 1 || body.durationMs > 14_400_000) {
        return fail(400, 'E1001', 'parts and durationMs are required', { field: 'parts' });
      }
      const sorted = [...parts].sort((a, b) => a.partNumber - b.partNumber);
      const missing = sorted.map((p, i) => (p.partNumber === i + 1 ? null : i + 1)).filter(Boolean);
      const mismatched = sorted.filter((p) => n.parts.get(p.partNumber)?.etag !== p.etag).map((p) => p.partNumber);
      if (missing.length || mismatched.length || n.parts.size !== sorted.length) {
        return fail(409, 'E3114', 'Upload incomplete', { context: { missing: [...new Set([...missing, ...mismatched])] } });
      }
      const sizes = sorted.map((p) => n.parts.get(p.partNumber).size);
      if (sizes.slice(0, -1).some((s) => s < state.options.minPartBytes)) return fail(400, 'E3112', 'Upload part invalid', { context: { reason: 'EntityTooSmall' } });
      const total = sizes.reduce((a, b) => a + b, 0);
      if (total > state.options.maxBytes) { n.state = 'aborted'; rec.status = 'failed'; return fail(400, 'E1015', 'File too large'); }
      const head = n.parts.get(1).body.subarray(0, 16);
      if (!sniffMatches(head, n.contentType)) { n.state = 'aborted'; rec.status = 'failed'; return fail(400, 'E1014', 'File content does not match its type'); }
      n.state = 'completed';
      rec.status = 'processing';
      rec.durationSeconds = Math.round(body.durationMs / 1000);
      rec.fileSizeBytes = total;
      return result();
    }],
    ['POST', '/api/recordings/:id/upload/abort', ({ state, params }) => {
      const n = state.native.get(params.id);
      const rec = owned(state, params.id);
      if (!n || !rec) return notFoundRecording();
      if (n.state === 'completed') return fail(409, 'E3104', 'Recording already processed');
      n.state = 'aborted'; rec.status = 'failed';
      return ok({ state: 'aborted' });
    }],

    // ── NEW: speakers (04) ──────────────────────────────────────────────────────
    ['GET', '/api/recordings/:id/speakers', ({ state, params }) => {
      if (params.id !== 'r1') return state.recordings.some((r) => r.id === params.id) ? fail(409, 'E3123', 'No completed analysis for this recording') : notFoundRecording();
      return ok({ analysisId: ANALYSIS_ID, speakers: state.speakers.map((s) => speakerView(state, s)), participants: state.participants.filter((p) => p.recordingId === 'r1').map(participantView) });
    }],
    ['PUT', '/api/recordings/:id/speakers/:speakerId/mapping', ({ state, params, body }) => {
      if (params.id !== 'r1') return notFoundRecording();
      const speaker = state.speakers.find((s) => s.id === params.speakerId);
      if (!speaker) return fail(404, 'E3120', 'Speaker not found');
      const modes = ['participantId', 'newParticipant', 'clear'].filter((k) => body?.[k] !== undefined);
      const unknown = Object.keys(body ?? {}).filter((k) => !['participantId', 'newParticipant', 'clear'].includes(k));
      if (modes.length !== 1 || unknown.length) return fail(400, 'E1001', 'Send exactly one of participantId, newParticipant, clear');
      const unlink = () => state.participants.forEach((p) => { if (p.speakerId === speaker.id) p.speakerId = null; });
      const reply = () => ok({ speaker: speakerView(state, speaker), participants: state.participants.filter((p) => p.recordingId === 'r1').map(participantView) });
      if (body.clear === true) { unlink(); speaker.userRenamedTo = null; return reply(); }
      if (body.clear !== undefined) return fail(400, 'E1001', 'clear must be true');
      let participant;
      if (body.participantId !== undefined) {
        participant = state.participants.find((p) => p.id === body.participantId && p.recordingId === params.id);
        if (!participant) return fail(404, 'E3121', 'Participant not found');
        if (participant.speakerId && participant.speakerId !== speaker.id) return fail(409, 'E3122', 'Participant already mapped to another speaker', { context: { speakerId: participant.speakerId } });
        // Trust invariant (04 §2): mapping an EXISTING participant never changes email/source/verified/confidence.
      } else {
        const { name, email } = body.newParticipant ?? {};
        if (typeof name !== 'string' || !name.trim() || name.trim().length > 255) return fail(400, 'E1001', 'newParticipant.name is required (1-255 characters)', { field: 'newParticipant.name' });
        if (email !== undefined && email !== null && email !== '' && (typeof email !== 'string' || email.length > 255 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))) return fail(400, 'E1006', 'Invalid email format', { field: 'newParticipant.email' });
        participant = { id: randomUUID(), recordingId: params.id, name: name.trim(), email: email ? email.toLowerCase() : null, avatarUrl: null, source: 'manual', verified: true, speakerId: null, confidence: 1 };
        state.participants.push(participant);
      }
      unlink();
      participant.speakerId = speaker.id;
      speaker.userRenamedTo = participant.name;
      return reply();
    }],

    // ── NEW: notes (05) ─────────────────────────────────────────────────────────
    ['GET', '/api/recordings/:id/notes', ({ state, params }) => {
      if (!owned(state, params.id)) return notFoundRecording();
      const n = state.notes.get(params.id);
      return n ? ok(n, 200, { ETag: n.etag }) : ok({ markdown: '', etag: null, updatedAt: null });
    }],
    ['PUT', '/api/recordings/:id/notes', ({ state, params, body, headers }) => {
      if (!owned(state, params.id)) return notFoundRecording();
      const ifMatch = headers['if-match'];
      const ifNoneMatch = headers['if-none-match'];
      if ((ifMatch === undefined) === (ifNoneMatch === undefined)) return fail(428, 'E3132', 'Precondition required: send exactly one of If-Match or If-None-Match');
      if (typeof body?.markdown !== 'string' || Object.keys(body).length !== 1 || body.markdown.includes('\u0000')) return fail(400, 'E1001', 'markdown is required', { field: 'markdown' });
      if (Buffer.byteLength(body.markdown, 'utf8') > 256 * 1024) return fail(413, 'E3131', 'Notes too large');
      const current = state.notes.get(params.id);
      const conflict = current ? ifMatch !== current.etag : (ifMatch !== undefined || ifNoneMatch !== '*');
      if (conflict) return fail(412, 'E3130', 'Notes changed since you loaded them', { context: { current: current ?? { markdown: '', etag: null, updatedAt: null } } });
      const saved = { markdown: body.markdown, etag: etagOf(`${Date.now()}-${body.markdown}`), updatedAt: minutes(0) };
      state.notes.set(params.id, saved);
      return ok(saved, 200, { ETag: saved.etag });
    }],

    // ── NEW: documents (06) ─────────────────────────────────────────────────────
    ['POST', '/api/recordings/:id/generate-document', ({ state, params, body }) => {
      if (!owned(state, params.id)) return notFoundRecording();
      if (!isUuid(body?.agentId)) return fail(400, 'E1003', 'Invalid UUID format', { field: 'agentId' });
      if (!agents.some((a) => a.id === body.agentId)) return fail(404, 'E3601', 'Agent not found');
      if (params.id !== 'r1') return fail(409, 'E3123', 'No completed analysis for this recording');
      if (state.options.quotaExhausted) {
        return legacy({ error: 'Monthly AI action limit reached (50/50) — upgrade to continue.', code: 'QUOTA_EXCEEDED', quota: { kind: 'aiAction', plan: 'FREE', limit: 50, used: 50, upgradeUrl: 'https://notetaker.example.test/upgrade' } }, 402);
      }
      return ok({ document: { id: randomUUID(), recordingId: 'r1', agentId: body.agentId, title: 'Meeting minutes', content: '# Minutes\n\n- Keep starter plan\n- Change team plan', createdAt: new Date().toISOString() }, wasTruncated: false });
    }],
    ['GET', '/api/recordings/:id/suggested-agent', ({ state, params }) => {
      if (!owned(state, params.id)) return notFoundRecording();
      if (params.id !== 'r1') return fail(409, 'E3123', 'No completed analysis for this recording');
      return ok({ agentId: AGENT_1 });
    }],
  ];
}

/** NEW (01-device-auth.md): OAuth 2.0 authorization code + PKCE, rotating refresh tokens. */
function buildAuthRoutes(state, accessTtl, now) {
  const a = state.auth;
  const noStore = { 'Cache-Control': 'no-store', Pragma: 'no-cache' };
  const issue = (familyId) => {
    const accessToken = `sdt_${b64url(randomBytes(24))}`;
    const refreshToken = `sdr_${b64url(randomBytes(24))}`;
    a.access.set(accessToken, { familyId, expiresAt: now() + accessTtl * 1000 });
    a.refresh.set(refreshToken, { familyId, used: false });
    return { access_token: accessToken, token_type: 'Bearer', expires_in: accessTtl, refresh_token: refreshToken, user };
  };
  const oauthErr = (error, extra = {}) => ({ status: 400, body: { error, ...extra }, headers: noStore });
  return [
    // A real server renders the Clerk sign-in + an approval page here; the mock approves as the demo user.
    ['GET', '/api/auth/device/start', ({ url }) => {
      const q = (k) => url.searchParams.get(k);
      if (!redirectAllowed(q('redirect_uri') ?? '')) return fail(400, 'E2013', 'Invalid redirect URI'); // never redirect to an unlisted URI
      const cc = q('code_challenge');
      if (q('code_challenge_method') !== 'S256' || !cc || !/^[A-Za-z0-9_-]{43,128}$/.test(cc) || !/^[A-Za-z0-9._~-]{8,128}$/.test(q('state') ?? '') || !['ios', 'android', 'mac', 'windows'].includes(q('platform') ?? '')) {
        return fail(400, 'E2014', 'Invalid authorization request');
      }
      const code = `sdc_${b64url(randomBytes(24))}`;
      a.codes.set(code, { challenge: cc, redirectUri: q('redirect_uri'), expiresAt: now() + 60_000 });
      const target = new URL(q('redirect_uri'));
      target.searchParams.set('code', code);
      target.searchParams.set('state', q('state'));
      return { status: 302, body: {}, headers: { Location: target.toString() } };
    }],
    ['POST', '/api/auth/device/token', ({ body }) => {
      if (body?.grant_type === 'authorization_code') {
        const entry = a.codes.get(body.code);
        a.codes.delete(body.code); // single use, even when the attempt fails
        if (!entry || entry.expiresAt <= now()) return oauthErr('invalid_grant', { reason: 'code_unknown_or_expired' });
        if (typeof body.code_verifier !== 'string' || s256(body.code_verifier) !== entry.challenge) return oauthErr('invalid_grant', { reason: 'pkce_mismatch' });
        // The spec requires redirect_uri at the exchange and it must equal the one sent to authorize (01 §7).
        if (body.redirect_uri !== entry.redirectUri) return oauthErr('invalid_grant', { reason: 'redirect_mismatch' });
        return { status: 200, body: issue(randomUUID()), headers: noStore };
      }
      if (body?.grant_type === 'refresh_token') {
        const entry = a.refresh.get(body.refresh_token);
        if (!entry) return oauthErr('invalid_grant', { reason: 'unknown_refresh_token' });
        if (a.revokedFamilies.has(entry.familyId)) return oauthErr('invalid_grant', { reason: 'revoked' });
        if (entry.used) {
          // The backend's behaviour: within 10 s of the rotation a replay is a parallel refresh ('refresh_superseded': the
          // client must use its stored, newer token and must NOT sign out); later it is reuse and the whole session is revoked.
          if (now() - entry.usedAt <= 10_000) return oauthErr('invalid_grant', { reason: 'refresh_superseded' });
          a.revokedFamilies.add(entry.familyId);
          return oauthErr('invalid_grant', { reason: 'refresh_reused' });
        }
        entry.used = true;
        entry.usedAt = now();
        return { status: 200, body: issue(entry.familyId), headers: noStore };
      }
      return body?.grant_type ? oauthErr('unsupported_grant_type') : oauthErr('invalid_request');
    }],
    ['DELETE', '/api/auth/device/current', ({ headers }) => {
      const t = /^Bearer (.+)$/.exec(headers.authorization ?? '')?.[1];
      const fam = t && a.access.get(t)?.familyId;
      if (!fam) return fail(400, 'E1001', 'No device session on this credential');
      a.revokedFamilies.add(fam);
      return ok({ revoked: true });
    }],
  ];
}

function matchRoute(routes, method, pathname) {
  for (const [m, pattern, handler] of routes) {
    if (m !== method) continue;
    const names = [];
    const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, n) => (names.push(n), '([^/]+)')) + '$');
    const hit = re.exec(pathname);
    if (hit) return { handler, params: Object.fromEntries(names.map((n, i) => [n, decodeURIComponent(hit[i + 1])])) };
  }
  return null;
}

// Public in the real middleware too: the session probe answers {session:null} when signed out.
// The device-auth routes are public by nature: they are how a signed-out app gets a token.
const PUBLIC = new Set(['/api/auth/session', '/api/auth/device/start', '/api/auth/device/token']);

/**
 * @param {{ accessTtlSeconds?: number, now?: () => number, quotaExhausted?: boolean,
 *           partSizeBytes?: number, minPartBytes?: number, maxBytes?: number }} [options]
 *   accessTtlSeconds: lifetime of issued access tokens (spec: 900); tests shorten it.
 *   partSizeBytes / minPartBytes: spec says 8 MiB / 5 MiB; tests shrink them to keep uploads small.
 *   quotaExhausted: native create and generate-document answer the flat 402 quota body.
 */
export function createMockServer(options = {}) {
  const opts = {
    accessTtlSeconds: options.accessTtlSeconds ?? 900,
    now: options.now ?? Date.now,
    quotaExhausted: options.quotaExhausted ?? false,
    partSizeBytes: options.partSizeBytes ?? 8 * MIB,
    minPartBytes: options.minPartBytes ?? 5 * MIB,
    maxBytes: options.maxBytes ?? 500 * MIB,
  };
  const state = freshState(opts);
  const routes = [...buildRoutes(), ...buildAuthRoutes(state, opts.accessTtlSeconds, opts.now)];
  return createServer(async (req, res) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, If-Match, If-None-Match, X-Spreix-Client');
      res.setHeader('Access-Control-Expose-Headers', 'ETag, Retry-After');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Max-Age', '600');
    }
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

    const url = new URL(req.url ?? '/', 'http://mock');

    // Mock-only stand-in for S3 presigned part URLs: authenticated by the URL itself, returns the part's ETag.
    const s3 = /^\/__mock_s3\/([^/]+)\/([^/]+)\/(\d+)$/.exec(url.pathname);
    if (s3 && req.method === 'PUT') {
      const n = state.native.get(s3[1]);
      if (!n || n.uploadId !== s3[2] || n.state !== 'uploading') return json(res, 403, { error: 'AccessDenied' });
      let buf;
      try { buf = await readRaw(req, opts.maxBytes + 1); } catch { return json(res, 413, { error: 'EntityTooLarge' }); }
      const etag = `"${createHash('md5').update(buf).digest('hex')}"`;
      n.parts.set(Number(s3[3]), { size: buf.length, etag, body: buf });
      res.writeHead(200, { ETag: etag, 'Access-Control-Expose-Headers': 'ETag' });
      return res.end();
    }

    const bearer = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
    const issued = bearer ? state.auth.access.get(bearer) : undefined;
    const authed = bearer === MOCK_DEVICE_TOKEN || Boolean(issued && issued.expiresAt > opts.now() && !state.auth.revokedFamilies.has(issued.familyId));
    if (!authed && !PUBLIC.has(url.pathname)) return json(res, 401, { error: { code: 'E2001', message: 'Authentication required' } }); // byte-for-byte what production returns today
    if (!authed && url.pathname === '/api/auth/session') return json(res, 200, { session: null });

    // Mock of GET /api/export/:id?format=... : a file download (not an envelope) with Content-Disposition, owner-only.
    const exp = /^\/api\/export\/([^/]+)$/.exec(url.pathname);
    if (exp && req.method === 'GET') {
      if (!state.recordings.some((r) => r.id === exp[1])) return json(res, 404, { error: { code: 'E3101', message: 'Recording not found' } });
      const format = url.searchParams.get('format') ?? '';
      const files = {
        'transcript-txt': ['text/plain; charset=utf-8', 'transcript.txt', 'Speaker 1: Thanks everyone for joining.\n'],
        'transcript-md': ['text/markdown; charset=utf-8', 'transcript.md', '# Transcript\n\n**Speaker 1:** Thanks everyone for joining.\n'],
        markdown: ['text/markdown; charset=utf-8', 'minutes.md', '# Minutes\n\n- Keep the starter plan\n'],
        pack: ['application/zip', 'pack.zip', Buffer.from([0x50, 0x4b, 0x05, 0x06, ...new Array(18).fill(0)])],
        pdf: ['application/pdf', 'minutes.pdf', Buffer.from('%PDF-1.4\n%mock\n')],
        docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'minutes.docx', Buffer.from([0x50, 0x4b, 0x05, 0x06, ...new Array(18).fill(0)])],
        'transcript-docx': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'transcript.docx', Buffer.from([0x50, 0x4b, 0x05, 0x06, ...new Array(18).fill(0)])],
      };
      const f = files[format];
      if (!f) return json(res, 400, { error: { code: 'E1001', message: `Unknown export format: ${format}` } });
      const bytes = Buffer.isBuffer(f[2]) ? f[2] : Buffer.from(f[2]);
      res.writeHead(200, { 'Content-Type': f[0], 'Content-Disposition': `attachment; filename="${f[1]}"`, 'Content-Length': bytes.length, 'Access-Control-Expose-Headers': 'Content-Disposition' });
      return res.end(bytes);
    }

    const found = matchRoute(routes, req.method ?? 'GET', url.pathname);
    if (!found) return json(res, 501, { error: { code: 'E5001', message: 'Not mocked', context: { method: req.method, path: url.pathname } } });

    let body = null;
    if (['POST', 'PUT', 'PATCH'].includes(req.method ?? '')) {
      const raw = await readRaw(req, 2 * MIB).catch(() => null);
      body = raw ? parseJson(raw) : null;
      if (body === null) return json(res, 400, { error: { code: 'E1013', message: 'Invalid JSON format' } });
    }
    const result = found.handler({ state, url, params: found.params, body, headers: req.headers, req });
    if (result.status === 302) { res.writeHead(302, result.headers); return res.end(); }
    return json(res, result.status, result.body, result.headers);
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT ?? 8799);
  createMockServer().listen(port, () => console.log(`spreix contract mock on :${port} (token: ${MOCK_DEVICE_TOKEN})`));
}
