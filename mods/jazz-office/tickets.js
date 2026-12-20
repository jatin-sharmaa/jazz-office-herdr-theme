// The Tickets panel: Jira keys the person has mentioned to an agent.
//
// No Jira access. A Claude Code hook (ticket-hook.py) appends lines to
// TICKET_FILE: on UserPromptSubmit, when a prompt typed to an agent running
// in Herdr names a key like PROJ-123, { t: terminal, keys, at, text }; on
// PostToolUse, when that agent creates a pull request (`gh pr create`),
// { t, keys, at, pr: link }. The floor folds those lines into one store,
// kept in shared "office.tickets" (so the ⋯ popup can change it) and in
// local storage.
//
// Done means a PR was created: a PR line marks the keys it names done, or,
// naming none, the ticket that agent was given most recently.
//
// Title: what the card shows under the key, in place of the prompt (a name
// given with Rename still comes first). Taken from the title of the PR that
// marks the ticket done when it has none, or set by a line { keys, at, title }.
// A line may also carry `label` ("" clears it). Such lines aren't mentions.
//
// Epics: a line { keys, at, epic: true } (the hook saw a Jira lookup say so)
// drops those keys and keeps them out from then on: an epic is a container,
// not a ticket someone works on. One added by hand (pinned) stays.
//
// Store: { seen: ms of the newest line read, tickets: { KEY: Ticket }, epics: [KEY] }
// Ticket: { key, label, title, text, first, last, agents: { address: ms }, pinned,
//           done, doneBy: "pr" | "hand" | null, pr: link | null, removed }
// `done` and `removed` are times. A mention after `removed`, or after a done
// marked by hand, brings the ticket back; one done by a PR stays done (review
// fixes still mention it) until reopened from its menu.

export const TICKET_STORE = "office.tickets.v1";
const PARKED_DAYS = 7;
const DAY = 86400000;

// Uppercase key, dash, number. Things that look like keys but are not.
const KEY_RE = /\b([A-Z][A-Z0-9]{1,9})-(\d{1,7})\b/g;
const NOT_TICKETS = new Set([
  "UTF", "ISO", "SHA", "RFC", "HTTP", "TLS", "SSL", "AES", "RSA", "MD", "GPT", "ES", "ECMA", "IPV",
  "CVE", "PEP", "IEEE", "ANSI", "WCAG", "OAUTH", "MP", "COVID", "ARM", "AMD", "CP", "IE", "UTC", "GMT",
  "PR", "TODO", "FIXME", "OPUS", "SONNET", "HAIKU", "CLAUDE", "V", "P", "Q", "H",
]);

export function ticketKeys(text) {
  const out = [];
  for (const m of String(text || "").matchAll(KEY_RE)) {
    if (NOT_TICKETS.has(m[1])) continue;
    const key = `${m[1]}-${m[2]}`;
    if (!out.includes(key)) out.push(key);
  }
  return out;
}

export function emptyStore() {
  return { seen: 0, tickets: {} };
}

export function validStore(v) {
  return v && typeof v === "object" && v.tickets && typeof v.tickets === "object" ? v : null;
}

function mention(tickets, key, at, address, text, epics) {
  if (epics && epics.has(key) && !(tickets[key] && tickets[key].pinned)) return;
  const t = { ...(tickets[key] || { key, label: null, title: null, text: "", first: at, last: 0, agents: {}, pinned: false, done: null, doneBy: null, pr: null, removed: null }) };
  if (t.removed && at > t.removed) t.removed = null;
  if (t.done && at > t.done && t.doneBy !== "pr") { t.done = null; t.doneBy = null; }
  if (address) t.agents = { ...t.agents, [address]: Math.max(at, t.agents[address] || 0) };
  if (at >= t.last) {
    t.last = at;
    if (text) t.text = String(text).replace(/\s+/g, " ").trim().slice(0, 160);
  }
  t.first = Math.min(t.first || at, at);
  tickets[key] = t;
}

// The open ticket an agent was given most recently, as a one-key list (or none).
function latestOf(tickets, address) {
  if (!address) return [];
  let best = null;
  for (const t of Object.values(tickets)) {
    const at = t.agents && t.agents[address];
    if (!at || t.removed || t.done) continue;
    if (!best || at > best.at) best = { key: t.key, at };
  }
  return best ? [best.key] : [];
}

const validPr = (v) => typeof v === "string" && /^https?:\/\/\S+\/pull\/\d+$/.test(v);
const oneLine = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "") || null;

