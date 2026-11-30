# 01. Device authentication (M1)

Goal: let a native app that is not on the web app's origin hold a revocable credential, so **every existing cookie-only
endpoint works for it unchanged**. Standard used: OAuth 2.0 authorization code with PKCE for native apps
(RFC 8252, RFC 7636), short-lived access token + rotating refresh token (RFC 6749 §6, OAuth 2.0 Security BCP).

Flag: `DEVICE_AUTH_ENABLED` (default `false`). Required secret when enabled: `DEVICE_TOKEN_SECRET` (≥ 32 random bytes,
base64). If the flag is on and the secret is missing or short, the process must **refuse to start the feature** (log an
error once and treat the flag as off) rather than sign with a weak key.

## 1. Why not reuse what exists

| Existing mechanism | Why it does not fit |
|---|---|
| Cookie `meeting_bot_session` | Not sent cross-origin by a native shell; stored in a WebView (no keychain); a 30-day token with no rotation. |
| `sk_…` API keys (`requireApiAuth`) | Org-integration credentials, minted by a signed-in web user, not per device; `/api/v1` exposes a subset of the data the app needs; read-write to the whole owner scope with no refresh/rotation. |
| Clerk native SDKs | Target Expo/React Native, not Capacitor/Electron. Clerk-as-OAuth-provider is documented as not intended for signing users into your own app. |

The design keeps Clerk exactly where it is (the web sign-in) and adds a thin OAuth layer **in front of the existing
session system**: a native login ends with a normal `Session` row, so revocation, audit, "sign out everywhere" and the
Clerk webhooks work without modification.

## 2. Data model (see `migration.sql`)

`sessions` gains nullable/defaulted columns; a new `device_auth_codes` table holds one-time authorization codes.

```prisma
model Session {
  // …existing fields unchanged…
  kind              String    @default("web") @db.VarChar(16)   // 'web' | 'device'
  deviceName        String?   @map("device_name") @db.VarChar(120)
  platform          String?   @db.VarChar(16)                   // ios | android | mac | windows
  appVersion        String?   @map("app_version") @db.VarChar(32)
  previousTokenHash String?   @map("previous_token_hash") @db.VarChar(64) // sha256 hex of the last refresh token
  rotatedAt         DateTime? @map("rotated_at") @db.Timestamptz

  @@index([previousTokenHash])
}

model DeviceAuthCode {
  id            String    @id @default(uuid()) @db.Uuid
  codeHash      String    @unique @map("code_hash") @db.VarChar(64)
  userId        String    @map("user_id") @db.Uuid
  codeChallenge String    @map("code_challenge") @db.VarChar(128)
  redirectUri   String    @map("redirect_uri") @db.VarChar(512)
  platform      String    @db.VarChar(16)
  deviceName    String?   @map("device_name") @db.VarChar(120)
  expiresAt     DateTime  @map("expires_at") @db.Timestamptz
  consumedAt    DateTime? @map("consumed_at") @db.Timestamptz
  createdAt     DateTime  @default(now()) @map("created_at") @db.Timestamptz
  user          User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  @@index([expiresAt])
  @@map("device_auth_codes")
}
```

`User` gains the back-relation field `deviceAuthCodes DeviceAuthCode[]` (Prisma relation only; no column).

A device session is **one `Session` row** (`kind = 'device'`, `clerk_session_id = NULL`). Refresh rotation updates the row
in place: `session_token` ← sha256(new refresh token), `previous_token_hash` ← the old value.

## 3. Credentials

