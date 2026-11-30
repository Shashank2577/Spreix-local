import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryKv } from '@/native/kv';
import { RecorderError, type RecorderState } from '@/native/recorder/controller';
import { ProgressStore, RecorderContext, type RecorderServices } from '@/native/recorder/RecorderProvider';
import { RecordingQueue, type LocalRecording } from '@/native/upload/queue';
import { RecordFab } from '@/app-shell/record/RecordFab';
import { RecordScreen } from '@/app-shell/record/RecordScreen';
import * as links from '@/native/web-links';

class FakeController {
  state: RecorderState = { phase: 'idle', elapsedMs: 0, level: 0, devicesVersion: 0 };
  listeners = new Set<() => void>();
  caps = { modes: ['in_person' as const], isStub: false };
  start = vi.fn(async (_o: { title?: string; consentAcknowledged: boolean }) => ({}) as LocalRecording);
  stop = vi.fn(async () => ({}) as LocalRecording);
  attestConsent = vi.fn(async (_id: string) => ({}) as LocalRecording);
  capabilities = vi.fn(async () => this.caps);
  listDevices = vi.fn(async () => ({ inputs: [], outputs: [] }) as import('spreix-recorder').AudioDevices);
  getState = () => this.state;
  subscribe = (l: () => void) => { this.listeners.add(l); return () => this.listeners.delete(l); };
  set(patch: Partial<RecorderState>) { this.state = { ...this.state, ...patch }; this.listeners.forEach((l) => l()); }
}

let controller: FakeController;
let queue: RecordingQueue;
let engine: { retry: ReturnType<typeof vi.fn>; discard: ReturnType<typeof vi.fn> };
let progress: ProgressStore;
let services: RecorderServices;

beforeEach(() => {
  controller = new FakeController();
  queue = new RecordingQueue(createMemoryKv());
  engine = { retry: vi.fn(async () => ({})), discard: vi.fn(async () => undefined) };
  progress = new ProgressStore();
  services = { controller: controller as never, queue, engine: engine as never, progress };
});

const entry = (over: Partial<LocalRecording> = {}): LocalRecording => ({
  clientRecordingId: crypto.randomUUID(), source: 'mobile', title: 'Hallway chat', startedAt: '2026-10-20T10:00:00Z', contentType: 'audio/mp4',
  consentSent: false, parts: [], state: 'saved', attempts: 0, createdAt: '2026-10-20T10:00:00Z', updatedAt: '2026-10-20T10:00:00Z', durationMs: 61_000, ...over,
});
const add = async (e: LocalRecording) => { await queue.put(e); return e; };
const renderScreen = (svc: RecorderServices | null = services, path = '/record') =>
  render(<RecorderContext.Provider value={svc}><MemoryRouter initialEntries={[path]}><RecordScreen /><RecordFab /></MemoryRouter></RecorderContext.Provider>);

