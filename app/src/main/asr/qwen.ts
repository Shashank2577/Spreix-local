import { spawn, type ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { wavBytes } from './transcribe'

/**
 * Hindi (and Hindi mixed with English) is read by Qwen3-ASR, which whisper's models read poorly: on Google's FLEURS
 * Hindi clips Qwen3-ASR 0.6B got about 10% of words wrong, whisper large-v3-turbo about 30%. It runs in llama.cpp's
 * llama-server (built as spreix-asr, scripts/asr-build.mjs and native.sh) with the model and its audio encoder, both
 * downloaded once (about 1 GB) the first time a meeting is heard in Hindi, and checked against their sha256.
 * English words said in Hindi come back in Devanagari, as they sound ("ग्लोबल वार्मिंग").
 */
export const QWEN_ASR = {
  id: 'qwen3-asr-0.6b-q8',
  base: 'https://huggingface.co/ggml-org/Qwen3-ASR-0.6B-GGUF/resolve/b98bf4381df3b400b929dcaff0dc83b6dafe221b',
  files: [
    { name: 'Qwen3-ASR-0.6B-Q8_0.gguf', size: 804_749_536, sha256: '05c9e10cecb37f6fc0cac0e786195dba82f12c15021f0b8a09473dbf3b6f090d' },
    { name: 'mmproj-Qwen3-ASR-0.6B-Q8_0.gguf', size: 214_392_544, sha256: '3b5e371a03e7d14bc1b5a66f38ff3c5eec3a99b3f96deb72b3814da9adafb16d' },
  ],
} as const

/**
 * the languages Qwen3-ASR reads for Spreix Local: Hindi, and Urdu, which whisper often hears spoken Hindi as (the same
 * spoken language; whisper then writes it in Urdu script). whisper names them in full ("hindi") or by code ("hi").
 */
export const readsHindi = (language: string | undefined | null): boolean => !!language && /^(hi|hindi|ur|urdu)$/i.test(language)

/** what Qwen3-ASR answers, without its "language Hindi<asr_text>" lead */
/** the language Qwen3-ASR says a chunk is in ("Hindi", "English"), from its "language Hindi<asr_text>" lead; none when it gave no lead */
export function asrLanguage(content: string): string | undefined {
  return /^\s*language\s+([\p{L}]+)/u.exec(content)?.[1]?.toLowerCase()
}

export function asrText(content: string): string {
  const i = content.lastIndexOf('<asr_text>')
  return (i >= 0 ? content.slice(i + '<asr_text>'.length) : content).replace(/<\/?asr_text>/g, '').trim()
}

const sha256 = (file: string) => new Promise<string>((resolve, reject) => {
  const h = createHash('sha256')
  createReadStream(file).on('data', (d) => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject)
})

/** how long the Hindi model stays in memory after the last chunk it read */
const IDLE_MS = 3 * 60_000

export function createQwenAsr(d: { binary: string; dir: string; fetchFn?: typeof fetch; log?: (msg: string) => void }) {
  const log = d.log ?? ((m: string) => console.info('ASR', m))
  const path = (name: string) => join(d.dir, QWEN_ASR.id, name)
  let downloading: Promise<boolean> | null = null
  let child: ChildProcess | null = null
  let starting: Promise<string> | null = null
  /** files checked in this run, so a model is hashed once */
  const checked = new Set<string>()

  const present = () => QWEN_ASR.files.every((f) => existsSync(path(f.name)) && statSync(path(f.name)).size === f.size)
  const ready = () => existsSync(d.binary) && present()

  /** downloads what is missing, checking each file; false when that failed (it is tried again the next time Hindi is heard) */
  function download(): Promise<boolean> {
    if (present()) return Promise.resolve(true)
    downloading ??= (async () => {
      mkdirSync(join(d.dir, QWEN_ASR.id), { recursive: true })
      try {
        for (const f of QWEN_ASR.files) {
          const out = path(f.name)
          if (existsSync(out) && statSync(out).size === f.size) continue
          log(`downloading ${f.name} (${Math.round(f.size / 1e6)} MB) to read Hindi`)
          const res = await (d.fetchFn ?? fetch)(`${QWEN_ASR.base}/${f.name}`)
          if (!res.ok || !res.body) throw new Error(`${f.name}: ${res.status}`)
          const part = `${out}.part`
          await pipeline(Readable.fromWeb(res.body as never), createWriteStream(part))
          const sum = await sha256(part)
          if (sum !== f.sha256) { rmSync(part, { force: true }); throw new Error(`${f.name} did not match its checksum`) }
          renameSync(part, out)
          checked.add(out)
        }
        log('Qwen3-ASR is ready: Hindi is read with it from now on')
        return true
      } catch (e) {
        console.warn('ASR the Hindi model did not download:', e instanceof Error ? e.message : e)
        return false
      } finally { downloading = null }
    })()
    return downloading
  }

  const freePort = () => new Promise<number>((resolve, reject) => {
    const s = createServer(); s.once('error', reject)
    s.listen(0, '127.0.0.1', () => { const { port } = s.address() as { port: number }; s.close(() => resolve(port)) })
  })

  function url(): Promise<string> {
    if (starting) return starting
    starting = (async () => {
      for (const f of QWEN_ASR.files) {
        const p = path(f.name)
        if (!checked.has(p)) { if ((await sha256(p)) !== f.sha256) throw new Error(`${f.name} is damaged`); checked.add(p) }
      }
      const port = await freePort()
      const args = ['-m', path(QWEN_ASR.files[0].name), '--mmproj', path(QWEN_ASR.files[1].name), '--host', '127.0.0.1', '--port', String(port), '-c', '2048', '-np', '1', '--no-webui']
      log(`spreix-asr starts with ${QWEN_ASR.files[0].name}`)
      const c = spawn(d.binary, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true })
      child = c
      let tail = ''
      c.stderr?.on('data', (b) => { tail = (tail + b).slice(-2000) })
      c.on('exit', (code) => { if (child === c) { child = null; starting = null; if (code) console.warn(`ASR spreix-asr ended (${code}): ${tail.split('\n').slice(-3).join(' ')}`) } })
      const base = `http://127.0.0.1:${port}`
      const until = Date.now() + 120_000
      while (Date.now() < until) {
        if (!child) throw new Error('spreix-asr did not start')
        try { const r = await fetch(`${base}/health`); if (r.ok) return base } catch { /* still loading */ }
        await new Promise((r) => setTimeout(r, 300))
      }
      throw new Error('spreix-asr took too long to start')
    })().catch((e) => { starting = null; child?.kill(); child = null; throw e })
    return starting
  }

  // the model holds about 1.2 GB: it goes a few minutes after the last Hindi it read, and comes back in seconds
  let idle: NodeJS.Timeout | undefined
  const armIdle = () => { clearTimeout(idle); idle = setTimeout(() => { if (child) { log('spreix-asr let go: no Hindi for a while'); stop() } }, IDLE_MS); idle.unref?.() }

  /** the text said in a chunk (16 kHz mono), as Qwen3-ASR hears it */
  async function read(samples: Float32Array, signal?: AbortSignal): Promise<{ text: string; language?: string }> {
    const base = await url()
    armIdle()
    const audio = wavBytes(samples).toString('base64')
    const res = await (d.fetchFn ?? fetch)(`${base}/v1/chat/completions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: signal ?? AbortSignal.timeout(Math.max(30_000, Math.round((samples.length / 16) * 4))),
      body: JSON.stringify({ messages: [{ role: 'user', content: [{ type: 'input_audio', input_audio: { data: audio, format: 'wav' } }] }], temperature: 0, max_tokens: 512 }),
    })
    if (!res.ok) throw new Error(`spreix-asr answered ${res.status}`)
    const j = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> }
    const content = j.choices?.[0]?.message?.content ?? ''
    return { text: asrText(content), language: asrLanguage(content) }
  }

  function stop() { clearTimeout(idle); child?.kill(); child = null; starting = null }
  return { ready, download, read, stop }
}
export type QwenAsr = ReturnType<typeof createQwenAsr>
