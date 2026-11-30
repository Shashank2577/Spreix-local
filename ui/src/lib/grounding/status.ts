/**
 * The one visible grounding status of an answer (spec 003, FR-014, data-model
 * section 5). Computed once, at answer time, from the verified statements.
 */
import type { GroundingStatus, VerifiedStatement } from './types';

/** `gapCount` counts only gaps that say part of the question is uncovered, not absence notes about the evidence (verify.ts). */
export function computeStatus(statements: Pick<VerifiedStatement, 'supported'>[], gapCount = 0): GroundingStatus {
  const supported = statements.filter((s) => s.supported).length;
  if (supported === 0) return 'not_grounded';
  // Every statement verified, but the answer itself says part of the question is not covered ("the reason for the
  // absence"): the reader asked for more than they got, so it is not "fully" grounded. Gaps are still not statements.
  return supported === statements.length && gapCount === 0 ? 'fully_grounded' : 'partially_grounded';
}

/** Shown instead of an answer when nothing relevant was found (FR-015). */
export const NOT_FOUND_MESSAGE = "I couldn't find this in your meetings or documents.";
/** Shown when the model's reply could not be turned into a verifiable answer (FR-017). */
export const UNVERIFIABLE_MESSAGE = "I couldn't produce an answer I can verify for that. Try rephrasing, or ask about a narrower scope.";

/** The text of an answer: statements in order, `[n]` after supported ones, ` [unverified]` after the rest (D5). */
export function assembleContent(statements: Array<{ text: string; supported: boolean; citationMarkers: number[] }>): string {
  const pieces = statements
    .filter((s) => s.text.trim() !== '')
    .map((s) => {
      const markers = s.citationMarkers.length > 0 ? ' ' + s.citationMarkers.map((m) => `[${m}]`).join('') : '';
      return `${s.text.trim()}${markers}${s.supported ? '' : ' [unverified]'}`;
    });
  return pieces.length > 0 ? pieces.join(' ') : UNVERIFIABLE_MESSAGE;
}

/** More sources than this are summarised as "N more sources"; none is dropped from the data. */
export const MAX_VISIBLE_SOURCES = 12;

export function visibleSources<T>(citations: T[]): { visible: T[]; hidden: T[]; hiddenCount: number } {
  const visible = citations.slice(0, MAX_VISIBLE_SOURCES);
  const hidden = citations.slice(MAX_VISIBLE_SOURCES);
  return { visible, hidden, hiddenCount: hidden.length };
}
