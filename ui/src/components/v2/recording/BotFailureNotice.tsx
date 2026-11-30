'use client';

/**
 * The bot never recorded (failed / not_admitted): say why, and offer to send
 * it again. Rendered by the live page and the recording page, so a user who
 * left the live page can still find the reason and the retry.
 */

import { useState } from 'react';
import { Button } from '@/components/ui/v2/button';
import { SendNotetakerModal } from '@/components/v2/send-notetaker-modal';
import { botFailureMessage } from '@/components/v2/live/status-view';

interface BotFailureNoticeProps {
  status: string | null;
  errorMessage: string | null | undefined;
  meetingUrl: string | null | undefined;
  /** Shown instead of the retry when there is no meeting URL to send it to. */
  fallbackHref?: string;
}

export function BotFailureNotice({
  status,
  errorMessage,
  meetingUrl,
  fallbackHref,
}: BotFailureNoticeProps) {
  const [retryOpen, setRetryOpen] = useState(false);
  const message = botFailureMessage(status, errorMessage);
  if (!message) return null;

  return (
    <>
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--r-lg)] border border-[var(--danger)] bg-[var(--danger-soft,#FEE2E2)] px-4 py-3"
      >
        <p className="text-[13px] text-[var(--danger,#DC2626)]">{message}</p>
        {meetingUrl ? (
          <Button variant="accent" size="sm" className="shrink-0" onClick={() => setRetryOpen(true)}>
            Send the bot again
          </Button>
        ) : fallbackHref ? (
          <Button variant="secondary" size="sm" asChild className="shrink-0">
            <a href={fallbackHref}>Open recording</a>
          </Button>
        ) : null}
      </div>

      {retryOpen && (
        <SendNotetakerModal
          open={retryOpen}
          onOpenChange={setRetryOpen}
          initialMeetingUrl={meetingUrl ?? undefined}
        />
      )}
    </>
  );
}
