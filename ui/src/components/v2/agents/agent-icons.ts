/**
 * Maps the lucide icon slug stored on Agent.icon (see AGENT_TEMPLATES in
 * data/agent-templates.json, and the `icon` field accepted by POST
 * /api/agents) to its lucide-react component.
 *
 * The v2 agents grid used to render `agent.icon` as raw text — every card
 * showed the literal slug ("users", "file-text", …) next to the title
 * instead of an icon. Route every render through this map instead.
 */
import {
  Bot,
  CheckSquare,
  Code,
  DollarSign,
  FileText,
  ListChecks,
  Mail,
  Settings,
  Users,
  type LucideIcon,
} from 'lucide-react';

const AGENT_ICON_MAP: Record<string, LucideIcon> = {
  bot: Bot,
  'check-square': CheckSquare,
  code: Code,
  'dollar-sign': DollarSign,
  'file-text': FileText,
  'list-checks': ListChecks,
  mail: Mail,
  settings: Settings,
  users: Users,
};

/** Unknown or missing slugs (including legacy emoji icons) fall back to Bot. */
export function getAgentIcon(iconName: string | null | undefined): LucideIcon {
  if (!iconName) return Bot;
  return AGENT_ICON_MAP[iconName] ?? Bot;
}
