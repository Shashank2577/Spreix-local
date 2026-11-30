'use client';

import { type ReactNode } from 'react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/v2/tabs';

// ── types ────────────────────────────────────────────────────────────────────

export type RecordingTab = 'transcript' | 'actions' | 'threads';

/**
 * There is no Recap tab: the recap (summary, decisions, risks, questions) is
 * rendered in the main column at every width, so a Recap tab here only repeated it.
 *
 * The visible tab labels, in order. The landing page's hero mock-up is checked
 * against this list (landing-source-quote-claims.test.ts), so a tab cannot be
 * advertised that the product does not have, or the reverse.
 */
export const RECORDING_TAB_LABELS = ['Actions', 'Transcript', 'Threads'] as const;

interface TabDef {
  id: RecordingTab;
  label: string;
  badge?: number | null;
}

interface RecordingTabsProps {
  activeTab: RecordingTab;
  onTabChange: (tab: RecordingTab) => void;
  decisionCount?: number;
  actionCount?: number;
  riskCount?: number;
  children: {
      transcript: ReactNode;
    actions: ReactNode;
    threads: ReactNode;
  };
}

// ── component ────────────────────────────────────────────────────────────────

/**
 * RecordingTabs — tab switcher for Actions / Transcript / Threads.
 *
 * On mobile this renders as a horizontally scrollable tab bar that sticks
 * below the media player. On desktop it lives in the right column.
 *
 * The Threads tab lists this meeting's threads (RecordingThreadsPanel).
 */
export function RecordingTabs({
  activeTab,
  onTabChange,
  decisionCount,
  actionCount,
  riskCount,
  children,
}: RecordingTabsProps) {
  const tabs: TabDef[] = [
    { id: 'actions', label: RECORDING_TAB_LABELS[0], badge: actionCount },
    { id: 'transcript', label: RECORDING_TAB_LABELS[1] },
    { id: 'threads', label: RECORDING_TAB_LABELS[2] },
  ];

  return (
    <Tabs
      value={activeTab}
      onValueChange={(v) => onTabChange(v as RecordingTab)}
      className="flex flex-col h-full"
    >
      {/* Tab bar */}
      <TabsList
        className="flex overflow-x-auto gap-0 border-b shrink-0 w-full justify-start rounded-none bg-transparent h-auto px-0 pb-0"
        style={{ borderColor: 'var(--line)' }}
      >
        {tabs.map((tab) => (
          <TabsTrigger
            key={tab.id}
            value={tab.id}
            className="relative flex items-center gap-1.5 rounded-none border-b-2 border-transparent px-3 pb-2.5 pt-2 text-[13px] font-medium transition-colors data-[state=active]:border-[var(--accent)] data-[state=active]:text-[var(--accent)] data-[state=inactive]:text-[var(--ink-3)] hover:text-[var(--ink-2)] bg-transparent shrink-0"
            style={{ fontFamily: 'var(--font-v2-sans)' }}
          >
            {tab.label}
            {tab.badge != null && tab.badge > 0 && (
              <span
                className="inline-flex items-center justify-center rounded-[var(--r-pill)] min-w-[18px] px-1.5 text-[11px] font-semibold"
                style={{
                  background: activeTab === tab.id ? 'var(--accent-soft)' : 'var(--surface-2)',
                  color: activeTab === tab.id ? 'var(--accent)' : 'var(--ink-2)',
                }}
              >
                {tab.badge}
              </span>
            )}
          </TabsTrigger>
        ))}
      </TabsList>

      {/* Panels — min-h-0 lets this flex child shrink to the tab bar's
          leftover space instead of growing to fit its tallest content, which
          is what lets the transcript tab below fill down to the rail's
          bottom edge with its own internal scroll (roadmap · transcript
          expand fix). */}
      <div className="flex-1 min-h-0 overflow-y-auto pt-4">
        <TabsContent value="actions" className="m-0 outline-none">
          {children.actions}
        </TabsContent>
        <TabsContent value="transcript" className="m-0 outline-none h-full">
          {children.transcript}
        </TabsContent>
        <TabsContent value="threads" className="m-0 outline-none">
          {children.threads}
        </TabsContent>
      </div>
    </Tabs>
  );
}
