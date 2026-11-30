import { describe, expect, it } from 'vitest';
import { SystemBarsStyle } from '@capacitor/core';
import { systemBarsStyleFor } from '@/app-shell/SystemBarsSync';

describe('systemBarsStyleFor', () => {
  it('uses dark icons on the light app and light icons on the dark app', () => {
    expect(systemBarsStyleFor('light')).toBe(SystemBarsStyle.Light);
    expect(systemBarsStyleFor('dark')).toBe(SystemBarsStyle.Dark);
  });
  it('falls back to the light app before the theme resolves', () => {
    expect(systemBarsStyleFor(undefined)).toBe(SystemBarsStyle.Light);
  });
});
