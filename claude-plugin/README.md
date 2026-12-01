# Spreix for Claude Code

Agents for the meetings Spreix Local records on your computer. Claude Code reads the transcript, the slides (text and
images) and your notes through Spreix Local's own connector, and produces documents, whiteboards, reports and
follow-ups. Agents check each other's work, and you make new ones by saying one line.

Claude Code runs on your laptop under your Claude plan. What it reads from a meeting goes to Anthropic, like anything
else you give Claude; the recordings and models of Spreix Local itself stay on your computer.

## Install

1. Spreix Local: open it, then Settings → AI apps → turn on **Let AI apps read your meetings** (and **Let AI apps make
   changes** if results should be written into meetings).
2. In Claude Code:

   ```
   /plugin marketplace add Shashank2577/Spreix-local
   /plugin install spreix@spreix
   /spreix:setup
   ```

## Use

| Say or type | What happens |
|---|---|
| `/spreix:meeting` | The newest meeting: analyst reads it, picks the playbook for its kind, specialists write, the fact-checker reviews, results are published and linked from the meeting |
| `/spreix:meeting standup "blockers board"` | A specific meeting and deliverable |
| `/spreix:agent-new score sales calls against MEDDIC and draft the CRM note` | A new agent, written to `~/.claude/agents/`, tried at once on a real meeting |
| `/spreix:ledger 14` | Who promised what in the last 14 days, and what is overdue |
| `/spreix:brief Northwind` | One page before your next meeting with them |

Playbooks ship for stand-ups, interviews, customer calls, design reviews, incident reviews, 1:1s, board meetings,
workshops and training. Your own house style goes in `~/Spreix/playbooks/<kind>.md` and wins over the built-in one.
Results are saved under `~/Spreix/outputs/`.
