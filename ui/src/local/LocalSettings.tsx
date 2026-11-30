import { useEffect, useState, type ReactNode } from 'react';
import { Switch } from '@/components/ui/v2/switch';
import { Button } from '@/components/ui/v2/button';
import { Input } from '@/components/ui/v2/input';
import { apiFetch } from '@/lib/http';
import { desktop } from '@/local/desktop';

/* eslint-disable @typescript-eslint/no-explicit-any */

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--surface-1)] p-5">
      <h2 className="text-[15px] font-semibold text-[var(--ink-1)]">{title}</h2>
      {description && <p className="mt-1 text-[13px] leading-5 text-[var(--ink-3)]">{description}</p>}
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}
function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0"><p className="text-[13px] font-medium text-[var(--ink-1)]">{label}</p>{hint && <p className="mt-0.5 text-[12px] leading-[18px] text-[var(--ink-3)]">{hint}</p>}</div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

const keys = (accel: string) => accel.split('+').map((k) => (k === 'Control' ? 'Ctrl' : k === 'CommandOrControl' ? 'Ctrl' : k === 'Command' ? '⌘' : k)).join(' + ');

/** Settings that belong to this computer: who you are in transcripts, dictation, screen capture, the voice, and sync (optional) */
export function LocalSettings() {
  const api = desktop();
  const [name, setName] = useState('');
  const [dict, setDict] = useState<any>(null);
  const [screen, setScreen] = useState<any>(null);
  const [voice, setVoice] = useState<any>(null);
  const [sync, setSync] = useState<any>(null);
  const [syncOpen, setSyncOpen] = useState(false);
  const [form, setForm] = useState<any>({});
  const [syncError, setSyncError] = useState<string | null>(null);
  const [sampleBusy, setSampleBusy] = useState(false);
  useEffect(() => {
    void apiFetch('/api/local/settings').then((r) => r.json()).then((j) => setName(j.data?.myName ?? ''))
    if (!api) return
    void api.dictation.get().then(setDict); void api.screenCapture.get().then(setScreen); void api.voice.get().then(setVoice)
    void api.cloudSync.get().then((s) => { setSync(s); setForm(s) })
    const offs = [api.dictation.onState(setDict), api.voice.onState(setVoice), api.cloudSync.onState(setSync)]
    return () => offs.forEach((f) => f())
  }, [api])
  const saveName = () => void apiFetch('/api/local/settings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ myName: name }) })
  const sample = async () => {
    if (!api) return
    setSampleBusy(true)
    try {
      const r = await api.voice.speak('Hi, this is how your notes sound when Spreix reads them aloud.')
      if ('wav' in r) { const url = URL.createObjectURL(new Blob([r.wav as BlobPart], { type: 'audio/wav' })); const a = new Audio(url); a.onended = () => URL.revokeObjectURL(url); await a.play() }
    } finally { setSampleBusy(false) }
  }
  const saveSync = async () => {
    if (!api) return
    setSyncError(null)
    const r = await api.cloudSync.save(form)
    setSync(r.state); if (r.error) setSyncError(r.error); else setSyncOpen(false)
  }

  return (
    <div data-testid="local-settings" className="space-y-5">
      <Section title="You" description="The name used for you in transcripts and notes.">
        <div className="flex gap-2"><Input data-testid="local-name" value={name} onChange={(e) => setName(e.target.value)} onBlur={saveName} className="max-w-xs" /></div>
      </Section>

      {dict && <Section title="Dictation" description="Press the shortcut in any app, speak, and press it again: what you said is typed where you are, tidied up by the notes model on this computer.">
        <Row label="Dictate anywhere"><Switch data-testid="local-dictation" checked={dict.on} onCheckedChange={(on) => void api!.dictation.set({ on }).then(setDict)} /></Row>
        {dict.on && <>
          <Row label="Shortcut" hint={dict.registered ? 'Press once to start and again to stop.' : 'Another app uses this shortcut.'}><kbd className="rounded-md border border-[var(--line)] px-2 py-1 text-[12px]">{keys(dict.shortcut)}</kbd></Row>
          <Row label="Tidy up with the notes model" hint="Takes out fillers and false starts and fixes punctuation."><Switch checked={dict.cleanup} onCheckedChange={(cleanup) => void api!.dictation.set({ cleanup }).then(setDict)} /></Row>
          {dict.history?.length > 0 && <div className="space-y-2">{dict.history.slice(0, 3).map((h: any) => <p key={h.at} className="rounded-md border border-[var(--line)] p-2 text-[13px] text-[var(--ink-2)]">{h.text}</p>)}</div>}
        </>}
      </Section>}

      {screen && <Section title="Screen during meetings" description="Keeps each new slide or shared screen while a meeting records, reads its text on this computer (Mirage), and uses it in the notes. Ask everyone before you capture what they share.">
        <Row label="Capture slides"><Switch data-testid="local-screen" checked={screen.on} onCheckedChange={(on) => void api!.screenCapture.set({ on }).then(setScreen)} /></Row>
      </Section>}

      {voice && <Section title="Reading voice" description="Notes are read aloud by a voice that runs on this computer (Kokoro). It downloads once, about 90 MB.">
        <Row label="Voice">
          <select data-testid="local-voice" value={voice.voice} onChange={(e) => void api!.voice.set({ voice: e.target.value }).then(setVoice)} className="rounded-md border border-[var(--line)] bg-[var(--surface-0)] px-2 py-1 text-[13px]">
            {voice.voices.map((v: any) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </Row>
        <Button variant="secondary" size="sm" disabled={sampleBusy} onClick={() => void sample()}>{sampleBusy ? 'Preparing voice…' : 'Play a sample'}</Button>
      </Section>}

      {sync && <Section title="Sync to your storage (optional)" description="Off unless you add a bucket. Each finished meeting goes to your own S3-compatible storage (Amazon S3, Cloudflare R2, MinIO). Everything works without it.">
        <Row label="Sync meetings" hint={sync.on ? `s3://${sync.bucket}${sync.prefix ? `/${sync.prefix}` : ''} · ${sync.status.state}` : 'Off'}>
          <Switch checked={sync.on} onCheckedChange={(on) => { if (on && !sync.hasSecret) setSyncOpen(true); else void api!.cloudSync.set(on).then(setSync) }} />
        </Row>
        {syncOpen && <div className="grid gap-2">
          {(['endpoint', 'region', 'bucket', 'prefix', 'accessKeyId'] as const).map((k) => <Input key={k} placeholder={{ endpoint: 'Endpoint (empty for Amazon S3)', region: 'Region', bucket: 'Bucket', prefix: 'Folder in the bucket (optional)', accessKeyId: 'Access key' }[k]} value={form[k] ?? ''} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />)}
          <Input type="password" placeholder={sync.hasSecret ? 'Secret key (saved)' : 'Secret key'} onChange={(e) => setForm({ ...form, secretAccessKey: e.target.value })} />
          {syncError && <p role="alert" className="text-[13px] text-[var(--danger,#DC2626)]">{syncError}</p>}
          <div className="flex gap-2"><Button size="sm" variant="accent" onClick={() => void saveSync()}>Save and sync</Button><Button size="sm" variant="ghost" onClick={() => setSyncOpen(false)}>Cancel</Button></div>
        </div>}
      </Section>}
    </div>
  );
}
