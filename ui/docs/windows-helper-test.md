# Windows capture helper: test on a real Windows PC

The Windows capture helper (`plugins/spreix-recorder/helpers/win`, C# / .NET 8) was written and unit-tested on a Mac. Everything
that touches Windows itself (WASAPI capture and loopback, Media Foundation AAC, Bluetooth, the privacy switch, packaging) has
**never run yet**. This page is the exact procedure to run it once, on the Windows laptop, and what to send back.

Time needed: about 15 minutes, plus 10 minutes for the Bluetooth test.

## What the helper does (so you know what to look for)

* `spreix-capture.exe` speaks the same JSON-lines protocol as the macOS helper. The Electron plugin starts it, sends `start`
  with an `outputPath`, and reads events from it.
* It records two lanes into **one mono AAC file**: the microphone (WASAPI capture of a microphone endpoint) and, in
  `system_audio_and_mic` mode, everything played to a speaker/headphone endpoint (WASAPI **loopback** of a *render* endpoint).
  `auto` means the Windows default input / default output (the "Console" role shown in Settings > System > Sound).
* A wall-clock mixer keeps the file aligned with real time. If a lane has no audio (loopback delivers **no packets at all**
  while nothing plays; a microphone that was unplugged) the file simply holds silence for that stretch.
* While recording it watches for devices being added, removed or becoming the default. If the device in use disappears it
  moves that lane to the new default and tells the app (`inputChanged` / `outputChanged` with `gapMs`, `devicesChanged`). If
  no device is left it says so (`inputChanged` with `input: null` plus `interrupted`) and carries on recording silence until one
  returns (`resumed`). It never goes quiet.
* The file is a fragmented MP4 (`rec-<time>-<id>.m4a.part` while recording, renamed to `.m4a` on a clean stop). A killed helper
  leaves a `.part` that the app's `recoverInterrupted()` turns into a playable `.m4a` (at most about 1 s lost).
* Bluetooth headsets appear as **two** sets of Windows endpoints: `Headset (… Hands-Free AG Audio)` (calls, has the microphone,
  8 or 16 kHz) and `Headphones (… Stereo)` (music, 44.1/48 kHz, no microphone). The microphone of a Bluetooth headset is always
  the *Headset* capture endpoint. Opening it makes Windows switch the headset from stereo to hands-free, so the speaker side
  moves too; the helper follows with an `outputChanged`. Expect this and expect lower microphone quality.

## 1. Get the code

```powershell
git clone <repo-url> spreix-notetaker-apps      # first time
cd spreix-notetaker-apps
git pull                                        # every later time
```

## 2. Prerequisites (the script checks them too)

```powershell
node -v          # v22.x
git --version
dotnet --list-sdks   # needs a line starting with 8., 9. or 10.   (Visual Studio Build Tools are not needed for this)
```

If `dotnet` is missing: `winget install Microsoft.DotNet.SDK.8`, then open a new terminal.

## 3. The one-command way (recommended)

```powershell
powershell -ExecutionPolicy Bypass -File plugins\spreix-recorder\helpers\win\test-tools\run-windows-test.ps1
```

It runs steps 4 to 8 below in order, asks you to press Enter before the live session, and saves a transcript. For the Bluetooth
test add `-Bluetooth` (see section 9). Skip to "What to send back" afterwards. Do the manual steps only if the script stops.

## 4. Unit tests of the platform-independent core

```powershell
dotnet test plugins\spreix-recorder\helpers\win\Tests -c Release
```

Expect `Passed!  - Failed: 0` (about 100 tests). A handful that need macOS audio tools are reported as skipped. These do not
touch audio hardware; a failure here is a code bug, not a PC problem.

## 5. Build the helper

```powershell
node electron\scripts\build-helper.cjs
```

This publishes a self-contained single file to `plugins\spreix-recorder\helpers\win\dist\win-x64\spreix-capture.exe`
(about 68 MB; it carries the .NET runtime, so nothing needs installing to run it). ARM64 PCs: set
`$env:SPREIX_WIN_RIDS='win-arm64'` first. The equivalent plain command is:

```powershell
cd plugins\spreix-recorder\helpers\win
dotnet publish Windows\Spreix.Capture.Windows.csproj -c Release -r win-x64 --self-contained -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -o dist\win-x64
```

If SmartScreen or antivirus blocks the unsigned exe: `Unblock-File .\dist\win-x64\spreix-capture.exe`, or allow it once.

## 6. `--list-devices`

```powershell
.\plugins\spreix-recorder\helpers\win\dist\win-x64\spreix-capture.exe --list-devices
```

Expect, in this order: `microphone privacy: granted` (or `denied` with the reason, or `prompt` = could not be determined),
`AAC encoder mono rates that really encode: …` with one line per rate saying `ok (… kbit/s)` or why not, then your inputs and
outputs with `*` marking the defaults, a `kind` (`built_in`, `bluetooth`, `usb`, `wired`, `virtual`, `other`) and the sample rate.
Check by eye that the kinds are right (for example your Bluetooth headset is `bluetooth` and the laptop microphone `built_in`).

## 7. `--selftest-rates` (about 25 s, nothing to do)

```powershell
.\plugins\spreix-recorder\helpers\win\dist\win-x64\spreix-capture.exe --selftest-rates $env:TEMP\spreix-selftest
```

For each device rate 8000, 16000, 24000, 32000, 44100, 48000 it records a synthetic 440 Hz tone for 3 s through the **real**
pipeline (mixer, resampler, Windows AAC encoder, MP4 writer), then decodes the file with Windows Media Foundation and checks
duration, sample rate and level. One JSON line per rate, for example:

```
{"deviceRate":16000,"fileRate":48000,"converted":true,"bitRate":64000,"decodedDurationSec":2.99,"decodedRate":48000,"peak":0.3,"bytes":24580,"ok":true}
```

* `converted: true` is normal: the Windows AAC encoder may only accept 44.1/48 kHz, in which case 8/16/24 kHz headsets are
  converted up with a band-limited resampler before encoding. What matters is `ok: true` on **every** line and the final
  `{"allOk":true}` (exit code 0).
* Open one of the files (`$env:TEMP\spreix-selftest\selftest-16000.m4a`) in any player: it must be a clean steady tone.

## 8. A 60 s live session (mic and system audio)

```powershell
node plugins\spreix-recorder\helpers\win\test-tools\win-session.mjs --secs 60 --mode system_audio_and_mic
```

Talk the whole time and play a YouTube video or music through the default speakers/headphones. It prints the device timeline,
the microphone/system level every 5 s, then decodes the finished file with the helper itself (no ffprobe needed) and prints
duration, RMS per 5 s and silent stretches, and PASS/FAIL checks. Expected: `STARTED` with your default devices, `level` lines
with both `mic` and `system` clearly above 0.01 while you talk and play, a file within 1.5 s of 60 s, no unexplained silent
stretch. Play the resulting `.m4a` and listen: your voice and the video must both be there, in time.

Variants:

```powershell
node ...\win-session.mjs --list                                   # devices and their ids
node ...\win-session.mjs --secs 30 --mode in_person               # microphone only
node ...\win-session.mjs --secs 30 --mode system_audio_and_mic --in "{0.0.1.00000000}.{guid-from-list}" --out "{0.0.0.00000000}.{guid-from-list}"
node ...\win-session.mjs --kill-at 20                              # force-kill test, see below
```

**Kill test** (`--kill-at 20`): the helper is force-killed 20 s in, then the app's own `recoverInterrupted()` adopts the
leftover `.part`. Expect `RECOVERED by the app's recoverInterrupted(): [...]` with a `durationMs` of about 19000-20000 and both
checks PASS. Play the recovered file.

## 9. Bluetooth headset test

1. Pair the headset in Settings > Bluetooth & devices. In Settings > System > Sound set **the headset** as the default for
   both *Output* (`Headphones (… Stereo)` or `Headset`) and *Input* (`Headset (… Hands-Free)`).
   If no Hands-Free input appears: Control Panel > Devices and Printers > the headset > Properties > Services, tick
   *Hands-free Telephony*.
2. Run the script with the cues: `run-windows-test.ps1 -Bluetooth` or
   `node plugins\spreix-recorder\helpers\win\test-tools\win-session.mjs --bt`
3. Talk continuously and keep a video playing the whole 60 s (use the headset's speakers).
4. When the console prints `>>>> NOW: Switch the Bluetooth headset OFF <<<<` (at **25 s**) switch it off (or turn Bluetooth
   off). When it prints `>>>> NOW: Switch the headset back ON <<<<` (at **50 s**) switch it back on and wait for it to reconnect.
5. Expected timeline (times approximate): `STARTED` on the headset (input `kind: bluetooth`, usually 16000 or 8000 Hz), possibly an
   early `OUTPUT CHANGED` when Windows moves the speakers to the hands-free endpoint; at 25 s `devices list changed`, then
   `INPUT CHANGED (disconnected) -> <built-in microphone>` with `gap` well under 2000 ms (or `INPUT CHANGED … NONE` +
   `INTERRUPTED` if you have no other microphone), and `OUTPUT CHANGED` to the laptop speakers; at 50 s the reverse, ending on the
   headset again (`selected`). The final file is about 60 s long with a silent stretch (or a noticeably quieter one) only around the
   switches, and the video audio and your voice present before 25 s, between and after 50 s.

## 10. Microphone privacy test (2 minutes)

1. Settings > Privacy & security > Microphone: turn **off** "Let desktop apps access your microphone" (scroll down).
2. `...\spreix-capture.exe --list-devices` must print `microphone privacy: denied - 'Let desktop apps access your microphone' is turned off …`
3. `node ...\win-session.mjs --secs 5` must stop immediately with `ERROR PERMISSION_DENIED: Microphone access is denied. … Allow it
   under Settings > Privacy & security > Microphone …` and a non-zero helper exit; no file.
4. Turn the switch back **on**, repeat: it records.
   (Also try turning off the top "Microphone access" switch: same error, different reason text.)

## 11. Packaged app check (optional, needs the app build)

```powershell
cd electron; npm ci; npm run pack          # builds the helper, then the NSIS installer in electron\dist
dir electron\dist\win-unpacked\resources\helpers\spreix-capture.exe
```

The exe must sit in `resources\helpers\` **next to** `app.asar`, not inside it. Install the setup exe and record once from the
app; the app status must not say "stub" / "no audio".

## What to send back to the lead

Paste or attach, in one message:

1. The whole transcript the script saved (`%TEMP%\spreix-win-test-<time>\transcript.txt`), or the console output of steps 4 to 8.
2. The newest `report-*.json` from `%TEMP%\spreix-win-session` for each session you ran (60 s, Bluetooth, kill).
3. For the Bluetooth test: the headset model, and what you *heard* in the recording (voice present? video present? where were
   the gaps, how long?). A short note per test: PASS / FAIL / odd.
4. Windows version (`winver`) and whether the laptop is x64 or ARM64.
5. Optionally the recorded `.m4a` files (they contain your voice).

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `PERMISSION_DENIED` at start | Microphone privacy. Settings > Privacy & security > Microphone: turn on **Microphone access** and **Let desktop apps access your microphone**. Some work PCs lock this by policy (the message says so). |
| `system` level stays 0 although a video plays | The video plays on a *different* speaker than the one being captured. The session prints the output it captured; set the same device as the Windows default output, or pass `--out <id>`. |
| `system` level 0 while nothing plays | Expected. WASAPI loopback delivers **no packets at all** while the speaker is idle; the helper records silence for that time and keeps the file aligned. It is not a stall and nothing is rebuilt. |
| `INPUT_DEVICE_IN_USE` / `OUTPUT_DEVICE_IN_USE` | Another app holds the device in **exclusive mode** (DAWs, some call apps, game audio). Close it, or Sound settings > the device > Additional device properties > Advanced > untick "Allow applications to take exclusive control". |
| `OUTPUT_DEVICE_UNSUPPORTED` | The speaker is a digital pass-through (HDMI/S-PDIF with a compressed format). Pick another speaker or the default. |
| `ENCODER_UNAVAILABLE` | Windows has no usable AAC encoder (Windows N/KN edition without the Media Feature Pack, or Media Foundation removed). The message lists what the probe saw per rate. |
| `info: the microphone has delivered only digital silence for 3 seconds` | The microphone is muted (hardware key, Sound settings, or privacy). It records silence on purpose and says so. |
| Bluetooth: only "Headphones" listed, no "Headset" input | Hands-Free profile missing; see section 9 step 1. A2DP-only headphones have no microphone. |
| Bluetooth microphone sounds thin | Hands-Free microphones are 8 or 16 kHz by design. The file is not degraded further; meeting audio keeps full quality. |
| Windows lowers other sounds when you talk | Control Panel > Sound > Communications tab > "Do nothing". This is Windows ducking, not the helper. |
| `dotnet publish` cannot restore packages | NuGet needs internet once. Retry on another network or check a proxy. |
| `INPUT CHANGED` flapping many times | Paste the whole timeline; headset firmware can reconnect repeatedly. Each switch should show one event, not a storm. |
