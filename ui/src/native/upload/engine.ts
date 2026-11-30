/**
 * Uploads a local recording to Spreix: create -> consent -> init -> parts -> complete, resumable at any point.
 *
 * Design rules (this is where lost recordings would come from):
 *  - Every step is idempotent on the server (docs/handoff/backend/02-*.md), and progress is persisted after each step,
 *    so a crash, a kill or a retry resumes by RECONCILING with the server (`upload/status`), never by trusting local
 *    memory alone.
 *  - Errors are never swallowed: each failure is stored on the entry with a `retryable` flag. Retryable failures are
 *    retried with backoff; the rest wait for the user (quota, invalid media). Nothing is reported "done" unless the
 *    server accepted `complete`.
 *  - The audio file is deleted only after the server accepted `complete`.
 *  - Presigned URLs and tokens are never logged.
 */
import { ApiProblem, type NativeApi, type PresignedPart } from '@/native/upload/api';
import { RecordingQueue, type LocalRecording, type RecordingError } from '@/native/upload/queue';

/** Streams `length` bytes of `filePath` from `offset` to a presigned URL and returns the part's ETag. Implemented natively. */
export interface Uploader {
  uploadPart(args: { url: string; filePath: string; offset: number; length: number }): Promise<{ etag: string }>;
}
/** Thrown by an Uploader for a non-2xx answer from storage. */
export class UploadHttpError extends Error {
  constructor(readonly status: number, message?: string) {
    super(message ?? `Storage answered HTTP ${status}`);
    this.name = 'UploadHttpError';
  }
}

export interface FileSystemPort {
  size(path: string): Promise<number>;
  remove(path: string): Promise<void>;
}

export interface EngineDeps {
  api: NativeApi;
  uploader: Uploader;
  fs: FileSystemPort;
  queue: RecordingQueue;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  random?: () => number;
  /** Parts uploaded in parallel. Default 2 (kind to cellular and to memory). */
  concurrency?: number;
  maxPartAttempts?: number;
  /** Below this overall upload rate (bytes/s) an upload that would take too long is paused and retried later. Default 32 KB/s. */
  slowBytesPerSec?: number;
  /** ...but only when the rest of the upload would take longer than this at that rate. Default 10 minutes. */
  slowMinEtaMs?: number;
  /** How long a paused slow upload waits before trying again. Default 10 minutes. */
  slowRetryDelayMs?: number;
  /** Do not judge the speed before this many bytes have gone out in the run. Default 256 KiB. */
  slowMinSampleBytes?: number;
  deleteAfterUpload?: boolean;
  onProgress?: (p: Progress) => void;
}

export interface Progress {
  clientRecordingId: string;
  state: LocalRecording['state'];
  uploadedBytes: number;
  totalBytes: number;
}

const BATCH = 16;
const MAX_COMPLETE_RECONCILES = 3;

export class UploadEngine {
  private running = new Map<string, Promise<LocalRecording>>();
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly concurrency: number;
  private readonly maxPartAttempts: number;
  private readonly slowBytesPerSec: number;
  private readonly slowMinEtaMs: number;
  private readonly slowRetryDelayMs: number;
  private readonly slowMinSampleBytes: number;

  constructor(private readonly d: EngineDeps) {
    this.sleep = d.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.now = d.now ?? Date.now;
    this.random = d.random ?? Math.random;
    this.concurrency = d.concurrency ?? 2;
    this.maxPartAttempts = d.maxPartAttempts ?? 5;
    this.slowBytesPerSec = d.slowBytesPerSec ?? 32 * 1024;
    this.slowMinEtaMs = d.slowMinEtaMs ?? 10 * 60_000;
    this.slowRetryDelayMs = d.slowRetryDelayMs ?? 10 * 60_000;
    this.slowMinSampleBytes = d.slowMinSampleBytes ?? 256 * 1024;
  }

  /** Run (or join the already-running) upload of one recording. Resolves with the final entry; never rejects for upload errors. */
  process(clientRecordingId: string): Promise<LocalRecording> {
    const existing = this.running.get(clientRecordingId);
    if (existing) return existing;
    const run = this.run(clientRecordingId).finally(() => this.running.delete(clientRecordingId));
    this.running.set(clientRecordingId, run);
    return run;
  }

  /** On app start or when the network returns: continue everything that is waiting. */
  async resumeAll(opts: { ignoreBackoff?: boolean } = {}): Promise<LocalRecording[]> {
    const { recordings } = await this.d.queue.list();
    const due = recordings.filter(
      (r) =>
        (r.state === 'saved' || r.state === 'uploading' || (r.state === 'failed' && r.error?.retryable)) &&
        (opts.ignoreBackoff || !r.nextRetryAt || Date.parse(r.nextRetryAt) <= this.now()),
    );
    return Promise.all(due.map((r) => this.process(r.clientRecordingId)));
  }

