# Releasing

All apps are released from this repository as one GitHub Release per version.

```bash
git tag v0.3.0 && git push origin v0.3.0      # or: Actions > Release > Run workflow
```

`.github/workflows/release.yml` then builds **Android**, **macOS** (arm64 + x64) and **Windows** (x64) in parallel,
runs typecheck and tests first, and attaches the files plus `SHA256SUMS.txt` to the release.

## One-time setup

Repository **variables** (Settings → Secrets and variables → Actions → Variables). The workflow refuses to run without them:

| Variable | Meaning |
|---|---|
| `SPREIX_API_URL` | https URL of the backend the apps call |
| `SPREIX_WEB_URL` | https origin of the web app (sign-in page, share links) |

## Signing (optional per platform; without it the build is clearly labelled)

| Platform | Secrets | Without them |
|---|---|---|
| Android | `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` | `…-android-DEBUG-UNSIGNED.apk` (debug-signed; installable for testing only) |
| macOS | `MAC_CSC_LINK` (base64 Developer ID Application .p12), `MAC_CSC_KEY_PASSWORD`, and for notarization `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` | `…-mac-…-UNSIGNED.dmg`: Gatekeeper blocks it (right-click → Open for testers) |
| Windows | `WIN_CSC_LINK` (base64 .pfx), `WIN_CSC_KEY_PASSWORD` | `…-setup-UNSIGNED.exe`: SmartScreen warns |

Any unsigned artifact makes the release a **pre-release** with a warning in its notes.

Generate an Android upload key once and keep it safe (losing it means you cannot update the same app):
`keytool -genkeypair -v -keystore spreix-release.keystore -alias spreix -keyalg RSA -keysize 2048 -validity 10000`
then `base64 -i spreix-release.keystore | pbcopy` into `ANDROID_KEYSTORE_BASE64`.

## Not distributable from a website
- **iOS**: only TestFlight / App Store (or enterprise/ad-hoc provisioning for registered devices). There is no iOS build in this pipeline yet (needs Xcode on the machine that builds it).

## Verified / not verified
- Verified locally: the unsigned macOS DMG/zip build, launch, register `com.spreix.notetaker://`, load the bundled UI and plugins.
- Not verified until the first tagged run: the Windows installer, the Android release/AAB path, signing, notarization, and the publish step.

## Direct distribution without store accounts (what produced 0.1.0-preview.1)

Everything under `release-artifacts/` (git-ignored) was built locally; `scripts/make-download-page.mjs` turns `SHA256SUMS.txt` into a self-contained `index.html` (relative links, no external requests) to drop on any static host together with the files.

- **Android:** a self-generated key kept OUTSIDE the repo (`~/spreix-keys/`: `spreix-release.keystore` + `android-signing.env` with `ANDROID_KEYSTORE_PATH/PASSWORD/ALIAS/KEY_PASSWORD`). BACK IT UP offline: without it nobody can update an installed app. Build: `set -a; . ~/spreix-keys/android-signing.env; set +a`, then `VITE_DEV_DEVICE_TOKEN= VITE_API_BASE_URL=https://notetaker.spreix.com VITE_WEB_APP_URL=https://notetaker.spreix.com VITE_APP_VERSION=<v> vite build && cap sync android && (cd android && gradle assembleRelease -PversionName=<v> -PversionCode=<n>)`. Release cert SHA-256: `17:C0:9B:67:04:F7:58:0B:D9:B2:0A:7C:DA:7B:5F:A7:36:BE:FA:A7:74:D0:B3:26:D5:D6:0F:1D:26:5B:A9:CA`.
- **Production builds refuse to run** if `VITE_DEV_DEVICE_TOKEN` or `VITE_ALLOW_INSECURE_TOKEN_STORE` is non-empty (including from a git-ignored `.env.local`): pass an explicit empty `VITE_DEV_DEVICE_TOKEN=` as above.
- **macOS:** unsigned (ad-hoc) DMG/zip, arm64 + x64, built from a staging copy with no dev-server URL in the baked Capacitor config. Users open it with System Settings > Privacy & Security > Open Anyway (or `xattr -dr com.apple.quarantine`). Not notarised: needs an Apple Developer account.
- **Windows:** unsigned per-user NSIS installer built on macOS (no Wine needed); SmartScreen warns (More info > Run anyway). See `docs/windows-build.md`. The real-machine run is still owed (`docs/windows-helper-test.md`).
- **Checks before publishing:** every checksum re-verified against the files; the bundle contains no `mock-device-token`, `localhost:8799`, `10.0.2.2` or `localhost:5173` and does contain `notetaker.spreix.com`.
- **Do not publish publicly until:** the backend has device sign-in enabled in production (otherwise installs cannot sign in) and the recording-consent wording is final (placeholder today).
