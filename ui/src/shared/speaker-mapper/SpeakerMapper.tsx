import { useCallback, useEffect, useState } from 'react';
import { formatTalkTime, speakerDisplayName, validateNewPerson } from './display';
import type { MapAction, MapperError, ParticipantItem, SpeakerItem, SpeakerMapperProps, SpeakersPayload } from './types';

const button = { padding: '6px 12px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--surface-1)', color: 'var(--ink-1)', fontSize: 13 } as const;
const field = { width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--surface-1)', color: 'var(--ink-1)', fontSize: 14 } as const;

const problemText = (e: unknown): string => (e && typeof e === 'object' && 'message' in e ? String((e as MapperError).message) : String(e));

/** Lets a person say who each detected speaker is. One speaker ↔ one person; email is optional. */
export function SpeakerMapper({ load, map, onChanged }: SpeakerMapperProps) {
  const [data, setData] = useState<SpeakersPayload | null>(null);
  const [loadError, setLoadError] = useState<MapperError | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoadError(null);
    try {
      setData(await load());
    } catch (e) {
      setLoadError(e as MapperError);
    }
  }, [load]);
  useEffect(() => { void refresh(); }, [refresh]);

  const apply = async (speaker: SpeakerItem, action: MapAction, before?: () => Promise<unknown>) => {
    setBusy(true);
    setProblem(null);
    try {
      if (before) await before();
      const res = await map(speaker.id, action);
      setData((d) => d && { ...d, participants: res.participants, speakers: d.speakers.map((s) => (s.id === res.speaker.id ? res.speaker : s.id !== speaker.id && s.mappedParticipantId && !res.participants.some((p) => p.speakerId === s.id) ? { ...s, mappedParticipantId: null } : s)) });
      setOpenId(null);
      onChanged?.();
    } catch (e) {
      setProblem(problemText(e));
      // A conflict or a stale view: show the truth again instead of leaving the screen out of date.
      void refresh();
    } finally {
      setBusy(false);
    }
  };

  if (loadError) {
    // 409 E3123: the analysis is not finished yet. Anything else is a real failure and says so.
    const notReady = loadError.code === 'E3123';
    return (
      <section aria-label="Speakers">
        <p role={notReady ? 'status' : 'alert'} style={{ color: notReady ? 'var(--ink-2)' : 'var(--danger)', fontSize: 14 }}>
          {notReady ? 'Speakers can be named once the transcript is ready.' : `Could not load speakers: ${loadError.message}`}
        </p>
        {!notReady && <button type="button" style={button} onClick={() => void refresh()}>Try again</button>}
      </section>
    );
  }
  if (!data) return <p role="status" style={{ color: 'var(--ink-3)', fontSize: 14 }}>Loading speakers…</p>;
  if (data.speakers.length === 0) return <p role="status" style={{ color: 'var(--ink-2)', fontSize: 14 }}>No speakers were detected in this recording.</p>;

  const speakerName = (id: string | null) => { const o = data.speakers.find((x) => x.id === id); return o ? speakerDisplayName(o) : undefined; };
  return (
    <section aria-label="Speakers" style={{ display: 'grid', gap: 10 }}>
      {problem && <p role="alert" style={{ color: 'var(--danger)', fontSize: 13 }}>{problem}</p>}
      {data.speakers.map((s) => {
        const mapped = data.participants.find((p) => p.id === s.mappedParticipantId);
        const open = openId === s.id;
        return (
          <article key={s.id} aria-label={s.label} style={{ padding: 12, borderRadius: 12, background: 'var(--surface-1)', border: '1px solid var(--line)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <strong style={{ fontSize: 14 }}>{speakerDisplayName(s)}</strong>
              <span style={{ color: 'var(--ink-3)', fontSize: 13 }}>{formatTalkTime(s.talkTimeSeconds)}</span>
            </div>
            <p style={{ marginTop: 2, fontSize: 12, color: 'var(--ink-3)' }}>{s.label}{mapped ? ` · matched to ${mapped.name}` : ' · not matched yet'}</p>
            {s.sampleSegments[0] && <blockquote style={{ marginTop: 6, fontSize: 13, color: 'var(--ink-2)' }}>“{s.sampleSegments[0].text}”</blockquote>}
            <div style={{ marginTop: 8, display: 'flex', gap: 8 }}>
              <button type="button" style={button} disabled={busy} aria-expanded={open} onClick={() => { setProblem(null); setOpenId(open ? null : s.id); }}>{mapped ? 'Change' : 'Who is this?'}</button>
              {mapped && <button type="button" style={button} disabled={busy} onClick={() => void apply(s, { clear: true })}>Unmatch</button>}
            </div>
            {open && <Picker speaker={s} participants={data.participants} busy={busy} speakerName={speakerName} onPick={(p, other) => void apply(s, { participantId: p.id }, other ? () => map(other, { clear: true }) : undefined)} onCreate={(name, email) => void apply(s, { newParticipant: email ? { name, email } : { name } })} />}
          </article>
        );
      })}
    </section>
  );
}

function Picker({ speaker, participants, busy, speakerName, onPick, onCreate }: {
  speaker: SpeakerItem; participants: ParticipantItem[]; busy: boolean; speakerName: (id: string | null) => string | undefined;
  onPick: (p: ParticipantItem, clearOtherSpeakerId: string | null) => void; onCreate: (name: string, email: string) => void;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <div style={{ marginTop: 10, display: 'grid', gap: 10 }}>
      {participants.length > 0 && (
        <ul aria-label="People in this meeting" style={{ display: 'grid', gap: 6, listStyle: 'none', padding: 0, margin: 0 }}>
          {participants.map((p) => {
            const elsewhere = p.speakerId && p.speakerId !== speaker.id ? p.speakerId : null;
            return (
              <li key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 14 }}>{p.name}{p.email ? <span style={{ color: 'var(--ink-3)', fontSize: 12 }}> · {p.email}</span> : null}</span>
                <button type="button" style={button} disabled={busy || p.speakerId === speaker.id} onClick={() => onPick(p, elsewhere)}>
                  {p.speakerId === speaker.id ? 'Matched' : elsewhere ? `Move here from ${speakerName(elsewhere) ?? 'another speaker'}` : 'Choose'}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <form noValidate onSubmit={(e) => { e.preventDefault(); const err = validateNewPerson(name, email); setError(err); if (!err) onCreate(name.trim(), email.trim()); }} style={{ display: 'grid', gap: 8 }}>
        <strong style={{ fontSize: 13 }}>Someone else</strong>
        <input aria-label="Name" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} style={field} maxLength={255} />
        <input aria-label="Email (optional)" placeholder="Email (optional)" type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} style={field} maxLength={255} />
        <p style={{ fontSize: 12, color: 'var(--ink-3)' }}>If you add an email, this person may receive the meeting recap, according to your workspace’s recap settings.</p>
        {error && <p role="alert" style={{ fontSize: 12, color: 'var(--danger)' }}>{error}</p>}
        <button type="submit" style={button} disabled={busy}>Add and match</button>
      </form>
    </div>
  );
}
