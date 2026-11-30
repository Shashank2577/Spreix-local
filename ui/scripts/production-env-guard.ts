/**
 * A production bundle must never carry development shortcuts. Vite inlines every VITE_* value it can see (process env AND
 * .env.local), so a forgotten local variable would ship inside the app. The build refuses instead.
 */
export const FORBIDDEN_IN_PRODUCTION = ['VITE_DEV_DEVICE_TOKEN', 'VITE_ALLOW_INSECURE_TOKEN_STORE'];

/** `env` is the merged VITE_* environment Vite would inline. */
export function assertProductionEnvIsSafe(env: Record<string, string | undefined>): void {
  const set = FORBIDDEN_IN_PRODUCTION.filter((k) => (env[k] ?? '').trim() !== '');
  if (set.length === 0) return;
  throw new Error(
    `Refusing to build for production: ${set.join(', ')} ${set.length === 1 ? 'is' : 'are'} set (a development shortcut would ship inside the app). ` +
      `Unset ${set.length === 1 ? 'it' : 'them'} or override with an empty value, e.g. ${set[0]}= vite build. (They may come from .env.local.)`,
  );
}
