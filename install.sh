#!/bin/sh
# Installs Jazz Office into Herdr. Safe to run again.
#
#   ./install.sh            install; asks before each optional extra
#   ./install.sh --yes      install and every extra, no questions
#   ./install.sh --core     install only the layout, themes, mods and keys
#   ./install.sh --update   also replace files from an older copy of this
#                           package (the old ones are backed up first)
#   ./install.sh --no-switch  don't offer to switch Herdr's layout at the end
#   ./install.sh --uninstall  remove Jazz Office (everything backed up first)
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

YES=0; CORE=0; UPDATE=0; SWITCH=1; UNINSTALL=0
for arg in "$@"; do
  case "$arg" in
    --yes|-y) YES=1 ;;
    --core) CORE=1 ;;
    --update) UPDATE=1 ;;
    --no-switch) SWITCH=0 ;;
    --uninstall) UNINSTALL=1 ;;
    -h|--help) sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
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

# Shared by every settings merge below. load() reads JSON, or says the file
# isn't plain JSON (comments, trailing commas) and leaves it alone; save()
# backs the file up, then writes through a temp file so it is never half written.
JO_PY='
import json, os, re, shlex, shutil, sys, tempfile
def load(path):
    if not os.path.exists(path):
        return {}
    try:
        with open(path) as f:
            data = json.load(f)
    except (ValueError, OSError) as e:
        print(f"  ! {path} could not be read as JSON ({e}): left alone, change it by hand")
        sys.exit(0)
    if not isinstance(data, dict) or not isinstance(data.get("hooks", {}), dict):
        print(f"  ! {path} is not the JSON object expected: left alone, change it by hand")
        sys.exit(0)
    return data
def save(path, data, keep):
    # Through a symlink to the real file (a dotfiles repo keeps its link), and
    # with the file'"'"'s own permissions.
    path = os.path.realpath(path)
    if os.path.exists(path):
        os.makedirs(os.path.dirname(keep), exist_ok=True)
        shutil.copy2(path, keep)
    folder = os.path.dirname(path) or "."
    os.makedirs(folder, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=folder, prefix=".jazz-office-")
    with os.fdopen(fd, "w") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
        f.write("\n")
    if os.path.exists(path):
        shutil.copymode(path, tmp)
    else:
        os.chmod(tmp, 0o644)
    os.replace(tmp, path)
# One of ours: the exact commands this installer writes, not any that mention the name.
OURS = re.compile(r"(^|/)mods/jazz-office/(ticket|office)-hook[.]py$|(^|/)[.]claude/hooks/keep-statusline[.]sh$")
def ours(command):
    return bool(OURS.search((command or "").strip().strip(chr(39) + chr(34))))
'
export JO_PY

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

# Files that live among the person's own (~/.claude, herdr-core templates) are
# noted in RECORD with a checksum when installed. --update replaces such a file
# only if it is still what we installed (or, with no note yet, looks like ours:
# <marker>); one the person edited is left alone even with --update.
RECORD="$HERDR_HOME/data/jazz-office-installed.txt"
sum_of() { cksum < "$1" | awk '{print $1 "-" $2}'; }
remember() {
  mkdir -p "$(dirname "$RECORD")"
  { [ -f "$RECORD" ] && awk -F '\t' -v p="$1" '$2 != p' "$RECORD"; printf '%s\t%s\n' "$(sum_of "$1")" "$1"; } > "$RECORD.tmp"
  mv "$RECORD.tmp" "$RECORD"
}
installed_as_is() {
  [ -f "$RECORD" ] && awk -F '\t' -v p="$1" -v s="$(sum_of "$1")" '$2 == p && $1 == s { found = 1 } END { exit !found }' "$RECORD"
}
noted() { [ -f "$RECORD" ] && awk -F '\t' -v p="$1" '$2 == p { found = 1 } END { exit !found }' "$RECORD"; }

