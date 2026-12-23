// The setup checklist: what is missing for the parts of the office that are
// switched on. One shell run reads the machine; `setupGaps` turns that and
// the layout options into the list the floor's checklist card shows.

// Prints one key=value line per finding. $1 is Herdr's app home.
export const SETUP_SCRIPT = `
c="\${CLAUDE_CONFIG_DIR:-$HOME/.claude}"; s="$c/settings.json"
[ -d "$c" ] && echo claude=1
{ command -v jq || [ -x /opt/homebrew/bin/jq ] || [ -x /usr/local/bin/jq ]; } >/dev/null 2>&1 && echo jq=1
if [ -f "$s" ] && grep -q '"statusLine"' "$s"; then
  if grep -q 'statusline.sh' "$s" && grep -q 'claude-status' "$c/statusline.sh" 2>/dev/null; then echo status=ours; else echo status=other; fi
else echo status=none; fi
[ -f "$s" ] && grep -q 'ticket-hook.py' "$s" && echo hook=1
[ -f "$s" ] && grep -q 'office-hook.py' "$s" && echo officehook=1
[ -d "$1/mods/git-diff" ] && echo gitdiff=1
exit 0
`;

export function parseSetup(text) {
  const out = {};
  for (const line of String(text || "").split("\n")) {
    const m = /^(\w+)=(.*)$/.exec(line.trim());
    if (m) out[m[1]] = m[2];
  }
  return out;
}

// found: parseSetup's result. on: { strip, tickets } from the layout options.
// jira: whether a Jira site is set. Each gap: key, title, body, and `fix`:
// "copy" (with `text`), "jira", or none.
export function setupGaps(found, on, jira) {
  if (!found) return [];
  const gaps = [];
  const claude = found.claude === "1";
  if (claude && on.strip && found.jq !== "1") {
    gaps.push({ key: "jq", title: "Install jq", body: "The agent strip and its status line need it.", fix: "copy", text: "brew install jq" });
  }
  if (claude && on.strip && found.status === "none") {
    gaps.push({ key: "status", title: "Set up the agent strip", body: "Claude Code has no status line, so the strip and TODAY have no figures. Run ./install.sh from the Jazz Office folder." });
  }
  if (claude && on.strip && found.status === "other") {
    gaps.push({ key: "status", title: "Claude Code uses another status line", body: "So the strip and TODAY have no figures. Keep yours, or switch: \"Pick a status line\" in GET-STARTED.md." });
  }
  if (claude && found.officehook !== "1") {
    gaps.push({ key: "officehook", title: "Office hook not set", body: "Without it, the office types each agent's helper and talk rules into its prompt. Run ./install.sh and add the office hook." });
  }
  if (claude && on.tickets && found.hook !== "1") {
    gaps.push({ key: "hook", title: "Tickets hook not set", body: "Tickets fill in when an agent names a Jira key. Run ./install.sh and add the Tickets hook." });
  }
  if (on.tickets && !jira) {
    gaps.push({ key: "jira", title: "Set your Jira site", body: "So a ticket key opens its issue.", fix: "jira" });
  }
  if (found.gitdiff !== "1") {
    gaps.push({ key: "gitdiff", title: "No git-diff mod (optional)", body: "View changes has nothing to show without one in ~/.config/herdr-app/mods/." });
  }
  return gaps;
}
