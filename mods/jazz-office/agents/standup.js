// Standup's status round: what agents are asked, and how their answers are
// read back. An agent answers by putting three labels on its own terminal
// (the same way a helper says it is done), tagged with the round's id so an
// answer from an earlier round never shows as this one's.

export const ROUND_LABEL = "office.standup";
export const DID_LABEL = "office.standup.did";
export const NEXT_LABEL = "office.standup.next";
export const BLOCKED_LABEL = "office.standup.blocked";

export const newRound = (now = Date.now()) => `s${now.toString(36)}`;

// One line: hc send pastes it and presses Enter.
export function askText(round) {
  return `<hc from="office">Standup ${round}: the person wants a short status from you. Do not start new work for this. Answer by running this one command, each value one short line: hc label $HC_TERMINAL_ID ${ROUND_LABEL}=${round} ${DID_LABEL}="<what you did>" ${NEXT_LABEL}="<what you will do next>" ${BLOCKED_LABEL}="<what blocks you, or none>"</hc>`;
}

const clip = (s, n = 300) => {
  const t = String(s || "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

// The labels' answer for this round, or null.
export function answerOf(labels, round) {
  if (!labels || labels[ROUND_LABEL] !== round) return null;
  const blocked = clip(labels[BLOCKED_LABEL]);
  return {
    did: clip(labels[DID_LABEL]),
    next: clip(labels[NEXT_LABEL]),
    blocked: /^(none|no|nothing|n\/a|-)?\.?$/i.test(blocked) ? "" : blocked,
  };
}

// An agent that answered in words instead of running the command: only what
// it printed after this round's question counts. `lastWords` picks the last
// thing it said from that part of the screen.
export function screenAfterAsk(screen, round) {
  const lines = String(screen || "").split("\n");
  let at = -1;
  for (let i = lines.length - 1; i >= 0; i--) if (lines[i].includes(`Standup ${round}`)) { at = i; break; }
  return at < 0 ? null : lines.slice(at + 1).join("\n");
}

// Plain text to paste into a chat: a line per wing, then one per agent.
export function summaryText(when, rows) {
  const out = [`Standup ${when}`];
  let wing = null;
  for (const r of rows) {
    if (r.wingName && r.wingName !== wing) { wing = r.wingName; out.push("", wing); }
    const where = r.where ? ` (${r.where})` : "";
    if (r.answer) {
      const parts = [`did: ${r.answer.did || "?"}`, `next: ${r.answer.next || "?"}`];
      if (r.answer.blocked) parts.push(`BLOCKED: ${r.answer.blocked}`);
      out.push(`  - ${r.name}${where}: ${parts.join(" · ")}`);
    } else if (r.said) out.push(`  - ${r.name}${where}: ${r.said}`);
    else out.push(`  - ${r.name}${where}: no answer`);
  }
  return out.join("\n");
}
