---
description: Run the agents on a meeting - /spreix:meeting [which meeting] [what you want]
argument-hint: [last | title words | id] [what you want, e.g. "interview report", "whiteboard of blockers"]
---
Work on a meeting from Spreix Local, following the `spreix-meetings` skill. The request: $ARGUMENTS

1. Find the meeting (no argument, or "last": the newest finished one). Say which you picked in one line.
2. Run **meeting-analyst** on it. Show its `kind`, `what_changed` and counts (decisions, commitments, open questions, slides) in a few lines.
3. Read the playbook for that kind (the person's own in `~/Spreix/playbooks/` first). Choose the deliverables: what the person asked for, else the playbook's main ones. Include any agent of the person's own (`~/.claude/agents/spreix-*.md`) whose description fits this meeting.
4. Run the specialists in parallel, one per deliverable (**scribe**, **whiteboarder**, the person's own agents), each with the brief and the playbook.
5. Run **fact-checker** on each draft. Fix what it found; say in one line per deliverable what it caught.
6. Publish as the skill says (artifacts when you can, else files in `~/Spreix/outputs/`), save `brief.json`, and append a short version with links to the meeting's notes.
7. End with: what was produced and where, what the fact-checker corrected, and one suggested next step.
