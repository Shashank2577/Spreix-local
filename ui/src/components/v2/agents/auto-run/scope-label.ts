import type { AutoRunRule } from './types';

/** One line saying which meetings a rule covers, for the rules table. */
export function describeScope(scope: AutoRunRule['scope'], kind: AutoRunRule['kind'] = 'personal'): string {
  switch (scope.type) {
    case 'all':
      return kind === 'organization' ? 'Every meeting recorded in the organization' : 'Every meeting I record';
    case 'project':
      return scope.projectName ? `Meetings in project "${scope.projectName}"` : 'Meetings in a project that no longer exists';
    case 'series':
      return scope.seriesLabel ? `Every "${scope.seriesLabel}" in the series` : 'Every meeting in a recurring series';
    case 'keyword':
      return `Meetings with "${scope.keyword ?? ''}" in the title`;
    case 'ai_match':
      return `Meetings about "${scope.criteria ?? ''}"`;
    default:
      return 'Unknown scope';
  }
}

/** Why the rule needs attention before it can run, or null when it is healthy. */
export function ruleAttention(rule: Pick<AutoRunRule, 'pausedMessage' | 'missingConnection'>): string | null {
  if (rule.pausedMessage) return rule.pausedMessage;
  if (rule.missingConnection) {
    const app = rule.missingConnection === 'slack' ? 'Slack' : 'Notion';
    return `Connect ${app} in Settings before you approve this agent's drafts.`;
  }
  return null;
}
