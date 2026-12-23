#!/bin/sh
# Check the mods before committing: the tests pass, Herdr loads each mod, and no colour is
# written into jazz-office's draw/ files (they go in core/theme.js: a C key
# in JAZZ and the derived branch, or ART for paint that never changes).
# Run from anywhere: scripts/check.sh
set -u
ROOT=$(cd "$(dirname "$0")/.." && pwd)
FAIL=0

HEX=$(grep -nE '#[0-9a-fA-F]{3,8}\b' "$ROOT"/mods/jazz-office/draw/*.js)
if [ -n "$HEX" ]; then
  echo "! colours written into draw/ (move them to core/theme.js):"
  echo "$HEX" | sed "s|$ROOT/||"
  FAIL=1
fi

# The chat's reading of Claude Code's screens and transcripts (tests/).
if command -v node >/dev/null 2>&1; then
  out=$(cd "$ROOT" && node --test tests/ 2>&1)
  if [ $? -eq 0 ]; then
    echo "ok tests ($(echo "$out" | sed -n 's/^# pass //p') passed)"
  else
    echo "! tests failed:"
    echo "$out" | grep -E '^not ok|^ +(expected|actual|message):' | head -20
    FAIL=1
  fi
else
  echo "· node not found: skipped the tests"
fi

# Users are told about a new version (mods/jazz-office/version.js) once it
# reaches main: changes to what install.sh copies need a higher VERSION.
# A reminder, not a failure: a fix to the docs needs none.
BASE=$(cd "$ROOT" && { git merge-base HEAD origin/main 2>/dev/null || git merge-base HEAD main 2>/dev/null; })
if [ -n "$BASE" ]; then
  changed=$(cd "$ROOT" && git diff --name-only "$BASE" -- mods layouts themes keys.json programs.json templates claude ':!mods/jazz-office/version.js' | head -1)
  bumped=$(cd "$ROOT" && git diff --name-only "$BASE" -- mods/jazz-office/version.js)
  if [ -n "$changed" ] && [ -z "$bumped" ]; then
    echo "! installed files changed since main but VERSION in mods/jazz-office/version.js didn't: raise it so people are told"
  fi
fi

if command -v herdr-app >/dev/null 2>&1; then
  for mod in "$ROOT"/mods/*/; do
    out=$(cd "$mod" && herdr-app check . 2>&1) || { echo "! $(basename "$mod"):"; echo "$out" | tail -5; FAIL=1; continue; }
    echo "ok $(basename "$mod")"
  done
else
  echo "· herdr-app not found: skipped loading the mods"
fi

[ "$FAIL" -eq 0 ] && echo "all checks passed"
exit "$FAIL"
