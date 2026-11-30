import { selectKv } from '@/native/kv';
import { notesApi } from '@/native/notes/api';
import { NotesSync } from '@/native/notes/sync';

let instance: NotesSync | null = null;
/** One sync engine for the whole app, created on first use. */
export function getNotesSync(): NotesSync {
  return (instance ??= new NotesSync(selectKv(), notesApi));
}
