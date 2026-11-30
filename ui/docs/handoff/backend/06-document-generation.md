# 06. Document generation and agent suggestion (M4)

The v2 recording page calls `'use server'` actions that cannot run in a static app bundle. The apps replace them with
REST. Three already have REST equivalents (verified against the handlers); two need new endpoints, specified here.

## 1. Mapping

| Server action the UI calls | REST | Status |
|---|---|---|
| `retryAnalysis(recordingId)` → `{ success, analysisId }` / quota | `POST /api/recordings/:id/rerun-analysis` → `{ success, message, analysisId }`; `402` flat quota body | EXISTS, no change |
| `getAgents()` | `GET /api/agents` → array | EXISTS. *Verify it applies `visibleAgentsWhere(userId)` like the action does (system catalogue + the caller's own agents, never another user's prompts).* |
| `getGeneratedDocuments(recordingId)` | `GET /api/generated-documents?recordingId=` → `{ success, data }` (owner-scoped through `recording.userId`) | EXISTS, no change |
| `generateDocument(recordingId, agentId, additionalContext?)` | **`POST /api/recordings/:id/generate-document`** | NEW (§2) |
| `suggestBestAgent(recordingId)` | **`GET /api/recordings/:id/suggested-agent`** | NEW (§3) |

`createAgent/updateAgent/deleteAgent` are not used by any shipped v2 page and are not replaced.

## 2. `POST /api/recordings/:id/generate-document`

**Why not `POST /api/agents/:id/run`:** that route creates an asynchronous worker `AgentRun`. The action is
synchronous: it runs `executeAgentGeneration` and returns the finished document in the same call, and the UI renders it
immediately. The new route keeps that contract. The two must share the generation core (`lib/agents/generation.ts`) so a
document is identical whichever route made it (the action's own comment says the same).

Auth/ownership: `getSessionUserId()`; recording via `findFirst({ id, userId, deletedAt: null })` (`404 E3101`); agent via
`findFirst({ id: agentId, ...visibleAgentsWhere(userId) })` (`404 E3601`).

Request (strict zod): `{ "agentId": uuid, "additionalContext"?: string ≤ 4000 }`.

Steps (mirroring `app/actions/agents.ts`):
1. Ownership checks above.
2. `checkAndConsume(await resolveBillingOrgId({ resourceOrgId: recording.organizationId, userId }), 'aiAction')`; refused → `402` with `quotaErrorPayload(new QuotaExceededError(quota))` (the flat legacy body: `{ error, code: "QUOTA_EXCEEDED", quota: { kind, plan, limit, used, upgradeUrl } }`).
3. `executeAgentGeneration({ recordingId, agentId, additionalContext })` → `{ documentId, wasTruncated }`.
4. Load the `GeneratedDocument`.
5. **Refund on failure**: if step 3 throws, `refundUsageChargeQuietly(quota.charge)` before answering `500 E3602`. (The action did not refund; `lib/analysis/rerun.ts` does for the analogous case. A user should not pay for a generation that produced nothing. This is a deliberate improvement confined to the new route.)
6. Audit `recording.document.generate` (`details: { agentId, wasTruncated }`).

Response `200`: `{ "data": { "document": { …GeneratedDocument scalar fields… }, "wasTruncated": false } }`.

Duration: generation can take tens of seconds. Declare `export const maxDuration = 120` (check the hosting limit) and the apps use a 120 s client timeout (the web client's default 30 s fetch timeout does not apply to this call in the apps).

Errors: `400 E1001/E1003` (bad body or id), `401`, `402`, `404 E3101/E3601`, `409 E3123` (no completed analysis/transcript), `500 E3602`, `503 E5011`.
Rate limit: existing `write-ops` (30/min) is sufficient; generation is quota-metered.

## 3. `GET /api/recordings/:id/suggested-agent`

Replaces `suggestBestAgent`. Behaviour identical to the action:
1. Owner-scoped recording (`404 E3101`).
2. If `Recording.suggestedAgentId` is set → `200 { "data": { "agentId": "<id>" } }` (cache hit, no LLM call).
3. Else if no LLM provider is configured → `503 E5011` (the action returned `{ success:false, error:'No LLM provider configured' }`).
4. Else take the effective transcript text of the latest analysis (`getEffectiveFullText`); none → `409 E3123`.
5. Pick among `isSystem` agents with the same prompt/parsing as the action; persist `suggestedAgentId`; `200 { "data": { "agentId" } }`. No suitable agent → `404 E3601`.

Not quota-charged (parity with the action). The client calls it once per recording view; the cache makes repeats free.

## 4. Front-end changes in the main web app

None required: the main web app keeps using its server actions. When the apps' REST route exists, the main app *may*
migrate to it, but that is optional and not part of this work.

## 5. Tests required

Golden: the new route's document equals the action's for the same inputs (shared core). Quota: 402 body byte-equal to
`quotaErrorPayload`; one `aiAction` charged on success; refunded on `executeAgentGeneration` failure. Tenancy: two
tenants (recording, agent, and a private custom agent of another user ⇒ `404 E3601`). Suggested agent: cache hit makes
no LLM call; provider missing ⇒ 503; not charged.
