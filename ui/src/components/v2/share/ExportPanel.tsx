'use client';

/**
 * ExportPanel
 *
 * Grid of ExportFormatCards covering all supported export formats. Every file
 * format is served by GET /api/export/[recordingId]?format=… (roadmap 31 ·
 * H1/H2); the email digest sends via POST /api/recordings/[id]/send-digest.
 */

import { ExportFormatCard } from './ExportFormatCard';
import type { ExportFormat } from './types';

// ── format registry ────────────────────────────────────────────────────────────

export const EXPORT_FORMATS: ExportFormat[] = [
  {
    id: 'markdown',
    label: 'Markdown',
    description:
      'Clean .md with the summary, decisions, an action-items table, and insights. Perfect for Notion, Obsidian, or GitHub.',
    fileExtension: 'md',
  },
  {
    id: 'pdf',
    label: 'PDF minutes',
    description:
      'Formatted PDF with a cover page (title, date, participants), the executive summary, key points, decisions, and an action-items table. Board-ready.',
    fileExtension: 'pdf',
  },
  {
    id: 'docx',
    label: 'Word minutes',
    description:
      'Editable .docx minutes with the executive summary, key points, decisions, an action-items table with owners, and risks. Ready to circulate.',
    fileExtension: 'docx',
  },
  {
    id: 'srt',
    label: 'Subtitles (SRT)',
    description:
      'Timed transcript in SubRip format with speaker names, ready to drop onto the recording in any video editor or player.',
    fileExtension: 'srt',
  },
  {
    id: 'vtt',
    label: 'Subtitles (VTT)',
    description:
      'WebVTT captions with speaker voice spans — the format browsers and web players read natively.',
    fileExtension: 'vtt',
  },
  {
    id: 'json',
    label: 'JSON',
    description:
      'Structured JSON with all agent outputs, timestamps, and speaker data. Use with APIs, databases, or MCP servers.',
    fileExtension: 'json',
  },
  {
    id: 'csv',
    label: 'CSV',
    description:
      'Spreadsheet of all action items, decisions, and risks with owners, due dates, and timestamps.',
    fileExtension: 'csv',
  },
  {
    id: 'email',
    label: 'Email digest',
    description:
      'Professional follow-up email with summary and structured action items. Send directly to attendees.',
    fileExtension: null,
  },
];

// ── types ──────────────────────────────────────────────────────────────────────

interface ExportPanelProps {
  recordingId: string;
}

// ── component ──────────────────────────────────────────────────────────────────

export function ExportPanel({ recordingId }: ExportPanelProps) {
  return (
    <section aria-label="Export recording">
      <div className="mb-5">
        <h2 className="mb-1 text-[15px] font-semibold text-[var(--ink-1)]">
          Export recording
        </h2>
        <p className="text-[12px] leading-[1.6] text-[var(--ink-2)]">
          Download the full recording analysis in your preferred format.{' '}
          <span className="text-[var(--ink-3)]">
            Transcript exports use your edits wherever a line has been corrected.
          </span>
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {EXPORT_FORMATS.map((fmt) => (
          <ExportFormatCard
            key={fmt.id}
            recordingId={recordingId}
            format={fmt}
          />
        ))}
      </div>
    </section>
  );
}
