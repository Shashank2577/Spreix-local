/**
 * Public REST API rate-limit constants. Kept apart from ./rate-limit (which
 * pulls in the Redis client) so client components — e.g. the API docs page via
 * lib/webhooks/docs.ts — can show the numbers without bundling ioredis.
 */

export const RATE_LIMIT_PER_MINUTE = 60;
export const RATE_LIMIT_WINDOW_MS = 60_000;
