---
description: A brief before a meeting - /spreix:brief <person, company or meeting title>
argument-hint: <who or which upcoming meeting>
---
Prepare the person for a meeting, following the `spreix-meetings` skill. With: $ARGUMENTS (nothing given: the next event from `upcoming_meetings`).

1. Find past meetings with these people or this company (`list_people`, `search`, `list_meetings`). Recordings with the same title or opening lines are one meeting recorded again: count them once. Run **meeting-analyst** on the most recent three distinct ones, reusing saved briefs (`brief.json` in `~/Spreix/outputs/`), and save a `brief.json` for each one read.
2. Write one page: who they are and their stance; where things stood at the end of the last meeting; promises we made and whether they are done; promises they made; their stated concerns in their words; decisions still open; three questions worth asking; one thing not to repeat.
3. Run **fact-checker** on it against the most recent meeting. Publish as a document, and say where it is.
