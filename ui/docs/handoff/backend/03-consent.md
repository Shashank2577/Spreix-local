# 03. Consent evidence for native recordings (M2)

Goal: when a person records people with the app, the app shows a recording notice first and the backend **stores proof
that it was shown**, in the same table and UI the bot's meeting-chat notices already use. A recording made with the app
must never read as "no notice was needed".

Flag: `NATIVE_RECORDINGS_ENABLED`. (The *wording* of the notice and which jurisdictions need which wording are product
and legal decisions deferred by the owner; the backend only stores whatever text was shown, verbatim, with a version.)

## 1. What exists today

- Table `recording_consent_notices` (`RecordingConsentNotice`): `recordingId`, `method` (only `meeting_chat` is a valid value in `CONSENT_METHODS`), `status` (`posted|failed`), `platform?`, `botName?`, `message`, `audienceCount?`, `error?`, `noticedAt` (the *bot's* clock), `createdAt` (server).
- Written only by `POST /api/webhooks/recording-consent`, authenticated by the bot's HMAC (`verifyBotCallback`); zod schema `consentNoticePayloadSchema` in `lib/consent.ts`. A user cannot write one.
- `GET /api/recordings/:id` returns `consentNotices[]`; `lib/consent.ts` `summarizeConsent()` turns them into `notified | failed | not_notified | pending | not_applicable`; `ConsentNoticeCard` renders that.
- **The defect this milestone fixes:** `summarizeConsent` returns `not_applicable` for any `source !== 'bot'` (`lib/consent.ts:99`): "No bot in the room (uploaded file)… nobody to notify". For a phone recording of a conversation that is the opposite of the truth.

## 2. Schema (additive, in `migration.sql`)

`recording_consent_notices` gains two nullable columns: `notice_version VARCHAR(32)` and `locale VARCHAR(16)`. Existing
rows keep NULLs. Prisma model gets `noticeVersion String? @map("notice_version") @db.VarChar(32)` and
`locale String? @db.VarChar(16)`.

## 3. `POST /api/recordings/:id/consent`

Auth: any credential `getSessionUserId()` accepts. Recording must be owned (`404 E3101`) **and** have
`source ∈ {mobile, desktop}`. For any other source answer `409 E3003`: evidence for bot recordings comes only from the
HMAC-signed bot webhook; allowing users to attach "consent notices" to bot recordings would let evidence be forged.

Request (strict zod):

| Field | Rule |
|---|---|
| `method` | `"in_app_notice"` (the app displayed the notice and the user confirmed) or `"in_person_attested"` (the user attests that the people present were told) |
| `status` | must be `"posted"`. A client that did *not* show the notice records nothing. |
| `message` | 1–2000 chars; the exact text shown. Stored verbatim (no trimming/normalisation beyond rejecting NUL). |
| `noticeVersion` | 1–32 chars `[A-Za-z0-9._-]`; identifies the wording revision |
| `locale` | optional, BCP-47-ish ≤ 16 |
| `audienceCount` | optional int `0..100000` (people the user says are present) |
| `noticedAt` | ISO datetime from the device clock; must be within ±24 h of server time (clock skew guard) |

Behaviour:
- Insert a row with `method`, `status: 'posted'`, `platform: <device platform from the session or body>`, `message`, `audienceCount`, `noticedAt` (client clock), `noticeVersion`, `locale`. **`createdAt` is the server's clock and is the evidence timestamp**; the UI shows `noticedAt` as "when" but audit and legal exports must prefer `createdAt`.
- Idempotent per `(recordingId, method, noticeVersion)` within 10 minutes: a retry returns the existing row with `200` (a double-tap must not create two pieces of evidence for one acknowledgement).
- Audit `recording.consent_notice.posted` (same action name the bot webhook uses) with `details: { method, noticeVersion, platform, audienceCount, origin: 'client' }`.

Response `201` (or `200` on idempotent replay):
```json
{ "data": { "id": "uuid", "recordingId": "uuid", "method": "in_app_notice", "status": "posted",
  "noticedAt": "ISO", "createdAt": "ISO" } }
```
Errors: `400 E1001/E1010/E1004`; `404 E3101`; `409 E3003`; `503 E5011`. Rate limit: bucket `native-create` (60 / 5 min).

## 4. `lib/consent.ts` changes

```ts
export const CONSENT_METHODS = ['meeting_chat', 'in_app_notice', 'in_person_attested'] as const;
```
The webhook's `consentNoticePayloadSchema` must keep accepting **only** `meeting_chat` (the bot never sends the new
methods): build it from a separate `BOT_CONSENT_METHODS = ['meeting_chat'] as const` so the webhook's validation is
unchanged (BC-10). The new route uses its own schema with the two client methods.

`summarizeConsent`: only the *source branch* changes.

```ts
// before: if ((input.source && input.source !== 'bot') || input.status === 'not_admitted') return not_applicable
const NATIVE_SOURCES = ['mobile', 'desktop'];
const isNative = !!input.source && NATIVE_SOURCES.includes(input.source);
if ((input.source && input.source !== 'bot' && !isNative) || input.status === 'not_admitted') {
  return { state: 'not_applicable', notifiedAt: null, notices };
}
if (input.status === 'joining') return pending;     // unchanged, bot only in practice
return { state: 'not_notified', notifiedAt: null, notices };   // native with no notice row
```
Result matrix (golden tests, left column existing behaviour must not change):

| source | status | notices | state |
|---|---|---|---|
| `bot` | any except `not_admitted`/`joining` | none | `not_notified` *(unchanged)* |
| `bot` | `joining` | none | `pending` *(unchanged)* |
| `bot` | `not_admitted` | none | `not_applicable` *(unchanged)* |
| `upload` | any | none | `not_applicable` *(unchanged)* |
| `url_import` | any | none | `not_applicable` *(unchanged)* |
| any | any | ≥ 1 posted | `notified` *(unchanged)* |
| any | any | only failed | `failed` *(unchanged)* |
| **`mobile`/`desktop`** | any | none | **`not_notified`** *(new)* |
| **`mobile`/`desktop`** | any | ≥ 1 posted | `notified` |

## 5. UI wording (small web change, needed so the card is not wrong)

`ConsentNoticeCard`'s `COPY.notified.body` says "The notetaker posted a recording notice in the meeting chat."; that is
false for an in-app notice. Make the body depend on the posted notice's `method` (default to the existing text for
`meeting_chat`, so bot recordings render exactly as before):

- `in_app_notice`: "The recorder showed a recording notice and the person recording confirmed it before recording started."
- `in_person_attested`: "The person recording confirmed that everyone present was told this conversation was being recorded."

Also `COPY.not_notified.body` ("…in this meeting") may be left as is.

## 6. Interaction with upload

`upload/init` (see `02`) refuses with `409 E3113` until at least one `posted` notice exists, so an app (or a modified
client) cannot upload audio for analysis without leaving consent evidence. The *content* of the evidence is the
client's assertion; the server guarantees only that an assertion was recorded, when (server time), by which
authenticated user and device session.

## 7. Tests required

Golden: the full matrix above (existing rows must equal the pre-change outputs, run before touching the code). Webhook
unchanged: `POST /api/webhooks/recording-consent` rejects `in_app_notice`. New route: ownership (two tenants), refused
for `bot`/`upload` recordings, idempotent replay, clock-skew bound, message stored verbatim (including unicode and
quotes), `createdAt` is server time even when `noticedAt` is spoofed, flag off ⇒ 503. UI: `ConsentNoticeCard` snapshot for
each state, with `meeting_chat` text unchanged.
