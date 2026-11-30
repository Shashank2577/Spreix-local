'use client';

import { OutputBlock } from './OutputBlock';
import type { OutputBlock as OutputBlockType } from './types';

interface OutputBlockListProps {
  blocks: OutputBlockType[];
}

function countActionItems(blocks: OutputBlockType[]): number {
  return blocks.filter((b) => b.type === 'action_items').length;
}

export function OutputBlockList({ blocks }: OutputBlockListProps) {
  const sectionCount = blocks.length;
  const actionItemCount = countActionItems(blocks);

  return (
    <div>
      {/* Section count summary */}
      <p className="mb-4 text-[13px] text-[var(--ink-3)]">
        <span className="font-medium text-[var(--ink-2)]">{sectionCount}</span>{' '}
        {sectionCount === 1 ? 'section' : 'sections'}
        {actionItemCount > 0 && (
          <>
            {' '}
            ·{' '}
            <span className="font-medium text-[var(--ink-2)]">
              {actionItemCount}
            </span>{' '}
            {actionItemCount === 1 ? 'action item' : 'action items'}
          </>
        )}
      </p>

      {/* Blocks */}
      <div className="flex flex-col gap-3">
        {blocks.map((block) => (
          <OutputBlock key={block.id} block={block} />
        ))}
      </div>
    </div>
  );
}
