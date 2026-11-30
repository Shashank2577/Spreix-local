import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mic, Lock } from 'lucide-react';
import { Button } from '@/components/ui/v2/button';
import { Input } from '@/components/ui/v2/input';
import { PageShell } from '@/components/v2/page-shell';
import { useV2UserContext } from '@/components/v2/UserContext';
import { apiFetch } from '@/lib/http';

/**
 * Record a meeting on this computer: the microphone and the computer's sound (the other side of a call), transcribed
 * live by the speech model here. No bot joins the call. Starts at once and opens the live view.
 */
export function LocalRecord() {
  const { name, email } = useV2UserContext();
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [settingUp, setSettingUp] = useState(false);
  useEffect(() => { void apiFetch('/api/local/setup').then((r) => r.json()).then((j) => setSettingUp(j.data?.phase !== 'ready')).catch(() => {}); }, []);
  const start = async () => {
    setBusy(true); setError(null);
    try {
      const res = await apiFetch('/api/local/recordings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title }) });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Could not start recording');
      navigate(`/v2/live/${body.data.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  };
  return (
    <PageShell user={{ name, email, onSettings: () => navigate('/v2/settings') }} eyebrow="Record" title="Record a meeting">
      <div className="max-w-xl space-y-4">
        <div className="rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--surface-1)] p-5">
          <label htmlFor="local-record-title" className="text-[13px] font-medium text-[var(--ink-2)]">Title (optional)</label>
          <Input id="local-record-title" data-testid="local-record-title" className="mt-2" placeholder="Weekly sync" value={title} onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !busy) void start(); }} />
          <p className="mt-4 text-[13px] leading-5 text-[var(--ink-3)]">
            Spreix records your microphone and the sound of your call on this computer, and writes the transcript as people talk. No bot joins the call, so let everyone know you are recording.
          </p>
          <Button data-testid="local-record-start" variant="accent" className="mt-4 w-full gap-2" disabled={busy} onClick={() => void start()}>
            <Mic className="h-4 w-4" /> {busy ? 'Starting…' : 'Start recording'}
          </Button>
          {settingUp && <p data-testid="local-record-setup" className="mt-3 text-[13px] text-[var(--ink-2)]">Speech recognition is still setting up on this computer. You can record now: the transcript is written once it is ready.</p>}
          {error && <p role="alert" className="mt-3 text-[13px] text-[var(--danger,#DC2626)]">{error}</p>}
        </div>
        <p className="flex items-center gap-2 text-[12px] text-[var(--ink-3)]"><Lock className="h-3.5 w-3.5" /> Audio, transcript and notes stay on this computer.</p>
      </div>
    </PageShell>
  );
}
