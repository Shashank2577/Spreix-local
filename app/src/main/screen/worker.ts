import { parentPort, workerData } from 'node:worker_threads'
import { openMirage } from './mirage'

/**
 * Mirage in a thread of its own: reading a slide takes a couple of seconds of the processor, which on the main
 * process would freeze every window for that long. Messages in: { id, rgb, width, height }; out: { id, result } or { id, error }.
 */
const mirage = openMirage(workerData as { lib: string; weights: string })
parentPort!.postMessage({ ready: true })
parentPort!.on('message', (m: { id: number; rgb: Uint8Array; width: number; height: number }) => {
  try {
    parentPort!.postMessage({ id: m.id, result: mirage.describe(Buffer.from(m.rgb.buffer, m.rgb.byteOffset, m.rgb.byteLength), m.width, m.height) })
  } catch (e) { parentPort!.postMessage({ id: m.id, error: (e as Error).message }) }
})
