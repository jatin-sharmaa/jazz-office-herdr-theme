// The Tickets panel: Jira keys the person has mentioned to an agent.
//
// No Jira access. A Claude Code hook (ticket-hook.py, UserPromptSubmit) sees
// each prompt typed to an agent running in Herdr and, when it names a key
// like PROJ-123, appends { t: terminal, keys, at, text } to TICKET_FILE. The
// floor folds those lines into one store, kept in shared "office.tickets"
// (so the ⋯ popup can change it) and in local storage.
//
// Store: { seen: ms of the newest line read, tickets: { KEY: Ticket } }
// Ticket: { key, label, text, first, last, agents: { address: ms }, pinned, done, removed }
// `done` and `removed` are times; a mention after them brings the ticket back.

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

function mention(tickets, key, at, address, text) {
  const t = tickets[key] || { key, label: null, text: "", first: at, last: 0, agents: {}, pinned: false, done: null, removed: null };
  if (t.removed && at > t.removed) t.removed = null;
  if (t.done && at > t.done) t.done = null;
  if (address) t.agents = { ...t.agents, [address]: Math.max(at, t.agents[address] || 0) };
  if (at >= t.last) {
    t.last = at;
    if (text) t.text = String(text).replace(/\s+/g, " ").trim().slice(0, 160);
  }
  t.first = Math.min(t.first || at, at);
  tickets[key] = t;
}

// The hook file's lines newer than store.seen, folded in. Returns a new store,
// or the same one when nothing changed.
export function ingest(store, fileText) {
  const lines = String(fileText || "").split("\n");
  let seen = store.seen || 0;
  let tickets = null;
  for (const line of lines) {
    if (!line.trim()) continue;
    let row;
    try { row = JSON.parse(line); } catch { continue; }
    const at = Number(row.at) || 0;
    if (at <= (store.seen || 0)) continue;
    const keys = Array.isArray(row.keys) ? row.keys.filter((k) => typeof k === "string") : ticketKeys(row.text);
    if (!keys.length) continue;
    tickets ||= { ...store.tickets };
    for (const key of keys) mention(tickets, key, at, typeof row.t === "string" ? row.t : null, row.text);
    seen = Math.max(seen, at);
  }
  return tickets ? { seen, tickets } : store;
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
// around; pinned ones stay without one; the rest are parked for a week.
export function ticketView(store, people, now) {
  const byAddress = new Map((people || []).map((p) => [p.address, p]));
  const active = [];
  const pinned = [];
  const parked = [];
  let doneToday = 0;
  const today = new Date(now).toDateString();
  for (const t of Object.values(store.tickets || {})) {
    if (t.removed) continue;
    if (t.done) {
      if (new Date(t.done).toDateString() === today) doneToday += 1;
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
  return { active, pinned, parked, doneToday };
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
