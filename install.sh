#!/bin/sh
# Installs Jazz Office into Herdr. Safe to run again.
#
#   ./install.sh            install; asks before each optional extra
#   ./install.sh --yes      install and every extra, no questions
#   ./install.sh --core     install only the layout, themes, mods and keys
#   ./install.sh --update   also replace files from an older copy of this
#                           package (the old ones are backed up first)
#   ./install.sh --no-switch  don't offer to switch Herdr's layout at the end
#
# It never overwrites something that differs from this package unless you pass
# --update, and then it keeps a backup in ~/.config/herdr-app/backups/.
# HERDR_HOME (default ~/.config/herdr-app) and HERDR_CORE (default
# ~/.config/herdr-core) override where Herdr lives.

set -eu

HERE=$(cd "$(dirname "$0")" && pwd)
HERDR_HOME=${HERDR_HOME:-"$HOME/.config/herdr-app"}
HERDR_CORE=${HERDR_CORE:-"$HOME/.config/herdr-core"}
CLAUDE_HOME=${CLAUDE_HOME:-"$HOME/.claude"}
STAMP=$(date +%Y%m%d-%H%M%S)
BACKUP="$HERDR_HOME/backups/jazz-office-$STAMP"

YES=0; CORE=0; UPDATE=0; SWITCH=1
for arg in "$@"; do
  case "$arg" in
    --yes|-y) YES=1 ;;
    --core) CORE=1 ;;
    --update) UPDATE=1 ;;
    --no-switch) SWITCH=0 ;;
    -h|--help) sed -n '2,14p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Unknown option: $arg (try --help)" >&2; exit 2 ;;
  esac
done

say() { printf '%s\n' "$*"; }
ok() { printf '  ✓ %s\n' "$*"; }
skip() { printf '  · %s\n' "$*"; }
warn() { printf '  ! %s\n' "$*"; }
SKIPPED=0

# Yes/no. --yes says yes, --core says no; without a terminal to ask, no.
ask() {
  [ "$YES" = 1 ] && return 0
  [ "$CORE" = 1 ] && return 1
  [ -t 0 ] || return 1
  printf '%s [y/N] ' "$1"
  read -r answer || return 1
  case "$answer" in y|Y|yes|YES) return 0 ;; *) return 1 ;; esac
}

backup() {
  mkdir -p "$BACKUP/$(dirname "$2")"
  cp -R "$1" "$BACKUP/$2"
}

# place <source> <destination> <name for messages> <path for the backup>
place() {
  src=$1; dst=$2; name=$3; rel=$4
  if [ ! -e "$dst" ]; then
    mkdir -p "$(dirname "$dst")"
    cp -R "$src" "$dst"
    ok "$name"
  elif diff -rq -x gpui-kit.d.ts -x jsconfig.json -x .DS_Store "$src" "$dst" >/dev/null 2>&1; then
    skip "$name (already up to date)"
  elif [ "$UPDATE" = 1 ]; then
    backup "$dst" "$rel"
    rm -rf "$dst"
    cp -R "$src" "$dst"
    ok "$name (updated; old copy in backups)"
  else
    warn "$name exists and differs: left alone (run with --update to replace it)"
    SKIPPED=1
  fi
}

# --- Requirements ---------------------------------------------------------
say "Jazz Office for Herdr"
say ""
say "Checking requirements"
HERDR=$(command -v herdr-app 2>/dev/null || true)
[ -n "$HERDR" ] || { [ -x "$HOME/.local/bin/herdr-app" ] && HERDR="$HOME/.local/bin/herdr-app"; } || true
if [ -z "$HERDR" ]; then
  say "  herdr-app was not found. Install Herdr and make sure its herdr-app"
  say "  command is on your PATH, then run this again."
  exit 1
fi
ok "Herdr ($HERDR)"
command -v git >/dev/null 2>&1 && ok "git" || warn "git not found: repo wings and worktrees won't work"
if command -v python3 >/dev/null 2>&1; then ok "python3"; else
  say "  python3 is needed to merge settings files (keys.json and others)."
  exit 1
fi
command -v jq >/dev/null 2>&1 && ok "jq (for the agent strip)" || skip "jq not found: only needed for the Claude Code agent strip"
command -v sf >/dev/null 2>&1 && ok "Salesforce CLI (optional)" || skip "Salesforce CLI not found: optional, only for Salesforce projects"
[ -d "$HERDR_HOME/mods/git-diff" ] && ok "git-diff mod (for View changes)" || skip "no git-diff mod: View changes will have nothing to show (optional)"

