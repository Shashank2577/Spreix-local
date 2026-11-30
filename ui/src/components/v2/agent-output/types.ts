export interface AgentRun {
  id: string
  agentId: string
  agentName: string
  recordingId: string
  recordingTitle: string
  status: 'success' | 'failed' | 'running'
  startedAt: string
  duration: number // seconds
  outputBlocks: OutputBlock[]
}

export interface OutputBlock {
  id: string
  type: 'summary' | 'action_items' | 'decisions' | 'risks' | 'followups' | 'questions'
  title: string
  content: string // markdown
  destinations: string[] // 'slack' | 'linear' | 'notion' | 'email'
}

export interface AgentRunListItem {
  id: string
  recordingTitle: string
  startedAt: string
  status: AgentRun['status']
  duration: number
  outputPreview: string
}