  /** Milliseconds until the earliest backed-off retryable failure is due (0 if already due), or null when nothing is waiting on a timer. */
  async msUntilNextRetry(): Promise<number | null> {
    const { recordings } = await this.d.queue.list();
    const due = recordings
      .filter((r) => r.state === 'failed' && r.error?.retryable && r.nextRetryAt)
      .map((r) => Date.parse(r.nextRetryAt!));
    return due.length ? Math.max(0, Math.min(...due) - this.now()) : null;
  }

  /** The user retries an entry that needs them (after e.g. fixing quota). */
  retry(clientRecordingId: string): Promise<LocalRecording> {
    return this.d.queue
      .update(clientRecordingId, (r) => {
        r.state = 'saved';
        r.error = undefined;
        r.nextRetryAt = undefined;
        r.uploadEvenIfSlow = true; // the person asked: do not pause this attempt for a slow connection
      })
      .then(() => this.process(clientRecordingId));
  }

  /** The user discards a recording. Aborts the server upload if there is one, then deletes the local file. */
  async discard(clientRecordingId: string): Promise<void> {
    const rec = await this.d.queue.get(clientRecordingId);
    if (!rec) return;
    if (rec.serverId && rec.upload && rec.state !== 'done') await this.d.api.uploadAbort(rec.serverId); // loud on failure: the caller must know the server still holds it
    if (rec.filePath) await this.d.fs.remove(rec.filePath);
    await this.d.queue.update(clientRecordingId, (r) => { r.state = 'aborted'; r.filePath = undefined; });
  }

  // ── pipeline ──────────────────────────────────────────────────────────────────────────────────────────────────────
  private async run(id: string): Promise<LocalRecording> {
    try {
      let ignoreSlow = false;
      await this.d.queue.update(id, (r) => {
        if (r.state === 'done' || r.state === 'aborted') return;
        r.state = 'uploading';
        r.attempts += 1;
        ignoreSlow = r.uploadEvenIfSlow === true;
        r.uploadEvenIfSlow = undefined;
      });
      let rec = (await this.d.queue.get(id))!;
      if (rec.state === 'done' || rec.state === 'aborted') return rec;
      // Checked FIRST: no network call (and no server-side recording) without an acknowledged notice.
      if (!rec.consentSent && !rec.consent) throw new Fatal('No recording notice was acknowledged for this recording, so it cannot be uploaded.', 'CONSENT_MISSING');
      if (!rec.filePath) throw new Fatal('The audio file for this recording is missing from the device.', 'FILE_MISSING');
      if (rec.durationMs === undefined) throw new Fatal('This recording has no duration (it was not stopped cleanly).', 'NO_DURATION');
      const size = await this.d.fs.size(rec.filePath).catch(() => { throw new Fatal('The audio file for this recording could not be read.', 'FILE_UNREADABLE'); });
      if (size < 1) throw new Fatal('The audio file for this recording is empty.', 'FILE_EMPTY');
      if (rec.fileSizeBytes !== size) rec = await this.d.queue.update(id, (r) => { r.fileSizeBytes = size; });

      rec = await this.ensureServerRecording(rec);
      rec = await this.ensureConsent(rec);
      rec = await this.ensureUploadStarted(rec, size);
      rec = await this.uploadMissingParts(rec, size, ignoreSlow);
      rec = await this.complete(rec, size);

      if (this.d.deleteAfterUpload ?? true) await this.d.fs.remove(rec.filePath!).catch(() => undefined); // best effort: the server has it
      return await this.d.queue.update(id, (r) => {
        r.state = 'done';
        r.error = undefined;
        r.nextRetryAt = undefined;
        if (this.d.deleteAfterUpload ?? true) r.filePath = undefined;
      });
    } catch (error) {
      return this.fail(id, error);
    }
  }

  private async ensureServerRecording(rec: LocalRecording): Promise<LocalRecording> {
    if (rec.serverId) return rec;
    const created = await this.d.api.createRecording({
      clientRecordingId: rec.clientRecordingId,
      source: rec.source,
      title: rec.title,
      startedAt: rec.startedAt,
      contentType: rec.contentType,
      ...(rec.projectId ? { projectId: rec.projectId } : {}),
    });
    return this.d.queue.update(rec.clientRecordingId, (r) => { r.serverId = created.id; });
  }

  private async ensureConsent(rec: LocalRecording): Promise<LocalRecording> {
    if (rec.consentSent) return rec;
    if (!rec.consent) throw new Fatal('No recording notice was acknowledged for this recording, so it cannot be uploaded.', 'CONSENT_MISSING');
    await this.d.api.recordConsent(rec.serverId!, rec.consent);
    return this.d.queue.update(rec.clientRecordingId, (r) => { r.consentSent = true; });
  }

