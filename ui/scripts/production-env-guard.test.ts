import { describe, expect, it } from 'vitest';
import { assertProductionEnvIsSafe } from './production-env-guard';

describe('production env guard', () => {
  it('passes with no dev shortcuts and with empty overrides', () => {
    expect(() => assertProductionEnvIsSafe({ VITE_API_BASE_URL: 'https://notetaker.spreix.com' })).not.toThrow();
    expect(() => assertProductionEnvIsSafe({ VITE_DEV_DEVICE_TOKEN: '', VITE_ALLOW_INSECURE_TOKEN_STORE: '  ' })).not.toThrow();
  });
  it('refuses a dev device token and names it, without printing its value', () => {
    let message = '';
    try { assertProductionEnvIsSafe({ VITE_DEV_DEVICE_TOKEN: 'super-secret-value' }); } catch (e) { message = (e as Error).message; }
    expect(message).toMatch(/VITE_DEV_DEVICE_TOKEN is set/);
    expect(message).not.toContain('super-secret-value');
  });
  it('refuses the insecure token store and lists both when both are set', () => {
    expect(() => assertProductionEnvIsSafe({ VITE_ALLOW_INSECURE_TOKEN_STORE: 'true' })).toThrow(/VITE_ALLOW_INSECURE_TOKEN_STORE is set/);
    expect(() => assertProductionEnvIsSafe({ VITE_DEV_DEVICE_TOKEN: 'x', VITE_ALLOW_INSECURE_TOKEN_STORE: 'true' })).toThrow(/VITE_DEV_DEVICE_TOKEN, VITE_ALLOW_INSECURE_TOKEN_STORE are set/);
  });
});
