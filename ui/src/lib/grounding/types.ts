/**
 * Shared types for grounded answers (spec 003, data-model.md section 4).
 *
 * Identity of a citation (meeting, speaker, moment, document, page) is always
 * resolved by the server from retrieved records; the model only ever chooses an
 * evidence id (spec 005: the server renders the shown quote). These types encode that split:
 * `ParsedStatement` is all the model controls, `EvidencePassage` is what the
 * server knows, `GroundedCitation` is what every surface returns.
 */

export type SourceType = 'transcript' | 'document' | 'memory' | 'screen_capture';
export type GroundingStatus = 'fully_grounded' | 'partially_grounded' | 'not_grounded';
/** `citations_not_verified` is only ever SERVED for answers saved before grounding existed. */
export type ServedStatus = GroundingStatus | 'citations_not_verified';

/** One entry of the evidence ledger: a passage the model may cite by `id`. */
export interface EvidencePassage {
  /** "E1", "M2", "V3": the only handle the model may use. */
  id: string;
  sourceType: SourceType;
  /** Exact current text (effectiveText for transcript lines). */
  text: string;
  recordingId?: string;
  meetingTitle?: string;
  meetingDate?: string;
  segmentId?: string;
  speaker?: string | null;
  /** null = unknown. 0 is a real moment, never a placeholder. */
  startSeconds?: number | null;
  documentId?: string;
  documentName?: string;
  chunkIndex?: number;
  location?: { pageStart?: number; pageEnd?: number; section?: string | null };
  visualId?: string;
  provenanceId?: string;
  /** Memory passages: the id of the earlier statement this one replaced (both are citable, each with its own meeting). */
  supersedes?: string;
  /** Memory passages: this statement has since been replaced by a newer one. */
  superseded?: boolean;
  /** Consecutive line of the same recording (kept from the quote-split rule; no longer used for verification). */
  nextPassageId?: string | null;
  similarity: number;
  /**
   * Set on passages built from the analysis (spec 005, C2) rather than from a
   * transcript line or document chunk. They are cited by id like any other
   * passage; with a bound `segmentId` they persist as a transcript citation, else
   * as a meeting-level (`memory`) one that keeps `startSeconds`.
   */
  kind?: StructuredKind;
  /** Chapters: where the chapter ends. */
  endSeconds?: number | null;
  /** Insight/highlight/decision type ("decision", "risk"...), shown to the model. */
  label?: string;
  /** The stored evidence quote: shown to the reader as the citation's quote. */
  evidenceQuote?: string;
  /** The text of the bound transcript line: what a later edit is detected against (passage_hash). */
  segmentText?: string;
}

export type StructuredKind = 'summary' | 'chapter' | 'highlight' | 'insight' | 'decision';

/** One step of the answer pipeline, streamed to the panel (spec 005, contract C4). */
export interface AnswerStage {
  id: string;
  label: string;
  detail?: string;
}
export type OnStage = (stage: AnswerStage) => void;

/** The passages one question may cite, by id. Built by `ledger.ts`; tests build it by hand. */
export interface Ledger {
  passages: EvidencePassage[];
  byId: Map<string, EvidencePassage>;
  /**
   * Project-memory statements retrieved for this question that could not be
   * traced to a meeting or document of the asker's. They may inform the prompt
   * as background text and are never citable (D12, D13).
   */
  unattributed?: string[];
}

export function createLedger(passages: EvidencePassage[], unattributed: string[] = []): Ledger {
  return { passages, byId: new Map(passages.map((p) => [p.id, p])), ...(unattributed.length > 0 ? { unattributed } : {}) };
}

/** What the model returns for one statement: the passage ids it relies on (spec 005, D2). Any quote it adds is dropped by the parser. */
export interface ParsedStatement {
  text: string;
  evidence: { id: string }[];
}

export interface ParsedOutput {
  statements: ParsedStatement[];
  /** Things the question asked about that the evidence does not cover. Plain notes, never statements. */
  gaps: string[];
  suggestedQuestions: string[];
}

export type UnsupportedReason = 'no_verified_evidence' | 'anchor_missing' | 'negation_mismatch' | 'polarity_conflict' | 'low_overlap';

export interface VerifiedStatement {
  id: string;
  text: string;
  supported: boolean;
  /** Markers into `citations[]`. */
  citationMarkers: number[];
  reason?: UnsupportedReason;
}

export interface AnswerVerification {
  proposed: number;
  verified: number;
  discarded: number;
  unsupportedStatements: number;
  verifyMs: number;
  retried: boolean;
  /** Model-written `[n]` markers removed from statement text because they did not match a verified source of that statement. */
  strayMarkers?: number;
}

/** Persisted in `chat_messages.grounding` / `thread_messages.grounding`. */
export interface AnswerGrounding {
  v: 1;
  statements: VerifiedStatement[];
  coverage: { complete: boolean; notes: string[] };
  verification: AnswerVerification;
  /** What the evidence does not cover (shown as a muted "Not covered" line). Absent on older answers. */
  gaps?: string[];
  failure?: 'unparseable' | 'verifier_error' | 'nothing_retrieved';
}

/** What every surface returns for one citation. */
export interface GroundedCitation {
  /** Stable citation identifier (answer_citations.id). */
  id: string;
  marker: number;
  sourceType: SourceType;
  status: 'available' | 'source_unavailable';
  changedSinceAnswer: boolean;
  meeting?: { id: string; title: string | null; date: string | null };
  document?: { id: string; name: string };
  speaker?: string | null;
  startSeconds?: number | null;
  location?: { available: boolean; page?: number; section?: string | null };
  /** null when unavailable. */
  quote: string | null;
  /** null when unavailable. */
  href: string | null;
}

export interface GroundedAnswer {
  /** Plain text with `[n]` markers and ` [unverified]` suffixes. */
  content: string;
  statements: VerifiedStatement[];
  citations: GroundedCitation[];
  groundingStatus: ServedStatus;
  coverage: { complete: boolean; notes: string[] };
  suggestedQuestions: string[];
  /** What the question asked about that the evidence does not cover; never counted toward the grounding status. */
  gaps: string[];
  verification: AnswerVerification;
}

/**
 * The top-level keys of a `GroundedAnswer`, in contract order. The REST/MCP
 * schema-conformance test compares real responses against this list and
 * `contracts/grounded-answer.schema.json`, so a key added to one without the
 * other fails there.
 */
export const GROUNDING_RESPONSE_KEYS = [
  'content',
  'statements',
  'citations',
  'groundingStatus',
  'coverage',
  'suggestedQuestions',
  'gaps',
  'verification',
] as const satisfies readonly (keyof GroundedAnswer)[];

/** Only the contract keys of an answer, so an internal field can never leak to a client. */
export function pickGroundedAnswer(answer: GroundedAnswer): GroundedAnswer {
  return Object.fromEntries(GROUNDING_RESPONSE_KEYS.map((k) => [k, answer[k]])) as unknown as GroundedAnswer;
}
