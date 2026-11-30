import { useEffect } from 'react';
import { useTheme } from 'next-themes';
import { SystemBars, SystemBarsStyle } from '@capacitor/core';
import { isNativeShell } from '@/native/runtime';

/**
 * The status bar's icon colour follows the DEVICE appearance by default, but the app has its own theme
 * (light unless toggled). A dark phone running the light app showed white clock and icons on a near-white
 * header. Tell the system bars what the app really looks like.
 */
export function systemBarsStyleFor(resolvedTheme: string | undefined): SystemBarsStyle {
  return resolvedTheme === 'dark' ? SystemBarsStyle.Dark : SystemBarsStyle.Light; // Light = dark icons for a light page
}

export function SystemBarsSync() {
  const { resolvedTheme } = useTheme();
  useEffect(() => {
    if (!isNativeShell()) return;
    SystemBars.setStyle({ style: systemBarsStyleFor(resolvedTheme) }).catch((e) => console.error('Could not set the status bar style', e));
  }, [resolvedTheme]);
  return null;
}
