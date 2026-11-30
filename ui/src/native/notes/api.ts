/** Client for the typed-notes endpoints (docs/handoff/backend/05-notes.md). */
import { ApiProblem, request } from '@/native/upload/api';

export interface ServerNote { markdown: string; etag: string | null; updatedAt: string | null }
export type Precondition = { ifMatch: string } | { ifNoneMatch: true };

/** 412 E3130: someone else changed the notes. Carries the server's current version so nothing needs a second round trip. */
export class NotesConflict extends Error {
  constructor(readonly current: ServerNote) {
    super('Notes changed since you loaded them');
    this.name = 'NotesConflict';
  }
}

export interface NotesApi {
  get(recordingId: string): Promise<ServerNote>;
  put(recordingId: string, markdown: string, precondition: Precondition): Promise<ServerNote>;
}

const enc = encodeURIComponent;

export const notesApi: NotesApi = {
  get: async (id) => (await request<ServerNote>('GET', `/api/recordings/${enc(id)}/notes`)).data,
  put: async (id, markdown, pre) => {
    try {
      const headers: Record<string, string> = 'ifMatch' in pre ? { 'If-Match': pre.ifMatch } : { 'If-None-Match': '*' };
      return (await request<ServerNote>('PUT', `/api/recordings/${enc(id)}/notes`, { markdown }, headers)).data;
    } catch (e) {
      if (e instanceof ApiProblem && e.status === 412) {
        const current = (e.context as { current?: ServerNote } | undefined)?.current;
        // A 412 without the current version breaks the contract; fail loudly rather than guess.
        if (!current || typeof current.markdown !== 'string') throw new ApiProblem('The server reported a notes conflict without the current version', 412, e.code);
        throw new NotesConflict(current);
      }
      throw e;
    }
  },
};
