# Roadmap

The order was decided on 2026-11-29: the base first, then the four milestones in this order.

## 0. Base (in progress)

- [x] Name, bundle ids, data folder, links, update feed, icons and internal names set to Spreix Local.
- [x] Build and run on Linux (docs/PROOF.md).
- [ ] Build and run on a Mac and a Windows PC.
- [ ] Spreix's own signing (Apple Developer ID, Windows certificate) and release secrets.
- [ ] Build the iPhone app in `ios/` and decide whether it ships.

## 1. Dictation (like Wispr Flow): first version done, proven on Linux

Hold a shortcut anywhere, speak, and the cleaned-up text is typed into the app you're in.

- Global push-to-talk shortcut (and a toggle mode); a small overlay showing that it is listening.
- Mic only, through the existing recorder helpers; Parakeet where the language is covered (fast), whisper otherwise.
- Cleanup by the notes model, or a small one (Qwen3 1.7B, Gemma 4 E2B) when the notes model is too slow: remove fillers
  and false starts, punctuation, lists. Raw text when no model is loaded, never a wait.
- Insert into the focused app: clipboard paste with the previous clipboard put back (Mac: Accessibility; Windows:
  SendInput; Linux: X11 and Wayland differ).
- Personal dictionary from the existing jargon setting (`vocab.ts`).
- Never while a meeting records, unless the mic is free.

## 2. Sync to Spreix (S3): bucket sync done, proven against an S3 server; Spreix sign-in and /ingest still to do

Off by default; turned on per account.

- Sign in to Spreix (the OAuth code + PKCE flow the Spreix apps use).
- Upload the transcript, notes and optional audio through `POST /api/recordings/:id/ingest` with
  `generatedBy: { kind: "on_device", model, version }` (spreix-notetaker-apps `docs/handoff/backend/07-later.md`).
- Encrypt before upload where the server doesn't need to read it; a queue that survives restarts and works offline.
- Optional: take out personal details before upload, with the local model.

## 3. Screen capture during meetings: done with Mirage, proven on Linux

- Capture the shared screen every few seconds while a meeting records (Mac: ScreenCaptureKit and the Screen Recording
  permission; Windows: Graphics Capture; Linux: the PipeWire portal).
- Keep only frames that changed (a cheap difference first; Cactus Mirage, 22 MB, for "is this a new slide").
- Read text from each kept slide: the OS's own OCR (Apple Vision, Windows.Media.Ocr), Mirage elsewhere. Mirage's input
  is 512 px, too small for small slide text on its own.
- Put slides on the transcript's timeline, and give their text to the notes and to Ask ("on the pricing slide…").
- The same consent notice as audio; off by default.

## 4. Text to speech: read aloud done (Kokoro), proven on Linux

- Kokoro-82M (Apache 2.0, English, fast on a processor) and Piper for other languages.
- Read notes and Ask answers aloud; a spoken recap of the day's meetings.

## Later

- Live help during a call: questions asked, live translation, captions.
- Local diarization for meetings in a room (one mic).
- A speaking coach (talk time, pace, fillers): no model needed.
