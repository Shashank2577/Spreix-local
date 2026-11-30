import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RecordingSpeakers, recordingIdFromPath } from '@/app-shell/speakers/RecordingSpeakers';
import { speakersApi } from '@/native/speakers-api';

vi.mock('@/native/speakers-api', () => ({ speakersApi: { load: vi.fn(), map: vi.fn() } }));
const load = vi.mocked(speakersApi.load);
beforeEach(() => {
  load.mockReset();
  load.mockResolvedValue({ analysisId: 'a', speakers: [{ id: 's1', label: 'Speaker 1', inferredName: null, userRenamedTo: null, confidence: null, talkTimeSeconds: 5, segmentCount: 1, sampleSegments: [], mappedParticipantId: null }], participants: [] });
});

describe('recordingIdFromPath', () => {
  it('matches only a recording detail page', () => {
    expect(recordingIdFromPath('/v2/recordings/abc')).toBe('abc');
    expect(recordingIdFromPath('/v2/recordings/abc/')).toBe('abc');
    expect(recordingIdFromPath('/v2/recordings/abc/export')).toBeNull();
    expect(recordingIdFromPath('/v2/recordings')).toBeNull();
    expect(recordingIdFromPath('/v2/home')).toBeNull();
  });
});

describe('RecordingSpeakers', () => {
  const at = (path: string) => render(<MemoryRouter initialEntries={[path]}><RecordingSpeakers onChanged={() => {}} /></MemoryRouter>);
  it('renders nothing off a recording page and never calls the API', () => {
    at('/v2/home');
    expect(screen.queryByRole('button', { name: 'Name speakers' })).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });
  it('opens a modal sheet that loads this recording\'s speakers; Escape and Done close it', async () => {
    at('/v2/recordings/rec-1');
    expect(load).not.toHaveBeenCalled(); // nothing is fetched until asked
    fireEvent.click(screen.getByRole('button', { name: 'Name speakers' }));
    expect(await screen.findByRole('dialog', { name: 'Name speakers' })).toBeInTheDocument();
    await screen.findByRole('article', { name: 'Speaker 1' });
    expect(load).toHaveBeenCalledWith('rec-1');
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Name speakers' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('renders the sheet on document.body, outside the layout row that ignores taps (regression: taps fell through to the page)', async () => {
    render(<MemoryRouter initialEntries={['/v2/recordings/rec-1']}><div data-testid="row" style={{ pointerEvents: 'none' }}><RecordingSpeakers onChanged={() => {}} /></div></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Name speakers' }));
    const dialog = await screen.findByRole('dialog', { name: 'Name speakers' });
    expect(screen.getByTestId('row').contains(dialog)).toBe(false);
    expect(dialog.parentElement).toBe(document.body);
  });
});
