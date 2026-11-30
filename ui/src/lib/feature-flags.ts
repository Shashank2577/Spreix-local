/**
 * Feature flags.
 *
 * Defaults are conservative — anything not yet backed by real data must default
 * to `false` so production never ships mock surfaces to users.
 *
 * `NEXT_PUBLIC_*` is required for client-side reads. The value is inlined at
 * build time, so production builds must be produced *without* the flag set.
 */

/**
 * V2 preview surfaces that are still backed by mock data:
 * Threads, Outbox, Live meeting, Agent run history, Home dashboard mock tiles.
 *
 * Enable in dev/staging by setting `NEXT_PUBLIC_V2_PREVIEW_FEATURES=true`
 * before `npm run dev` or the docker build.
 *
 * In production this MUST stay unset until the backend models exist
 * (Threads, Outbox, AgentRun Prisma models are not yet built).
 */
export const V2_PREVIEW_FEATURES =
  process.env.NEXT_PUBLIC_V2_PREVIEW_FEATURES === 'true';
