'use client';

import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Switch } from '@/components/ui/v2/switch';
import { Button } from '@/components/ui/v2/button';
import { Badge } from '@/components/ui/v2/badge';
import type { AutoRunRule } from './types';
import { describeScope, ruleAttention } from './scope-label';

interface RulesTableProps {
  rules: AutoRunRule[];
  busyId: string | null;
  onToggle: (rule: AutoRunRule, enabled: boolean) => void;
  onDelete: (rule: AutoRunRule) => void;
}

/** One card per rule (reads the same on a 390px phone and on desktop; no horizontal scroll). */
export function RulesTable({ rules, busyId, onToggle, onDelete }: RulesTableProps) {
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Auto-run rules">
      {rules.map((rule) => {
        const attention = ruleAttention(rule);
        const busy = busyId === rule.id;
        return (
          <li
            key={rule.id}
            className="flex flex-col gap-2 rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-1)] p-3 sm:flex-row sm:items-center sm:gap-4"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate text-[14px] font-medium text-[var(--ink-1)]">{rule.agent.name}</span>
                {rule.kind === 'organization' && <Badge variant="info">Organization</Badge>}
                {!rule.agent.available && <Badge variant="warn">Agent unavailable</Badge>}
              </div>
              <p className="mt-0.5 break-words text-[13px] text-[var(--ink-2)]">{describeScope(rule.scope, rule.kind)}</p>
              {rule.kind === 'organization' && (
                <p className="mt-0.5 text-[12px] text-[var(--ink-3)]">
                  Runs on every member&apos;s matching meetings; each draft goes to the member who owns the meeting.
                  {rule.createdBy.name ? ` Created by ${rule.createdBy.name}.` : ''}
                </p>
              )}
              {attention && (
                <p className="mt-1 break-words text-[12px] text-[var(--ink-3)]" data-testid="rule-attention">
                  {attention}
                </p>
              )}
            </div>

            {rule.canEdit && (
              <div className="flex shrink-0 items-center gap-3">
                <label className="flex items-center gap-2 text-[12px] text-[var(--ink-2)]">
                  <Switch
                    checked={rule.enabled}
                    disabled={busy}
                    onCheckedChange={(next) => onToggle(rule, next)}
                    aria-label={`${rule.enabled ? 'Turn off' : 'Turn on'} ${rule.agent.name} on ${describeScope(rule.scope, rule.kind)}`}
                  />
                  {rule.enabled ? 'On' : 'Off'}
                </label>

                {confirmingId === rule.id ? (
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="destructive"
                      size="sm"
                      disabled={busy}
                      onClick={() => {
                        setConfirmingId(null);
                        onDelete(rule);
                      }}
                    >
                      Delete
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setConfirmingId(null)}>
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    disabled={busy}
                    onClick={() => setConfirmingId(rule.id)}
                    aria-label={`Delete rule for ${rule.agent.name}`}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
