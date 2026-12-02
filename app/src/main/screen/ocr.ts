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

/**
 * a line that is words, not a toolbar or a row of icons read as letters (": 1800 ७ (६0९ 8 x © OQ s W"): it has a word
 * of three letters or more, and at least 4 in 10 of its pieces are words (two letters or more, in one script)
 */
function reads(line: string): boolean {
  const pieces = line.split(' ').filter(Boolean)
  const word = (p: string, n: number) => {
    const letters = p.match(/[\p{L}\p{M}]/gu)?.length ?? 0
    const latin = /\p{Script=Latin}/u.test(p), deva = /\p{Script=Devanagari}/u.test(p)
    return letters >= n && !(latin && deva) && letters >= p.length / 2
  }
  // Hindi and English on one line, with many scraps of a letter or two between them, is a picture read as both alphabets
  // ('im TI " लुगालात भी 5 she x TE')
  const both = pieces.some((p) => /\p{Script=Latin}/u.test(p)) && pieces.some((p) => /\p{Script=Devanagari}/u.test(p))
  if (both && pieces.filter((p) => /^[\p{L}\p{M}]{1,2}$/u.test(p)).length * 3 > pieces.length) return false
  // letters and digits jumbled inside one piece ("छि0छ", "8x0", "6H00+Q"), not a name like Q3, 4K or 2nd
  const jumbled = pieces.filter((p) => /\p{L}/u.test(p) && /\p{N}/u.test(p) && !/^[\p{L}\p{M}]+\p{N}+[%.,:]?$|^\p{N}+[\p{L}\p{M}]+[.,:]?$/u.test(p))
  if (jumbled.length * 4 >= pieces.length) return false
  return pieces.some((p) => word(p, 3)) && pieces.filter((p) => word(p, 2) || /^\p{N}[\p{N}.,:%/-]*$/u.test(p)).length >= pieces.length * 0.4
}

/** the lines worth keeping: words in them, runs of spaces closed up, bullets and stray edge marks off, no repeats */
export function slideLines(text: string): string {
  const seen = new Set<string>()
  // bullets read as a stray mark ("»", "•", "*", "+", "०") at the start of a line; a window edge as " [J" or " |" at its end
  return text.split('\n').map((l) => l.replace(/\s+/g, ' ').trim().replace(/^[»«•*+·○●■□▪–—\-०©®]\s+/u, '').replace(/\s[[\]|{}][^\s]{0,1}$/u, ''))
    .filter((l) => reads(l) && !seen.has(l) && (seen.add(l), true))
    .join('\n')
}
