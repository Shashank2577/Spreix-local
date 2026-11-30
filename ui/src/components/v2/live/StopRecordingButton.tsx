'use client';

/**
 * Stop the bot that is recording this meeting. Confirmed first: the bot leaves
 * the meeting for everyone to see. The request only STARTS the stop
 * (POST /api/recordings/[id]/stop -> 202); the page learns the bot has left and
 * uploaded the same way it learns every other end — through the live stream's
 * status change — and then shows "Stopped by you".
 */

import { isLocal } from '@/lib/local';
import { apiFetch as spreixFetch } from '@/lib/http';
import { useState } from 'react';
import { Square } from 'lucide-react';
import { Button } from '@/components/ui/v2/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/v2/alert-dialog';

interface StopRecordingButtonProps {
  recordingId: string;
}

export function StopRecordingButton({ recordingId }: StopRecordingButtonProps) {
  const [state, setState] = useState<'idle' | 'stopping' | 'error'>('idle');
  const [message, setMessage] = useState<string | null>(null);

  async function stop() {
    setState('stopping');
    setMessage(null);
    try {
      const res = await spreixFetch(`/api/recordings/${recordingId}/stop`, { method: 'POST' });
      if (res.ok) return; // stays "stopping" until the status stream reports the end
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      setMessage(body?.error ?? 'The bot could not be stopped.');
      setState('error');
    } catch {
      setMessage('The bot could not be stopped.');
      setState('error');
    }
  }

  return (
    <div className="flex items-center gap-2">
      {state === 'error' && message && (
        <span role="alert" className="text-[12px] text-[var(--danger,#DC2626)]">
          {message}
        </span>
      )}
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="outline" size="sm" className="gap-1.5" disabled={state === 'stopping'}>
            <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            {state === 'stopping' ? 'Stopping…' : 'Stop recording'}
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Stop recording?</AlertDialogTitle>
            <AlertDialogDescription>
              {isLocal() ? 'Recording stops, and Spreix writes the transcript, summary and action items on this computer.' : `The bot will leave the meeting and save what it has recorded so far. Spreix will then
              generate the transcript and summary.`}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep recording</AlertDialogCancel>
            <AlertDialogAction onClick={() => void stop()}>Stop recording</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
