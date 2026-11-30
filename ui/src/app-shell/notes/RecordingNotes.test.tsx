import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { createMemoryKv } from '@/native/kv';
import { ApiProblem } from '@/native/upload/api';
import { NotesConflict, type NotesApi, type Precondition, type ServerNote } from '@/native/notes/api';
import { NotesSync } from '@/native/notes/sync';
import { RecordingNotes } from '@/app-shell/notes/RecordingNotes';

let note: ServerNote;
let offline: boolean;
let puts: string[];
const api: NotesApi = {
  get: async () => { if (offline) throw new ApiProblem('Could not reach the server (offline)', 0, null); return { ...note }; },
  put: async (_id, md, pre: Precondition) => {
    if (offline) throw new ApiProblem('Could not reach the server (offline)', 0, null);
    if ('ifMatch' in pre ? pre.ifMatch !== note.etag : note.etag !== null) throw new NotesConflict({ ...note });
    puts.push(md);
    note = { markdown: md, etag: `"e${puts.length}"`, updatedAt: null };
    return { ...note };
  },
};
let sync: NotesSync;
beforeEach(() => { note = { markdown: '', etag: null, updatedAt: null }; offline = false; puts = []; sync = new NotesSync(createMemoryKv(), api, { debounceMs: 20, backoffMs: [50] }); });

const at = (path: string) => render(<MemoryRouter initialEntries={[path]}><RecordingNotes sync={sync} /></MemoryRouter>);
const openSheet = async () => { fireEvent.click(screen.getByRole('button', { name: 'Notes' })); return screen.findByLabelText('Meeting notes'); };

describe('RecordingNotes', () => {
  it('is absent off a recording page', () => {
    at('/v2/home');
    expect(screen.queryByRole('button', { name: 'Notes' })).toBeNull();
  });
  it('shows existing notes, saves typing after the quiet period and says Saved', async () => {
    note = { markdown: 'existing', etag: '"a"', updatedAt: null };
    at('/v2/recordings/r1');
    const box = (await openSheet()) as HTMLTextAreaElement;
    await waitFor(() => expect(box.value).toBe('existing'));
    fireEvent.change(box, { target: { value: 'existing plus more' } });
    expect(box.value).toBe('existing plus more');
    await waitFor(() => expect(puts).toEqual(['existing plus more']));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Saved'));
  });
  it('shows "Not synced yet" with the reason while offline and a Retry button; unsent text stays', async () => {
    at('/v2/recordings/r1');
    const box = (await openSheet()) as HTMLTextAreaElement;
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Saved'));
    offline = true;
    fireEvent.change(box, { target: { value: 'typed offline' } });
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/Not synced yet · .*offline/));
    expect(box.value).toBe('typed offline');
    offline = false;
    fireEvent.click(await screen.findByRole('button', { name: 'Retry now' }));
    await waitFor(() => expect(puts).toEqual(['typed offline']));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Saved'));
  });
  it('a conflict shows both versions and three choices; "Keep both" saves them joined', async () => {
    note = { markdown: 'base', etag: '"a"', updatedAt: null };
    at('/v2/recordings/r1');
    const box = await openSheet();
    await waitFor(() => expect((box as HTMLTextAreaElement).value).toBe('base'));
    note = { markdown: 'from laptop', etag: '"b"', updatedAt: null };
    fireEvent.change(box, { target: { value: 'from phone' } });
    expect(await screen.findByText('Needs your decision')).toBeInTheDocument();
    expect(screen.getByLabelText('Your version (this device)')).toHaveTextContent('from phone');
    expect(screen.getByLabelText('The other version')).toHaveTextContent('from laptop');
    expect(screen.queryByLabelText('Meeting notes')).toBeNull(); // typing is blocked until resolved
    fireEvent.click(screen.getByRole('button', { name: 'Keep both' }));
    await waitFor(() => expect(puts).toEqual(['from phone\n\n---\n\nfrom laptop']));
    expect(await screen.findByLabelText('Meeting notes')).toBeInTheDocument();
  });
  it('"Use the other version" adopts the server text without writing', async () => {
    note = { markdown: 'base', etag: '"a"', updatedAt: null };
    at('/v2/recordings/r1');
    const box = await openSheet();
    await waitFor(() => expect((box as HTMLTextAreaElement).value).toBe('base'));
    note = { markdown: 'from laptop', etag: '"b"', updatedAt: null };
    fireEvent.change(box, { target: { value: 'from phone' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Use the other version' }));
    await waitFor(() => expect((screen.getByLabelText('Meeting notes') as HTMLTextAreaElement).value).toBe('from laptop'));
    expect(puts).toEqual([]);
  });
  it('shows a load failure (no local copy, no server) with Try again, never an empty editor', async () => {
    offline = true;
    at('/v2/recordings/r1');
    fireEvent.click(screen.getByRole('button', { name: 'Notes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Could not load notes: .*offline/);
    expect(screen.queryByLabelText('Meeting notes')).toBeNull();
    offline = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByLabelText('Meeting notes')).toBeInTheDocument();
  });
  it('Escape closes the sheet', async () => {
    at('/v2/recordings/r1');
    await openSheet();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
  it('renders the sheet on document.body, outside the layout row that ignores taps', async () => {
    render(<MemoryRouter initialEntries={['/v2/recordings/r1']}><div data-testid="row" style={{ pointerEvents: 'none' }}><RecordingNotes sync={sync} /></div></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Notes' }));
    const dialog = await screen.findByRole('dialog', { name: 'Notes' });
    expect(screen.getByTestId('row').contains(dialog)).toBe(false);
    expect(dialog.parentElement).toBe(document.body);
  });
});
