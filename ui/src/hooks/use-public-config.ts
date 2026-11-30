'use client';

import { apiFetch as spreixFetch } from '@/lib/http';
import { spreixWebOrigin } from '@/native/web-links';
import { useQuery } from '@tanstack/react-query';

export interface PublicConfig {
  /** Configured APP_URL, or null when unset. */
  appUrl: string | null;
  /** Full MCP endpoint (…/mcp) from MCP_PUBLIC_URL, or null when unset. */
  mcpUrl: string | null;
  /** UPLOAD_MAX_MB (default 100). */
  uploadMaxMb: number;
}

/** Per-environment URLs from the server (`/api/config`). */
export function usePublicConfig(): { config: PublicConfig | undefined; isLoading: boolean } {
  const { data, isLoading } = useQuery<PublicConfig>({
    queryKey: ['publicConfig'],
    queryFn: async () => {
      const res = await spreixFetch('/api/config');
      if (!res.ok) throw new Error(`config request failed: ${res.status}`);
      return res.json();
    },
    staleTime: 5 * 60_000,
  });
  return { config: data, isLoading };
}

/** The base URL API examples should use: APP_URL when configured, else this page's own origin. */
export function useAppBaseUrl(): string {
  const { config } = usePublicConfig();
  if (config?.appUrl) return config.appUrl;
  return typeof window !== 'undefined' ? spreixWebOrigin() : '';
}

/** Max upload size in MB. Starts at the default until the server config loads; the server enforces it regardless. */
export function useUploadMaxMb(): number {
  const { config } = usePublicConfig();
  return config?.uploadMaxMb ?? 100;
}