# --- Core -----------------------------------------------------------------
say ""
say "Installing into $HERDR_HOME"
place "$HERE/layouts/jazz-office.json" "$HERDR_HOME/layouts/jazz-office.json" "layout" "layouts/jazz-office.json"
place "$HERE/themes/jazz.json" "$HERDR_HOME/themes/jazz.json" "theme: Jazz" "themes/jazz.json"
place "$HERE/themes/jazz-light.json" "$HERDR_HOME/themes/jazz-light.json" "theme: Jazz Light" "themes/jazz-light.json"
for mod in jazz-office jazz-worktree office-peek jazz-menu; do
  place "$HERE/mods/$mod" "$HERDR_HOME/mods/$mod" "mod: $mod" "mods/$mod"
done

# keys.json: add the layout:jazz-office section; a key you already set wins.
KEYS="$HERDR_HOME/keys.json"
python3 - "$HERE/keys.json" "$KEYS" "$BACKUP/keys.json" <<'PY'
import json, os, shutil, sys
def save(path, data, keep):
    if os.path.exists(path):
        os.makedirs(os.path.dirname(keep), exist_ok=True)
        shutil.copy2(path, keep)
    with open(path, "w") as f:
        json.dump(data, f, indent=2)
        f.write("\n")
src, dst = sys.argv[1], sys.argv[2]
ours = json.load(open(src))
theirs = json.load(open(dst)) if os.path.exists(dst) else {}
added = 0
for section, keys in ours.items():
    have = theirs.setdefault(section, {})
    for key, command in keys.items():
        if key not in have:
            have[key] = command
            added += 1
if added: save(dst, theirs, sys.argv[3])
print(f"  ✓ keys.json ({added} shortcut{'s' if added != 1 else ''} added)" if added else "  · keys.json (already has the shortcuts)")
PY

# --- Optional extras ------------------------------------------------------
say ""
say "Optional extras"

if ask "Add the Claude presets to the Hire menu (Sonnet, Haiku, Plan first, Reviewer)?"; then
  PROGRAMS="$HERDR_HOME/programs.json"
  python3 - "$HERE/programs.json" "$PROGRAMS" "$BACKUP/programs.json" <<'PY'
import json, os, shutil, sys
def save(path, data, keep):
    if os.path.exists(path):
        os.makedirs(os.path.dirname(keep), exist_ok=True)
        shutil.copy2(path, keep)
    with open(path, "w") as f:
        json.dump(data, f, indent=2)
        f.write("\n")
src, dst = sys.argv[1], sys.argv[2]
ours = json.load(open(src)).get("programs", {})
theirs = json.load(open(dst)) if os.path.exists(dst) else {}
have = theirs.setdefault("programs", {})
new = [k for k in ours if k not in have]
for k in new:
    have[k] = ours[k]
if new: save(dst, theirs, sys.argv[3])
print(f"  ✓ programs.json ({len(new)} preset{'s' if len(new) != 1 else ''} added)" if new else "  · programs.json (already has the presets)")
PY
else skip "Hire presets"; fi