// The hook file's lines newer than store.seen, folded in. Returns a new store,
// or the same one when nothing changed.
export function ingest(store, fileText) {
  const lines = String(fileText || "").split("\n");
  let seen = store.seen || 0;
  let tickets = null;
  let epics = new Set(Array.isArray(store.epics) ? store.epics : []);
  for (const line of lines) {
    if (!line.trim()) continue;
    let row;
    try { row = JSON.parse(line); } catch { continue; }
    const at = Number(row.at) || 0;
    if (at <= (store.seen || 0)) continue;
    const address = typeof row.t === "string" ? row.t : null;
    const keys = Array.isArray(row.keys) ? row.keys.filter((k) => typeof k === "string") : ticketKeys(row.text);
    if (row.epic === true) {
      tickets ||= { ...store.tickets };
      epics = new Set(epics);
      for (const key of keys) {
        epics.add(key);
        if (tickets[key] && !tickets[key].pinned) delete tickets[key];
      }
      seen = Math.max(seen, at);
      continue;
    }
    if (validPr(row.pr)) {
      // A PR was created: its tickets are done, and one without a title
      // takes the PR's.
      tickets ||= { ...store.tickets };
      const title = /^\$/.test(String(row.title || "").trim()) ? null : oneLine(row.title, 200);
      for (const key of keys.length ? keys : latestOf(tickets, address)) {
        mention(tickets, key, at, address, null, epics);
        const t = tickets[key];
        if (!t) continue;
        tickets[key] = { ...t, done: at, doneBy: "pr", pr: row.pr, pinned: false, title: t.title || title };
      }
      seen = Math.max(seen, at);
      continue;
    }
    if (!row.text && ("title" in row || "label" in row)) {
      // A title or name for tickets we have. Not a mention.
      tickets ||= { ...store.tickets };
      for (const key of keys) {
        if (!tickets[key]) continue;
        const change = {};
        if ("title" in row) change.title = oneLine(row.title, 200);
        if ("label" in row) change.label = oneLine(row.label, 60);
        tickets[key] = { ...tickets[key], ...change };
      }
      seen = Math.max(seen, at);
      continue;
    }
    if (!keys.length) continue;
    tickets ||= { ...store.tickets };
    for (const key of keys) mention(tickets, key, at, address, row.text, epics);
    seen = Math.max(seen, at);
  }
  return tickets ? { ...store, seen, tickets, epics: [...epics] } : store;
}

export function addTickets(store, text, now) {
  const keys = ticketKeys(String(text || "").toUpperCase());
  if (!keys.length) return store;
  const tickets = { ...store.tickets };
  for (const key of keys) {
    mention(tickets, key, now, null, null);
    tickets[key] = { ...tickets[key], pinned: true };
  }
  return { ...store, tickets };
}

export function changeTicket(store, key, change) {
  if (!store.tickets[key]) return store;
  return { ...store, tickets: { ...store.tickets, [key]: { ...store.tickets[key], ...change } } };
}

const URGENT = { blocked: 5, working: 4, done: 3, idle: 2, shell: 1, unsure: 1 };

// What the panel shows. `people`: the floor's people (address, name, status,
// space, branch). A ticket is active while an agent it was given to is still
// around; pinned ones stay without one; the rest are parked for a week. Done
// ones are listed for a week too, newest first.
export function ticketView(store, people, now) {
  const byAddress = new Map((people || []).map((p) => [p.address, p]));
  const active = [];
  const pinned = [];
  const parked = [];
  const done = [];
  let doneToday = 0;
  const today = new Date(now).toDateString();
  for (const t of Object.values(store.tickets || {})) {
    if (t.removed) continue;
    if (t.done) {
      if (new Date(t.done).toDateString() === today) doneToday += 1;
      if (now - t.done < PARKED_DAYS * DAY) done.push({ ...t, live: [], status: null });
      continue;
    }
    const live = Object.keys(t.agents || {}).map((a) => byAddress.get(a)).filter(Boolean)
      .sort((a, b) => (URGENT[b.status] || 0) - (URGENT[a.status] || 0));
    const status = live.length ? live[0].status : null;
    const row = { ...t, live, status };
    if (live.length) active.push(row);
    else if (t.pinned) pinned.push(row);
    else if (now - (t.last || 0) < PARKED_DAYS * DAY) parked.push(row);
  }
  active.sort((a, b) => (URGENT[b.status] || 0) - (URGENT[a.status] || 0) || b.last - a.last);
  pinned.sort((a, b) => b.last - a.last);
  parked.sort((a, b) => b.last - a.last);
  done.sort((a, b) => b.done - a.done);
  return { active, pinned, parked, done, doneToday };
}

export function ago(ms, now) {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return "now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h`;
  return `${Math.round(h / 24)}d`;
}