# place_mine <source> <destination> <name> <backup path> [marker]
# Returns 1 when it left the person's file alone.
place_mine() {
  src=$1; dst=$2; name=$3; rel=$4; marker=${5:-}
  if [ ! -e "$dst" ]; then
    mkdir -p "$(dirname "$dst")"
    cp "$src" "$dst"; remember "$dst"; ok "$name"; return 0
  fi
  if diff -q "$src" "$dst" >/dev/null 2>&1; then
    remember "$dst"; skip "$name (already up to date)"; return 0
  fi
  if [ "$UPDATE" != 1 ]; then
    warn "$name: $dst differs: left alone (run with --update to replace it)"; SKIPPED=1; return 1
  fi
  if installed_as_is "$dst" || { ! noted "$dst" && [ -n "$marker" ] && grep -q "$marker" "$dst"; }; then
    backup "$dst" "$rel"; cp "$src" "$dst"; remember "$dst"; ok "$name (updated; old copy in backups)"; return 0
  fi
  warn "$name: $dst was changed by you: left alone even with --update (the new one is $src)"; SKIPPED=1; return 1
}

# --- Uninstall --------------------------------------------------------------
# Takes out what the installer put in, and only that: our mods, layout, themes,
# shortcut section, presets and hook entries; templates and the status line
# script only while they are still what was installed. Every file is copied to
# the backup folder before it is changed or removed.
if [ "$UNINSTALL" = 1 ]; then
  say "Removing Jazz Office"
  ask "Remove Jazz Office from Herdr and Claude Code? Everything is backed up first." || { say "Nothing removed."; exit 0; }
  HERDR=$(command -v herdr-app 2>/dev/null || true)
  [ -z "$HERDR" ] && [ -x "$HOME/.local/bin/herdr-app" ] && HERDR="$HOME/.local/bin/herdr-app"
  # Off the layout first, so Herdr isn't left showing one that is gone.
  if [ -n "$HERDR" ] && "$HERDR" status 2>/dev/null | grep -q '"layout": *"jazz-office"'; then
    if "$HERDR" do layout.switch --name main >/dev/null 2>&1; then ok "switched Herdr to the main layout"; else
      warn "Herdr is showing Jazz Office: switch layouts (⌘⇧L), then run this again"; exit 1
    fi
  fi
  gone() {  # gone <path> <backup path>
    [ -e "$1" ] || return 0
    backup "$1" "$2"; rm -rf "$1"; ok "removed $1"
  }
  for mod in jazz-office jazz-worktree office-peek jazz-menu; do
    gone "$HERDR_HOME/mods/$mod" "mods/$mod"
    gone "$HERDR_HOME/data/$mod" "data/$mod"
  done
  gone "$HERDR_HOME/layouts/jazz-office.json" layouts/jazz-office.json
  gone "$HERDR_HOME/themes/jazz.json" themes/jazz.json
  gone "$HERDR_HOME/themes/jazz-light.json" themes/jazz-light.json
  for f in "$HERDR_HOME"/data/jazz-office-*.json "$HERDR_HOME/data/office-tickets.jsonl"; do
    gone "$f" "data/$(basename "$f")"
  done
  gone "$HERDR_HOME/claude-status" claude-status
  for t in "$HERE"/templates/*.md; do
    dst="$HERDR_CORE/templates/$(basename "$t")"
    [ -e "$dst" ] || continue
    if diff -q "$t" "$dst" >/dev/null 2>&1 || installed_as_is "$dst"; then gone "$dst" "herdr-core-templates/$(basename "$t")"
    else warn "$dst was changed by you: left in place"; fi
  done
  if command -v python3 >/dev/null 2>&1; then
    python3 - "$HERE/keys.json" "$HERDR_HOME/keys.json" "$BACKUP/keys.json" "$HERE/programs.json" "$HERDR_HOME/programs.json" "$BACKUP/programs.json" <<'PY'
import json, os, sys
exec(os.environ["JO_PY"])
ours_keys, keys, keys_keep, ours_prog, prog, prog_keep = sys.argv[1:7]
k = load(keys)
gone = [sec for sec in json.load(open(ours_keys)) if sec.startswith("layout:jazz-office") and sec in k]
for sec in gone:
    del k[sec]
if gone:
    save(keys, k, keys_keep)
    print("  ✓ keys.json: removed the " + ", ".join(gone) + " shortcuts")
p = load(prog)
mine = json.load(open(ours_prog)).get("programs", {})
have = p.get("programs", {})
same = [name for name, v in mine.items() if have.get(name) == v]
for name in same:
    del have[name]
if same:
    save(prog, p, prog_keep)
    print(f"  ✓ programs.json: removed {len(same)} Hire preset{'s' if len(same) != 1 else ''}")
PY
    python3 - "$CLAUDE_HOME/settings.json" "$BACKUP/claude/settings.json" <<'PY'
import json, os, sys
exec(os.environ["JO_PY"])
path, keep = sys.argv[1:3]
s = load(path)
changed = []
if s.get("statusLine") == {"type": "command", "command": "~/.claude/statusline.sh", "refreshInterval": 15}:
    del s["statusLine"]
    changed.append("status line")
hooks = s.get("hooks", {})
for event in list(hooks):
    groups = []
    for g in hooks[event]:
        kept = [h for h in g.get("hooks", []) if not ours(h.get("command"))]
        if len(kept) != len(g.get("hooks", [])):
            changed.append(event + " hook")
        if kept:
            groups.append({**g, "hooks": kept})
    if groups:
        hooks[event] = groups
    else:
        del hooks[event]
if "hooks" in s and not s["hooks"]:
    del s["hooks"]
if changed:
    save(path, s, keep)
    print("  ✓ ~/.claude/settings.json: removed " + ", ".join(changed))
# Projects where an earlier version put our status line over their own.
override = {"type": "command", "command": "~/.claude/statusline.sh", "refreshInterval": 15}
try:
    projects = json.load(open(os.path.expanduser("~/.claude.json"))).get("projects", {})
except Exception:
    projects = {}
for folder in projects:
    local = os.path.join(folder, ".claude", "settings.local.json")
    if not os.path.isfile(local):
        continue
    try:
        data = json.load(open(local))
    except Exception:
        continue
    if data.get("statusLine") == override:
        del data["statusLine"]
        save(local, data, os.path.join(os.path.dirname(keep), "projects", folder.strip("/").replace("/", "_") + ".settings.local.json"))
        print("  ✓ " + local + ": removed our status line")
PY
  else
    warn "python3 not found: remove the layout:jazz-office section of keys.json, the Hire presets and the Claude Code hooks by hand"
  fi
  sl="$CLAUDE_HOME/statusline.sh"
  if [ -e "$sl" ] && ! grep -q 'statusline.sh' "$CLAUDE_HOME/settings.json" 2>/dev/null; then
    if diff -q "$HERE/claude/statusline.sh" "$sl" >/dev/null 2>&1 || installed_as_is "$sl"; then gone "$sl" claude/statusline.sh
    else warn "$sl was changed by you: left in place"; fi
  fi
  gone "$CLAUDE_HOME/hooks/keep-statusline.sh" claude/hooks/keep-statusline.sh
  rm -f "$RECORD"
  say ""
  [ -d "$BACKUP" ] && say "Backed up in $BACKUP" || say "Nothing of Jazz Office was found."
  say "Restart Claude Code sessions so they drop the status line and hooks."
  exit 0
fi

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
# Where this copy is, so the office's Update chip can show the command to run
# here (mods/jazz-office/office/update.js). Removed with --uninstall.
mkdir -p "$HERDR_HOME/data"
python3 -c 'import json, sys; json.dump({"path": sys.argv[1]}, open(sys.argv[2], "w"))' "$HERE" "$HERDR_HOME/data/jazz-office-source.json" \
  || warn "couldn't note where this copy is: the Update chip will show the steps without the folder"

# keys.json: add the layout:jazz-office section; a key you already set wins.
KEYS="$HERDR_HOME/keys.json"
python3 - "$HERE/keys.json" "$KEYS" "$BACKUP/keys.json" <<'PY'
import json, os, sys
exec(os.environ["JO_PY"])
src, dst = sys.argv[1], sys.argv[2]
ours = json.load(open(src))
theirs = load(dst)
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
import json, os, sys
exec(os.environ["JO_PY"])
src, dst = sys.argv[1], sys.argv[2]
ours = json.load(open(src)).get("programs", {})
theirs = load(dst)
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
    place_mine "$t" "$HERDR_CORE/templates/$n" "template: ${n%.md}" "herdr-core-templates/$n" || true
  done
else skip "helper templates"; fi

# Claude Code: the agent strip (status line) and the Tickets panel (hook).
SETTINGS="$CLAUDE_HOME/settings.json"
if ask "Claude Code: show context, limits and cost under the header (sets its status line)?"; then
  if ! command -v jq >/dev/null 2>&1; then
    warn "status line not set: it needs jq (brew install jq), then run this again"
  elif place_mine "$HERE/claude/statusline.sh" "$CLAUDE_HOME/statusline.sh" "status line script" claude/statusline.sh claude-status; then
    chmod +x "$CLAUDE_HOME/statusline.sh"
    python3 - "$SETTINGS" "$BACKUP/claude/settings.json" <<'PY'
import json, os, sys
exec(os.environ["JO_PY"])
path = sys.argv[1]
s = load(path)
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
else skip "agent strip"; fi

# Earlier versions installed a SessionStart hook that put our status line over
# a project's own. A project's status line now always wins: where that hook is
# still set up, replace it with the version that takes those overrides back
# out (it acts only on the exact override it wrote). New installs don't get it.
if [ -e "$CLAUDE_HOME/hooks/keep-statusline.sh" ] && ! diff -q "$HERE/claude/keep-statusline.sh" "$CLAUDE_HOME/hooks/keep-statusline.sh" >/dev/null 2>&1; then
  backup "$CLAUDE_HOME/hooks/keep-statusline.sh" claude/hooks/keep-statusline.sh
  cp "$HERE/claude/keep-statusline.sh" "$CLAUDE_HOME/hooks/keep-statusline.sh"
  chmod +x "$CLAUDE_HOME/hooks/keep-statusline.sh"
  ok "status line hook: projects' own status lines win again (old copy in backups)"
fi

if ask "Claude Code: fill the Tickets panel with the Jira keys your agents work on, done once a PR is created (adds a hook)?"; then
  mkdir -p "$CLAUDE_HOME"
  python3 - "$SETTINGS" "$HERDR_HOME/mods/jazz-office/ticket-hook.py" "$BACKUP/claude/settings.before-hook.json" <<'PY'
import json, os, sys
exec(os.environ["JO_PY"])
path, hook = sys.argv[1], sys.argv[2]
s = load(path)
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
        groups.append({**extra, "hooks": [{"type": "command", "command": shlex.quote(hook), "timeout": 5}]})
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

if ask "Claude Code: tell agents their helper and talk rules through a hook, instead of typing them into their prompt (adds a hook)?"; then
  mkdir -p "$CLAUDE_HOME"
  python3 - "$SETTINGS" "$HERDR_HOME/mods/jazz-office/office-hook.py" "$BACKUP/claude/settings.before-office-hook.json" <<'PY'
import json, os, sys
exec(os.environ["JO_PY"])
path, hook = sys.argv[1], sys.argv[2]
s = load(path)
hooks = s.setdefault("hooks", {})
# SessionStart: the rules, as the session starts. UserPromptSubmit: again,
# only when they changed (a switch on the agent's card).
added = []
for event in ("SessionStart", "UserPromptSubmit"):
    groups = hooks.setdefault(event, [])
    if not any("office-hook.py" in (h.get("command") or "") for g in groups for h in g.get("hooks", [])):
        groups.append({"hooks": [{"type": "command", "command": shlex.quote(hook), "timeout": 5}]})
        added.append(event)
if not added:
    print("  · office hook (already set)")
else:
    save(path, s, sys.argv[3])
    print("  ✓ office hook (" + ", ".join(added) + "; restart Claude Code sessions to pick it up)")
PY
else skip "office hook"; fi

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
say "Next: the checklist in $HERE/GET-STARTED.md (Jira site, restart Claude Code sessions, ...)."
exit 0
