/**
 * Browser-side calls behind Settings → Privacy & data. Kept free of React so
 * the request contracts (confirmation literals, error surfacing, the export
 * filename) are unit-tested rather than only clicked.
 */

export const ACCOUNT_DELETE_CONFIRMATION = 'DELETE_MY_ACCOUNT';

type FetchLike = typeof fetch;

/** Pull a human message out of either `{error: "..."}` or `{error: {message}}`. */
export async function readError(res: Response, fallback: string): Promise<string> {
  const body = (await res.json().catch(() => null)) as
    | { error?: string | { message?: string }; message?: string }
    | null;
  if (body) {
    if (typeof body.error === 'string') return body.error;
    if (body.error && typeof body.error.message === 'string') return body.error.message;
    if (typeof body.message === 'string') return body.message;
  }
  return `${fallback} (HTTP ${res.status})`;
}

export function filenameFromDisposition(header: string | null, fallback: string): string {
  const match = header ? /filename="?([^";]+)"?/i.exec(header) : null;
  return match?.[1] ?? fallback;
}

export async function requestDataExport(fetchImpl: FetchLike = fetch): Promise<{ blob: Blob; filename: string }> {
  const res = await fetchImpl('/api/account/export', { cache: 'no-store' });
  if (!res.ok) throw new Error(await readError(res, 'Export failed'));
  const blob = await res.blob();
  const filename = filenameFromDisposition(
    res.headers.get('content-disposition'),
    `spreix-data-export-${new Date().toISOString().slice(0, 10)}.json`,
  );
  return { blob, filename };
}

export interface DeletionResult {
  success: boolean;
  deleted: Record<string, unknown>;
  warning?: string;
}

export async function requestAccountDeletion(
  opts: { exportedFirst: boolean },
  fetchImpl: FetchLike = fetch,
): Promise<DeletionResult> {
  const res = await fetchImpl('/api/account/delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirm: ACCOUNT_DELETE_CONFIRMATION, exportedFirst: opts.exportedFirst }),
  });
  if (!res.ok) throw new Error(await readError(res, 'Account deletion failed'));
  return (await res.json()) as DeletionResult;
}

export async function requestOrgDeletion(slug: string, fetchImpl: FetchLike = fetch): Promise<DeletionResult> {
  const res = await fetchImpl('/api/org/delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirm: slug }),
  });
  if (!res.ok) throw new Error(await readError(res, 'Organization deletion failed'));
  return (await res.json()) as DeletionResult;
}

export async function updateRetentionDays(
  retentionDays: number | null,
  fetchImpl: FetchLike = fetch,
): Promise<number | null> {
  const res = await fetchImpl('/api/org/retention', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ retentionDays }),
  });
  if (!res.ok) throw new Error(await readError(res, 'Could not update retention'));
  const body = (await res.json()) as { retentionDays: number | null };
  return body.retentionDays;
}
