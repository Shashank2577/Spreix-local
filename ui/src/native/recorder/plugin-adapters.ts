import type { SpreixRecorderPlugin } from 'spreix-recorder';
import { UploadHttpError, type FileSystemPort, type Uploader } from '@/native/upload/engine';

const codeOf = (e: unknown) => String((e as { code?: unknown } | null)?.code ?? '');
const messageOf = (e: unknown) => (e instanceof Error ? e.message : String((e as { message?: unknown })?.message ?? e));

/** Maps the plugin's rejection codes onto what the engine classifies: HTTP_<n> -> UploadHttpError, NETWORK -> a retryable transport error. */
export function createPluginUploader(plugin: Pick<SpreixRecorderPlugin, 'uploadPart'>): Uploader {
  return {
    async uploadPart(args) {
      try {
        return await plugin.uploadPart(args);
      } catch (e) {
        const code = codeOf(e);
        const http = /^HTTP_(\d{3})$/.exec(code);
        if (http) throw new UploadHttpError(Number(http[1]), messageOf(e));
        if (code === 'NETWORK') throw new TypeError(messageOf(e));
        // The plugin refused the request itself (path outside the recordings folder, bad argument, insecure URL): retrying cannot help.
        if (['FORBIDDEN_PATH', 'BAD_ARGUMENT', 'INSECURE_URL', 'NO_ETAG'].includes(code)) throw new UploadHttpError(400, messageOf(e));
        throw e;
      }
    },
  };
}

export function createPluginFileSystem(plugin: Pick<SpreixRecorderPlugin, 'getFileInfo' | 'deleteFile'>): FileSystemPort {
  return {
    async size(path) {
      const info = await plugin.getFileInfo({ filePath: path });
      if (!info.exists) throw new Error(`No such file: ${path}`);
      return info.sizeBytes;
    },
    remove: (path) => plugin.deleteFile({ filePath: path }),
  };
}
