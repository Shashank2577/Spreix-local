/** Wire shapes of docs/handoff/backend/04-speakers.md §3–§4. Kept free of app imports so the web app can vendor this folder. */
export interface SampleSegment { startTime: number; endTime: number; text: string }
export interface SpeakerItem {
  id: string;
  label: string;
  inferredName: string | null;
  userRenamedTo: string | null;
  confidence: number | null;
  talkTimeSeconds: number;
  segmentCount: number;
  sampleSegments: SampleSegment[];
  mappedParticipantId: string | null;
}
export interface ParticipantItem {
  id: string;
  name: string;
  email: string | null;
  avatarUrl: string | null;
  source: string;
  verified: boolean;
  speakerId: string | null;
}
export interface SpeakersPayload { analysisId: string; speakers: SpeakerItem[]; participants: ParticipantItem[] }
export interface MapResult { speaker: SpeakerItem; participants: ParticipantItem[] }
export type MapAction =
  | { participantId: string }
  | { newParticipant: { name: string; email?: string } }
  | { clear: true };

/** Thrown by the injected data functions; the component only needs these three facts. */
export interface MapperError { message: string; code?: string | null; status?: number }

export interface SpeakerMapperProps {
  load: () => Promise<SpeakersPayload>;
  map: (speakerId: string, action: MapAction) => Promise<MapResult>;
  /** Called after every successful change so the host page can refresh names, talk-time, exports. */
  onChanged?: () => void;
}
