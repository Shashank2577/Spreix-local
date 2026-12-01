---
description: Check that Claude can reach Spreix Local on this computer
---
Check the connection to Spreix Local and report plainly:
1. Call `get_settings` and `list_meetings` (limit 3) from the `spreix-local` connector.
2. If the tools are missing or the connector did not start: tell the person to open Spreix Local, turn on Settings → AI apps → "Let AI apps read your meetings", copy the command shown there, and set it as `SPREIX_MCP` if the app is installed somewhere unusual.
3. If reading works, say how many meetings are visible and name the newest. Then check whether changes are allowed by reading the refusal of a harmless write only if the person asks; otherwise just say that "Let AI apps make changes" is needed for results to be written into meetings.
4. Make sure `~/Spreix/playbooks/` and `~/Spreix/outputs/` exist (create them), and say what they are for.
