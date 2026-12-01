---
description: Who promised what across recent meetings, and what is overdue - /spreix:ledger [days or person]
argument-hint: [number of days, default 14] [person or company]
---
Build the commitments ledger from Spreix Local, following the `spreix-meetings` skill. Scope: $ARGUMENTS (default: the last 14 days, everyone).

1. `list_meetings` for the period. Run **meeting-analyst** on each (in parallel, a few at a time); reuse `brief.json` in `~/Spreix/outputs/` where one exists for that meeting.
2. Merge the commitments: same owner and task across meetings is one row; note each time it was restated or moved.
3. Mark each: open, done (someone said it was done, with evidence), overdue (its date has passed and nobody said done), or dropped.
4. Add decisions that a later meeting reversed or contradicted, with both dates.
5. Publish as a tracker (a Sheets artifact when you can, else `~/Spreix/outputs/ledger-<date>.csv` and a Markdown summary), ordered: overdue, due this week, the rest; grouped by owner.
6. Finish with the three things most worth chasing, and who to chase.
