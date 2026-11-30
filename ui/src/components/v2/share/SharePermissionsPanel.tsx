'use client';

/**
 * SharePermissionsPanel
 *
 * Invite specific people by email and manage per-person permission levels.
 *
 * TODO (Slice 4): Fetch people with access
 *   GET /api/recordings/[id]/share/permissions
 *   Returns: ShareAccessEntry[]
 *
 * TODO (Slice 4): Invite a person
 *   POST /api/recordings/[id]/share/permissions  { email: string, permission: SharePermission }
 *   Returns: ShareAccessEntry
 *
 * TODO (Slice 4): Update a person's permission
 *   PATCH /api/recordings/[id]/share/permissions/[entryId]  { permission: SharePermission }
 *
 * TODO (Slice 4): Remove a person's access
 *   DELETE /api/recordings/[id]/share/permissions/[entryId]
 */

import { useState, useCallback } from 'react';
import { UserPlus, X } from 'lucide-react';
import { Button } from '@/components/ui/v2/button';
import { Input } from '@/components/ui/v2/input';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/v2/avatar';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/v2/select';
import type { ShareAccessEntry, SharePermission } from './types';

// ── helpers ────────────────────────────────────────────────────────────────────

function initials(name: string): string {
  return name
    .split(' ')
    .map((w) => w[0] ?? '')
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

// ── types ──────────────────────────────────────────────────────────────────────

interface SharePermissionsPanelProps {
  recordingId: string;
  /** Initial access list. MOCK until API ships. */
  initialEntries?: ShareAccessEntry[];
}

// ── component ──────────────────────────────────────────────────────────────────

export function SharePermissionsPanel({
  recordingId: _recordingId,
  initialEntries = [],
}: SharePermissionsPanelProps) {
  // TODO (Slice 4): replace local state with React Query data + mutations
  const [entries, setEntries] = useState<ShareAccessEntry[]>(initialEntries);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<SharePermission>('view');
  const [inviting, setInviting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /* ── invite handler ───────────────────────────────────────────────────── */

  const handleInvite = useCallback(async () => {
    const trimmed = inviteEmail.trim().toLowerCase();
    if (!trimmed) return;

    // Basic email validation
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError('Please enter a valid email address.');
      return;
    }

    if (entries.some((e) => e.email === trimmed)) {
      setError('This person already has access.');
      return;
    }

    setInviting(true);
    setError(null);

    // TODO (Slice 4): POST /api/recordings/[id]/share/permissions  { email: trimmed, permission: inviteRole }
    // Simulate async invite
    await new Promise<void>((r) => setTimeout(r, 400));

    setEntries((prev) => [
      ...prev,
      {
        id: Math.random().toString(36).slice(2),
        name: trimmed.split('@')[0] ?? trimmed,
        email: trimmed,
        permission: inviteRole,
      },
    ]);
    setInviteEmail('');
    setInviting(false);
  }, [inviteEmail, inviteRole, entries]);

  /* ── update permission ────────────────────────────────────────────────── */

  const handlePermissionChange = useCallback(
    (entryId: string, permission: SharePermission) => {
      // TODO (Slice 4): PATCH /api/recordings/[id]/share/permissions/[entryId]  { permission }
      setEntries((prev) =>
        prev.map((e) => (e.id === entryId ? { ...e, permission } : e)),
      );
    },
    [],
  );

  /* ── remove ───────────────────────────────────────────────────────────── */

  const handleRemove = useCallback((entryId: string) => {
    // TODO (Slice 4): DELETE /api/recordings/[id]/share/permissions/[entryId]
    setEntries((prev) => prev.filter((e) => e.id !== entryId));
  }, []);

  /* ── render ───────────────────────────────────────────────────────────── */

  return (
    <section
      aria-label="People with access"
      className="rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--surface-1)] p-5"
    >
      <div className="mb-4 flex items-center gap-2">
        <UserPlus className="h-4 w-4 shrink-0 text-[var(--ink-3)]" />
        <h2 className="text-[13px] font-semibold text-[var(--ink-1)]">
          People with access
        </h2>
      </div>

      {/* Invite row */}
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          type="email"
          placeholder="Invite by email"
          value={inviteEmail}
          onChange={(e) => {
            setInviteEmail(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleInvite();
          }}
          className="flex-1 text-[13px]"
          aria-label="Email to invite"
        />

        <Select
          value={inviteRole}
          onValueChange={(v) => setInviteRole(v as SharePermission)}
        >
          <SelectTrigger className="w-28 text-[13px]" aria-label="Permission level">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="view">View</SelectItem>
            <SelectItem value="comment">Comment</SelectItem>
            <SelectItem value="edit">Edit</SelectItem>
          </SelectContent>
        </Select>

        <Button
          variant="accent"
          size="sm"
          onClick={handleInvite}
          disabled={inviting || !inviteEmail.trim()}
          className="shrink-0"
        >
          {inviting ? 'Inviting…' : 'Invite'}
        </Button>
      </div>

      {error && (
        <p className="mb-3 text-[12px] text-[var(--danger)]" role="alert">
          {error}
        </p>
      )}

      {/* Access list */}
      {entries.length === 0 ? (
        <p className="text-center text-[12px] text-[var(--ink-3)] py-4">
          No one has been invited yet.
        </p>
      ) : (
        <ul className="space-y-2" aria-label="Access list">
          {entries.map((entry) => (
            <li
              key={entry.id}
              className="flex items-center gap-3 rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-0)] px-3 py-2"
            >
              <Avatar className="h-7 w-7 shrink-0">
                {entry.avatarUrl && (
                  <AvatarImage src={entry.avatarUrl} alt={entry.name} />
                )}
                <AvatarFallback className="text-[10px]">
                  {initials(entry.name)}
                </AvatarFallback>
              </Avatar>

              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-[var(--ink-1)]">
                  {entry.name}
                </p>
                <p className="truncate text-[11px] text-[var(--ink-3)]">
                  {entry.email}
                </p>
              </div>

              <Select
                value={entry.permission}
                onValueChange={(v) =>
                  handlePermissionChange(entry.id, v as SharePermission)
                }
              >
                <SelectTrigger
                  className="h-7 w-24 text-[12px]"
                  aria-label={`Permission for ${entry.name}`}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="view">View</SelectItem>
                  <SelectItem value="comment">Comment</SelectItem>
                  <SelectItem value="edit">Edit</SelectItem>
                </SelectContent>
              </Select>

              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => handleRemove(entry.id)}
                aria-label={`Remove ${entry.name}`}
                className="shrink-0 text-[var(--ink-3)] hover:text-[var(--danger)]"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
