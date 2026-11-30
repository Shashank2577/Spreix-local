import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { formatTalkTime, speakerDisplayName, validateNewPerson } from './display';
import { SpeakerMapper } from './SpeakerMapper';
import type { MapAction, MapResult, ParticipantItem, SpeakerItem, SpeakersPayload } from './types';

const sp = (id: string, over: Partial<SpeakerItem> = {}): SpeakerItem => ({ id, label: `Speaker ${id}`, inferredName: null, userRenamedTo: null, confidence: 0.5, talkTimeSeconds: 61, segmentCount: 2, sampleSegments: [{ startTime: 1, endTime: 5, text: `hello from ${id}` }], mappedParticipantId: null, ...over });
const pa = (id: string, name: string, over: Partial<ParticipantItem> = {}): ParticipantItem => ({ id, name, email: null, avatarUrl: null, source: 'calendar', verified: true, speakerId: null, ...over });

let payload: SpeakersPayload;
let load: Mock<() => Promise<SpeakersPayload>>;
let map: Mock<(speakerId: string, action: MapAction) => Promise<MapResult>>;
beforeEach(() => {
  payload = { analysisId: 'an', speakers: [sp('1'), sp('2', { inferredName: 'Daniel' })], participants: [pa('p1', 'Priya Nair', { email: 'priya@example.com' }), pa('p2', 'Omar')] };
  load = vi.fn(async () => structuredClone(payload));
  map = vi.fn<(speakerId: string, action: MapAction) => Promise<MapResult>>();
});
const result = (speaker: SpeakerItem, participants: ParticipantItem[]): MapResult => ({ speaker, participants });

describe('display helpers', () => {
  it('uses the same name precedence as the product', () => {
    expect(speakerDisplayName({ userRenamedTo: 'Dana', inferredName: 'Daniel', label: 'Speaker 1' })).toBe('Dana');
    expect(speakerDisplayName({ userRenamedTo: '  ', inferredName: 'Daniel', label: 'Speaker 1' })).toBe('Daniel');
    expect(speakerDisplayName({ userRenamedTo: null, inferredName: null, label: 'Speaker 1' })).toBe('Speaker 1');
  });
  it('formats talk time', () => {
    expect([0, 59.6, 61, 3599, 3600, 7322].map(formatTalkTime)).toEqual(['0s', '1m 00s', '1m 01s', '59m 59s', '1h 0m', '2h 2m']);
    expect(formatTalkTime(-5)).toBe('0s');
  });
  it('validates a new person like the server does', () => {
    expect(validateNewPerson('', '')).toMatch(/name/i);
    expect(validateNewPerson('   ', '')).toMatch(/name/i);
    expect(validateNewPerson('a'.repeat(256), '')).toMatch(/too long/);
    expect(validateNewPerson('Dana', 'nope')).toMatch(/email/);
    expect(validateNewPerson('Dana', 'a@b')).toMatch(/email/);
    expect(validateNewPerson('Dana', '')).toBeNull();
    expect(validateNewPerson('Dana', 'dana@example.com')).toBeNull();
  });
});

