---
name: spreix-agent-builder
description: Creates or changes a custom agent for Spreix Local meetings from a one-line description ("make an agent that scores interviews against our rubric", "change the standup agent to also list PR numbers"). Use when the person asks to make, add, change, tune or remove a meeting agent or playbook.
---

# Making a meeting agent from one line

The person says what they want in a sentence. You turn it into a working agent file, try it on a real meeting, and
show the result. Do not interview them first: make sensible choices, state them, and let them correct you.

1. **Understand the line.** Which meetings is it for (kind, people, title words)? What does it produce (document,
   board, table, email, data)? For whom? If it names a framework (MEDDIC, STAR, RACI, ADR, 5 Whys), use that
   framework's real fields.
2. **Write the agent** to `~/.claude/agents/spreix-<short-name>.md` (create the folder if needed):
   - frontmatter: `name: spreix-<short-name>`; `description:` what it does and when to use it, written so the
     `/spreix:meeting` command can tell from a meeting's kind whether it applies.
   - body: what it is given (the meeting-analyst's brief, the meeting id), what to read again (transcript, slides and
     their images) when the brief is not enough, the exact structure of its output, the rules (evidence for every
     claim as mm:ss or slide number; nothing invented; due dates only when said), and what it must never do.
   - When the output is data, write a JSON Schema next to it at `~/Spreix/schemas/<short-name>.schema.json` and tell
     the agent to return JSON that validates against it.
3. **If it is really a house style for a kind of meeting** (how this company runs stand-ups or interviews), write a
   playbook instead to `~/Spreix/playbooks/<kind>.md`; it then overrides the built-in one for everyone's runs here.
4. **Try it now** on the newest meeting it fits: run meeting-analyst, then the new agent, then fact-checker. Show the
   result and what the fact-checker caught.
5. **Tell the person** in three lines: what the agent does, where its file is, and how to change it ("say: change the
   <name> agent to …"). To change an agent later, edit that file and try it again the same way. To remove one, delete
   the file (ask first).

New agents work from the next message on; no restart is needed for `/spreix:meeting` to consider them, since it reads
the folder each time.