  private async ensureUploadStarted(rec: LocalRecording, size: number): Promise<LocalRecording> {
    try {
      const info = await this.d.api.uploadInit(rec.serverId!, size);
      return this.d.queue.update(rec.clientRecordingId, (r) => { r.upload = { uploadId: info.uploadId, partSizeBytes: info.partSizeBytes, maxParts: info.maxParts }; });
    } catch (e) {
      // The server no longer knows this recording (deleted, or a database restore): start over once, idempotently.
      if (e instanceof ApiProblem && e.status === 404 && rec.serverId) {
        await this.d.queue.update(rec.clientRecordingId, (r) => { r.serverId = undefined; r.consentSent = false; r.upload = undefined; r.parts = []; });
        const fresh = await this.ensureConsent(await this.ensureServerRecording((await this.d.queue.get(rec.clientRecordingId))!));
        const info = await this.d.api.uploadInit(fresh.serverId!, size);
        return this.d.queue.update(rec.clientRecordingId, (r) => { r.upload = { uploadId: info.uploadId, partSizeBytes: info.partSizeBytes, maxParts: info.maxParts }; });
      }
      throw e;
    }
  }

  /** What S3 really has wins over local memory (an upload may have finished just before a kill). */
  private async reconcile(rec: LocalRecording): Promise<LocalRecording> {
    const status = await this.d.api.uploadStatus(rec.serverId!);
    return this.d.queue.update(rec.clientRecordingId, (r) => { r.parts = status.parts.map((p) => ({ partNumber: p.partNumber, etag: p.etag, size: p.size })); });
  }

  private async uploadMissingParts(start: LocalRecording, size: number, ignoreSlow = false): Promise<LocalRecording> {
    let rec = await this.reconcile(start);
    const partSize = rec.upload!.partSizeBytes;
    const total = Math.ceil(size / partSize);
    if (total > rec.upload!.maxParts) throw new Fatal(`The recording needs ${total} parts but the server allows ${rec.upload!.maxParts}.`, 'TOO_MANY_PARTS');

    const have = new Set(rec.parts.map((p) => p.partNumber));
    const missing = Array.from({ length: total }, (_, i) => i + 1).filter((n) => !have.has(n));
    const urls = new Map<number, PresignedPart>();
    const presign = async (nums: number[]) => {
      const got = await this.d.api.uploadParts(rec.serverId!, nums);
      for (const [n, p] of Object.entries(got)) urls.set(Number(n), p);
    };
    let uploadedBytes = rec.parts.reduce((n, p) => n + p.size, 0);
    const runStartedAt = this.now();
    let bytesThisRun = 0;
    this.emit(rec, uploadedBytes, size);

    let cursor = 0;
    let fatal: unknown;
    const worker = async () => {
      while (fatal === undefined) {
        const n = missing[cursor++];
        if (n === undefined) return;
        try {
          const part = await this.uploadOne(rec, n, size, partSize, urls, presign, missing.slice(cursor - 1, cursor - 1 + BATCH));
          uploadedBytes += part.size;
          bytesThisRun += part.size;
          const slow = ignoreSlow ? null : this.slowVerdict(bytesThisRun, this.now() - runStartedAt, size - uploadedBytes);
          if (slow) fatal ??= slow; // finishes parts already in flight (they are recorded), starts no new ones
          await this.d.queue.update(rec.clientRecordingId, (r) => { r.parts = [...r.parts.filter((p) => p.partNumber !== n), part].sort((a, b) => a.partNumber - b.partNumber); });
          this.emit(rec, uploadedBytes, size);
        } catch (e) {
          fatal ??= e;
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(this.concurrency, missing.length) }, worker));
    if (fatal !== undefined) throw fatal;
    return (await this.d.queue.get(rec.clientRecordingId))!;
  }

  /**
   * The connection is too slow to be worth holding the radio for: pause and try later. Judged on the overall rate of this
   * run (two parts share the link, so a per-part rate would read half), and only when finishing would take long.
   */
  private slowVerdict(bytesThisRun: number, elapsedMs: number, remainingBytes: number): Retryable | null {
    if (remainingBytes <= 0 || bytesThisRun < this.slowMinSampleBytes || elapsedMs <= 0) return null;
    const rate = bytesThisRun / (elapsedMs / 1000);
    if (rate >= this.slowBytesPerSec) return null;
    const etaMs = (remainingBytes / rate) * 1000;
    if (etaMs <= this.slowMinEtaMs) return null;
    const minutes = Math.max(1, Math.round(this.slowRetryDelayMs / 60_000));
    return new Retryable(
      `The connection is slow (about ${Math.max(1, Math.round(rate / 1024))} KB/s), so uploading is paused. It tries again in about ${minutes} min, or tap Retry now to upload anyway.`,
      'SLOW_CONNECTION',
      this.slowRetryDelayMs,
    );
  }