describe('SpeakerMapper', () => {
  it('lists speakers ordered as given, with display names, talk time and a sample', async () => {
    render(<SpeakerMapper load={load} map={map} />);
    const first = await screen.findByRole('article', { name: 'Speaker 1' });
    expect(within(first).getByText('1m 01s')).toBeInTheDocument();
    expect(within(first).getByText(/not matched yet/)).toBeInTheDocument();
    expect(within(first).getByText('“hello from 1”')).toBeInTheDocument();
    expect(within(screen.getByRole('article', { name: 'Speaker 2' })).getByText('Daniel')).toBeInTheDocument();
  });

  it('says so when no speakers were detected', async () => {
    load.mockResolvedValue({ ...payload, speakers: [] });
    render(<SpeakerMapper load={load} map={map} />);
    expect(await screen.findByText('No speakers were detected in this recording.')).toBeInTheDocument();
  });

  it('explains a transcript that is not ready (E3123) without an error tone or retry button', async () => {
    load.mockRejectedValue({ message: 'No completed analysis', code: 'E3123', status: 409 });
    render(<SpeakerMapper load={load} map={map} />);
    expect(await screen.findByText('Speakers can be named once the transcript is ready.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('shows a real load failure and retries', async () => {
    load.mockRejectedValueOnce({ message: 'Could not reach the server', status: 0 });
    render(<SpeakerMapper load={load} map={map} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load speakers: Could not reach the server');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('article', { name: 'Speaker 1' })).toBeInTheDocument();
  });

  it('maps an existing participant and shows the new name; reports the change to the host', async () => {
    const onChanged = vi.fn();
    map.mockImplementation(async (_id: string, a: MapAction) => {
      expect(a).toEqual({ participantId: 'p1' });
      return result(sp('1', { userRenamedTo: 'Priya Nair', mappedParticipantId: 'p1' }), [pa('p1', 'Priya Nair', { email: 'priya@example.com', speakerId: '1' }), pa('p2', 'Omar')]);
    });
    render(<SpeakerMapper load={load} map={map} onChanged={onChanged} />);
    const card = await screen.findByRole('article', { name: 'Speaker 1' });
    fireEvent.click(within(card).getByRole('button', { name: 'Who is this?' }));
    fireEvent.click(within(within(card).getByRole('list', { name: 'People in this meeting' }).children[0] as HTMLElement).getByRole('button', { name: 'Choose' }));
    await waitFor(() => expect(within(screen.getByRole('article', { name: 'Speaker 1' })).getByText('matched to Priya Nair', { exact: false })).toBeInTheDocument());
    expect(map).toHaveBeenCalledWith('1', { participantId: 'p1' });
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('adds a new person with an optional email and shows the recap disclosure', async () => {
    map.mockImplementation(async (_id: string, a: MapAction) => {
      expect(a).toEqual({ newParticipant: { name: 'Dana Whitfield' } });
      return result(sp('1', { userRenamedTo: 'Dana Whitfield', mappedParticipantId: 'new' }), [...payload.participants, pa('new', 'Dana Whitfield', { speakerId: '1', source: 'manual' })]);
    });
    render(<SpeakerMapper load={load} map={map} />);
    const card = await screen.findByRole('article', { name: 'Speaker 1' });
    fireEvent.click(within(card).getByRole('button', { name: 'Who is this?' }));
    expect(within(card).getByText(/may receive the meeting recap/)).toBeInTheDocument();
    fireEvent.change(within(card).getByLabelText('Name'), { target: { value: '  Dana Whitfield ' } });
    fireEvent.click(within(card).getByRole('button', { name: 'Add and match' }));
    await waitFor(() => expect(map).toHaveBeenCalled());
  });

  it('sends the email when one is typed, and blocks a bad one before any request', async () => {
    map.mockResolvedValue(result(sp('1', { mappedParticipantId: 'new' }), payload.participants));
    render(<SpeakerMapper load={load} map={map} />);
    const card = await screen.findByRole('article', { name: 'Speaker 1' });
    fireEvent.click(within(card).getByRole('button', { name: 'Who is this?' }));
    fireEvent.change(within(card).getByLabelText('Name'), { target: { value: 'Dana' } });
    fireEvent.change(within(card).getByLabelText('Email (optional)'), { target: { value: 'not-an-email' } });
    fireEvent.click(within(card).getByRole('button', { name: 'Add and match' }));
    expect(await within(card).findByText(/does not look right/)).toBeInTheDocument();
    expect(map).not.toHaveBeenCalled();
    fireEvent.change(within(card).getByLabelText('Email (optional)'), { target: { value: 'dana@example.com' } });
    fireEvent.click(within(card).getByRole('button', { name: 'Add and match' }));
    await waitFor(() => expect(map).toHaveBeenCalledWith('1', { newParticipant: { name: 'Dana', email: 'dana@example.com' } }));
  });

  it('requires a name', async () => {
    render(<SpeakerMapper load={load} map={map} />);
    const card = await screen.findByRole('article', { name: 'Speaker 1' });
    fireEvent.click(within(card).getByRole('button', { name: 'Who is this?' }));
    fireEvent.click(within(card).getByRole('button', { name: 'Add and match' }));
    expect(await within(card).findByText('Enter a name.')).toBeInTheDocument();
    expect(map).not.toHaveBeenCalled();
  });

  it('offers to move a person who is already matched to another speaker: clears the other, then maps', async () => {
    payload = { ...payload, speakers: [sp('1'), sp('2', { inferredName: 'Daniel', mappedParticipantId: 'p1' })], participants: [pa('p1', 'Priya Nair', { speakerId: '2' }), pa('p2', 'Omar')] };
    map.mockImplementation(async (id: string, a: MapAction) => {
      if ('clear' in a) return result(sp('2', { inferredName: 'Daniel' }), [pa('p1', 'Priya Nair'), pa('p2', 'Omar')]);
      return result(sp('1', { userRenamedTo: 'Priya Nair', mappedParticipantId: 'p1' }), [pa('p1', 'Priya Nair', { speakerId: id }), pa('p2', 'Omar')]);
    });
    render(<SpeakerMapper load={load} map={map} />);
    const card = await screen.findByRole('article', { name: 'Speaker 1' });
    fireEvent.click(within(card).getByRole('button', { name: 'Who is this?' }));
    fireEvent.click(within(card).getByRole('button', { name: 'Move here from Daniel' }));
    await waitFor(() => expect(map).toHaveBeenCalledTimes(2));
    expect(map.mock.calls[0]).toEqual(['2', { clear: true }]);
    expect(map.mock.calls[1]).toEqual(['1', { participantId: 'p1' }]);
    await waitFor(() => expect(screen.getByRole('article', { name: 'Speaker 2' })).toHaveTextContent('not matched yet'));
  });

  it('unmatches', async () => {
    payload = { ...payload, speakers: [sp('1', { userRenamedTo: 'Priya Nair', mappedParticipantId: 'p1' })], participants: [pa('p1', 'Priya Nair', { speakerId: '1' })] };
    map.mockResolvedValue(result(sp('1'), [pa('p1', 'Priya Nair')]));
    render(<SpeakerMapper load={load} map={map} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Unmatch' }));
    await waitFor(() => expect(map).toHaveBeenCalledWith('1', { clear: true }));
    expect(await screen.findByText(/not matched yet/)).toBeInTheDocument();
  });

  it('shows a server failure and reloads the real state instead of leaving a stale screen', async () => {
    map.mockRejectedValue({ message: 'Participant already mapped to another speaker', code: 'E3122', status: 409 });
    render(<SpeakerMapper load={load} map={map} />);
    const card = await screen.findByRole('article', { name: 'Speaker 1' });
    fireEvent.click(within(card).getByRole('button', { name: 'Who is this?' }));
    fireEvent.click(within(within(card).getByRole('list', { name: 'People in this meeting' }).children[1] as HTMLElement).getByRole('button', { name: 'Choose' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Participant already mapped to another speaker');
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  });

  it('does not allow a second action while one is in flight', async () => {
    let release!: (r: MapResult) => void;
    map.mockImplementation(() => new Promise<MapResult>((r) => { release = r; }));
    render(<SpeakerMapper load={load} map={map} />);
    const card = await screen.findByRole('article', { name: 'Speaker 1' });
    fireEvent.click(within(card).getByRole('button', { name: 'Who is this?' }));
    const choose = within(within(card).getByRole('list', { name: 'People in this meeting' }).children[0] as HTMLElement).getByRole('button', { name: 'Choose' });
    fireEvent.click(choose);
    await waitFor(() => expect(choose).toBeDisabled());
    fireEvent.click(choose);
    expect(map).toHaveBeenCalledTimes(1);
    release(result(sp('1', { mappedParticipantId: 'p1' }), payload.participants));
  });
});
