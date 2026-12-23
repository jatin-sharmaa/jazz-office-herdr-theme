// The chat's plain helpers (no `this`): what agents/chat-read.pl prints,
// turned into what draw/chat.js shows, and what the agent's screen says
// about its mode, effort and work. office/chat.js does the reading and the
// typing.

import { stripAnsi } from "../core/text.js";

// The events a read printed: the head line and the rest, in order.
export function parseChatRead(stdout) {
  let head = null;
  const events = [];
  for (const line of String(stdout || "").split("\n")) {
    if (!line) continue;
    let e = null;
    try { e = JSON.parse(line); } catch { continue; }
    if (!e || typeof e !== "object") continue;
    if (e.k === "head") head = e;
    else events.push(e);
  }
  return { head, events };
}

export function parseLines(stdout) {
  const out = [];
  for (const line of String(stdout || "").split("\n")) {
    if (!line) continue;
    try { out.push(JSON.parse(line)); } catch { /* skip */ }
  }
  return out;
}

const tag = (text, name) => {
  const m = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(text);
  return m ? m[1] : null;
};

// What a user line is: a message (from a person, or from another agent or
// the office through hc), a slash command, its output, or nothing to show.
export function userLine(text) {
  const t = String(text || "");
  const name = tag(t, "command-name");
  if (name != null) return { kind: "cmd", name: name.trim(), args: (tag(t, "command-args") || "").trim() };
  const out = tag(t, "local-command-stdout");
  if (out != null) return { kind: "cmdout", text: stripAnsi(out).trim() };
  if (/^\s*<(local-command-caveat|system-reminder|task-notification|local-command-stderr)>/.test(t)) return null;
  if (/^This session is being continued from a previous conversation/.test(t)) return { kind: "note", text: "The conversation was compacted here." };
  if (/^\[Request interrupted by user/.test(t)) return { kind: "note", text: "Interrupted." };
  const bash = tag(t, "bash-input");
  if (bash != null) return { kind: "cmd", name: `! ${bash.trim()}`, args: "" };
  const bashOut = tag(t, "bash-stdout");
  if (bashOut != null) return { kind: "cmdout", text: stripAnsi(bashOut).trim() };
  const hc = /^\s*<hc from="([^"]*)">([\s\S]*?)<\/hc>\s*$/.exec(t);
  if (hc) return { kind: "user", from: hc[1], text: hc[2].trim() };
  const clean = t.replace(/<pasted_content[^>]*>[\s\S]*?<\/pasted_content>/g, "[pasted text]").trim();
  return clean ? { kind: "user", from: null, text: clean } : null;
}

// Events → the chat's items. Steps in a row (tool calls) make one group;
// each result goes to its step by id. Kept to the last `max` items.
export function chatItems(events, max = 160) {
  const items = [];
  const steps = new Map();
  let group = null;
  for (const e of events || []) {
    if (e.k === "tool") {
      if (!group) { group = { kind: "steps", steps: [] }; items.push(group); }
      const step = { id: e.id, name: e.name, input: e.input || {}, result: null, error: false, done: false };
      group.steps.push(step);
      steps.set(e.id, step);
      continue;
    }
    if (e.k === "result") {
      const step = steps.get(e.id);
      if (step) { step.result = e.text || ""; step.error = !!e.error; step.done = true; }
      continue;
    }
    if (e.k === "text") { group = null; items.push({ kind: "text", text: e.text }); continue; }
    if (e.k === "user") {
      const u = userLine(e.text);
      if (!u) continue;
      if (u.kind === "cmdout") {
        const last = items[items.length - 1];
        if (last && last.kind === "cmd" && !last.out) last.out = u.text;
        else if (u.text) items.push({ kind: "note", text: u.text });
        continue;
      }
      group = null;
      items.push({ ...u, ts: e.ts || null });
    }
  }
  return items.length > max ? items.slice(-max) : items;
}

const base = (p) => String(p || "").split("/").filter(Boolean).pop() || String(p || "");
const firstLine = (s) => String(s || "").split("\n")[0];

