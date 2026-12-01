import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

/**
 * The text on a slide, in English and Hindi (Devanagari), read by Tesseract (tesseract.js, its WebAssembly build, in its
 * own worker thread). Mirage reads only the Latin alphabet, so Hindi on a slide came out as nothing or as made-up letters.
 * The language data ships with the app (@tesseract.js-data/eng and hin, best_int, pinned in the lockfile), so it needs
 * no download; it is copied once into the models folder, where Tesseract reads it.
 */
const LANGS = ['eng', 'hin'] as const

type Worker = { recognize(image: Buffer): Promise<{ data: { text: string; confidence: number } }>; terminate(): Promise<unknown> }

export function createSlideReader(d: { dir: string }) {
  let worker: Promise<Worker> | null = null
  const require = createRequire(__filename)
  function ready(): Promise<Worker> {
    worker ??= (async () => {
      const langPath = join(d.dir, 'tesseract')
      mkdirSync(langPath, { recursive: true })
      for (const l of LANGS) {
        const to = join(langPath, `${l}.traineddata.gz`)
        if (!existsSync(to)) copyFileSync(join(dirname(require.resolve(`@tesseract.js-data/${l}/package.json`)), '4.0.0_best_int', `${l}.traineddata.gz`), to)
      }
      const t = await import('tesseract.js')
      const createWorker = t.createWorker ?? (t as unknown as { default: typeof t }).default.createWorker
      // 1: the LSTM engine only (OEM.LSTM_ONLY), the one build of the engine the app ships.
      // errorHandler: without one tesseract.js throws from its worker's message handler, which would take the app down
      const w = await createWorker([...LANGS], 1, { langPath, cachePath: langPath, gzip: true, cacheMethod: 'none', errorHandler: (e: unknown) => console.error('SCREEN: Tesseract', e) })
      return w as unknown as Worker
    })().catch((e) => { worker = null; throw e })
    return worker
  }
  /** the slide's text, its lines tidied; empty when nothing on it reads as text */
  async function read(png: Buffer): Promise<string> {
    const w = await ready()
    const { data } = await w.recognize(png)
    return slideLines(data.text)
  }
  const stop = () => { void worker?.then((w) => w.terminate()).catch(() => {}); worker = null }
  return { read, stop }
}

/** the lines worth keeping: words in them (at least two letters), runs of spaces closed up, no repeats */
export function slideLines(text: string): string {
  const seen = new Set<string>()
  // bullets read as a stray mark ("»", "•", "*", "०") at the start of a line
  return text.split('\n').map((l) => l.replace(/\s+/g, ' ').trim().replace(/^[»«•*·○●■□▪–—\-०©®]\s+/u, ''))
    .filter((l) => (l.match(/[\p{L}\p{M}]/gu)?.length ?? 0) >= 2 && !seen.has(l) && (seen.add(l), true))
    .join('\n')
}