| Credential | Format | Lifetime | Stored |
|---|---|---|---|
| Authorization code | `sdc_` + 32 random bytes base64url | 60 s, single use | `device_auth_codes.code_hash` = sha256 hex |
| Refresh token | `sdr_` + 32 random bytes base64url | idle 90 days, sliding (`DEVICE_SESSION_IDLE_DAYS`, default 90); no absolute cap | `sessions.session_token` = sha256 hex (same column and meaning as a cookie token's hash) |
| Access token | `sdt_` + `base64url(payload)` + `.` + `base64url(HMAC-SHA256(secret, payload))` where `payload = {"v":1,"sid":"<session uuid>","sub":"<user uuid>","iat":<s>,"exp":<s>}` | 900 s (`DEVICE_ACCESS_TTL_SECONDS`, default 900, min 60, max 3600) | not stored |

The distinct prefixes make every credential recognizable: cookie tokens are bare UUIDs (`rate-limit-identity` and
middleware validate that shape), API keys are `sk_…`, device credentials are `sdc_/sdr_/sdt_`.

Comparing signatures uses `crypto.timingSafeEqual`. Raw tokens never touch the database or logs.

## 4. Flow

```
App                         System browser                         Spreix web (Next)
 │ 1. code_verifier (48 random bytes), state, code_challenge = S256(verifier)
 │ 2. open ───────────────────▶ GET /api/auth/device/start?code_challenge&code_challenge_method=S256
 │                              &state&redirect_uri&platform[&device_name]
 │                                      │ no web session ─▶ 302 /login?callbackUrl=<this URL>
 │                                      │ (existing Clerk sign-in → /api/auth/clerk-sync → back to <this URL>)
 │                                      │ web session ─────▶ 302 /device/authorize?<same params>
 │                              GET /device/authorize  (page: "Sign in to Spreix on <platform>? as <email>")
 │                              POST /api/auth/device/approve   (same-site cookie + CSRF nonce)
 │                                      │ stores device_auth_codes, ◀── 302 redirect_uri?code=sdc_…&state=…
 │ ◀── custom scheme / loopback ─┘
 │ 3. POST /api/auth/device/token {grant_type:authorization_code, code, code_verifier, redirect_uri}
 │ ◀── {access_token, refresh_token, expires_in, user}
 │ 4. every API call: Authorization: Bearer sdt_…
 │ 5. on 401 (or expiry): POST /api/auth/device/token {grant_type:refresh_token, refresh_token} → new pair
```

## 5. Endpoints

### 5.1 `GET /api/auth/device/start`

Public (Clerk-public already via `/api/auth(.*)`). Validates the authorization request, then forwards to login or the
approval page. **Never** redirects to `redirect_uri` itself.

Query:

| Param | Rule |
|---|---|
| `code_challenge` | required; base64url, 43 chars (S256 of a 32+ byte verifier; accept 43–128 chars) |
| `code_challenge_method` | required; exactly `S256` (`plain` refused) |
| `state` | required; 8–128 chars, `[A-Za-z0-9._~-]` |
| `redirect_uri` | required; must match the allow-list (§7) |
| `platform` | required; `ios` \| `android` \| `mac` \| `windows` |
| `device_name` | optional; ≤ 120 chars, control characters stripped |

Responses: `302` to `/login?callbackUrl=<urlencoded /device/authorize?…>` (no web session) or to `/device/authorize?…`
(web session). `400` `E2014` (bad params) or `E2013` (redirect_uri not allowed), rendered as the standard JSON error
(the browser shows it; there is no safe place to redirect an invalid request, per RFC 6749 §4.1.2.1). `503` `E5011`
when the flag is off. Rate limit bucket `device-auth-start`: 30/min/IP.

The existing login needs **no change**: it already honours `?callbackUrl=` (`app/login/login-content.tsx:74`) and
`clerk-sync` passes it through `safeRedirectPath` (same-origin relative paths only; `/device/authorize?…` qualifies).

### 5.2 Web page `GET /device/authorize` (new UI, the only web UI change)

Server component. Requires a web session (else redirect to login, as above). Re-validates every param exactly as
§5.1. Shows: signed-in email, platform, device name (escaped), what the app will be able to do ("read and record meetings
as you"), and two buttons. **Continue** submits a form `POST /api/auth/device/approve` with the original params plus a
hidden CSRF `nonce` = HMAC(`DEVICE_TOKEN_SECRET`, sessionId ‖ params ‖ 10-minute time bucket). **Cancel** redirects to
`redirect_uri?error=access_denied&state=…`. The page is `Cache-Control: no-store` and sends
`X-Frame-Options: DENY` / CSP `frame-ancestors 'none'` (clickjacking).

An approval page is required (not a silent redirect): without it any link a signed-in user clicks would mint a token
for an attacker-chosen `redirect_uri` that is on the allow-list (e.g. a loopback port an attacker listens on).

### 5.3 `POST /api/auth/device/approve`

Cookie-authenticated web session only (a bearer token must **not** be able to approve more devices: reject with
`E2001` if the request authenticated via bearer or has no cookie). Body (form-encoded): the §5.1 params + `nonce`.

1. Verify nonce (constant-time) and re-validate params and `redirect_uri`.
2. Insert `device_auth_codes` (`expires_at = now + 60 s`).
3. Audit `device.authorize` (`details: { platform, deviceName }`).
4. `302 Location: <redirect_uri>?code=<sdc_…>&state=<state>` (append with `URL`/`searchParams`; never string-concatenate).

Same-site: the request must carry `Origin`/`Sec-Fetch-Site: same-origin`; otherwise `403 E2006`.

### 5.4 `POST /api/auth/device/token`

Public. `Content-Type: application/json` (also accept `application/x-www-form-urlencoded`, per RFC 6749). Responses
always carry `Cache-Control: no-store` and `Pragma: no-cache`. Errors use RFC 6749 §5.2 JSON, **status 400**, except
`429`/`5xx`.

**Grant `authorization_code`**

Request: `{ "grant_type": "authorization_code", "code": "sdc_…", "code_verifier": "…", "redirect_uri": "…",
"platform": "android", "appVersion": "0.1.0", "device_name": "Pixel 9" }` (`redirect_uri` must equal the one the code was
issued for).

Algorithm (one transaction):
1. `codeHash = sha256(code)`; **atomically** claim: `updateMany({ where: { codeHash, consumedAt: null, expiresAt: { gt: now } }, data: { consumedAt: now } })`; if `count !== 1` → `invalid_grant` (a replayed or expired code is indistinguishable from an unknown one). The claim is spent even if a later check fails.
2. Load the row; `base64url(sha256(code_verifier)) === codeChallenge` (constant-time) and `redirect_uri` equal, else `invalid_grant`.
3. Enforce the per-user cap: if the user already has ≥ 20 device sessions, delete the least-recently-active one (audit `device.session.evict`).
4. Create the `Session` (`kind: 'device'`, `expires` = now + `DEVICE_SESSION_IDLE_DAYS` days, `lastActiveAt` now, `clerkSessionId` null, `platform`, `appVersion`, `deviceName`). `expires` **slides forward on every rotation and on every throttled activity touch** (`expires = now + idle days`), so the absolute-expiry check that already exists in `isSessionExpired` never fires before the idle rule does; the idle rule is the authoritative one for device sessions.
5. Respond.

Success `200`:
```json
{ "access_token": "sdt_…", "token_type": "Bearer", "expires_in": 900, "refresh_token": "sdr_…",
  "user": { "userId": "uuid", "email": "…", "name": "…", "avatarUrl": null, "isDemo": false, "isAdmin": false, "impersonating": false, "realEmail": null } }
```
`user` has exactly the shape `GET /api/auth/session` returns today for `session` (BC-7), so the app and the web share one type.

**Grant `refresh_token`**

Request `{ "grant_type": "refresh_token", "refresh_token": "sdr_…" }`.

Algorithm (one transaction, `SELECT … FOR UPDATE` on the matched row so two parallel refreshes serialise):
1. `h = sha256(refresh_token)`.
2. `row = Session where sessionToken = h and kind = 'device'`.
   - Found and not idle-expired → **rotate**: `previousTokenHash = h`, `sessionToken = sha256(newRefresh)`, `rotatedAt = lastActiveAt = now`, `expires = now + idle days`; respond with the new pair.
   - Not found: `row2 = Session where previousTokenHash = h`. If found → **reuse detected**: delete the session row (revoking the whole device session, current token included), audit `device.session.reuse_detected` (`details: { sessionId, platform }`), respond `invalid_grant`. If not found → `invalid_grant`.
   - Found but idle-expired → delete it, `invalid_grant`.
3. A refresh requires the owning `User` to still exist and not be banned/locked; otherwise delete the session and `invalid_grant`.

Only one previous generation is remembered: replaying a token two rotations old yields an unknown-token `invalid_grant` (it cannot hurt the legitimate device). An at-most-once client crash between "server rotated" and "client stored the new token" also surfaces as a reuse on the next refresh and ends the session; clients must persist the new refresh token **before** using the new access token (the Spreix apps do, and their tests pin it).

Errors:

| `error` | When |
|---|---|
| `invalid_request` | missing/malformed fields |
| `invalid_grant` | unknown/expired/used code, PKCE mismatch, redirect mismatch, unknown/expired/replayed refresh token |
| `unsupported_grant_type` | anything else |

Rate limit bucket `device-auth-token`: 30/min/IP (the endpoint is anonymous, so the existing IP identity applies).
Audit: `device.session.create`, `device.session.refresh` (sampled: write at most once per hour per session to avoid
log flood), `device.session.reuse_detected`.

### 5.5 `DELETE /api/auth/device/current`

Bearer-authenticated (device access token). Deletes the caller's own `Session` row; audit `device.session.revoke`.
`200 { "data": { "revoked": true } }`. A cookie caller gets `400 E1001` ("no device session on this credential"):
web users revoke devices through `DELETE /api/auth/sessions/[id]`.

### 5.6 Existing `GET /api/auth/sessions` and `DELETE /api/auth/sessions[/id]`

Unchanged contracts. Additive only: each list item gains `kind`, `deviceName`, `platform`, `appVersion` (the web UI
ignores unknown fields), and device sessions appear in the list so a user can revoke a lost phone. **This is the one
deliberate user-visible change** to existing web behaviour, and it is gated by `DEVICE_AUTH_ENABLED`. Items for `web`
sessions have `kind: "web"` and null device fields.

## 6. Making existing endpoints accept the token (the change that matters)

Today `getSessionUserId()` → `getSession()` → `resolveRealSession()` reads only the cookie (`lib/session.ts`). The
change is confined to `resolveRealSession()`:

```ts
async function resolveRealSession(): Promise<RealSession | null> {
  const cookieStore = await cookies();
  const cookieToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (cookieToken) {
    // EXACTLY the existing code path, untouched (BC-2).
    return resolveCookieSession(cookieToken);
  }
  if (!deviceAuthEnabled()) return null;               // BC-14: flag off ⇒ today's behaviour
  return resolveBearerSession();                       // new
}

async function resolveBearerSession(): Promise<RealSession | null> {
  let header: string | null = null;
  try { header = (await headers()).get('authorization'); } catch { return null; } // no request scope
  const token = parseDeviceAccessToken(header);       // 'Bearer sdt_…' only; null for anything else (BC-3, BC-4)
  if (!token) return null;
  const claims = verifyAccessToken(token);            // HMAC (timingSafeEqual), v === 1, exp > now − 30 s skew
  if (!claims) return null;
  const row = await prisma.session.findUnique({
    where: { id: claims.sid }, include: { user: true },
  });
  if (!row || row.kind !== 'device' || row.userId !== claims.sub) return null;  // revoked ⇒ immediate
  if (isDeviceSessionExpired(row, now)) { await prisma.session.deleteMany({ where: { id: row.id } }); return null; }
  await touchActivity(row);                           // same 5-minute throttle as cookies
  return { sessionId: row.id, userId: row.userId, email: row.user.email, name: row.user.name,
           avatarUrl: row.user.avatarUrl, isDemo: row.user.isDemo, role: row.user.role };
}
```

Rules:
- **Revocation is immediate**: the signed token is only a cheap pre-filter; the database row decides. Cost is one indexed read, the same as a cookie.
- **No impersonation for devices**: `resolveImpersonation` is only reached for cookie sessions (it needs the `ACT_AS` cookie bound to the real session id). A bearer caller is never "viewing as".
- `getRealSession`, `isImpersonating`, `rejectIfImpersonating`, `requireSessionUserId`, `getCurrentSessionId` keep their meaning; `getCurrentSessionId` additionally returns the device session id for bearer callers (it is used to flag "this session" in the list).
- `isSessionExpired(session, now)` keeps its signature and behaviour. A sibling `isDeviceSessionExpired` implements `now − lastActiveAt > DEVICE_SESSION_IDLE_DAYS`.
- The Clerk-webhook paths `revokeSessionsByClerkSessionId` match nothing for device rows (null `clerk_session_id`), so closing the browser does not log the phone out (BC-6); `revokeAllSessionsForUser`, user deletion (FK cascade) and ban/lock handling remove device rows as well.

### 6.1 Rate-limit identity

`rateLimitIdentity(request)` (used by the middleware before the route runs): after the existing cookie check returns no
live user, **only if** `DEVICE_AUTH_ENABLED` and the request has a well-formed `Bearer sdt_…` whose signature and `exp`
verify, resolve `sid` through the same short in-process cache and return `user:<id>`. Otherwise unchanged (`ip:<addr>`).
Cookie callers: byte-identical behaviour.

### 6.2 What does **not** change

`enforceReadOnlyWhileViewingAs` (keys on the `ACT_AS` cookie, which a bearer client never has), `requireLiveSession`
(pages only), the `/api/v1` and MCP key paths, the public share routes.

## 7. Redirect-URI allow-list

RFC 8252 prefers verified `https://` links (iOS Universal Links, Android App Links) for native apps on phones, with a
private-use custom scheme as the fallback (§7.1) and loopback redirects for desktop (§7.3). Decision of 2026-10-20: the
backend accepts exactly these forms and nothing else:

| Form | Accepted for | Rule |
|---|---|---|
| `com.spreix.notetaker://auth` | all platforms | built in; exact match. What the apps use today. |
| `http://127.0.0.1:<port><path>` | `platform ∈ {mac, windows}` | RFC 8252 §7.3: any port ≥ 1024; host exactly `127.0.0.1` or `[::1]`, never `localhost`; scheme and path exact, only the port is ignored. |
| any exact `https://` URI in env `DEVICE_AUTH_REDIRECT_URIS` (comma-separated) | all platforms | unset or empty ⇒ no https redirect is accepted. Proposed value once hosted: `https://notetaker.spreix.com/app/auth`. |

The server compares `redirect_uri` **exactly** (after URL normalisation: lower-case scheme and host, no fragment, no userinfo, no
default port), except the port of a loopback URI. The `redirect_uri` sent to `/authorize` must be **echoed unchanged** at
`POST /api/auth/device/token`. Everything else (other schemes, other hosts, fragments, userinfo, `javascript:`, `//evil`) → `E2013`.
In non-production (`NODE_ENV !== 'production'`) `http://localhost:*` is also accepted for browser development.

Custom-scheme redirects can be claimed by another app on the same device (Android); PKCE makes an intercepted code
useless without the verifier, and the code is single use with a 60 s life.

**Status of the apps (2026-10-21): App Links and Universal Links are NOT implemented in any app.** The apps use the custom scheme
until the https links are hosted (§12) and verified on a real device; only then will they switch phones to the https URI, keeping
the custom scheme as the fallback.

## 8. CORS

Needed because a native shell is cross-origin to the API (`capacitor://localhost`, `https://localhost`,
`capacitor-electron://localhost`). Implemented once in `src/middleware.ts` around the existing handler, so every
`/api/*` response path is covered.

- Env `NATIVE_APP_ORIGINS` = `capacitor://localhost,https://localhost,capacitor-electron://localhost` (exact match; empty ⇒ feature off).
- Only when the request has an `Origin` header **in that list**: add `Access-Control-Allow-Origin: <that origin>`, `Vary: Origin`, `Access-Control-Expose-Headers: ETag, Retry-After, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset`. For `OPTIONS` preflight additionally answer `204` with `Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS`, `Access-Control-Allow-Headers: Authorization, Content-Type, If-Match, If-None-Match, X-Spreix-Client`, `Access-Control-Max-Age: 600`.
- **Never** `*`, **never** `Access-Control-Allow-Credentials` (the apps use bearer tokens, not cookies).
- Any other `Origin`, or none: the response is exactly what it is today (BC-8).
- If Cloudflare/Caddy also sets CORS headers, remove one source; two sources produce duplicate `Access-Control-Allow-Origin` and browsers reject it.

## 9. Optional: minimum app version (can ship later)

The apps send `X-Spreix-Client: <platform>/<semver>`. If `MIN_APP_VERSION_<PLATFORM>` is set and the header is present
and lower, answer `426` `E2015` for `/api/*` except the token endpoint. Requests without the header are never gated, so
existing clients are unaffected (BC-14).

## 10. Threat model (summary)

| Threat | Mitigation |
|---|---|
| Authorization-code interception (another app registers the scheme) | PKCE S256; single-use 60 s code; `state` binding in the app |
| Open redirect / code sent to attacker | exact-match allow-list; `start` never redirects to `redirect_uri` for invalid requests; approval page |
| Authorization request forgery (link that signs a user in) | approval page + CSRF nonce + `Sec-Fetch-Site` |
| Stolen refresh token | rotation + reuse detection revokes the device session; stored hashed; keychain on device |
| Stolen access token | 15-minute life; immediate revocation via row lookup |
| Token brute force | 256-bit random; per-IP rate limit on the token endpoint |
| Token in logs | never logged; `Cache-Control: no-store` on token responses |
| Cross-device lockout via web sign-out | device sessions carry no `clerk_session_id` (BC-6) |
| Unbounded sessions | cap of 20 per user, LRU eviction, audited |
| Downgrade to weak PKCE | `plain` refused |

## 11. Tests required (also listed in `08-test-plan.md`)

Unit: token sign/verify (tamper, wrong secret, expired, wrong `v`, alg confusion impossible because there is no alg
header); `parseDeviceAccessToken` rejects `sk_…`, cookies, malformed; PKCE check; redirect allow-list (table of ≥ 20
URIs incl. `//evil`, `javascript:`, userinfo, `localhost`, uppercase scheme); rotation + reuse; per-user cap.
Integration (real Postgres): full flow; parallel refresh (one wins, the other gets a consistent result with no spurious
revocation); expired code; replayed code; user deleted mid-session; `DELETE /api/auth/sessions` removes devices; Clerk
`session.ended` leaves devices alone. Compatibility: BC-2, BC-3, BC-4, BC-6, BC-7, BC-8, BC-9, BC-14 (see test plan).
Tenancy: a device token for user A cannot read user B's recording (404), across a sample of 10 existing routes.

## 12. Values the backend needs for `/.well-known` files

For hosting `/.well-known/apple-app-site-association` and `/.well-known/assetlinks.json` so the https redirect in §7 can be
verified. Nothing here is live yet. Status 2026-10-21.

| Item | Value | Status |
|---|---|---|
| iOS bundle id | `com.spreix.notetaker` | final |
| Apple Team ID (AASA `appID` = `<TeamID>.com.spreix.notetaker`) | none | **PENDING (owner action)**: no Apple Developer account yet |
| Android package name | `com.spreix.notetaker` | final |
| Android SHA-256, DEBUG (`~/.android/debug.keystore`, alias `androiddebugkey`, valid until 2056-02-23) | `DA:85:D7:FE:D5:02:D3:A1:B6:5A:98:94:B1:FD:EF:51:E8:43:93:40:F8:39:F5:BF:04:3D:E1:F4:DE:DB:14:0C` | a per-developer-machine key, so it verifies only builds signed by that keystore |
| Android SHA-256, RELEASE | none | **PENDING**: no release keystore exists; created when signing is set up. With Play App Signing, Google's key gives a second fingerprint to add to `assetlinks.json` |
| https redirect URI | `https://notetaker.spreix.com/app/auth` | proposed |

Canonical host (backend and owner decision, 2026-10-20): **`https://notetaker.spreix.com`** (production, Clerk and the verified email
domain are on `spreix.com`). `spreix.xyz` names belong to the old stage/MCP setup and nothing here builds on them. Universal and App
Links verify only for the exact host that serves the `/.well-known` files, so `DEVICE_AUTH_REDIRECT_URIS` must contain exactly
`https://notetaker.spreix.com/app/auth`. The apps do not use App Links or Universal Links yet (§7).

## 13. Client rules for refresh and code exchange (from the backend team, 2026-10-21; implemented in `src/auth/device-auth.ts`)

- Always send `redirect_uri` at the code exchange, the exact string sent to authorize (the app stores it with the pending sign-in). `client_id` is accepted and ignored.
- Save the new refresh token BEFORE using the new access token (a crash between the two must not lose it).
- `invalid_grant` with `reason: refresh_superseded`: a parallel refresh rotated the token within the server's 10 s grace. This is NOT a sign-out: if the stored refresh token is newer than the one sent, retry once with it; otherwise keep the session and try again on the next call.
- `invalid_grant` with `reason: refresh_reused` (or any other invalid_grant: revoked, expired, unknown): the session is over; clear it and ask the person to sign in again.
- 5xx, 429 and network errors never sign the person out.
The mock server reproduces the 10 s grace (`refresh_superseded`, then `refresh_reused`) and requires `redirect_uri` at the exchange.