// One step's row: a verb, what it acted on and a note.
export function stepLabel(step) {
  const i = step.input || {};
  const n = step.name || "";
  if (n === "Bash") return { verb: "Ran", what: String(i.command || "").replace(/^\s*cd\s+("[^"]*"|'[^']*'|\S+)\s*(?:;|&&|\n)\s*/, "").split("\n")[0], meta: i.description || "" };
  if (n === "Read") return { verb: "Read", what: base(i.file_path), meta: "" };
  if (n === "Edit" || n === "MultiEdit") return { verb: "Edited", what: base(i.file_path), meta: i.edits ? `${i.edits} edits` : "" };
  if (n === "Write") return { verb: "Wrote", what: base(i.file_path), meta: "" };
  if (n === "NotebookEdit") return { verb: "Edited", what: base(i.notebook_path), meta: "" };
  if (n === "Grep") return { verb: "Searched", what: i.pattern || "", meta: i.path ? base(i.path) : "" };
  if (n === "Glob") return { verb: "Listed", what: i.pattern || "", meta: "" };
  if (n === "WebFetch") return { verb: "Fetched", what: i.url || "", meta: "" };
  if (n === "WebSearch") return { verb: "Searched", what: i.query || "", meta: "the web" };
  if (n === "Task" || n === "Agent") return { verb: "Agent", what: i.description || i.subagent_type || "", meta: "" };
  if (n === "Skill") return { verb: "Skill", what: i.skill || "", meta: i.args || "" };
  if (n === "TodoWrite") return { verb: "To-dos", what: `${(i.todos || []).length} items`, meta: "" };
  if (n === "ToolSearch") return { verb: "Loaded", what: "tools", meta: "" };
  if (n === "AskUserQuestion") return { verb: "Asked", what: "you a question", meta: "" };
  const mcp = /^mcp__(.+?)__(.+)$/.exec(n);
  if (mcp) return { verb: mcp[2].replace(/_/g, " "), what: "", meta: mcp[1].replace(/^claude_ai_/, "").replace(/_/g, " ") };
  return { verb: n, what: "", meta: "" };
}

// What opens under a step: the edit, the command, the to-dos, then what came back.
export function stepDetail(step) {
  const i = step.input || {};
  const parts = [];
  if (step.name === "Bash" && i.command) parts.push(`$ ${i.command}`);
  if ((step.name === "Edit" || step.name === "MultiEdit") && (i.old_string || i.new_string)) {
    const minus = String(i.old_string || "").split("\n").map((l) => `- ${l}`);
    const plus = String(i.new_string || "").split("\n").map((l) => `+ ${l}`);
    parts.push([...minus, ...plus].join("\n"));
  }
  if (step.name === "Write" && i.content) parts.push(String(i.content));
  if (step.name === "TodoWrite") parts.push((i.todos || []).map((t) => `${t.status === "completed" ? "✓" : t.status === "in_progress" ? "▸" : "·"} ${t.content}`).join("\n"));
  if ((step.name === "Task" || step.name === "Agent") && i.prompt) parts.push(String(i.prompt));
  if (step.result && step.name !== "Edit" && step.name !== "Write" && step.name !== "TodoWrite") parts.push(step.result);
  else if (step.error && step.result) parts.push(step.result);
  const text = parts.filter(Boolean).join("\n\n").trim();
  return text.length > 4000 ? `${text.slice(0, 4000)}…` : text;
}

const MODES = [
  [/⏸\s*plan mode on/i, "plan", "Plan"],
  [/⏵⏵\s*accept edits on/i, "accept", "Accept edits"],
  [/⏵⏵\s*auto mode on/i, "auto", "Auto"],
  [/⏵⏵\s*bypass permissions on/i, "bypass", "Bypass"],
];

// The footer of Claude Code's screen: its mode, effort and what it is doing.
export function screenFacts(raw) {
  const lines = stripAnsi(String(raw || "")).split("\n");
  const tail = lines.slice(-14).join("\n");
  let mode = { id: "default", label: "Ask first" };
  for (const [re, id, label] of MODES) if (re.test(tail)) { mode = { id, label }; break; }
  const effort = /[◐○◑◒◓●]\s*(low|medium|high|xhigh|max)\b[^\n]*\/effort/i.exec(tail);
  let working = null;
  for (let i = lines.length - 1; i >= Math.max(0, lines.length - 20); i -= 1) {
    const m = /^\s*[✻✶✳✢✽·*]\s+([A-Z][\w-]*…)\s*\(([^)]*)\)/.exec(lines[i]);
    if (m) { working = `${m[1]} ${m[2].replace(/\s*·\s*esc to interrupt/i, "")}`.trim(); break; }
  }
  const picker = /Select model/.test(tail) || lines.slice(-30).some((l) => /Select model/.test(l));
  return { mode, effort: effort ? effort[1].toLowerCase() : null, working, picker };
}

// Claude Code's /model menu as rows: { n, label, note, current, cursor }.
export function modelRows(raw) {
  const rows = [];
  for (const line of stripAnsi(String(raw || "")).split("\n")) {
    const m = /^\s*(❯)?\s*(\d+)\.\s+(.+?)\s*$/.exec(line);
    if (!m) continue;
    const [label, ...rest] = m[3].split(/\s{2,}/);
    const note = rest.join(" ").trim();
    rows.push({ n: Number(m[2]), label: label.replace(/\s*✔\s*$/, "").trim(), current: /✔/.test(label), note, cursor: !!m[1], off: /not supported/i.test(note) });
  }
  // Rows it can't pick stay in the list: the cursor walks over them too.
  return rows;
}

// The keys from the menu's cursor to one row, then `s`: "use this session
// only", so a pick here never changes the person's default model.
export function modelKeys(rows, n) {
  const at = rows.findIndex((r) => r.cursor);
  const to = rows.findIndex((r) => r.n === n);
  if (at < 0 || to < 0 || rows[to].off) return null;
  return [...Array(Math.abs(to - at)).fill(to > at ? "down" : "up"), "s"];
}

// Claude Code's own commands the chat lists. `menu`: it opens a menu of its
// own in the terminal, so the chat shows the terminal after sending it.
export const BUILTIN_COMMANDS = [
  { name: "compact", desc: "Summarise the conversation to free up context" },
  { name: "clear", desc: "Start a new conversation" },
  { name: "context", desc: "What is using the context window" },
  { name: "usage", desc: "Plan usage and limits" },
  { name: "review", desc: "Review a pull request" },
  { name: "init", desc: "Write a CLAUDE.md for this project" },
  { name: "status", desc: "Version, model, account" },
  { name: "todos", desc: "The current to-do list" },
  { name: "export", desc: "Export the conversation" },
  { name: "model", desc: "Pick a model (in the terminal)", menu: true },
  { name: "resume", desc: "Go back to an earlier conversation", menu: true },
  { name: "rewind", desc: "Go back to an earlier point", menu: true },
  { name: "config", desc: "Settings", menu: true },
  { name: "permissions", desc: "Allowed and denied tools", menu: true },
  { name: "agents", desc: "Sub-agents", menu: true },
  { name: "mcp", desc: "MCP servers", menu: true },
  { name: "hooks", desc: "Hooks", menu: true },
  { name: "memory", desc: "Edit memory files", menu: true },
  { name: "help", desc: "Help", menu: true },
];

// The word being completed at the end of the box: "/com" or "@src/ma".
export function completing(text) {
  const t = String(text || "");
  const slash = /^\/([\w:.-]*)$/.exec(t);
  if (slash) return { kind: "command", query: slash[1].toLowerCase() };
  const at = /(^|\s)@([^\s@]*)$/.exec(t);
  if (at) return { kind: "file", query: at[2].toLowerCase(), start: t.length - at[2].length - 1 };
  return null;
}

// The best few matches for a query: prefix first, then anywhere.
export function pick(list, query, key, max = 8) {
  if (!query) return list.slice(0, max);
  const q = query.toLowerCase();
  const starts = [];
  const has = [];
  for (const item of list) {
    const k = String(key(item)).toLowerCase();
    if (k.startsWith(q) || k.split("/").pop().startsWith(q)) starts.push(item);
    else if (k.includes(q)) has.push(item);
    if (starts.length >= max) break;
  }
  return [...starts, ...has].slice(0, max);
}
