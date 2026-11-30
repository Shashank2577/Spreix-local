'use client';

/**
 * V2 Settings — Privacy & data.
 *
 *   Export your data     GET  /api/account/export   (any user)
 *   Recording retention  GET/PATCH /api/org/retention (read: members; edit: admin+)
 *   Delete your account  POST /api/account/delete   (typed confirmation)
 *   Delete organization  POST /api/org/delete       (owner only, typed slug)
 *
 * The export and deletion APIs existed with no way to reach them from the
 * product, and retention was a stored number nothing enforced or displayed.
 * Retention shows what the worker's last sweep actually did (from the audit
 * log), including when it ran in dry-run mode, so the screen never claims
 * enforcement that is not happening.
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Download, Trash2, Building2, Clock, Loader2 } from 'lucide-react';
import {
  requestAccountDeletion,
  requestDataExport,
  requestOrgDeletion,
  updateRetentionDays,
} from '@/lib/privacy/client-actions';
import { MAX_RETENTION_DAYS, MIN_RETENTION_DAYS } from '@/lib/privacy/retention';
import { useV2UserContext } from '@/components/v2/UserContext';

interface OrgInfo {
  organization: { id: string; name: string; slug: string } | null;
  role: 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER' | null;
}

interface RetentionInfo {
  retentionDays: number | null;
  canEdit: boolean;
  lastSweep: {
    at: string;
    mode?: string;
    eligible?: number;
    expired?: number;
    purged?: number;
    failed?: number;
  } | null;
}

const RETENTION_QUERY_KEY = ['org', 'retention'] as const;

function Card({ children, danger = false }: { children: React.ReactNode; danger?: boolean }) {
  return (
    <div
      className="rounded-xl p-5 mb-4"
      style={{
        background: 'var(--surface-1)',
        border: `1px solid ${danger ? 'var(--danger)' : 'var(--line)'}`,
      }}
    >
      {children}
    </div>
  );
}

function ErrorNote({ message }: { message: string }) {
  return (
    <div className="mt-3 rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] p-3">
      <div className="flex items-start gap-2 text-[13px] text-[var(--danger)]">
        <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
        <span>{message}</span>
      </div>
    </div>
  );
}

const buttonBase =
  'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-[13px] font-medium transition-opacity disabled:opacity-50 disabled:cursor-not-allowed';

function ExportCard({ onExported }: { onExported: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    setBusy(true);
    setError(null);
    try {
      const { blob, filename } = await requestDataExport();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onExported();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Export failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <h3 className="text-sm font-semibold text-[var(--ink-1)] flex items-center gap-2">
        <Download className="h-4 w-4" /> Export your data
      </h3>
      <p className="text-[13px] text-[var(--ink-3)] mt-1 mb-3">
        One JSON file with everything Spreix holds about you: profile, meetings, transcripts,
        summaries, participants, projects, documents and integrations. Recording files are not
        embedded: each recording comes with a time-limited download link, and the links expire after
        24 hours, so download them promptly or export again. Credentials (tokens, API key hashes)
        are never included.
      </p>
      <button
        type="button"
        onClick={download}
        disabled={busy}
        className={`${buttonBase} bg-[var(--surface-2)] text-[var(--ink-1)] border border-[var(--line)]`}
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
        {busy ? 'Preparing export…' : 'Download my data'}
      </button>
      {error && <ErrorNote message={error} />}
    </Card>
  );
}

export function describeSweep(sweep: RetentionInfo['lastSweep']): string {
  if (!sweep) return 'The retention sweep has not run for this workspace yet.';
  const at = new Date(sweep.at).toLocaleString();
  const failed = sweep.failed ? `, ${sweep.failed} failed and will be retried` : '';
  if (sweep.mode === 'dry-run') {
    // dry-run still erases recordings people deleted; only the policy is reported.
    return (
      `Last sweep ${at}: ${sweep.purged ?? 0} deleted recording(s) permanently erased${failed}. ` +
      `The retention policy ran in dry-run mode: ${sweep.expired ?? 0} recording(s) past it would have been deleted, none were. ` +
      'Enforcement is switched on by your administrator.'
    );
  }
  return `Last sweep ${at}: ${sweep.purged ?? 0} recording(s) deleted${failed}.`;
}

/** Keyed by the stored value, so the form re-initialises after a save without an effect. */
function RetentionEditor({ current }: { current: number | null }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(current === null ? '' : String(current));
  const [forever, setForever] = useState(current === null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setError(null);
    const value = forever ? null : Number(draft);
    if (value !== null && (!Number.isInteger(value) || value < MIN_RETENTION_DAYS || value > MAX_RETENTION_DAYS)) {
      setError(`Enter a whole number of days between ${MIN_RETENTION_DAYS} and ${MAX_RETENTION_DAYS}.`);
      return;
    }
    const shortening = value !== null && (current === null || value < current);
    if (
      shortening &&
      !window.confirm(
        `Keeping recordings for only ${value} days permanently deletes every recording older than that at the next daily sweep. Continue?`,
      )
    ) {
      return;
    }
    setSaving(true);
    try {
      await updateRetentionDays(value);
      await queryClient.invalidateQueries({ queryKey: RETENTION_QUERY_KEY });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update retention');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <label htmlFor="retention-days" className="text-[13px] text-[var(--ink-2)]">
          Keep recordings for
        </label>
        <input
          id="retention-days"
          type="number"
          min={MIN_RETENTION_DAYS}
          max={MAX_RETENTION_DAYS}
          value={draft}
          disabled={forever}
          onChange={(e) => setDraft(e.target.value)}
          className="w-24 rounded-lg border border-[var(--line)] bg-transparent px-2.5 py-1.5 text-[13px] text-[var(--ink-1)] disabled:opacity-50"
        />
        <span className="text-[13px] text-[var(--ink-3)]">days</span>
        <label className="flex items-center gap-1.5 text-[13px] text-[var(--ink-2)]">
          <input type="checkbox" checked={forever} onChange={(e) => setForever(e.target.checked)} />
          Keep indefinitely
        </label>
        <button type="button" onClick={save} disabled={saving} className={`${buttonBase} bg-[var(--accent)] text-[var(--on-accent)]`}>
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
      {error && <ErrorNote message={error} />}
    </>
  );
}

function RetentionCard() {
  const { data, error } = useQuery<RetentionInfo>({
    queryKey: RETENTION_QUERY_KEY,
    queryFn: async () => {
      const res = await spreixFetch('/api/org/retention', { cache: 'no-store' });
      if (!res.ok) throw new Error('Could not load the retention policy');
      return (await res.json()) as RetentionInfo;
    },
  });

  if (!data && !error) return null;

  return (
    <Card>
      <h3 className="text-sm font-semibold text-[var(--ink-1)] flex items-center gap-2">
        <Clock className="h-4 w-4" /> Recording retention
      </h3>
      {data && (
        <>
          <p className="text-[13px] text-[var(--ink-3)] mt-1">
            {data.retentionDays === null
              ? 'Recordings in this workspace are kept until someone deletes them.'
              : `Recordings older than ${data.retentionDays} days are permanently deleted — media, transcript, summary and search index — by a daily sweep. Deleted recordings are purged by the same sweep.`}
          </p>
          <p className="text-[12px] text-[var(--ink-4)] mt-1.5">{describeSweep(data.lastSweep)}</p>
          {data.canEdit && <RetentionEditor key={String(data.retentionDays)} current={data.retentionDays} />}
        </>
      )}
      {error && <ErrorNote message={error.message} />}
    </Card>
  );
}

function DeleteAccountCard({ exported, ownedOrg }: { exported: boolean; ownedOrg: string | null }) {
  const router = useRouter();
  const { email } = useV2UserContext();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  const matches = !!email && typed.trim().toLowerCase() === email.toLowerCase();

  async function remove() {
    if (!matches) return;
    setBusy(true);
    setError(null);
    try {
      const result = await requestAccountDeletion({ exportedFirst: exported });
      await spreixFetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
      if (result.warning) {
        // Partial cleanup is reported, not hidden — give the user time to read it.
        setWarning(result.warning);
        setTimeout(() => router.replace('/'), 6000);
      } else {
        router.replace('/');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Account deletion failed');
      setBusy(false);
    }
  }

  return (
    <Card danger>
      <h3 className="text-sm font-semibold text-[var(--danger)] flex items-center gap-2">
        <Trash2 className="h-4 w-4" /> Delete your account
      </h3>
      <p className="text-[13px] text-[var(--ink-3)] mt-1 mb-3">
        Permanently deletes your account, your meetings and their recordings, transcripts and
        summaries, your documents, and your sign-in. This cannot be undone.
        {!exported && ' Download your data first if you want a copy.'}
      </p>
      {ownedOrg && (
        <p className="text-[13px] text-[var(--ink-2)] mb-3">
          You own <strong>{ownedOrg}</strong>. Delete the organization below first (or contact
          support to transfer ownership) — an organization without an owner cannot be managed.
        </p>
      )}
      <label htmlFor="delete-account-confirm" className="block text-[13px] text-[var(--ink-2)] mb-1.5">
        Type your email <span className="font-mono">{email}</span> to confirm
      </label>
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          id="delete-account-confirm"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          className="flex-1 rounded-lg border border-[var(--line)] bg-transparent px-3 py-2 text-[13px] text-[var(--ink-1)]"
        />
        <button
          type="button"
          onClick={remove}
          disabled={!matches || busy || !!ownedOrg}
          className={`${buttonBase} bg-[var(--danger)] text-[var(--on-danger)]`}
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
          Delete my account
        </button>
      </div>
      {warning && <ErrorNote message={warning} />}
      {error && <ErrorNote message={error} />}
    </Card>
  );
}

function DeleteOrgCard({ org }: { org: { name: string; slug: string } }) {
  const router = useRouter();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function remove() {
    if (typed !== org.slug) return;
    setBusy(true);
    setError(null);
    try {
      const result = await requestOrgDeletion(org.slug);
      setDone(result.warning ?? `"${org.name}" has been deleted.`);
      setTimeout(() => router.replace('/v2/home'), 2500);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Organization deletion failed');
      setBusy(false);
    }
  }

  return (
    <Card danger>
      <h3 className="text-sm font-semibold text-[var(--danger)] flex items-center gap-2">
        <Building2 className="h-4 w-4" /> Delete organization
      </h3>
      <p className="text-[13px] text-[var(--ink-3)] mt-1 mb-3">
        Permanently deletes <strong className="text-[var(--ink-1)]">{org.name}</strong> and everything
        in it: every meeting recording, transcript and summary, projects, integrations, API keys and
        webhooks. Members keep their personal accounts but lose access. Cancel any paid
        subscription in Billing first. The deletion is recorded in the audit log.
      </p>
      <label htmlFor="delete-org-confirm" className="block text-[13px] text-[var(--ink-2)] mb-1.5">
        Type <span className="font-mono">{org.slug}</span> to confirm
      </label>
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          id="delete-org-confirm"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          className="flex-1 rounded-lg border border-[var(--line)] bg-transparent px-3 py-2 text-[13px] text-[var(--ink-1)]"
        />
        <button
          type="button"
          onClick={remove}
          disabled={typed !== org.slug || busy || !!done}
          className={`${buttonBase} bg-[var(--danger)] text-[var(--on-danger)]`}
        >
          {busy && !done ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
          Delete organization
        </button>
      </div>
      {done && <p className="mt-3 text-[13px] text-[var(--ink-2)]">{done}</p>}
      {error && <ErrorNote message={error} />}
    </Card>
  );
}

export function PrivacySection() {
  const [exported, setExported] = useState(false);
  const { data: org } = useQuery<OrgInfo>({
    queryKey: ['org', 'self'],
    queryFn: async () => {
      const res = await spreixFetch('/api/org', { cache: 'no-store' });
      if (!res.ok) return { organization: null, role: null };
      return (await res.json()) as OrgInfo;
    },
  });

  return (
    <section aria-labelledby="privacy-heading" className="max-w-3xl">
      <h2 id="privacy-heading" className="text-base font-semibold text-[var(--ink-1)] mb-1">
        Privacy &amp; data
      </h2>
      <p className="text-sm text-[var(--ink-3)] mb-5">
        Get a copy of your data, control how long recordings are kept, and delete your account or
        organization.
      </p>

      <ExportCard onExported={() => setExported(true)} />
      {org?.organization && <RetentionCard />}
      <DeleteAccountCard
        exported={exported}
        ownedOrg={org?.role === 'OWNER' ? (org.organization?.name ?? null) : null}
      />
      {org?.organization && org.role === 'OWNER' && <DeleteOrgCard org={org.organization} />}
    </section>
  );
}
