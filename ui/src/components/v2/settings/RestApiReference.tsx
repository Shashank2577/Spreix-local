'use client';

/**
 * V2 Settings — REST API v1 reference (roadmap 40 · J3).
 *
 * Rendered inside WebhooksSection so a developer wiring up an integration
 * finds the endpoint list, the error envelope and the signature verification
 * snippet in one place. Content comes from `@/lib/webhooks/docs`, which the v1
 * api-docs page reads too — the two surfaces cannot drift.
 */

import { Code2, KeyRound, ShieldCheck } from 'lucide-react';
import {
  V1_ENDPOINTS,
  V1_ERROR_CODES,
  authSnippet,
  ERROR_ENVELOPE_SNIPPET,
  RATE_LIMIT_NOTE,
  WEBHOOK_VERIFY_SNIPPET,
  WEBHOOK_PAYLOAD_SNIPPET,
  ZAPIER_NOTE,
} from '@/lib/webhooks/docs';
import { useAppBaseUrl } from '@/hooks/use-public-config';

function Snippet({ code, label }: { code: string; label?: string }) {
  return (
    <div className="space-y-1.5">
      {label && (
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-3)]">
          {label}
        </p>
      )}
      {/* Wide code must scroll inside its own box, never widen the page. */}
      <pre className="overflow-x-auto rounded-lg border border-[var(--line)] bg-[var(--surface-0)] p-3">
        <code className="font-mono text-[11.5px] leading-relaxed text-[var(--ink-2)]">
          {code}
        </code>
      </pre>
    </div>
  );
}

export function RestApiReference() {
  const appBaseUrl = useAppBaseUrl();
  return (
    <div className="space-y-8 border-t border-[var(--line)] pt-8">
      <div>
        <h3 className="mb-1 flex items-center gap-2 text-base font-semibold text-[var(--ink-1)]">
          <Code2 className="h-4 w-4" />
          REST API v1
        </h3>
        <p className="text-sm text-[var(--ink-3)]">
          Read meetings, transcripts and action items, and create tasks or send
          the bot into a meeting — from your own code.
        </p>
      </div>

      {/* Auth */}
      <div className="space-y-3">
        <h4 className="flex items-center gap-2 text-sm font-semibold text-[var(--ink-1)]">
          <KeyRound className="h-3.5 w-3.5" />
          Authentication
        </h4>
        <p className="text-sm text-[var(--ink-2)]">
          Send an API key from the <strong>API keys</strong> section as a bearer
          token. The key determines which organization you can see — never pass
          an organization id yourself. Read endpoints need a key with{' '}
          <code className="font-mono text-xs">read</code>; write endpoints need{' '}
          <code className="font-mono text-xs">write</code>.
        </p>
        <Snippet code={authSnippet(appBaseUrl)} />
        <p className="text-sm text-[var(--ink-3)]">{RATE_LIMIT_NOTE}</p>
      </div>

      {/* Endpoints */}
      <div className="space-y-3">
        <h4 className="text-sm font-semibold text-[var(--ink-1)]">Endpoints</h4>
        <div className="overflow-x-auto rounded-xl border border-[var(--line)]">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-[var(--surface-2)]">
              <tr>
                <th className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-[var(--ink-3)]">
                  Endpoint
                </th>
                <th className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-[var(--ink-3)]">
                  Scope
                </th>
                <th className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-[var(--ink-3)]">
                  Description
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {V1_ENDPOINTS.map((endpoint) => (
                <tr key={`${endpoint.method} ${endpoint.path}`}>
                  <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs text-[var(--ink-1)]">
                    <span className="mr-1.5 font-semibold text-[var(--accent)]">
                      {endpoint.method}
                    </span>
                    {endpoint.path}
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="rounded-md bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--ink-2)]">
                      {endpoint.scope}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-xs text-[var(--ink-2)]">
                    {endpoint.description}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Errors */}
      <div className="space-y-3">
        <h4 className="text-sm font-semibold text-[var(--ink-1)]">Errors</h4>
        <p className="text-sm text-[var(--ink-2)]">
          Every non-2xx response uses the same envelope:
        </p>
        <Snippet code={ERROR_ENVELOPE_SNIPPET} />
        <div className="overflow-x-auto rounded-xl border border-[var(--line)]">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead className="bg-[var(--surface-2)]">
              <tr>
                <th className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-[var(--ink-3)]">
                  Status
                </th>
                <th className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-[var(--ink-3)]">
                  Code
                </th>
                <th className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-[var(--ink-3)]">
                  Meaning
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {V1_ERROR_CODES.map((error) => (
                <tr key={error.code}>
                  <td className="px-3 py-2.5 font-mono text-xs text-[var(--ink-1)]">
                    {error.status}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs text-[var(--ink-1)]">
                    {error.code}
                  </td>
                  <td className="px-3 py-2.5 text-xs text-[var(--ink-2)]">
                    {error.meaning}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Webhook verification */}
      <div className="space-y-3">
        <h4 className="flex items-center gap-2 text-sm font-semibold text-[var(--ink-1)]">
          <ShieldCheck className="h-3.5 w-3.5" />
          Verifying webhook signatures
        </h4>
        <p className="text-sm text-[var(--ink-2)]">
          Anyone can POST to your endpoint. Verify every delivery before you act
          on it: recompute the HMAC over the raw body and reject anything whose
          timestamp is outside the tolerance window — that is what stops a
          captured request being replayed at you later.
        </p>
        <Snippet code={WEBHOOK_PAYLOAD_SNIPPET} label="Example payload" />
        <Snippet code={WEBHOOK_VERIFY_SNIPPET} label="Node.js verification" />
      </div>

      <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-1)] p-4">
        <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-[var(--ink-3)]">
          Zapier
        </p>
        <p className="text-sm text-[var(--ink-2)]">{ZAPIER_NOTE}</p>
      </div>
    </div>
  );
}
