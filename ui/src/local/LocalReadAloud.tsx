import { useEffect, useRef, useState } from 'react';
import { Volume2, Square } from 'lucide-react';
import { Button } from '@/components/ui/v2/button';
import { desktop } from '@/local/desktop';

/* eslint-disable @typescript-eslint/no-explicit-any */

/** what to read: the summary, the key topics, then the action items */
export function readableRecap(a: any): string {
  if (!a?.summary?.executiveSummary) return '';
  const topics = Array.isArray(a.summary.keyTopics) ? a.summary.keyTopics.map((t: any) => `${t.topic}. ${t.context ?? ''}`) : [];
  const tasks = Array.isArray(a.tasks) ? a.tasks.map((t: any) => `${t.ownerName ? `${t.ownerName}: ` : ''}${t.title}${t.dueDateRaw ? `, by ${t.dueDateRaw}` : ''}.`) : [];
  return [a.summary.executiveSummary, topics.length ? `Key topics. ${topics.join(' ')}` : '', tasks.length ? `Action items. ${tasks.join(' ')}` : ''].filter(Boolean).join('\n\n');
}

/** "Read aloud": the recap in the voice on this computer (Kokoro) */
export function LocalReadAloud({ analysis }: { analysis: unknown }) {
  const [phase, setPhase] = useState<'idle' | 'preparing' | 'playing'>('idle');
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => { audio.current?.pause(); }, []);
  const text = readableRecap(analysis);
  if (!text || !desktop()) return null;
  const go = async () => {
    if (phase !== 'idle') { audio.current?.pause(); setPhase('idle'); return; }
    setPhase('preparing');
    const r = await desktop()!.voice.speak(text);
    if (!('wav' in r)) { setPhase('idle'); return; }
    const url = URL.createObjectURL(new Blob([r.wav as BlobPart], { type: 'audio/wav' }));
    const a = new Audio(url);
    audio.current = a;
    a.onended = a.onpause = () => { URL.revokeObjectURL(url); setPhase('idle'); };
    setPhase('playing');
    await a.play().catch(() => setPhase('idle'));
  };
  return (
    <Button data-testid="local-read-aloud" data-phase={phase} variant="secondary" size="sm" className="gap-1.5" onClick={() => void go()}>
      {phase === 'playing' ? <Square className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
      {phase === 'preparing' ? 'Preparing voice…' : phase === 'playing' ? 'Stop reading' : 'Read aloud'}
    </Button>
  );
}
