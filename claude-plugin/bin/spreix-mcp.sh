#!/usr/bin/env bash
# Starts Spreix Local's own connector (spreix-mcp), wherever this computer keeps it. Spreix Local must be open, with
# Settings → AI apps → "Let AI apps read your meetings" on. SPREIX_MCP=/path/to/spreix-mcp overrides the search.
for p in "$SPREIX_MCP" \
  "$HOME/Library/Application Support/Spreix Local/bin/spreix-mcp" \
  "/Applications/Spreix Local.app/Contents/Resources/bin/spreix-mcp" \
  "$HOME/.config/Spreix Local/bin/spreix-mcp" \
  "$APPDATA/Spreix Local/bin/spreix-mcp.exe" \
  "$LOCALAPPDATA/Programs/Spreix Local/resources/bin/spreix-mcp.exe"; do
  [ -n "$p" ] && [ -x "$p" ] && exec "$p"
done
echo "Spreix Local's connector was not found. Install and open Spreix Local, turn on Settings → AI apps, or set SPREIX_MCP to the command shown there." >&2
exit 1
