import { describe, expect, it } from 'vitest';
import { devicePlatform } from '@/auth/platform';

describe('devicePlatform', () => {
  it('passes the phone runtimes through', () => {
    expect(devicePlatform('ios', 'anything')).toBe('ios');
    expect(devicePlatform('android', 'anything')).toBe('android');
  });
  it('maps the desktop runtime to the OS the contract names, never to "desktop"', () => {
    expect(devicePlatform('desktop', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/142 Electron/43 Safari/537.36')).toBe('mac');
    expect(devicePlatform('desktop', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/142 Electron/43 Safari/537.36')).toBe('windows');
  });
});
