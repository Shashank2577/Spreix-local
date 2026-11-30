# Building the Windows app

## From a Mac (what produced `Spreix-0.1.0-preview.1-windows-x64-setup.exe`)

NSIS installers CAN be built on a Mac (electron-builder downloads NSIS and 7-Zip for it; no Wine was needed). Steps, from the repo root:

```bash
# 1. production web bundle (the explicit empty VITE_DEV_DEVICE_TOKEN is required: the build refuses dev tokens)
VITE_DEV_DEVICE_TOKEN= VITE_API_BASE_URL=https://notetaker.spreix.com VITE_WEB_APP_URL=https://notetaker.spreix.com \
VITE_APP_VERSION=0.1.0-preview.1 ./node_modules/.bin/vite build --outDir /tmp/webdist

# 2. stage it into the Electron project (what `cap sync` does) and make sure no dev server URL is baked in
rm -rf electron/app && cp -R /tmp/webdist electron/app
printf '{\n  "appId": "com.spreix.notetaker",\n  "appName": "Spreix",\n  "webDir": "dist"\n}\n' > electron/generated/capacitor.config.json

# 3. Windows capture helper (C#, needs the .NET 8+ SDK) and plugin vendoring
node electron/scripts/build-helper.cjs --win
cd electron && ../node_modules/.bin/capacitor-electron vendor

# 4. installer
CSC_IDENTITY_AUTO_DISCOVERY=false ./node_modules/.bin/electron-builder --config electron-builder.config.js \
  --win nsis --x64 -c.directories.output=/tmp/winout -c.extraMetadata.version=0.1.0-preview.1
```

Output: `Spreix-<version>-windows-x64-setup-UNSIGNED.exe` (the config labels unsigned builds on purpose).

## On the Windows laptop

```powershell
git pull
npm ci; cd electron; npm ci; cd ..
# same env vars as above (PowerShell: $env:VITE_API_BASE_URL='https://notetaker.spreix.com'; $env:VITE_DEV_DEVICE_TOKEN=''; ...)
npm run build            # production web bundle into dist\
npx cap sync @capawesome/capacitor-electron
cd electron
npm version 0.1.0-preview.1 --no-git-tag-version --allow-same-version
npm run pack             # tsc, helper (dotnet), vendor, electron-builder  -> electron\dist\*.exe
```

## Portable alternative

`electron-builder ... --win dir` produces `win-unpacked\`; zip it. Run `Spreix.exe` from anywhere; at every launch the app registers
`com.spreix.notetaker://` for the current user (HKCU) pointing at that exe, so sign-in works without an installer. Moving the folder
fixes itself on the next launch. Closing and reopening is needed only if the folder was moved while the app was running.

## Sign-in callback on Windows

The platform runtime (`@capawesome/capacitor-electron`) takes the single-instance lock, calls `app.setAsDefaultProtocolClient` at
launch, reads a cold-start link from argv and, when the browser opens `com.spreix.notetaker://auth?...` while the app runs, Windows starts a
second process whose argv goes to the running instance (`second-instance`) which raises `appUrlOpen`. `scripts/electron-deeplink.test.ts`
pins these pieces. The installer also writes the scheme under `HKCU\Software\Classes` (electron-builder `protocols`).

## What a user sees on first run of an UNSIGNED installer

1. Edge/Chrome may say the file "isn't commonly downloaded": Keep > Keep anyway.
2. Double-click: Windows SmartScreen "Windows protected your PC": click **More info**, then **Run anyway**.
3. The installer asks where to install (per-user, no admin rights needed), then Spreix starts. The first recording asks Windows for nothing
   (no prompt exists), but if Settings > Privacy & security > Microphone > "Let desktop apps access your microphone" is off, the app says so.
4. Antivirus may also scan the 68 MB capture helper; it is unsigned too.
Removing the warnings needs an Authenticode certificate (`WIN_CSC_LINK` / `WIN_CSC_KEY_PASSWORD`, see docs/releasing.md).
