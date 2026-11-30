'use client';

/**
 * V2 Settings — MCP section.
 *
 * Mirrors V1 /dashboard/settings/mcp's "Spreix MCP Server" card: API-key
 * create/list/revoke against the hosted MCP server at mcp.spreix.xyz, the
 * endpoint URL, and a copy-paste client-connect snippet.
 *
 * V1's *local* MCP server registry (add/remove stdio servers, templates,
 * config export) is intentionally not ported — it drives /api/mcp CRUD for
 * servers nobody connects to in practice and is unrelated to the hosted
 * server. See page-level notes in v2/settings/page.tsx.
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  Key,
  Plus,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/v2/button';
import { Input } from '@/components/ui/v2/input';
import { Label } from '@/components/ui/v2/label';
import { usePublicConfig } from '@/hooks/use-public-config';

// Spreix's own hosted MCP server (clients like Claude Desktop connect TO this).
// The URL is per-environment: it comes from the server's MCP_PUBLIC_URL.
const MCP_ENDPOINT_UNSET = '(MCP endpoint is not configured)';

interface ApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  permissions: string[];
  lastUsedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
}

interface CreatedApiKey extends ApiKey {
  plaintext: string;
}

interface ApiKeysResponse {
  keys?: ApiKey[];
  error?: { message?: string };
}

function formatDate(value: string | null): string {
  if (!value) return 'Never';
  return new Date(value).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function McpSection() {
  const { config: publicConfig } = usePublicConfig();
  const SPREIX_MCP_ENDPOINT = publicConfig?.mcpUrl ?? MCP_ENDPOINT_UNSET;
  const queryClient = useQueryClient();

  const {
    data,
    isLoading,
    error: queryError,
  } = useQuery<ApiKeysResponse>({
    queryKey: ['apiKeys'],
    queryFn: async () => {
      const res = await spreixFetch('/api/apikeys');
      // 403 bodies ("requires an organization") parse as JSON errors, so
      // don't throw on !res.ok — surface the message below instead.
      return res.json();
    },
    staleTime: 60_000,
  });

  const apiKeys = data?.keys ?? [];

  // Surface a 403 "requires an organization" body message from the list query.
  const listErrorMessage =
    data?.error?.message &&
    typeof data.error.message === 'string' &&
    data.error.message.toLowerCase().includes('organization')
      ? data.error.message
      : null;

  const [newKeyName, setNewKeyName] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedKey, setGeneratedKey] = useState<CreatedApiKey | null>(null);
  const [apiKeyError, setApiKeyError] = useState<string | null>(null);
  const [revokingKey, setRevokingKey] = useState<string | null>(null);
  const [copiedEndpoint, setCopiedEndpoint] = useState(false);
  const [copiedPlaintext, setCopiedPlaintext] = useState(false);
  const [showConnectConfig, setShowConnectConfig] = useState(false);

  const connectSnippet = JSON.stringify(
    {
      mcpServers: {
        spreix: {
          url: SPREIX_MCP_ENDPOINT,
          transport: 'http',
          headers: {
            Authorization: 'Bearer <your-api-key>',
          },
        },
      },
    },
    null,
    2,
  );

  async function copyText(text: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  async function handleCopyEndpoint() {
    if (await copyText(SPREIX_MCP_ENDPOINT)) {
      setCopiedEndpoint(true);
      setTimeout(() => setCopiedEndpoint(false), 2000);
    }
  }

  async function handleCopyPlaintext() {
    if (!generatedKey) return;
    if (await copyText(generatedKey.plaintext)) {
      setCopiedPlaintext(true);
      setTimeout(() => setCopiedPlaintext(false), 2000);
    }
  }

  async function handleGenerateKey() {
    setIsGenerating(true);
    setApiKeyError(null);
    setGeneratedKey(null);
    try {
      const res = await spreixFetch('/api/apikeys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newKeyName.trim() || 'API key' }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setApiKeyError(
          body?.error?.message ?? 'Failed to generate API key. Please try again.',
        );
        return;
      }
      setGeneratedKey(body.key);
      setNewKeyName('');
      await queryClient.invalidateQueries({ queryKey: ['apiKeys'] });
    } catch {
      setApiKeyError('Failed to generate API key. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleRevokeKey(keyId: string) {
    if (!confirm('Revoke this API key? Any apps using it will stop working.')) {
      return;
    }
    setRevokingKey(keyId);
    setApiKeyError(null);
    try {
      const res = await spreixFetch(`/api/apikeys/${keyId}`, { method: 'DELETE' });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setApiKeyError(body?.error?.message ?? 'Failed to revoke API key.');
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ['apiKeys'] });
    } catch {
      setApiKeyError('Failed to revoke API key.');
    } finally {
      setRevokingKey(null);
    }
  }

  return (
    <section aria-labelledby="mcp-heading" className="max-w-2xl">
      <h2
        id="mcp-heading"
        className="text-base font-semibold text-[var(--ink-1)] mb-1"
      >
        MCP Server
      </h2>
      <p className="text-sm text-[var(--ink-3)] mb-5">
        Connect Claude Desktop and other MCP clients to your Spreix workspace —
        meetings, transcripts, and tasks, read-only over Streamable HTTP.
      </p>

      <div className="space-y-5">
        {/* Endpoint URL */}
        <div className="bg-[var(--surface-1)] border border-[var(--line)] rounded-xl p-5 space-y-3">
          <Label>Endpoint URL</Label>
          <div className="flex items-center gap-2">
            <code className="flex-1 truncate rounded-md bg-[var(--surface-0)] border border-[var(--line)] px-2 py-1.5 text-[12px] font-mono text-[var(--ink-1)]">
              {SPREIX_MCP_ENDPOINT}
            </code>
            <Button
              variant="outline"
              size="sm"
              onClick={handleCopyEndpoint}
              className="shrink-0 gap-1.5"
            >
              {copiedEndpoint ? (
                <>
                  <Check className="h-3 w-3" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  Copy
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Org-required banner (from list query) */}
        {listErrorMessage && (
          <div className="flex items-start gap-3 rounded-xl border border-[var(--warn)] bg-[var(--warn-soft)] p-3">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[var(--warn)]" />
            <span className="text-[13px] text-[var(--ink-2)]">
              {listErrorMessage}
            </span>
          </div>
        )}

        {/* Generate key */}
        <div className="bg-[var(--surface-1)] border border-[var(--line)] rounded-xl p-5 space-y-3">
          <Label htmlFor="mcp-key-name">Generate a new API key</Label>
          <div className="flex gap-2">
            <Input
              id="mcp-key-name"
              placeholder="Key name (e.g., Claude Desktop)"
              value={newKeyName}
              onChange={(e) => setNewKeyName(e.target.value)}
              disabled={isGenerating}
            />
            <Button
              variant="accent"
              size="sm"
              onClick={handleGenerateKey}
              disabled={isGenerating}
              className="shrink-0 gap-1.5"
            >
              <Plus className="h-3 w-3" />
              {isGenerating ? 'Generating…' : 'Generate'}
            </Button>
          </div>
          {apiKeyError && (
            <div className="flex items-start gap-2 text-xs text-[var(--danger)]">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>{apiKeyError}</span>
            </div>
          )}
        </div>

        {/* One-time plaintext key callout */}
        {generatedKey && (
          <div className="border border-[var(--accent)] bg-[var(--accent-soft)] rounded-xl p-4 space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
              Your new API key
            </p>
            <p className="text-xs text-[var(--ink-2)]">
              Copy this now — it is shown only once and cannot be viewed again.
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 truncate rounded-md bg-[var(--surface-0)] border border-[var(--line)] px-2 py-1.5 text-[12px] font-mono text-[var(--ink-1)]">
                {generatedKey.plaintext}
              </code>
              <Button
                variant="outline"
                size="sm"
                onClick={handleCopyPlaintext}
                className="shrink-0 gap-1.5"
              >
                {copiedPlaintext ? (
                  <>
                    <Check className="h-3 w-3" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    Copy
                  </>
                )}
              </Button>
            </div>
            <button
              type="button"
              className="text-xs text-[var(--ink-3)] underline hover:text-[var(--ink-1)]"
              onClick={() => setGeneratedKey(null)}
            >
              I have saved my key — dismiss
            </button>
          </div>
        )}

        {/* Existing keys */}
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-3)]">
            Your API keys
          </p>
          {isLoading ? (
            <p className="text-sm text-[var(--ink-3)]">Loading…</p>
          ) : queryError ? (
            <p className="text-sm text-[var(--danger)]">
              Failed to load API keys.
            </p>
          ) : apiKeys.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--line)] py-8 text-center bg-[var(--surface-1)]">
              <Key className="mx-auto h-6 w-6 text-[var(--ink-3)]" />
              <p className="mt-2 text-sm text-[var(--ink-2)]">No API keys yet</p>
              <p className="mt-1 text-xs text-[var(--ink-3)]">
                Generate a key above to connect a client to the Spreix MCP
                server.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--surface-1)]">
              {apiKeys.map((key) => (
                <li key={key.id} className="flex items-center gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium text-[var(--ink-1)] truncate">
                        {key.name}
                      </p>
                      <code className="shrink-0 rounded bg-[var(--surface-2)] px-1.5 py-0.5 text-[11px] font-mono text-[var(--ink-3)]">
                        {key.keyPrefix}…
                      </code>
                    </div>
                    <p className="text-[11px] text-[var(--ink-3)] mt-0.5">
                      Created {formatDate(key.createdAt)} · Last used{' '}
                      {formatDate(key.lastUsedAt)}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={revokingKey === key.id}
                    onClick={() => handleRevokeKey(key.id)}
                    className="shrink-0 gap-1 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950"
                  >
                    <Trash2 className="h-3 w-3" />
                    {revokingKey === key.id ? 'Revoking…' : 'Revoke'}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Connect snippet (collapsible) */}
        <div className="border-t border-[var(--line)] pt-4">
          <button
            type="button"
            onClick={() => setShowConnectConfig(!showConnectConfig)}
            className="flex items-center gap-1.5 text-sm font-medium text-[var(--ink-2)] hover:text-[var(--ink-1)]"
          >
            {showConnectConfig ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            )}
            Connect from Claude Desktop / your app
          </button>
          {showConnectConfig && (
            <div className="mt-3 space-y-2">
              <p className="text-[13px] text-[var(--ink-3)]">
                Add this to your MCP client config, replacing{' '}
                <code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-[11px] font-mono">
                  &lt;your-api-key&gt;
                </code>{' '}
                with a key generated above.
              </p>
              <pre className="overflow-x-auto rounded-xl border border-[var(--line)] bg-[var(--surface-0)] p-4 text-[11.5px] font-mono leading-relaxed text-[var(--ink-1)]">
                {connectSnippet}
              </pre>
            </div>
          )}
        </div>

        <p className="text-xs text-[var(--ink-3)] flex items-center gap-1.5">
          <ExternalLink className="h-3 w-3" />
          <a
            href="https://modelcontextprotocol.io"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-[var(--ink-1)]"
          >
            Learn more about MCP
          </a>
        </p>
      </div>
    </section>
  );
}
