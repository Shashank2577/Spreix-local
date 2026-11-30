# What was run, and what it showed (2026-11-30)

Everything below ran on **Linux** (Ubuntu 24.04, 4-core Xeon, 15 GB RAM, no graphics card) in a cloud container with a
virtual screen (Xvfb) and virtual audio (PulseAudio). Two virtual devices stood in for a real call: one sink played
"the other side of the call" (the app records it as call audio), the other fed a virtual microphone. The voices in the
test call were made with the app's own reading voice (Kokoro). **Nothing here ran on a Mac or Windows PC.**

## 1. A real meeting, end to end, with real models

`meeting-recording.mp4` is the screen and both audio tracks of a 65-second call: "Alex" on the mic and "Dana" on the call,
about a Q3 pricing proposal, with three slides shared full-screen.

- **Models downloaded on first run** and checked against their SHA-256: Parakeet TDT 0.6B (speech, 0.19× real time here),
  whisper base, Gemma 4 E4B (notes), EmbeddingGemma (search), Mirage (screen), Kokoro (voice). `10-first-run-models.png`.
- **Live transcript, two tracks**: the other side as "Them", the mic as the person recording (`03-transcript-two-tracks.png`).
  Words were right; numbers came out stuck to the word before ("be$12", "than200"). That is fixed in this commit
  (`asr/parakeet.ts`, with a test); the screenshot is from before the fix.
- **Screen capture**: four screens kept (the waiting page and the three slides), each read by Mirage in its own thread
  in 4 to 11 s. `slides-index.json` is what was saved; every slide line was read correctly. `02-slide-read-by-mirage.png`.
- **Notes**: written by Gemma 4 E4B on the processor (1,290 tokens read in 113 s, 231 written in 79 s on this slow
  machine). They include facts that were **only on a slide** ("Data residency: EU region", "SAML"), so the screen
  reached the model. The model labels too much as "(on screen)", spoken points included. `01-meeting-summary.png`.

## 2. Sync to an S3 bucket

An S3-compatible server (moto) ran locally **with signature checking on** and real IAM keys. The Settings form saved the
bucket after a test write, and the meeting went up by itself once it ended (`07-sync-settings.png`, `08-sync-on.png`).
`s3-bucket-listing.txt` is the bucket afterwards: `meeting.json`, `notes.md`, both audio tracks and the four slides.
The rewritten notes were uploaded again when they changed. A wrong secret key is rejected by the server
(`test/cloudSync.live.test.ts`), and the signer matches AWS's own documented example byte for byte (`test/cloudSync.test.ts`).

## 3. Dictation into another app

`dictation.mp4`: a separate window (a message box in a browser) has the focus. Ctrl+Alt+Space, an 11-second spoken clip
full of "um" and "uh", Ctrl+Alt+Space again. The pill showed "Listening…" (`04-dictation-listening.png`). 27 s later the
message box held (`05-dictation-typed.png`):

> I think we should ship the dictation feature on Friday and tell the team in the launch channel that the pricing slides are final.

The speech was: "Um, so I think we should, uh, ship the dictation feature on Friday. And, uh, tell the team in the
launch channel that the pricing slides are, um, final." Most of the 27 s was the notes model tidying it on this slow
processor (12 s to read, 5 s to write); without the tidy-up the raw words arrive in a few seconds.

## 4. Reading aloud

The summary's "Read aloud" button (`06-read-aloud.png`). `read-aloud-summary.mp3` is what came out of the speakers,
recorded from the virtual output: 940 characters, about 57 s of speech. The first time it took 53 s before playing,
because the voice was downloaded and the whole text was made before playback starts.

## Not shown, or not done

- Mac and Windows: not built or run. Their recorders, the Mac's calendar and accessibility helper, paste on Mac
  (System Events) and Windows (SendKeys), and Mirage's Mac and Windows libraries are untested.
- Ask (questions across meetings) and search were not exercised in this run; they come unchanged from the base app.
- The app's own recording widget shows in the captured screens (the black square): the capture should leave the app's
  own windows out.
- Reading aloud should start playing after the first sentence instead of after the whole text.
- The translations of the new strings (31 languages) were machine-written and need a native speaker's review.

## The Spreix screens on the local engine (Linux, real models)

Recorded through the Spreix interface with Parakeet (speech), Gemma 4 E4B (notes, analysis, Ask) and Mirage (slides), all on this computer, no sign-in, no network after setup. Screenshots in `docs/proof/spreix-ui/`.

| Screen | What it shows | File |
| --- | --- | --- |
| Record | start a meeting from the Spreix shell | 01-record.png |
| Live | the transcript as people talk, named speakers | 02-live.png |
| Stopped / recording | summary, key topics, decisions with quotes, action items, screen moments, audio | 03-stopped.png, 06-recording.png |
| Transcript | full transcript with speakers | 07-transcript.png |
| Home, Library | meetings on this computer | 04-home.png, 05-library.png |
| Tasks | action items from every meeting | 08-tasks.png |
| Ask | a question answered from the meeting | 10-ask-answer.png |
| Search | meetings and transcript passages | 12-search.png |
| Settings | name, dictation, screen capture, voice, optional sync | 11-settings.png |
