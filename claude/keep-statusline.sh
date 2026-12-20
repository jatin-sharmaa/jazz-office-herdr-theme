#!/bin/bash
# Claude Code SessionStart hook: keeps the agent strip fed in every project,
# new worktrees included.
#
# The strip reads <herdr app home>/claude-status/<terminal>.json, which only
# ~/.claude/statusline.sh writes. A project that sets its own statusLine in
# its committed .claude/settings.json beats your user settings, so in that
# project the feed is never written and the strip stays empty (refresh can't
# help). A statusLine in the project's .claude/settings.local.json beats the
# project's, so this adds one there pointing back at ~/.claude/statusline.sh.
#
# It acts only when all of these hold, and otherwise changes nothing:
#   - your own statusLine (user settings) is ~/.claude/statusline.sh;
#   - the project's .claude/settings.json sets a different statusLine;
#   - the project's settings.local.json doesn't set one already;
#   - git ignores .claude/settings.local.json there, so it can't be committed.
# It never blocks the session: every failure exits 0 quietly.

MINE='~/.claude/statusline.sh'
OVERRIDE='{"type":"command","command":"~/.claude/statusline.sh","refreshInterval":15}'

command -v jq >/dev/null 2>&1 || exit 0

INPUT=$(cat)

# Only for people using this package's status line.
USER_SETTINGS="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/settings.json"
[ "$(jq -r '.statusLine.command // empty' "$USER_SETTINGS" 2>/dev/null)" = "$MINE" ] || exit 0

DIR="${CLAUDE_PROJECT_DIR:-$(printf '%s' "$INPUT" | jq -r '.cwd // empty' 2>/dev/null)}"
[ -n "$DIR" ] || exit 0

SHARED="$DIR/.claude/settings.json"
LOCAL="$DIR/.claude/settings.local.json"
[ -f "$SHARED" ] || exit 0

# Only when the project overrides the status line with something else.
CMD=$(jq -r '.statusLine.command // empty' "$SHARED" 2>/dev/null) || exit 0
[ -n "$CMD" ] && [ "$CMD" != "$MINE" ] || exit 0

# Leave an existing local choice alone.
if [ -f "$LOCAL" ] && [ "$(jq -r 'has("statusLine")' "$LOCAL" 2>/dev/null)" = "true" ]; then
    exit 0
fi

# Only write a file git will not pick up.
if git -C "$DIR" rev-parse --git-dir >/dev/null 2>&1 && \
   ! git -C "$DIR" check-ignore -q .claude/settings.local.json 2>/dev/null; then
    exit 0
fi

[ -f "$LOCAL" ] || printf '{}\n' > "$LOCAL" || exit 0
jq --argjson sl "$OVERRIDE" '.statusLine = $sl' "$LOCAL" > "$LOCAL.tmp" 2>/dev/null \
    && mv -f "$LOCAL.tmp" "$LOCAL" || rm -f "$LOCAL.tmp"
exit 0
