'use client';

/**
 * V2 Settings — Team section (spec §5, §7).
 *
 * Real org members + pending invitations from GET /api/team/members.
 * Admins can invite (POST /api/team/invitations — the raw accept token is
 * shown once for sharing), revoke invitations, change roles (owner only,
 * PATCH /api/team/members) and remove members (DELETE).
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { spreixWebOrigin } from '@/native/web-links';
import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Loader2,
  MoreHorizontal,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { Button } from '@/components/ui/v2/button';
import { Input } from '@/components/ui/v2/input';
import { cn } from '@/lib/utils';

type Role = 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER';

interface Member {
  id: string;
  userId: string;
  name: string | null;
  email: string | null;
  avatarUrl: string | null;
  role: Role;
  joinedAt: string;
}

interface Invitation {
  id: string;
  email: string;
  role: Role;
  expiresAt: string;
}

const ROLE_LABELS: Record<Role, string> = {
  OWNER: 'Owner',
  ADMIN: 'Admin',
  MEMBER: 'Member',
  VIEWER: 'Viewer',
};

function initials(nameOrEmail: string | null): string {
  const s = nameOrEmail ?? '?';
  return s.split(/[\s@.]+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('') || '?';
}

export function TeamSection() {
  const [members, setMembers] = useState<Member[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Invite dialog state
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'ADMIN' | 'MEMBER' | 'VIEWER'>('MEMBER');
  const [inviting, setInviting] = useState(false);
  const [acceptToken, setAcceptToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const fetchTeam = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await spreixFetch('/api/team/members');
      if (!res.ok) throw new Error('Failed to load team');
      const data = (await res.json()) as {
        members: Member[];
        invitations: Invitation[];
        canManage: boolean;
      };
      setMembers(data.members);
      setInvitations(data.invitations ?? []);
      setCanManage(data.canManage);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTeam();
  }, [fetchTeam]);

  async function sendInvite() {
    if (!inviteEmail.trim()) return;
    setInviting(true);
    setError(null);
    try {
      const res = await spreixFetch('/api/team/invitations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: inviteEmail.trim(), role: inviteRole }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(body?.error?.message ?? `Failed to create invitation (${res.status})`);
      }
      const data = (await res.json()) as { acceptToken: string };
      setAcceptToken(data.acceptToken); // show once
      setInviteEmail('');
      await fetchTeam();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unknown error');
    } finally {
      setInviting(false);
    }
  }

  async function removeMember(memberId: string) {
    setError(null);
    try {
      const res = await spreixFetch(`/api/team/members?id=${encodeURIComponent(memberId)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? 'Failed to remove member');
      }
      await fetchTeam();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unknown error');
    }
  }

  async function revokeInvitation(invitationId: string) {
    setError(null);
    try {
      const res = await spreixFetch(`/api/team/invitations?id=${encodeURIComponent(invitationId)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Failed to revoke invitation');
      await fetchTeam();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unknown error');
    }
  }

  async function changeRole(memberId: string, role: Role) {
    setError(null);
    try {
      const res = await spreixFetch('/api/team/members', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId, role }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? 'Failed to update role');
      }
      await fetchTeam();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unknown error');
    }
  }

  return (
    <section aria-labelledby="team-heading" className="max-w-3xl">
      <h2
        id="team-heading"
        className="text-base font-semibold text-[var(--ink-1)] mb-1"
      >
        Team
      </h2>
      <div className="flex items-start justify-between gap-3 mb-5">
        <p className="text-sm text-[var(--ink-3)]">
          People in your workspace and their access levels.
        </p>
        {canManage && (
          <Button size="sm" onClick={() => { setInviteOpen((v) => !v); setAcceptToken(null); }}>
            <UserPlus className="h-3 w-3" />
            Invite
          </Button>
        )}
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-[var(--danger)] bg-[var(--danger-soft)] p-3">
          <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--danger)]">
            <AlertCircle className="h-4 w-4" />
            {error}
          </div>
        </div>
      )}

      {/* Invite panel */}
      {canManage && inviteOpen && (
        <div className="mb-5 rounded-xl border border-[var(--line)] bg-[var(--surface-1)] p-4">
          {acceptToken ? (
            <div>
              <p className="text-sm font-medium text-[var(--ink-1)]">Invitation created</p>
              <p className="mt-1 text-xs text-[var(--ink-3)]">
                Share this one-time link with your teammate — they must open it while
                signed in with the invited email address:
              </p>
              <div className="mt-2 flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-md bg-[var(--surface-2)] px-2 py-1.5 font-v2-mono text-[11px] text-[var(--ink-2)]">
                  {typeof window !== 'undefined'
                    ? `${spreixWebOrigin()}/api/team/invitations/accept?token=${acceptToken}`
                    : `/api/team/invitations/accept?token=${acceptToken}`}
                </code>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const url = `${spreixWebOrigin()}/api/team/invitations/accept?token=${acceptToken}`;
                    navigator.clipboard.writeText(url).then(() => {
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    });
                  }}
                  aria-label="Copy invitation link"
                >
                  {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                </Button>
              </div>
              <p className="mt-2 text-[11px] text-[var(--ink-4)]">
                The link is valid for 7 days. This token is never shown again — copy it now.
              </p>
              <div className="mt-3">
                <Button variant="outline" size="sm" onClick={() => { setInviteOpen(false); setAcceptToken(null); }}>
                  Done
                </Button>
              </div>
            </div>
          ) : (
            <div>
              <label htmlFor="invite-email" className="text-xs font-medium text-[var(--ink-2)]">
                Email address
              </label>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <Input
                  id="invite-email"
                  type="email"
                  placeholder="teammate@company.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  className="max-w-xs flex-1"
                  onKeyDown={(e) => e.key === 'Enter' && sendInvite()}
                />
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as typeof inviteRole)}
                  className="rounded-md border border-[var(--line)] bg-[var(--surface-1)] px-2 py-2 text-xs text-[var(--ink-1)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  aria-label="Role for invited member"
                >
                  <option value="ADMIN">Admin</option>
                  <option value="MEMBER">Member</option>
                  <option value="VIEWER">Viewer</option>
                </select>
                <Button size="sm" onClick={sendInvite} disabled={inviting || !inviteEmail.trim()}>
                  {inviting && <Loader2 className="h-3 w-3 animate-spin" />}
                  Send invite
                </Button>
              </div>
              <p className="mt-2 text-[11px] text-[var(--ink-4)]">
                Admins manage feature switches and the team. Members can record and edit
                content. Viewers have read-only access.
              </p>
            </div>
          )}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-[var(--ink-3)]">Loading…</p>
      ) : (
        <>
          <ul className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--surface-1)]">
            {members.map((m) => (
              <li key={m.id} className="flex items-center gap-3 p-3">
                <span
                  aria-hidden
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--accent-soft)] text-[11px] font-semibold text-[var(--accent)]"
                >
                  {initials(m.name ?? m.email)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-[var(--ink-1)]">
                    {m.name ?? m.email ?? 'Unknown'}
                  </p>
                  <p className="truncate text-[11px] text-[var(--ink-3)]">{m.email}</p>
                </div>
                {canManage && m.role !== 'OWNER' ? (
                  <select
                    value={m.role}
                    onChange={(e) => changeRole(m.id, e.target.value as Role)}
                    className="shrink-0 rounded-md border border-transparent bg-transparent px-1.5 py-1 text-xs text-[var(--ink-2)] hover:border-[var(--line)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] disabled:opacity-50"
                    aria-label={`Role for ${m.name ?? m.email}`}
                    title="Change role (owner only)"
                  >
                    <option value="ADMIN">Admin</option>
                    <option value="MEMBER">Member</option>
                    <option value="VIEWER">Viewer</option>
                  </select>
                ) : (
                  <span className="shrink-0 rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-[10px] font-medium text-[var(--ink-3)]">
                    {ROLE_LABELS[m.role]}
                  </span>
                )}
                {canManage && m.role !== 'OWNER' && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => removeMember(m.id)}
                    className="shrink-0 text-[var(--ink-3)] hover:text-[var(--danger)]"
                    aria-label={`Remove ${m.name ?? m.email}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </li>
            ))}
          </ul>

          {canManage && invitations.length > 0 && (
            <div className="mt-4">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--ink-3)]">
                Pending invitations
              </p>
              <ul className="divide-y divide-[var(--line)] rounded-xl border border-dashed border-[var(--line)] bg-[var(--surface-1)]">
                {invitations.map((inv) => (
                  <li key={inv.id} className="flex items-center gap-3 p-3">
                    <MoreHorizontal aria-hidden className="h-4 w-4 shrink-0 text-[var(--ink-3)]" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-[var(--ink-1)]">{inv.email}</p>
                      <p className="text-[11px] text-[var(--ink-3)]">
                        {ROLE_LABELS[inv.role]} · expires{' '}
                        {new Date(inv.expiresAt).toLocaleDateString()}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => revokeInvitation(inv.id)}
                      className="shrink-0 text-[var(--ink-3)] hover:text-[var(--danger)]"
                      aria-label={`Revoke invitation for ${inv.email}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
