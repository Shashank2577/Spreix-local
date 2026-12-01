# Agents for your meetings, run by Claude Code

Spreix Local has a connector (an MCP server) that lets Claude Code, the Claude desktop app, or any other MCP client
read your meetings on this computer and, if you allow it, write back to them. This folder is a starter kit: agents you
can run from Claude Code against your recordings, each with its own instructions and output schema. Copy one and edit
it to make your own.

Nothing here calls an API of ours. Claude Code runs on your laptop under your own Claude plan, and reads meetings
through the connector. What Claude reads does leave the computer, to Anthropic, as with anything else you give Claude.

## Set up (once)

1. In Spreix Local: **Settings → AI apps → turn on "Let AI apps read your meetings"**. To let agents write their results into a
   meeting's notes, also turn on **"Let AI apps make changes"**.
2. Copy the command shown there (Settings → AI apps → Copy), and add it to Claude Code:

   ```sh
   claude mcp add spreix-local -- "<the command you copied>"
   ```

   Then delete `.mcp.json` in this folder, or put the same command in it. It ships with the usual Mac path as a guess.

3. Open Claude Code in this folder (`cd agents && claude`). `/agents` lists the ones below.

## The agents

| Agent | What it does | Output |
|---|---|---|
| `action-items` | Every commitment in a meeting: owner, task, due date, the line that says it | `schemas/action-items.schema.json` |
| `follow-up-email` | A follow-up email to the other side, from what was agreed | Markdown |
| `deal-update` | A CRM-style update: stage, amount, blockers, next step, stakeholders | `schemas/deal-update.schema.json` |
| `weekly-digest` | Across the last 7 days of meetings: decisions, open items by person, risks | Markdown |

Run one in plain words, or with the command:

```
> Use the action-items agent on my last meeting
> /meeting-agent deal-update "Northwind"
```

Each agent finds the meeting (`list_meetings`, `search`), reads it (`get_meeting`, `get_transcript`), writes its
result to `out/<meeting-id>/<agent>.json` or `.md`, and, when changes are allowed, appends a short version to the
meeting's **My notes** (`set_my_notes`, mode `append`) so it shows in Spreix Local.

## Make your own

Copy `.claude/agents/action-items.md`, change the name, the instructions and the schema it points at. A schema is a
plain JSON Schema file in `schemas/`; the agent is told to answer with JSON that validates against it. The connector's
tools: `list_meetings`, `get_meeting`, `get_transcript` (lines with times and speakers), `search`, `ask`,
`list_people`, `list_folders`, `export_meeting`, `upcoming_meetings`, and with changes on `set_my_notes`,
`rewrite_summary`, `start_recording` and more.

The same connector works in the Claude desktop app (Settings → Connectors → add a local MCP server with the same
command), where you can ask for an artifact, for example a dashboard of this week's action items.
