import { WebPlugin } from '@capacitor/core';
import type { AudioDevices, RecorderCapabilities, RecorderPermissions, SpreixRecorderPlugin } from './definitions';

const WHERE = 'SpreixRecorder is only available in the iOS, Android and desktop apps.';

/** A browser cannot record system audio or survive backgrounding; say so instead of faking it. */
export class SpreixRecorderWeb extends WebPlugin implements Omit<SpreixRecorderPlugin, 'addListener'> {
  async getCapabilities(): Promise<RecorderCapabilities> {
    return { modes: [], isStub: false };
  }
  async checkPermissions(): Promise<RecorderPermissions> { throw this.unavailable(WHERE); }
  async requestPermissions(): Promise<RecorderPermissions> { throw this.unavailable(WHERE); }
  async listAudioDevices(): Promise<AudioDevices> { return { inputs: [], outputs: [] }; }
  async startRecording(): Promise<void> { throw this.unavailable(WHERE); }
  async stopRecording(): Promise<never> { throw this.unavailable(WHERE); }
  async recoverInterrupted(): Promise<never> { throw this.unavailable(WHERE); }
  async keepAliveForUploads(): Promise<void> {} // nothing to keep alive in a browser tab
  async uploadPart(): Promise<never> { throw this.unavailable(WHERE); }
  async getFileInfo(): Promise<never> { throw this.unavailable(WHERE); }
  async deleteFile(): Promise<void> { throw this.unavailable(WHERE); }
}
