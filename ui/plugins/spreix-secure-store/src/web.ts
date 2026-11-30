import { WebPlugin } from '@capacitor/core';
import type { SpreixSecureStorePlugin } from './definitions';

/** The browser has no keychain. Refusing is the point: nothing may quietly fall back to plaintext. */
export class SpreixSecureStoreWeb extends WebPlugin implements SpreixSecureStorePlugin {
  private no(): never {
    throw this.unavailable('SpreixSecureStore is only available in the desktop app.');
  }
  async get(): Promise<{ value: string | null }> { return this.no(); }
  async set(): Promise<void> { return this.no(); }
  async remove(): Promise<void> { return this.no(); }
}
