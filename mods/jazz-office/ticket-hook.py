#!/usr/bin/env python3
# Claude Code UserPromptSubmit hook for the office's Tickets panel.
#
# When a prompt typed to an agent running in Herdr ($HC_TERMINAL_ID is set)
# names a Jira key like PROJ-123, append one line to
# ~/.config/herdr-app/data/office-tickets.jsonl:
#   {"t": terminal, "keys": [...], "at": ms, "text": first 160 chars}
# Nothing else is kept, and it never blocks or changes the prompt: any error
# exits 0 with no output.
import fcntl, json, os, re, sys, time

KEY_RE = re.compile(r"\b([A-Z][A-Z0-9]{1,9})-(\d{1,7})\b")
NOT_TICKETS = {
    "UTF", "ISO", "SHA", "RFC", "HTTP", "TLS", "SSL", "AES", "RSA", "MD", "GPT", "ES", "ECMA", "IPV",
    "CVE", "PEP", "IEEE", "ANSI", "WCAG", "OAUTH", "MP", "COVID", "ARM", "AMD", "CP", "IE", "UTC", "GMT",
    "PR", "TODO", "FIXME", "OPUS", "SONNET", "HAIKU", "CLAUDE", "V", "P", "Q", "H",
}
KEEP = 400


def main():
    terminal = os.environ.get("HC_TERMINAL_ID")
    if not terminal:
        return
    data = json.load(sys.stdin)
    prompt = str(data.get("prompt") or "")
    # Messages between agents (hc send pastes them as <hc from="...">) are
    # reports, not a person naming the ticket they work on.
    if "<hc from=" in prompt:
        return
    keys = []
    for m in KEY_RE.finditer(prompt):
        if m.group(1) in NOT_TICKETS:
            continue
        key = f"{m.group(1)}-{m.group(2)}"
        if key not in keys:
            keys.append(key)
    if not keys:
        return
    home = os.environ.get("HERDR_APP_HOME") or os.path.expanduser("~/.config/herdr-app")
    folder = os.path.join(home, "data")
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(folder, "office-tickets.jsonl")
    row = {"t": terminal, "keys": keys, "at": int(time.time() * 1000), "text": " ".join(prompt.split())[:160]}
    with open(path, "a+", encoding="utf-8") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        f.seek(0)
        lines = f.read().splitlines()
        lines.append(json.dumps(row, ensure_ascii=False))
        f.seek(0)
        f.truncate()
        f.write("\n".join(lines[-KEEP:]) + "\n")


try:
    main()
except Exception:
    pass
sys.exit(0)
