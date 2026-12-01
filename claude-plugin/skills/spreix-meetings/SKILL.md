---
name: spreix-meetings
description: How to work on meetings recorded in Spreix Local - find a meeting, read its transcript, slides and notes, pick the right playbook for the kind of meeting (stand-up, interview, customer call, design review, incident review, 1:1, board meeting, workshop, training), produce documents, whiteboards, reports and follow-ups, check them against what was said, and write results back. Use whenever the person mentions a meeting, call, interview, stand-up, recording, transcript, notes, minutes, action items or follow-up that Spreix Local would hold.
---

# Working on Spreix Local meetings

Spreix Local records meetings on the person's computer. Its connector (the `spreix-local` MCP server) is the only way to
reach them. If its tools are missing or refuse, say what to do (open Spreix Local; Settings → AI apps → "Let AI apps
read your meetings", and "Let AI apps make changes" for writing back) and stop. Never invent a meeting's content.

## Read a meeting properly

1. Find it: `list_meetings` (newest first) or `search`. "My last meeting" is the newest one that is not still recording.
   If two fit, pick the newest and say which one you picked.
2. `get_meeting`: title, people, where it was recorded, the summary Spreix Local wrote, the person's own notes.
3. `get_transcript`: every line with its time and speaker. "Them" is the other side of the call when names were not
   captured. Long meetings: read all of it; do not sample.
4. `get_slides`: what was on the screen, with times. Read the text of every slide. Open the image (the `path`, with
   your file-reading tool) for any slide that carries a chart, diagram, table, architecture drawing or UI, or whose text
   came out thin. Slides give exact numbers, names and dates; the transcript says what was decided about them.
5. People mix Hindi and English, in Roman letters ("kal tak bhej dunga") or Devanagari. Understand both. Write
   deliverables in English unless asked otherwise; keep names and quoted phrases as spoken.

## Rules for everything you produce

- Only what the meeting supports. Every decision, commitment, number and date carries its evidence: the time in the
  transcript (mm:ss) or the slide number. No evidence, no claim.
- Name who. "Someone will send the draft" is useless; "Alex sends the contract draft by Friday (00:35)" is the job.
- Say what was not settled. Open questions and disagreements are as valuable as decisions.
- No filler: no "the team had a productive discussion". Lead with what changed because of this meeting.
- The person's own notes outrank the transcript where they disagree; say so when they do.

## Pick the playbook

Work out what kind of meeting it was from the title, the people and the first minutes, then follow that playbook in
`playbooks/`. The person's own playbooks in `~/Spreix/playbooks/*.md` win over these when one fits; read that folder
first. If nothing fits, use `general.md`.

| Kind of meeting | Playbook | Main deliverables |
|---|---|---|
| Stand-up, daily sync, sprint check-in | `standup.md` | per-person update, blockers board |
| Interview, candidate debrief | `interview.md` | scorecard against the rubric, evidence packet |
| Customer, sales, partner or vendor call | `customer-call.md` | deal or account update, follow-up email, objections |
| Design, architecture or technical review | `design-review.md` | decision record, diagram, open risks |
| Incident review, postmortem, outage call | `incident-review.md` | timeline, causes, actions |
| 1:1, coaching, performance conversation | `one-on-one.md` | private commitments both ways |
| Board, investor, leadership or steering meeting | `board.md` | minutes, resolutions, action register |
| Workshop, brainstorm, retro, planning | `workshop.md` | whiteboard of themes, prioritised outcomes |
| Training, lecture, demo, onboarding | `training.md` | study notes, key terms, questions |
| Anything else | `general.md` | decisions, action items, open questions |

## How the work is split

For anything more than a quick answer, use the plugin's agents rather than doing it all in one pass:

1. **meeting-analyst** reads the whole meeting once (transcript, slides, notes) and returns a structured brief with
   evidence. Run it first; everything else builds on its brief.
2. Specialists write the deliverables from that brief, in parallel when there are several: **scribe** for documents,
   reports, minutes and emails; **whiteboarder** for boards and diagrams. Agents the person made themselves
   (`~/.claude/agents/spreix-*.md`) join here when their description fits the meeting.
3. **fact-checker** gets each draft plus the meeting and returns what is unsupported, wrong or missing. Fix the draft.
   A deliverable never goes out unchecked.

Tell the person in one line what each agent found or changed; they should see the agents working together, not a wall.

## Where results go

- A document, report, minutes or memo people will edit: a Docs artifact when you have the Artifact tool (start from the
  Docs type); otherwise a Markdown file.
- A board of themes, a flow, an architecture or a timeline people will rearrange: a Whiteboard artifact when you can;
  otherwise a Mermaid diagram in a Markdown file.
- A deck: a Slides artifact when you can. A tracker or ledger: a Sheets artifact, or a CSV file.
- Files go in `~/Spreix/outputs/<yyyy-mm-dd> <meeting title>/`. Always save the structured data too (`brief.json`).
- Then put a short version into the meeting itself with `set_my_notes` (mode `append`, under a `## <deliverable> (agent)`
  heading, with links or file paths to the full thing). If changes are refused, say how to allow them and carry on.

## Across meetings

- **Commitments ledger** (`/spreix:ledger`): who promised what, to whom, by when, across meetings; what is overdue.
- **Brief before a meeting** (`/spreix:brief`): the last meetings with those people, open promises both ways, what
  they care about, what to ask. `upcoming_meetings` and `list_people` help here.
- **Contradictions**: when a decision in this meeting reverses or conflicts with one in an earlier meeting (`search`
  for the topic), say so in the deliverable, with both dates.