describe('RecordScreen', () => {
  it('in a plain browser explains that recording lives in the apps', () => {
    renderScreen(null);
    expect(screen.getByText(/available in the Spreix apps/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /start recording/i })).toBeNull();
  });

  it('refuses a stub recorder with a visible explanation and no start button', async () => {
    controller.caps = { modes: ['in_person'], isStub: true } as never;
    renderScreen();
    expect(await screen.findByRole('alert')).toHaveTextContent(/not available in this build yet/);
    expect(screen.queryByRole('button', { name: /start recording/i })).toBeNull();
  });

  it('shows the notice and keeps Start disabled until it is acknowledged', async () => {
    renderScreen();
    const start = await screen.findByRole('button', { name: /start recording/i });
    expect(start).toBeDisabled();
    expect(screen.getByText(/Tell everyone you are recording/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(start).toBeEnabled();
  });

  it('starts with the acknowledgement and the typed title', async () => {
    renderScreen();
    fireEvent.click(await screen.findByRole('checkbox'));
    fireEvent.change(screen.getByLabelText('Title (optional)'), { target: { value: 'Standup' } });
    fireEvent.click(screen.getByRole('button', { name: /start recording/i }));
    await waitFor(() => expect(controller.start).toHaveBeenCalledWith({ consentAcknowledged: true, title: 'Standup', inputDeviceId: 'auto', outputDeviceId: 'auto' }));
  });

  it('tells the person how to fix a denied microphone', async () => {
    controller.start.mockRejectedValue(new RecorderError('Microphone permission is required to record.', 'PERMISSION_DENIED'));
    renderScreen();
    fireEvent.click(await screen.findByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /start recording/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Allow microphone access for Spreix in your device settings/);
  });

  it('shows the clock, the level and a Stop button while recording; Stop saves and requires a fresh acknowledgement next time', async () => {
    renderScreen();
    fireEvent.click(await screen.findByRole('checkbox'));
    act(() => controller.set({ phase: 'recording', elapsedMs: 83_000, level: 0.2 }));
    expect(screen.getByLabelText('Elapsed time')).toHaveTextContent('1:23');
    expect(screen.getByRole('meter', { name: 'Microphone level' })).toHaveAttribute('aria-valuenow', '0.2');
    expect(screen.queryByRole('checkbox')).toBeNull(); // the notice is not shown mid-recording
    fireEvent.click(screen.getByRole('button', { name: /stop and save/i }));
    await waitFor(() => expect(controller.stop).toHaveBeenCalled());
    act(() => controller.set({ phase: 'idle', elapsedMs: 0, level: 0 }));
    expect(await screen.findByRole('checkbox')).not.toBeChecked();
  });

  it('shows which microphone is in use while recording and any notice about it changing', async () => {
    renderScreen();
    await screen.findByRole('checkbox');
    act(() => controller.set({ phase: 'recording', input: { id: 'bt-1', name: 'Galaxy Buds2 Pro', kind: 'bluetooth', isDefault: false }, inputNotice: 'Galaxy Buds2 Pro was disconnected. Recording continues on Phone microphone.' }));
    expect(screen.getByText('Microphone: Galaxy Buds2 Pro')).toBeInTheDocument();
    expect(screen.getByText('Galaxy Buds2 Pro was disconnected. Recording continues on Phone microphone.')).toBeInTheDocument();
  });

  it('says why capture is paused and that the gap is not recorded', async () => {
    renderScreen();
    await screen.findByRole('checkbox');
    act(() => controller.set({ phase: 'interrupted', interruption: 'call', elapsedMs: 5000 }));
    expect(screen.getByText('Paused: you are on a call.')).toBeInTheDocument();
    expect(screen.getByText(/Audio during the pause is not recorded/)).toBeInTheDocument();
    act(() => controller.set({ phase: 'interrupted', interruption: 'audio_focus' }));
    expect(screen.getByText(/another app or a call is using the microphone/)).toBeInTheDocument();
  });

  it('shows an error that arrived from the recorder (for example the service was killed)', async () => {
    renderScreen();
    await screen.findByRole('checkbox');
    act(() => controller.set({ phase: 'error', error: { code: 'RECORDING_FAILED', message: 'The recording service was stopped by the system.' } }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The recording service was stopped by the system.');
  });

  it('shows "Saving…" while stopping', async () => {
    renderScreen();
    await screen.findByRole('checkbox');
    act(() => controller.set({ phase: 'stopping' }));
    expect(screen.getByRole('status')).toHaveTextContent('Saving your recording…');
  });
});

describe('UploadsList (inside the Record screen)', () => {
  it('explains the empty state', async () => {
    renderScreen();
    expect(await screen.findByText(/appear here until they are safely uploaded/)).toBeInTheDocument();
  });

  it('shows each recording with its state', async () => {
    const uploading = await add(entry({ title: 'Uploading one', state: 'uploading', createdAt: '2026-10-20T10:01:00Z' }));
    await add(entry({ title: 'Done one', state: 'done', serverId: 'srv-1', createdAt: '2026-10-20T10:02:00Z' }));
    progress.set({ clientRecordingId: uploading.clientRecordingId, state: 'uploading', uploadedBytes: 25, totalBytes: 100 });
    renderScreen();
    const up = await screen.findByRole('article', { name: 'Uploading one' });
    expect(within(up).getByText('Uploading 25%')).toBeInTheDocument();
    const done = screen.getByRole('article', { name: 'Done one' });
    expect(within(done).getByRole('link', { name: 'Open recording' })).toHaveAttribute('href', '/v2/recordings/srv-1');
    expect(within(done).getByText('1:01')).toBeInTheDocument();
  });

  it('Retry calls the engine; a failure is shown on that recording, not swallowed', async () => {
    const e = await add(entry({ state: 'failed', error: { message: 'Part 2 failed 5 times', code: null, retryable: true, at: 'x' } }));
    engine.retry.mockRejectedValueOnce(new Error('Still offline'));
    renderScreen();
    fireEvent.click(await screen.findByRole('button', { name: 'Retry now' }));
    expect(engine.retry).toHaveBeenCalledWith(e.clientRecordingId);
    expect(await screen.findByText('Still offline')).toBeInTheDocument();
    expect(screen.getByText('Part 2 failed 5 times')).toBeInTheDocument();
  });

  it('Discard needs a second confirmation, can be cancelled, and then calls the engine', async () => {
    const e = await add(entry());
    renderScreen();
    fireEvent.click(await screen.findByRole('button', { name: 'Discard…' }));
    expect(engine.discard).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(screen.getByRole('button', { name: 'Discard…' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Discard…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete this recording' }));
    await waitFor(() => expect(engine.discard).toHaveBeenCalledWith(e.clientRecordingId));
  });

  it('shows why a discard failed (the server could not be told) instead of hiding the recording', async () => {
    await add(entry());
    engine.discard.mockRejectedValueOnce(new Error('Could not reach the server'));
    renderScreen();
    fireEvent.click(await screen.findByRole('button', { name: 'Discard…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete this recording' }));
    expect(await screen.findByText('Could not reach the server')).toBeInTheDocument();
  });

  it('a recording that was recovered without its notice asks for the person\'s confirmation', async () => {
    const e = await add(entry({ state: 'failed', error: { message: 'No recording notice was acknowledged', code: 'CONSENT_MISSING', retryable: false, at: 'x' } }));
    renderScreen();
    expect(await screen.findByText('Needs your confirmation')).toBeInTheDocument();
    expect(screen.getByText(/I confirm that everyone present was told/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'I confirm everyone was told' }));
    await waitFor(() => expect(controller.attestConsent).toHaveBeenCalledWith(e.clientRecordingId));
  });

  it('quota exhausted offers the plans page', async () => {
    const open = vi.spyOn(links, 'spreixOpen').mockImplementation(() => {});
    await add(entry({ state: 'failed', error: { message: 'Monthly meeting limit reached', code: 'QUOTA_EXCEEDED', retryable: false, upgradeUrl: 'https://x.test/upgrade', at: 'x' } }));
    renderScreen();
    fireEvent.click(await screen.findByRole('button', { name: 'See plans' }));
    expect(open).toHaveBeenCalledWith('https://x.test/upgrade');
    open.mockRestore();
  });

  it('says when a recording was recovered after the app stopped, and not for a normal one', async () => {
    await add(entry({ title: 'Cut short', recovered: true, state: 'saved' }));
    await add(entry({ title: 'Normal', state: 'saved', createdAt: '2026-10-20T10:03:00Z' }));
    renderScreen();
    const cut = await screen.findByRole('article', { name: 'Cut short' });
    expect(within(cut).getByText(/Recovered after the app stopped unexpectedly/)).toBeInTheDocument();
    expect(within(screen.getByRole('article', { name: 'Normal' })).queryByText(/Recovered after/)).toBeNull();
  });

  it('shows a paused slow upload as paused, with the reason and a Retry now button', async () => {
    await add(entry({ state: 'failed', error: { message: 'The connection is slow (about 6 KB/s), so uploading is paused. It tries again in about 10 min, or tap Retry now to upload anyway.', code: 'SLOW_CONNECTION', retryable: true, at: 'x' } }));
    renderScreen();
    expect(await screen.findByText('Paused: slow connection')).toBeInTheDocument();
    expect(screen.getByText(/about 6 KB\/s/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry now' })).toBeInTheDocument();
  });

  it('warns when saved items could not be read, rather than hiding them', async () => {
    const kv = createMemoryKv();
    await kv.set('spreix.rec.broken', '{nope');
    services = { ...services, queue: new RecordingQueue(kv) };
    renderScreen();
    expect(await screen.findByRole('alert')).toHaveTextContent(/1 saved item could not be read and was left untouched/);
  });

  it('does not list discarded recordings', async () => {
    await add(entry({ title: 'Gone', state: 'aborted' }));
    renderScreen();
    await screen.findByText(/appear here until/);
    expect(screen.queryByText('Gone')).toBeNull();
  });
});

describe('RecordFab', () => {
  it('is absent where there is no recorder (plain browser)', () => {
    render(<RecorderContext.Provider value={null}><MemoryRouter initialEntries={['/v2/home']}><RecordFab /></MemoryRouter></RecorderContext.Provider>);
    expect(screen.queryByRole('link', { name: /record/i })).toBeNull();
  });
  it('links to the recorder, counts recordings still waiting, and hides itself on the recorder', async () => {
    await add(entry({ state: 'saved' }));
    await add(entry({ state: 'done' }));
    const { unmount } = render(<RecorderContext.Provider value={services}><MemoryRouter initialEntries={['/v2/home']}><RecordFab /></MemoryRouter></RecorderContext.Provider>);
    const link = await screen.findByRole('link', { name: /1 recording waiting to upload/ });
    expect(link).toHaveAttribute('href', '/record');
    unmount();
    render(<RecorderContext.Provider value={services}><MemoryRouter initialEntries={['/record']}><RecordFab /></MemoryRouter></RecorderContext.Provider>);
    expect(screen.queryByRole('link', { name: /record/i })).toBeNull();
  });
  it('uses the on-accent colour for its label, so it stays readable in the dark theme (accent is near-white there)', async () => {
    render(<RecorderContext.Provider value={services}><MemoryRouter initialEntries={['/v2/home']}><RecordFab /></MemoryRouter></RecorderContext.Provider>);
    const link = await screen.findByRole('link', { name: /^Record/ });
    expect(link.style.color).toBe('var(--on-accent)');
    expect(link.style.background).toContain('var(--accent)');
  });
  it('turns into a live indicator while recording', async () => {
    render(<RecorderContext.Provider value={services}><MemoryRouter initialEntries={['/v2/home']}><RecordFab /></MemoryRouter></RecorderContext.Provider>);
    act(() => controller.set({ phase: 'recording' }));
    expect(await screen.findByRole('link', { name: 'Recording in progress, open recorder' })).toHaveTextContent('Recording');
  });
});
