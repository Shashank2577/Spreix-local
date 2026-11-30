import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, useState, type ReactNode } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Network } from '@capacitor/network';
import { SpreixRecorder } from 'spreix-recorder';
import { deviceAuth } from '@/auth';
import { selectKv } from '@/native/kv';
import { getRuntime, isNativeShell } from '@/native/runtime';
import { createPluginFileSystem, createPluginUploader } from '@/native/recorder/plugin-adapters';
import { RecorderController, type RecorderState } from '@/native/recorder/controller';
import { nativeApi } from '@/native/upload/api';
import { UploadEngine, type Progress } from '@/native/upload/engine';
import { decideKeepAlive } from '@/native/upload/keepalive';
import { RecordingQueue, type LocalRecording } from '@/native/upload/queue';

/** Latest upload progress per recording, observable. */
export class ProgressStore {
  private map = new Map<string, Progress>();
  private listeners = new Set<() => void>();
  set(p: Progress) {
    this.map.set(p.clientRecordingId, p);
    this.listeners.forEach((l) => l());
  }
  get(id: string): Progress | undefined {
    return this.map.get(id);
  }
  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
}

export interface RecorderServices {
  controller: RecorderController;
  engine: UploadEngine;
  queue: RecordingQueue;
  progress: ProgressStore;
}

export function createRecorderServices(): RecorderServices {
  const queue = new RecordingQueue(selectKv());
  const progress = new ProgressStore();
  const engine = new UploadEngine({
    api: nativeApi,
    uploader: createPluginUploader(SpreixRecorder),
    fs: createPluginFileSystem(SpreixRecorder),
    queue,
    onProgress: (p) => progress.set(p),
  });
  const controller = new RecorderController({
    plugin: SpreixRecorder,
    queue,
    engine,
    source: getRuntime() === 'desktop' ? 'desktop' : 'mobile',
    locale: typeof navigator === 'undefined' ? undefined : navigator.language,
  });
  return { controller, engine, queue, progress };
}

/** null in a plain browser (no recorder exists there). */
const RecorderContext = createContext<RecorderServices | null>(null);
export { RecorderContext };

export function useRecorderServices(): RecorderServices | null {
  return useContext(RecorderContext);
}

export function RecorderProvider({ children, services }: { children: ReactNode; services?: RecorderServices | null }) {
  const real = useMemo(() => (services !== undefined ? services : isNativeShell() ? createRecorderServices() : null), [services]);

  useEffect(() => {
    if (!real) return;
    let alive = true;
    const cleanups: Array<() => void | Promise<void>> = [];
    (async () => {
      try {
        await real.controller.attach(); // listens to the plugin and salvages anything an earlier run left behind
        await real.engine.resumeAll({ ignoreBackoff: true });
      } catch (e) {
        console.error('Recorder start-up failed', e); // visible in the console and in each entry; never hidden from the user's data
      }
      if (!alive) return;
      const app = await CapacitorApp.addListener('appStateChange', ({ isActive }) => { if (isActive) void real.engine.resumeAll(); });
      const net = await Network.addListener('networkStatusChange', ({ connected }) => { if (connected) void real.engine.resumeAll({ ignoreBackoff: true }); });
      // Uploads that were waiting for a valid session continue the moment the person signs in again.
      const offAuth = deviceAuth.onChange((e) => { if (e.type === 'signedIn') void real.engine.resumeAll({ ignoreBackoff: true }); });
      // "Will retry automatically" must be true while the app stays open: the network may never change (a server blip
      // behind a working link), so wake up when the earliest backoff expires.
      let timer: ReturnType<typeof setTimeout> | undefined;
      const schedule = async () => {
        clearTimeout(timer);
        const ms = await real.engine.msUntilNextRetry();
        if (!alive || ms === null) return;
        timer = setTimeout(() => void real.engine.resumeAll().finally(() => alive && void schedule()), Math.max(ms, 1000));
      };
      // Keep the app process alive while uploads are in flight (Android: foreground service), so the OS does not freeze it
      // when the screen turns off. Re-asserted every minute so the service's own watchdog never fires on live work, and so
      // the bound on pure backoff waiting (decideKeepAlive) is re-evaluated even when nothing in the queue changes.
      let keepAlive = false;
      let waitingSince: number | null = null;
      let applying: Promise<void> = Promise.resolve();
      const applyKeepAlive = () => {
        applying = applying.then(async () => {
          const { recordings } = await real.queue.list();
          const d = decideKeepAlive(recordings, Date.now(), waitingSince);
          waitingSince = d.waitingSince;
          try {
            if (d.active || keepAlive) await SpreixRecorder.keepAliveForUploads({ active: d.active });
            keepAlive = d.active;
          } catch (e) {
            const message = `Could not keep the app awake for background uploads (${e instanceof Error ? e.message : String(e)}). Keep Spreix open until this uploads.`;
            console.error(message);
            await Promise.all(recordings.filter((r) => r.state === 'failed' && r.error && !r.error.message.includes('Could not keep the app awake')).map((r) =>
              real.queue.update(r.clientRecordingId, (x) => {
                if (x.error) x.error = { ...x.error, message: `${x.error.message} ${message}` };
              })));
          }
        }).catch((e) => console.error('Keep-alive update failed', e));
        return applying;
      };
      const offQueue = real.queue.onChange(() => { void schedule(); void applyKeepAlive(); });
      const heartbeat = setInterval(() => void applyKeepAlive(), 60_000);
      void schedule();
      void applyKeepAlive();
      cleanups.push(
        () => app.remove(), () => net.remove(), () => real.controller.detach(), offAuth, offQueue, () => clearTimeout(timer), () => clearInterval(heartbeat),
        // Never leave the service running behind a closed provider.
        () => { if (keepAlive) void SpreixRecorder.keepAliveForUploads({ active: false }).catch(() => {}); },
      );
    })();
    return () => { alive = false; cleanups.forEach((c) => void c()); };
  }, [real]);

  return <RecorderContext.Provider value={real}>{children}</RecorderContext.Provider>;
}

export function useRecorderState(controller: RecorderController): RecorderState {
  return useSyncExternalStore(
    (l) => controller.subscribe(l),
    () => controller.getState(),
  );
}

export function useQueueEntries(queue: RecordingQueue): { entries: LocalRecording[]; corruptKeys: string[] } {
  const [snapshot, setSnapshot] = useState<{ entries: LocalRecording[]; corruptKeys: string[] }>({ entries: [], corruptKeys: [] });
  useEffect(() => {
    let alive = true;
    const refresh = () => queue.list().then(({ recordings, corruptKeys }) => alive && setSnapshot({ entries: recordings.filter((r) => r.state !== 'aborted').reverse(), corruptKeys }));
    void refresh();
    const off = queue.onChange(() => void refresh());
    return () => { alive = false; off(); };
  }, [queue]);
  return snapshot;
}