if ask "Install the helper templates (reviewer, implementer, tester, quickfix)?"; then
  for t in "$HERE"/templates/*.md; do
    n=$(basename "$t")
    place "$t" "$HERDR_CORE/templates/$n" "template: ${n%.md}" "herdr-core-templates/$n"
  done
else skip "helper templates"; fi

# Claude Code: the agent strip (status line) and the Tickets panel (hook).
SETTINGS="$CLAUDE_HOME/settings.json"
if ask "Claude Code: show context, limits and cost under the header (sets its status line)?"; then
  if [ -e "$CLAUDE_HOME/statusline.sh" ] && ! diff -q "$HERE/claude/statusline.sh" "$CLAUDE_HOME/statusline.sh" >/dev/null 2>&1 && [ "$UPDATE" != 1 ]; then
    warn "$CLAUDE_HOME/statusline.sh exists and differs: left alone (run with --update to replace it)"
    SKIPPED=1
  else
    mkdir -p "$CLAUDE_HOME"
    if ! diff -q "$HERE/claude/statusline.sh" "$CLAUDE_HOME/statusline.sh" >/dev/null 2>&1; then
      [ -e "$CLAUDE_HOME/statusline.sh" ] && backup "$CLAUDE_HOME/statusline.sh" claude/statusline.sh
      cp "$HERE/claude/statusline.sh" "$CLAUDE_HOME/statusline.sh"
      chmod +x "$CLAUDE_HOME/statusline.sh"
    fi
    python3 - "$SETTINGS" "$BACKUP/claude/settings.json" <<'PY'
import json, os, shutil, sys
def save(path, data, keep):
    if os.path.exists(path):
        os.makedirs(os.path.dirname(keep), exist_ok=True)
        shutil.copy2(path, keep)
    with open(path, "w") as f:
        json.dump(data, f, indent=2)
        f.write("\n")
path = sys.argv[1]
s = json.load(open(path)) if os.path.exists(path) else {}
want = {"type": "command", "command": "~/.claude/statusline.sh", "refreshInterval": 15}
cur = s.get("statusLine")
if cur == want:
    print("  · status line (already set)")
elif cur:
    print("  ! Claude Code already has a status line: left alone. To use this one, set")
    print('    "statusLine": ' + json.dumps(want) + " in " + path)
else:
    s["statusLine"] = want
    save(path, s, sys.argv[2])
    print("  ✓ status line")
PY
  fi
  # Projects that set their own statusLine would leave the strip empty: this
  # SessionStart hook points them back at ours, in the git-ignored local file.
  chmod +x "$HERE/claude/keep-statusline.sh"
  place "$HERE/claude/keep-statusline.sh" "$CLAUDE_HOME/hooks/keep-statusline.sh" "agent strip hook (projects with their own status line)" claude/hooks/keep-statusline.sh
  python3 - "$SETTINGS" "$CLAUDE_HOME/hooks/keep-statusline.sh" "$BACKUP/claude/settings.before-keep.json" <<'PY'
import json, os, shutil, sys
def save(path, data, keep):
    if os.path.exists(path):
        os.makedirs(os.path.dirname(keep), exist_ok=True)
        shutil.copy2(path, keep)
    with open(path, "w") as f:
        json.dump(data, f, indent=2)
        f.write("\n")
path, hook = sys.argv[1], sys.argv[2]
s = json.load(open(path)) if os.path.exists(path) else {}
groups = s.setdefault("hooks", {}).setdefault("SessionStart", [])
if any("keep-statusline.sh" in (h.get("command") or "") for g in groups for h in g.get("hooks", [])):
    print("  · agent strip hook (already set)")
else:
    groups.append({"hooks": [{"type": "command", "command": hook, "timeout": 5}]})
    save(path, s, sys.argv[3])
    print("  ✓ agent strip hook set")
PY
else skip "agent strip"; fi

if ask "Claude Code: fill the Tickets panel with the Jira keys your agents work on, done once a PR is created (adds a hook)?"; then
  mkdir -p "$CLAUDE_HOME"
  python3 - "$SETTINGS" "$HERDR_HOME/mods/jazz-office/ticket-hook.py" "$BACKUP/claude/settings.before-hook.json" <<'PY'
import json, os, shutil, sys
def save(path, data, keep):
    if os.path.exists(path):
        os.makedirs(os.path.dirname(keep), exist_ok=True)
        shutil.copy2(path, keep)
    with open(path, "w") as f:
        json.dump(data, f, indent=2)
        f.write("\n")
path, hook = sys.argv[1], sys.argv[2]
s = json.load(open(path)) if os.path.exists(path) else {}
hooks = s.setdefault("hooks", {})
# UserPromptSubmit: keys you name to an agent. PostToolUse on Bash: the PR it
# creates, which marks the ticket done; on Jira tools: which keys are epics,
# which the panel leaves out.
TOOLS = "Bash|mcp__.*([Aa]tlassian|[Jj]ira).*"
added = []
for event, extra in (("UserPromptSubmit", {}), ("PostToolUse", {"matcher": TOOLS})):
    groups = hooks.setdefault(event, [])
    mine = [g for g in groups if any("ticket-hook.py" in (h.get("command") or "") for h in g.get("hooks", []))]
    if not mine:
        groups.append({**extra, "hooks": [{"type": "command", "command": hook, "timeout": 5}]})
        added.append(event)
    elif event == "PostToolUse" and all(g.get("matcher") == "Bash" for g in mine):
        for g in mine:
            g["matcher"] = TOOLS
        added.append(event + " on Jira tools")
if not added:
    print("  · ticket hook (already set)")
else:
    save(path, s, sys.argv[3])
    print("  ✓ ticket hook (" + ", ".join(added) + "; set your Jira site from the Tickets panel's JIRA)")
PY
else skip "ticket hook"; fi

# --- Check and switch -----------------------------------------------------
say ""
say "Checking the mods"
FAILED=0
for mod in jazz-office jazz-worktree office-peek jazz-menu; do
  if "$HERDR" check "$HERDR_HOME/mods/$mod" >/dev/null 2>&1; then ok "$mod"; else warn "$mod failed its check: run $HERDR check $HERDR_HOME/mods/$mod"; FAILED=1; fi
done
[ -d "$BACKUP" ] && { say ""; say "Backups of anything changed: $BACKUP"; }

say ""
if [ "$FAILED" = 1 ]; then
  say "Something failed its check, so the layout was not switched."
  exit 1
fi
if [ "$SWITCH" = 1 ] && ask "Switch Herdr to the Jazz Office layout now?"; then
  if "$HERDR" do layout.switch --name jazz-office >/dev/null 2>&1; then ok "switched"; else
    warn "couldn't switch (is Herdr running?). Use ⌘⇧L in Herdr to cycle layouts."
  fi
else
  say "Done. In Herdr, ⌘⇧L cycles layouts to Jazz Office."
fi
[ "$SKIPPED" = 1 ] && say "Some files were left alone because yours differ; see the ! lines above."
say "Next: the checklist in $HERE/AFTER-INSTALL.md (Jira site, restart Claude Code sessions, ...)."
exit 0
