#!/usr/bin/env python3
# Claude Code hook for the office's Tickets panel. Two events, one file:
#
# UserPromptSubmit: when a prompt typed to an agent running in Herdr
# ($HC_TERMINAL_ID is set) names a Jira key like PROJ-123, append
#   {"t": terminal, "keys": [...], "at": ms, "text": first 160 chars}
#
# PostToolUse (Bash): when the agent's command was `gh pr create` and its
# output holds the pull request's link, append
#   {"t": terminal, "keys": [...], "at": ms, "pr": link, "title": its title}
# where keys are the ones the command names (usually in the title), if any,
# and title is the --title given (the panel shows it as the ticket's title
# when the ticket has none).
# The panel counts a ticket as done once its PR is created.
#
# PostToolUse (Jira tools): when a Jira lookup the agent made returns epics
# (issue type with hierarchyLevel 1, or a parent that is one), append
#   {"t": terminal, "keys": [...], "at": ms, "epic": true}
# and the panel leaves those keys out: an epic is a container, not a ticket
# someone works on.
#
# Nothing is run: the hook only reads what Claude Code hands it.
#
# Lines go to ~/.config/herdr-app/data/office-tickets.jsonl. Nothing else is
# kept, and it never blocks or changes anything: any error exits 0 with no
# output.
import fcntl, json, os, re, shlex, sys, tempfile, time

KEY_RE = re.compile(r"\b([A-Z][A-Z0-9]{1,9})-(\d{1,7})\b")
NOT_TICKETS = {
    "UTF", "ISO", "SHA", "RFC", "HTTP", "TLS", "SSL", "AES", "RSA", "MD", "GPT", "ES", "ECMA", "IPV",
    "CVE", "PEP", "IEEE", "ANSI", "WCAG", "OAUTH", "MP", "COVID", "ARM", "AMD", "CP", "IE", "UTC", "GMT",
    "PR", "TODO", "FIXME", "OPUS", "SONNET", "HAIKU", "CLAUDE", "V", "P", "Q", "H",
}
KEEP = 400
# `gh pr create` run as a command: at the start of the command or a line, or
# after ; & | ( { && || then do, maybe after VAR=value. Not when it is only
# text inside the command (an echo, a quoted string, a test).
PR_CREATE_RE = re.compile(r"(?:^|[;&|({]|\bthen\b|\bdo\b)\s*(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)*gh\s+pr\s+create\b", re.M)
PR_URL_RE = re.compile(r"https?://[^\s\"'<>\\]+/pull/\d+")


def ticket_keys(text):
    keys = []
    for m in KEY_RE.finditer(text):
        if m.group(1) in NOT_TICKETS:
            continue
        key = f"{m.group(1)}-{m.group(2)}"
        if key not in keys:
            keys.append(key)
    return keys


def prompt_row(data):
    prompt = str(data.get("prompt") or "")
    # Messages between agents (hc send pastes them as <hc from="...">) are
    # reports, not a person naming the ticket they work on.
    if "<hc from=" in prompt:
        return None
    keys = ticket_keys(prompt)
    if not keys:
        return None
    return {"keys": keys, "text": " ".join(prompt.split())[:160]}


def pr_title(command):
    # The --title / -t value as the shell would read it; none for a variable.
    words = None
    for text in (command, command.split("\n", 1)[0]):
        try:
            words = shlex.split(text, posix=True)
            break
        except ValueError:
            continue
    if words is None:
        return None
    for i, w in enumerate(words):
        value = None
        if w in ("--title", "-t") and i + 1 < len(words):
            value = words[i + 1]
        elif w.startswith("--title="):
            value = w[len("--title="):]
        if value is not None:
            value = " ".join(value.split())[:200]
            return value if value and not value.startswith("$") else None
    return None


def pr_row(data):
    if data.get("tool_name") != "Bash":
        return None
    command = str((data.get("tool_input") or {}).get("command") or "")
    if not PR_CREATE_RE.search(command):
        return None
    # The link gh prints; also when the PR already existed ("... already exists: <link>").
    m = PR_URL_RE.search(json.dumps(data.get("tool_response"), ensure_ascii=False).replace("\\/", "/"))
    if not m:
        return None
    row = {"keys": ticket_keys(command), "pr": m.group(0)}
    title = pr_title(command)
    if title:
        row["title"] = title
    return row


def is_epic(issuetype):
    if not isinstance(issuetype, dict):
        return False
    level = issuetype.get("hierarchyLevel")
    if isinstance(level, int):
        return level >= 1
    name = str(issuetype.get("name") or "").strip().lower()
    return name in ("epic", "에픽") or "epic" in name


def epic_keys(value, out, depth=0):
    # Walk a Jira reply (MCP text blocks hold JSON as text) for issues whose
    # type is an epic: { key, fields: { issuetype } }, and { key, fields: {
    # issuetype } } nested as a parent.
    if depth > 40:
        return
    if isinstance(value, str):
        text = value.strip()
        if text[:1] in "{[" and "issuetype" in text:
            try:
                epic_keys(json.loads(text), out, depth + 1)
            except ValueError:
                pass
        return
    if isinstance(value, list):
        for item in value:
            epic_keys(item, out, depth + 1)
        return
    if not isinstance(value, dict):
        return
    key = value.get("key")
    fields = value.get("fields")
    if isinstance(key, str) and isinstance(fields, dict) and is_epic(fields.get("issuetype")):
        if key in ticket_keys(key) and key not in out:
            out.append(key)
    for item in value.values():
        epic_keys(item, out, depth + 1)


def epic_row(data):
    name = str(data.get("tool_name") or "")
    if not name.startswith("mcp__") or not re.search(r"atlassian|jira", name, re.I):
        return None
    keys = []
    epic_keys(data.get("tool_response"), keys)
    return {"keys": keys, "epic": True} if keys else None


def main():
    terminal = os.environ.get("HC_TERMINAL_ID")
    if not terminal:
        return
    data = json.load(sys.stdin)
    event = data.get("hook_event_name")
    if event == "PostToolUse":
        row = pr_row(data) or epic_row(data)
    elif event in (None, "UserPromptSubmit"):
        row = prompt_row(data)
    else:
        row = None
    if not row:
        return
    row = {"t": terminal, **row, "at": int(time.time() * 1000)}
    home = os.environ.get("HERDR_APP_HOME") or os.path.expanduser("~/.config/herdr-app")
    folder = os.path.join(home, "data")
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(folder, "office-tickets.jsonl")
    # The lock is its own file, and the list is written to a temp file and
    # swapped in: the office reads without the lock and always sees a whole
    # file, and a failed write leaves the old one.
    with open(path + ".lock", "a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        try:
            with open(path, encoding="utf-8") as f:
                lines = f.read().splitlines()
        except FileNotFoundError:
            lines = []
        lines.append(json.dumps(row, ensure_ascii=False))
        fd, tmp = tempfile.mkstemp(dir=folder, prefix=".office-tickets-")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                f.write("\n".join(lines[-KEEP:]) + "\n")
            os.replace(tmp, path)
        except BaseException:
            try:
                os.unlink(tmp)
            except OSError:
                pass
            raise


try:
    main()
except Exception:
    pass
sys.exit(0)
