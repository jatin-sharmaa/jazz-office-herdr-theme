#!/usr/bin/env python3
# Claude Code hook: tells an agent running in the Jazz Office what it may do,
# instead of the office typing it into the agent's prompt.
#
# The rules come from the office.* labels on the agent's own terminal, which
# the office sets (Settings > Look > Helpers and Talk, or the agent's card):
#   office.hire = off | helpers, office.hire_max = N,
#   office.talk = off | family | space | all.
# A helper (a terminal with a parent) is also told how to ask to go home.
#
# SessionStart: always adds the rules to the agent's context.
# UserPromptSubmit: adds them again only when they changed since last told
# (a change on the card), so a normal prompt adds nothing.
#
# Also notes the session's transcript path in
# <herdr app home>/claude-status/sessions/<terminal>.txt, for the agent strip.
#
# Only for terminals in Herdr ($HC_TERMINAL_ID). It never blocks anything:
# any error exits 0 with no output. Kept in $TMPDIR/herdr-office-hook: the
# last text told, per terminal and session.
import hashlib, json, os, shutil, subprocess, sys, time

MAX_LIMIT = 6
TALK = {
    "family": "your parent and your own helpers",
    "space": "agents in your wing (your Herdr space)",
    "all": "any agent",
}


def hc_path():
    found = shutil.which("hc")
    if found:
        return found
    local = os.path.expanduser("~/.local/bin/hc")
    return local if os.access(local, os.X_OK) else None


def terminal(hc, tid):
    # Short: this runs on every prompt, and a hung Herdr must not hold it up.
    r = subprocess.run([hc, "get", tid, "--json"], capture_output=True, text=True, timeout=1.5)
    if r.returncode != 0:
        return None
    t = json.loads(r.stdout)
    return t if isinstance(t, dict) else None


def rules(t):
    labels = t.get("labels") or {}
    parent = t.get("parent")
    hire = labels.get("office.hire")
    talk = labels.get("office.talk")
    if not parent and hire is None and talk is None:
        # The office has not set this agent's labels yet (it does within a
        # few seconds); the next prompt brings the real rules.
        return ("You are running in Herdr's Jazz Office. Before you start helper agents or message other agents, "
                "read your permissions: the office.* labels in `hc get $HC_TERMINAL_ID`.")
    lines = ["You are running in Herdr's Jazz Office. The person set what you may do:"]
    if hire == "helpers":
        try:
            n = max(1, min(MAX_LIMIT, int(labels.get("office.hire_max") or 2)))
        except ValueError:
            n = 2
        lines.append(f"- Helpers: you may start up to {n} helper agents with `hc run --bg --name <short-name> <agent> \"<task>\"`. "
                     "Ask each to report with `hc send $HC_TERMINAL_ID`. `hc templates` lists ready-made helpers. "
                     "A finished helper asks the person whether it can go home; it counts toward your limit until then.")
    else:
        lines.append("- Helpers: do not start helper agents.")
    if talk in TALK:
        lines.append(f"- Talking: you may message {TALK[talk]} with `hc send <address> \"<message>\"`.")
    else:
        lines.append("- Talking: do not message other agents" + (", except to report to your parent." if parent else "."))
    if parent:
        lines.append(f"- You are a helper of {parent}. Report to it with `hc send {parent} \"<message>\"`. "
                     "When your task is finished and you have reported back, run `hc label $HC_TERMINAL_ID office.done=1` and wait. "
                     "That asks the person whether you can go home; do not exit or end yourself.")
    lines.append("These are the office.* labels in `hc get $HC_TERMINAL_ID`; you are told again if they change.")
    return "\n".join(lines)


def prune(folder, days):
    # One small file per session: those untouched for `days` are dropped.
    cutoff = time.time() - days * 86400
    try:
        for name in os.listdir(folder):
            full = os.path.join(folder, name)
            if os.path.isfile(full) and os.path.getmtime(full) < cutoff:
                os.unlink(full)
    except OSError:
        pass


def note_transcript(tid, path):
    # Which transcript is this terminal's: the office's agent strip reads it
    # when the project's own status line means ours writes nothing.
    if not isinstance(path, str) or not path.startswith("/") or "\n" in path:
        return
    if not all(c.isalnum() or c in "_-" for c in tid):
        return
    home = os.environ.get("HERDR_APP_HOME") or os.path.expanduser("~/.config/herdr-app")
    folder = os.path.join(home, "claude-status", "sessions")
    try:
        os.makedirs(folder, exist_ok=True)
        tmp = os.path.join(folder, f"{tid}.txt.tmp")
        with open(tmp, "w") as f:
            f.write(path + "\n")
        os.replace(tmp, os.path.join(folder, f"{tid}.txt"))
    except OSError:
        pass


def main():
    tid = os.environ.get("HC_TERMINAL_ID")
    if not tid:
        return
    try:
        data = json.load(sys.stdin)
    except Exception:
        data = {}
    event = data.get("hook_event_name") or ""
    if event not in ("SessionStart", "UserPromptSubmit"):
        return
    note_transcript(tid, data.get("transcript_path"))
    hc = hc_path()
    if not hc:
        return
    t = terminal(hc, tid)
    if not t:
        return
    text = rules(t)
    session = str(data.get("session_id") or "")
    state_dir = os.path.join(os.environ.get("TMPDIR") or "/tmp", "herdr-office-hook")
    key = hashlib.sha1(f"{tid}:{t.get('created_ms')}:{session}".encode()).hexdigest()[:16]
    state = os.path.join(state_dir, key)
    digest = hashlib.sha1(text.encode()).hexdigest()
    if event == "UserPromptSubmit":
        try:
            with open(state) as f:
                if f.read().strip() == digest:
                    return
        except OSError:
            pass
    os.makedirs(state_dir, exist_ok=True)
    with open(state, "w") as f:
        f.write(digest)
    if event == "SessionStart":
        prune(state_dir, 7)
    print(json.dumps({"hookSpecificOutput": {"hookEventName": event, "additionalContext": text}}))


if __name__ == "__main__":
    try:
        main()
    except Exception:
        pass
    sys.exit(0)
