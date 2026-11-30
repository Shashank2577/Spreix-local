/** Client for the NEW speaker endpoints (docs/handoff/backend/04-speakers.md). Failures throw ApiProblem; none is swallowed. */
import type { MapAction, MapResult, SpeakersPayload } from '@/shared/speaker-mapper/types';
import { request } from '@/native/upload/api';

const enc = encodeURIComponent;

export const speakersApi = {
  load: async (recordingId: string): Promise<SpeakersPayload> => (await request<SpeakersPayload>('GET', `/api/recordings/${enc(recordingId)}/speakers`)).data,
  map: async (recordingId: string, speakerId: string, action: MapAction): Promise<MapResult> =>
    (await request<MapResult>('PUT', `/api/recordings/${enc(recordingId)}/speakers/${enc(speakerId)}/mapping`, action)).data,
};
