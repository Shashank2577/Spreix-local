'use client';

import { useState } from 'react';
import {
  AlignLeft,
  CheckSquare,
  GitBranch,
  AlertTriangle,
  ArrowRight,
  HelpCircle,
  Copy,
  Check,
  Send,
} from 'lucide-react';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/v2/popover';
import { Button } from '@/components/ui/v2/button';
import type { OutputBlock as OutputBlockType } from './types';

/* ── type → visual config ───────────────────────────────────────────────── */

type BlockConfig = {
  borderColor: string;
  bgColor: string;
  iconColor: string;
  Icon: React.ComponentType<{ className?: string }>;
  label: string;
};

const BLOCK_CONFIG: Record<OutputBlockType['type'], BlockConfig> = {
  summary:      { borderColor: 'border-l-blue-500',   bgColor: 'bg-blue-50 dark:bg-blue-950/30',   iconColor: 'text-blue-500',   Icon: AlignLeft,      label: 'Summary'      },
  action_items: { borderColor: 'border-l-orange-500', bgColor: 'bg-orange-50 dark:bg-orange-950/30', iconColor: 'text-orange-500', Icon: CheckSquare,    label: 'Action Item'  },
  decisions:    { borderColor: 'border-l-green-500',  bgColor: 'bg-green-50 dark:bg-green-950/30',  iconColor: 'text-green-500',  Icon: GitBranch,      label: 'Decision'     },
  risks:        { borderColor: 'border-l-red-500',    bgColor: 'bg-red-50 dark:bg-red-950/30',      iconColor: 'text-red-500',    Icon: AlertTriangle,  label: 'Risk'         },
  followups:    { borderColor: 'border-l-purple-500', bgColor: 'bg-purple-50 dark:bg-purple-950/30', iconColor: 'text-purple-500', Icon: ArrowRight,     label: 'Follow-up'    },
  questions:    { borderColor: 'border-l-yellow-500', bgColor: 'bg-yellow-50 dark:bg-yellow-950/30', iconColor: 'text-yellow-500', Icon: HelpCircle,     label: 'Question'     },
};

const DESTINATION_OPTIONS: Array<{ key: string; label: string }> = [
  { key: 'slack',  label: 'Slack'  },
  { key: 'linear', label: 'Linear' },
  { key: 'notion', label: 'Notion' },
  { key: 'email',  label: 'Email'  },
];

/* ── component ──────────────────────────────────────────────────────────── */

interface OutputBlockProps {
  block: OutputBlockType;
}

export function OutputBlock({ block }: OutputBlockProps) {
  const { borderColor, bgColor, iconColor, Icon, label } = BLOCK_CONFIG[block.type];

  const [copied, setCopied] = useState(false);
  const [popoverOpen, setPopoverOpen] = useState(false);

  function handleCopy() {
    void navigator.clipboard.writeText(`${block.title}\n\n${block.content}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  function handleSendTo(destination: string) {
    // TODO: create an Outbox item for this block + destination
    // POST /api/outbox  { blockId: block.id, destination, content: block.content }
    setPopoverOpen(false);
  }

  return (
    <div
      className={`
        rounded-lg border border-[var(--line)] border-l-4 ${borderColor}
        ${bgColor} p-4 transition-shadow hover:shadow-sm
      `}
    >
      {/* Header row */}
      <div className="mb-2 flex items-start gap-2">
        <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} />
        <div className="flex-1 min-w-0">
          <span
            className={`mr-2 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${iconColor}`}
          >
            {label}
          </span>
          <span className="text-[14px] font-semibold leading-snug text-[var(--ink-1)]">
            {block.title}
          </span>
        </div>
      </div>

      {/* Content */}
      <pre className="mt-1 ml-6 whitespace-pre-wrap font-sans text-[13px] leading-5 text-[var(--ink-2)]">
        {block.content}
      </pre>

      {/* Footer actions */}
      <div className="mt-3 ml-6 flex items-center gap-2">
        {/* Copy button */}
        <Button
          variant="ghost"
          size="sm"
          className="h-7 gap-1.5 px-2 text-[12px] text-[var(--ink-3)] hover:text-[var(--ink-1)]"
          onClick={handleCopy}
        >
          {copied ? (
            <Check className="h-3 w-3 text-green-500" />
          ) : (
            <Copy className="h-3 w-3" />
          )}
          {copied ? 'Copied' : 'Copy'}
        </Button>

        {/* Send to... */}
        <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 gap-1.5 px-2 text-[12px] text-[var(--ink-3)] hover:text-[var(--ink-1)]"
            >
              <Send className="h-3 w-3" />
              Send to…
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-40 p-1" align="start">
            <div className="flex flex-col gap-0.5">
              {DESTINATION_OPTIONS.map(({ key, label: destLabel }) => (
                <Button
                  key={key}
                  variant="ghost"
                  size="sm"
                  className="h-8 justify-start px-2 text-[13px]"
                  onClick={() => handleSendTo(key)}
                >
                  {destLabel}
                </Button>
              ))}
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}
