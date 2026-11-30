import type { KeyValueStore } from '@/native/kv';
import type { ConsentRequest } from '@/native/upload/api';

export type RecordingState = 'recording' | 'saved' | 'uploading' | 'done' | 'failed' | 'aborted';

export interface RecordingError {
  message: string;
  code: string | null;
  /** True: nothing the user must do; the engine will try again. False: needs the user (quota, invalid media, ...). */
  retryable: boolean;
  upgradeUrl?: string;
  at: string;
}

/** Everything the app knows about one local recording. Persisted after every step so a kill loses nothing. */
export interface LocalRecording {
  /** Idempotency key for the server and the identity of this entry. */
  clientRecordingId: string;
  source: 'mobile' | 'desktop';
  title: string;
  startedAt: string;
  contentType: string;
  projectId?: string | null;
  durationMs?: number;
  /** Set when the audio was recovered after the app or OS cut the recording short: the tail may be missing. */
  recovered?: boolean;
  filePath?: string;
  fileSizeBytes?: number;
  /** Notice shown BEFORE recording started; sent to the server before any audio is uploaded. */
  consent?: ConsentRequest;
  serverId?: string;
  consentSent: boolean;
  upload?: { uploadId: string; partSizeBytes: number; maxParts: number };
  parts: Array<{ partNumber: number; etag: string; size: number }>;
  state: RecordingState;
  error?: RecordingError;
  attempts: number;
  /** Set by the person's "Retry now": that attempt does not pause for a slow connection. Cleared when the attempt starts. */
  uploadEvenIfSlow?: boolean;
  nextRetryAt?: string;
  createdAt: string;
  updatedAt: string;
}

const PREFIX = 'spreix.rec.';

/** Durable queue of local recordings. Updates to one entry are serialised so concurrent writers cannot lose each other's changes. */
export class RecordingQueue {
  private locks = new Map<string, Promise<unknown>>();
  private listeners = new Set<() => void>();
  constructor(private readonly kv: KeyValueStore, private readonly now: () => number = Date.now) {}

  /** Called after every change (put/update/remove), so lists can re-render. */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  private changed() {
    this.listeners.forEach((l) => l());
  }

  async get(id: string): Promise<LocalRecording | null> {
    const raw = await this.kv.get(PREFIX + id);
    if (raw === null) return null;
    try {
      return JSON.parse(raw) as LocalRecording;
    } catch {
      throw new Error(`The stored recording ${id} is corrupt; it was NOT discarded (key ${PREFIX}${id}).`);
    }
  }

  async put(rec: LocalRecording): Promise<void> {
    await this.kv.set(PREFIX + rec.clientRecordingId, JSON.stringify({ ...rec, updatedAt: new Date(this.now()).toISOString() }));
    this.changed();
  }

  /** Read-modify-write under a per-entry lock. */
  update(id: string, mutate: (rec: LocalRecording) => void): Promise<LocalRecording> {
    const run = (this.locks.get(id) ?? Promise.resolve()).then(async () => {
      const rec = await this.get(id);
      if (!rec) throw new Error(`No local recording ${id}`);
      mutate(rec);
      await this.put(rec);
      return rec;
    });
    this.locks.set(id, run.catch(() => undefined));
    return run;
  }

  async list(): Promise<{ recordings: LocalRecording[]; corruptKeys: string[] }> {
    const recordings: LocalRecording[] = [];
    const corruptKeys: string[] = [];
    for (const key of await this.kv.keys(PREFIX)) {
      try {
        recordings.push(JSON.parse((await this.kv.get(key)) ?? 'null') as LocalRecording);
      } catch {
        corruptKeys.push(key);
      }
    }
    recordings.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return { recordings: recordings.filter(Boolean), corruptKeys };
  }

  async remove(id: string): Promise<void> {
    await this.kv.remove(PREFIX + id);
    this.changed();
  }
}
