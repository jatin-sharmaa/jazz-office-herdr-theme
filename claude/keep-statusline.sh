#!/bin/bash
# Claude Code SessionStart hook: a project's own status line always wins.
#
# Earlier versions of this hook did the opposite: in a project whose
# committed .claude/settings.json sets its own statusLine, they wrote ours
# into the project's git-ignored .claude/settings.local.json, which beats it.
# This version only takes that override back out, so the project's status
# line shows again. (In such a project Claude Code runs the project's script,
# not ours, so the office's agent strip and TODAY figure have no feed there.)
#
# It removes the statusLine from settings.local.json only when it is exactly
# the one earlier versions wrote; a status line you set yourself is left
# alone. Without a project status line, your user settings' one (ours) applies.
# It never blocks the session: every failure exits 0 quietly.

OVERRIDE='{"type":"command","command":"~/.claude/statusline.sh","refreshInterval":15}'

command -v jq >/dev/null 2>&1 || exit 0

INPUT=$(cat)

DIR="${CLAUDE_PROJECT_DIR:-$(printf '%s' "$INPUT" | jq -r '.cwd // empty' 2>/dev/null)}"
[ -n "$DIR" ] || exit 0

LOCAL="$DIR/.claude/settings.local.json"
[ -f "$LOCAL" ] || exit 0

[ "$(jq --argjson sl "$OVERRIDE" '.statusLine == $sl' "$LOCAL" 2>/dev/null)" = "true" ] || exit 0

jq 'del(.statusLine)' "$LOCAL" > "$LOCAL.tmp" 2>/dev/null \
    && mv -f "$LOCAL.tmp" "$LOCAL" || rm -f "$LOCAL.tmp"
exit 0
