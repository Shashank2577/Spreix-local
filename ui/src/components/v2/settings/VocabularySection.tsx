'use client';

/**
 * V2 Settings — Custom vocabulary section (roadmap 30 · G2).
 *
 * Coming soon. Org terms (/api/org/vocabulary) reach only the Gemini
 * transcription prompt and the analysis prompt (insightstream
 * transcription-prompt.ts, analysis-pipeline.ts customTermsInfo). The default
 * ASR, AWS Transcribe, uses one server-level vocabulary and never sees them, so
 * the editor is hidden until it does.
 */

import { BookA } from 'lucide-react';

export function VocabularySection() {
  return (
    <section aria-labelledby="vocabulary-heading" className="max-w-3xl">
      <div className="mb-1 flex items-center gap-2">
        <h2 id="vocabulary-heading" className="text-base font-semibold text-[var(--ink-1)]">
          Custom vocabulary
        </h2>
        <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-[10px] font-medium text-[var(--ink-3)]">
          Coming soon
        </span>
      </div>
      <p className="text-sm text-[var(--ink-3)] mb-5">
        Names, products and jargon the transcription should spell correctly.
      </p>
      <div className="rounded-xl border border-dashed border-[var(--line)] bg-[var(--surface-1)] p-6 text-center">
        <BookA className="mx-auto h-6 w-6 text-[var(--ink-4)]" />
        <p className="mt-2 text-sm text-[var(--ink-3)]">
          Add teammate names, product names and jargon so every transcript
          spells them right.
        </p>
      </div>
    </section>
  );
}
