/**
 * TypeScript interfaces for the v2 Agents feature.
 *
 * AgentRun and AgentTemplate are not yet backed by a real API — they are
 * mocked in mock-data.ts and marked with // MOCK.
 */

// ── Agent ─────────────────────────────────────────────────────────────────────

/** Status of the most-recent run of an agent. */
export type AgentRunStatus = 'success' | 'failed' | 'running' | 'idle';

/** Category labels sourced from the mockup catalogue. */
export type AgentCategory =
  | 'analysis'
  | 'extraction'
  | 'drafting'
  | 'coaching'
  | 'custom';

/**
 * Agent entity — matches the fields returned by GET /api/agents/[id] plus
 * the denormalised last-run fields that the v2 card needs.
 */
export interface Agent {
  id: string;
  name: string;
  description: string;
  /** icon is an emoji string (e.g. "✓") or icon slug used in the mockup */
  icon: string;
  /** Human-readable category label */
  category: AgentCategory;
  /** Whether the agent is currently enabled (toggle state) */
  enabled: boolean;
  /** Whether this is a built-in system agent that cannot be deleted */
  isSystem: boolean;
  /** ISO timestamp of the last run, or null if never run */
  lastRunAt: string | null;
  /** Status of the last run */
  lastRunStatus: AgentRunStatus;
  /** How many times this agent has been run */
  runCount: number;
  /** Output template types this agent applies to */
  tags: string[];
}

// ── AgentRun ──────────────────────────────────────────────────────────────────

/**
 * A single execution of an agent against a recording.
 * No backend endpoint yet — mocked.
 */
export interface AgentRun {
  id: string;
  agentId: string;
  agentName: string;
  recordingId: string;
  recordingTitle: string;
  status: AgentRunStatus;
  startedAt: string;
  completedAt: string | null;
  /** Processing duration in seconds */
  durationSeconds: number | null;
  /** Output destinations used */
  destinations: OutputDestination[];
}

// ── AgentTemplate ─────────────────────────────────────────────────────────────

/**
 * A preset collection of agents + output destinations.
 * No backend endpoint yet — mocked.
 */
export interface AgentTemplate {
  id: string;
  name: string;
  description: string;
  /** IDs of agents included in this template */
  agentIds: string[];
  /** Destinations pre-selected in this template */
  destinations: OutputDestination[];
}

// ── RunStep ───────────────────────────────────────────────────────────────────

/**
 * The 3-step RunAgentModal wizard.
 * step 1 = select agent, step 2 = select recording, step 3 = select destinations
 */
export type RunStep = 1 | 2 | 3;

// ── Output destination ────────────────────────────────────────────────────────

export type OutputDestination = 'slack' | 'linear' | 'notion' | 'email';
