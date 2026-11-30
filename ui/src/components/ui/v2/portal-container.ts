/**
 * Radix portals render into <body>, outside the `.v2-scope` wrapper that holds
 * the v2 tokens and fonts, so a portaled dialog or menu would get the legacy
 * tokens (black accent, which turns white-on-white in dark mode). Mounting the
 * portal inside the scope keeps tokens, theme and fonts. Falls back to <body>
 * where no scope exists (tests, non-v2 pages).
 */
export function v2PortalContainer(): HTMLElement | undefined {
  if (typeof document === 'undefined') return undefined;
  return document.querySelector<HTMLElement>('.v2-scope') ?? undefined;
}