  private async uploadOne(
    rec: LocalRecording, n: number, size: number, partSize: number,
    urls: Map<number, PresignedPart>, presign: (nums: number[]) => Promise<void>, batchHint: number[],
  ): Promise<{ partNumber: number; etag: string; size: number }> {
    const offset = (n - 1) * partSize;
    const length = Math.min(partSize, size - offset);
    for (let attempt = 1; ; attempt++) {
      const cached = urls.get(n);
      if (!cached || Date.parse(cached.expiresAt) - this.now() < 30_000) await presign(batchHint.length ? batchHint : [n]);
      const url = urls.get(n)?.url;
      if (!url) throw new Error(`The server returned no upload URL for part ${n}.`);
      try {
        const { etag } = await this.d.uploader.uploadPart({ url, filePath: rec.filePath!, offset, length });
        if (!etag) throw new Error(`Storage accepted part ${n} but returned no ETag.`);
        return { partNumber: n, etag, size: length };
      } catch (e) {
        const status = e instanceof UploadHttpError ? e.status : 0;
        if (status === 403) urls.delete(n); // the presigned URL expired: sign again and retry
        const retryable = status === 0 || status === 403 || status === 408 || status === 429 || status >= 500;
        if (!retryable) throw new Fatal(`Storage refused part ${n} (HTTP ${status}).`, 'UPLOAD_REFUSED');
        if (attempt >= this.maxPartAttempts) throw new Retryable(`Part ${n} failed ${attempt} times (${e instanceof Error ? e.message : String(e)}).`);
        await this.sleep(Math.min(30_000, 1000 * 2 ** (attempt - 1)) * (0.75 + this.random() * 0.5));
      }
    }
  }

  private async complete(start: LocalRecording, size: number): Promise<LocalRecording> {
    let rec = start;
    for (let i = 0; ; i++) {
      try {
        const parts = [...rec.parts].sort((a, b) => a.partNumber - b.partNumber).map(({ partNumber, etag }) => ({ partNumber, etag }));
        await this.d.api.uploadComplete(rec.serverId!, parts, rec.durationMs!);
        return rec;
      } catch (e) {
        // E3114: the server's parts differ from ours (a part replaced, or one missing). Trust the server and fill the gap.
        if (e instanceof ApiProblem && e.code === 'E3114' && i < MAX_COMPLETE_RECONCILES) {
          rec = await this.uploadMissingParts(rec, size);
          continue;
        }
        throw e;
      }
    }
  }

  // ── failure bookkeeping ───────────────────────────────────────────────────────────────────────────────────────────
  private async fail(id: string, error: unknown): Promise<LocalRecording> {
    const e = this.describe(error);
    return this.d.queue.update(id, (r) => {
      r.state = 'failed';
      r.error = e;
      const delay = error instanceof Retryable && error.delayMs !== undefined ? error.delayMs : Math.min(15 * 60_000, 5_000 * 2 ** Math.min(r.attempts, 8));
      r.nextRetryAt = e.retryable ? new Date(this.now() + delay).toISOString() : undefined;
    });
  }

  private describe(error: unknown): RecordingError {
    const at = new Date(this.now()).toISOString();
    if (error instanceof Fatal) return { message: error.message, code: error.code, retryable: false, at };
    if (error instanceof Retryable) return { message: error.message, code: error.code, retryable: true, at };
    // 401: the session expired or was revoked (the HTTP layer already tried a refresh). The recording is safe on the device and
    // uploads continue after the next sign-in, so this is retryable, with words that say what to do.
    if (error instanceof ApiProblem && error.status === 401) return { message: 'Sign in again to continue uploading. Your recording is safe on this device.', code: 'AUTH_REQUIRED', retryable: true, at };
    if (error instanceof ApiProblem) return { message: error.message, code: error.code, retryable: error.retryable, upgradeUrl: error.upgradeUrl, at };
    return { message: error instanceof Error ? error.message : String(error), code: null, retryable: true, at };
  }

  private emit(rec: LocalRecording, uploadedBytes: number, totalBytes: number) {
    this.d.onProgress?.({ clientRecordingId: rec.clientRecordingId, state: 'uploading', uploadedBytes, totalBytes });
  }
}

class Fatal extends Error {
  constructor(message: string, readonly code: string) { super(message); }
}
class Retryable extends Error {
  constructor(message: string, readonly code: string | null = null, readonly delayMs?: number) { super(message); }
}
