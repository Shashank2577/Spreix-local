# Spreix Local

Private AI meeting notes for Mac, Windows and Linux, with no bot in the call. Spreix Local records your microphone and
the call's sound, then transcribes, summarises and answers questions on your own computer.

## What it does today

- **Transcription on the computer:** whisper.cpp, Parakeet TDT 0.6B for 25 European languages, and Apple SpeechAnalyzer
  for the live words on macOS 26.
- **Notes and Ask:** an open-weight model (Gemma 4, gpt-oss or Qwen3) through llama.cpp, picked for each computer's memory
  and speed (`packages/picker`).
- **Two tracks:** the mic and the call's sound are kept apart, so lines are "You" or the other side. An echo canceller
  and an echo check remove the other side's voice from the mic when there are no headphones.
- **Who said what:** names read from Zoom, Teams and Meet while the call runs.
- **Search across meetings:** keyword plus meaning search (EmbeddingGemma), answers with sources.
- **Local MCP server:** AI apps on the same computer can read meetings when it is turned on.
- **Dictation anywhere:** press Ctrl+Alt+Space (⌥Space on a Mac) in any app, speak, press it again: the words are
  transcribed, tidied by the notes model and pasted where you were typing.
- **Screen capture during meetings** (off by default): new slides and shared screens are kept with the meeting, their
  text read by Cactus Mirage on this computer, and given to the notes.
- **Read aloud:** notes are read in a local voice (Kokoro-82M).
- **Sync to your own bucket** (off by default): each finished meeting goes to S3, Cloudflare R2, MinIO or any
  S3-compatible storage as `meeting.json`, `notes.md`, and optionally its audio and slides.

Meeting data stays on the computer. The app goes online only to download models and check for updates.

## Roadmap

[docs/ROADMAP.md](docs/ROADMAP.md): dictation, sync to Spreix (S3), screen capture during meetings, text to speech.

## Status

- Built and run end to end on Linux with real models: a recorded call, live transcript, notes, slides read from the
  screen, dictation into another app, reading aloud and sync to an S3-compatible bucket. Screenshots, recordings and
  what each showed: [docs/PROOF.md](docs/PROOF.md).
- Not built or run on a Mac or Windows PC yet. Code signing, notarisation and the release workflow need Spreix's own
  certificates and secrets.
- `ios/` holds an iPhone app that records, transcribes and writes notes on the phone and syncs with the computer over
  Wi-Fi. It has not been built.

## Where data is stored

- Mac: `~/Library/Application Support/Spreix Local`
- Windows: `%APPDATA%\Spreix Local`
- Linux: `~/.config/Spreix Local`, or `$XDG_CONFIG_HOME/Spreix Local`

## Development

[docs/building.md](docs/building.md). In short:

```sh
pnpm install --frozen-lockfile
pnpm -C app native   # builds the audio, system and transcription helpers
pnpm dev
pnpm test
```

## License

[MIT](LICENSE). Bundled and downloaded components keep their own licenses ([THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md));
Parakeet is CC BY 4.0 and needs its credit.
