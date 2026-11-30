'use client';

import { useState } from 'react';
import { Video, Loader2, CheckCircle, AlertCircle, X } from 'lucide-react';
import { Button } from '@/components/ui/v2/button';
import { Input } from '@/components/ui/v2/input';
import { Label } from '@/components/ui/v2/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/v2/dialog';
import { useJoinMeeting } from '@/hooks/use-recordings';

interface SendNotetakerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Pre-fill the link — e.g. re-sending a bot that failed or wasn't admitted.
   *  Read when the modal mounts. */
  initialMeetingUrl?: string;
}

export function SendNotetakerModal({ open, onOpenChange, initialMeetingUrl }: SendNotetakerModalProps) {
  const [meetingUrl, setMeetingUrl] = useState(initialMeetingUrl ?? '');
  const [botName, setBotName] = useState('');
  const { mutate: joinMeeting, isPending, isSuccess, isError, error, reset } = useJoinMeeting();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!meetingUrl.trim()) return;
    joinMeeting(
      { meetingUrl: meetingUrl.trim(), botName: botName.trim() || 'Spreix Notetaker' },
      {
        onSuccess: () => {
          setTimeout(() => {
            onOpenChange(false);
            reset();
            setMeetingUrl('');
            setBotName('');
          }, 2000);
        },
      },
    );
  };

  const handleOpenChange = (next: boolean) => {
    if (isPending) return;
    if (!next) {
      reset();
      setMeetingUrl('');
      setBotName('');
    }
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--accent-soft)]">
              <Video className="h-4 w-4 text-[var(--accent)]" />
            </div>
            <div>
              <DialogTitle>Send notetaker</DialogTitle>
              <DialogDescription>
                Paste a meeting link — Spreix will join and record it.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {isSuccess ? (
          <div className="flex flex-col items-center gap-2 py-6 text-center">
            <CheckCircle className="h-10 w-10 text-[var(--positive)]" />
            <p className="font-medium text-[var(--ink-1)]">Bot is joining!</p>
            <p className="text-[13px] text-[var(--ink-2)]">
              You&apos;ll see it appear in the meeting shortly.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-2 space-y-4">
            {isError && (
              <div className="flex items-start gap-2 rounded-lg border border-[var(--danger-soft)] bg-[var(--danger-soft)] px-3 py-2.5 text-[13px] text-[var(--danger)]">
                <AlertCircle className="mt-px h-4 w-4 shrink-0" />
                <span>{(error as Error)?.message || 'Could not join meeting. Check the URL and try again.'}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="meeting-url">Meeting URL</Label>
              <Input
                id="meeting-url"
                type="url"
                value={meetingUrl}
                onChange={(e) => setMeetingUrl(e.target.value)}
                placeholder="https://meet.google.com/abc-defg-hij"
                disabled={isPending}
                required
                autoFocus
              />
              <p className="text-[12px] text-[var(--ink-3)]">
                Supports Google Meet, Zoom, and Microsoft Teams
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="bot-name">
                Bot name <span className="text-[var(--ink-3)]">(optional)</span>
              </Label>
              <Input
                id="bot-name"
                type="text"
                value={botName}
                onChange={(e) => setBotName(e.target.value)}
                placeholder="Spreix Notetaker"
                disabled={isPending}
              />
            </div>

            <div className="flex gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                onClick={() => handleOpenChange(false)}
                disabled={isPending}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="accent"
                className="flex-1"
                disabled={isPending || !meetingUrl.trim()}
              >
                {isPending ? (
                  <>
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    Joining…
                  </>
                ) : (
                  'Send notetaker'
                )}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
