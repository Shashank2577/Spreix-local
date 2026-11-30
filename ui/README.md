# spreix-notetaker-apps

Spreix 2.0 client apps (iOS, Android, Mac, Windows) from one React codebase.
The main repo (`../spreix-notetaker`) is a **read-only reference**: nothing here writes to it.

## Run

```bash
npm install
cd electron && npm install && cd ..
npm run mock                      # contract mock on :8799 (token: mock-device-token)
npm run dev                       # web dev server on :5173, proxies /api to the mock
# Desktop shell against the dev server (HMR):
CAP_DEV_URL=http://localhost:5173 npx cap sync @capawesome/capacitor-electron
VITE_API_BASE_URL=http://localhost:5173 VITE_ALLOW_INSECURE_TOKEN_STORE=true npm run dev   # restart dev with these
npx cap run @capawesome/capacitor-electron
npm test && npm run typecheck && npm run build
```
Recorder spike page: `#/spike/recorder`. Sign in against the mock: unset `VITE_DEV_DEVICE_TOKEN` (it skips sign-in on the dev server) and click **Sign in**.

## Layout
- `src/app/v2, components, hooks, lib/*, styles/v2` – **ported, generated** by `npm run sync:ui` (do not hand-edit; re-run to refresh).
- `src/app-shell, src/shims, src/native, src/lib/http.ts` – ours: routing (hash router, solves the `[id]` routes), Next shims, runtime detection, the one API door.
- `plugins/spreix-recorder` – recorder plugin contract + web (throws) + desktop (helper process) implementations.
- `mock-server/` – contract mock mirroring real handler shapes; unmocked paths answer 501.
- `docs/handoff/backend-changes.md` – the backend deliverable.

## Status (2026-10-20)

Everything below ran against the **contract mock** (`mock-server/`), never the real backend. The real backend does not
have the endpoints the apps need yet (production returns 404 for `/api/auth/device/*`); see `docs/handoff/backend/`.

### Verified (ran it)
- **Automated:** 316 tests (unit, UI with React Testing Library, and integration against the contract mock); `tsc --noEmit` clean; `vite build` OK.
- **Web at 390 px:** all 21 ported v2 routes mount; sign-in and sign-out (incl. server-side revocation) work end to end.
- **Android emulator (Pixel 9 Pro XL, API 36):**
  - Sign in through Chrome Custom Tab and the `com.spreix.notetaker://auth` deep link; refresh token in Keystore-backed storage, survives force-stop and reinstall.
  - **Recorder:** consent notice gates Start; foreground-service recording (clock, level meter); Stop saves to the on-device queue; the upload engine sends it through the native uploader; the recording exists on the server (status `processing`, source `mobile`, duration and size match).
  - **Offline:** recording with the network off keeps the file, shows "Will retry automatically" with the real error, and uploads by itself when the network returns.
  - Earlier plugin-level runs: real audio (valid AAC m4a, not silent), incoming-call interruption/resume (emulated), force-kill recovery, path-traversal/forged-URL/dead-host refusals.
  - **Speaker naming:** sheet lists speakers with talk time and a sample quote; choosing a person is stored on the server; the recording page then shows the new name.
  - **Notes:** typing autosaves to the server; a change made elsewhere produces a conflict screen showing both versions; "Keep both" stores both, verified on the server.
- **Mac:** Electron dev shell, and a packaged **unsigned** DMG/zip (scheme registered, mic usage strings, bundled UI and plugins).
- **Backend migration** applies cleanly on a copy of the real 43-migration baseline (scratch Postgres), idempotent, no drift.

### NOT verified
- **A real phone, a real call, Bluetooth routing.** Emulator only (telephony emulated).
- **iOS.** Xcode is not installed; no iOS project exists.
- **Windows.** Nothing run; the helper is not written.
- **Desktop real audio capture.** The Mac/Windows helper is a stub that captures nothing; Electron deep link and `safeStorage` have not been exercised in a real shell; the production Electron bundle was not run against an https backend.
- **Anything against the real backend.** Endpoints in `docs/handoff/backend/` are specs plus a mock; none is implemented server-side.
- **Release pipeline on GitHub.** CI jobs fail to start until the account's GitHub billing is fixed; workflows were linted locally only. Store submission, code signing and notarisation are not done.
- First-run permission prompts on Android (the tests pre-grant the microphone and notification permissions).
- The speaker and notes screens have not been checked at other phone widths or with a screen reader.

### Findings / risks
- **Dev loop gotcha:** an Android APK synced without `CAP_DEV_CLEARTEXT=1` cannot reach the plain-http mock (the https WebView blocks it as mixed content); sign-in then fails with "Failed to fetch". Always `CAP_DEV_CLEARTEXT=1 cap sync android` for the emulator loop. Never set it for a build that leaves the machine.
- The ported **Talk time** card shows the diarization label ("Speaker 1") even after a speaker is named, although the server's talk-time endpoint returns the display name. That is the main web app's own rendering (read-only here); fix it in the main repo.
- Ported home header squeezes the greeting on phones (the main repo's `components/v2/topbar.tsx`); parked for discussion.
- Gradle's wrapper cannot download its distribution from this machine; run a manually unzipped `gradle` instead.
- `@capacitor-community/electron`-style platform (`@capawesome/capacitor-electron` 0.2.2) has no plugin-authoring guide; a plugin boot failure leaves the process alive with no window.
- My dev servers use :5173 and :8799 (:8787 is used by something else here).
