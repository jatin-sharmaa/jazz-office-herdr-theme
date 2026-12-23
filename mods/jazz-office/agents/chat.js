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
// Images the chat pastes go into the message as "[image: /path.png]", and
// Claude reads the file. In a bubble they show as a count, not the path.
const IMAGE_MARK = /\[image: ([^\]\n]+?\.(?:png|jpe?g|gif|webp))\]/gi;

export function splitImages(text) {
  let images = 0;
  const t = String(text || "").replace(IMAGE_MARK, () => { images += 1; return ""; }).replace(/\n{3,}/g, "\n\n").trim();
  return { text: t, images };
}

export const imageMarks = (paths) => (paths || []).map((p) => `[image: ${p}]`).join("\n");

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
  const pasted = t.replace(/<pasted_content[^>]*>[\s\S]*?<\/pasted_content>/g, "[pasted text]").trim();
  const { text: clean, images } = splitImages(pasted);
  if (images) return { kind: "user", from: null, text: clean, images };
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
      const images = Number(e.images) || 0;
      if (!u || u.kind !== "user") {
        // The text was a reminder or empty: its images go with your message
        // just before, or show on their own.
        if (images) {
          const last = items[items.length - 1];
          if (last && last.kind === "user" && !last.from && last.ts === (e.ts || null)) last.images = (last.images || 0) + images;
          else { group = null; items.push({ kind: "user", text: "", images, ts: e.ts || null }); }
        }
        if (!u) continue;
      }
      if (u.kind === "cmdout") {
        const last = items[items.length - 1];
        if (last && last.kind === "cmd" && !last.out) last.out = u.text;
        else if (u.text) items.push({ kind: "note", text: u.text });
        continue;
      }
      group = null;
      items.push({ ...u, ts: e.ts || null, ...(images && u.kind === "user" ? { images: (u.images || 0) + images } : {}) });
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

// An edit as diff lines: removed (-), added (+) and a little unchanged
// context (" ") where the old and new text agree at the start or the end.
const DIFF_MAX = 240;
const CONTEXT = 2;

function diffPair(oldText, newText) {
  const a = String(oldText || "").split("\n");
  const b = String(newText || "").split("\n");
  if (!oldText) return b.map((text) => ({ sign: "+", text }));
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head += 1;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail += 1;
  const ctx = (lines) => lines.map((text) => ({ sign: " ", text }));
  return [
    ...ctx(a.slice(Math.max(0, head - CONTEXT), head)),
    ...a.slice(head, a.length - tail).map((text) => ({ sign: "-", text })),
    ...b.slice(head, b.length - tail).map((text) => ({ sign: "+", text })),
    ...ctx(a.slice(a.length - tail, a.length - tail + CONTEXT)),
  ];
}

export function stepDiff(step) {
  const i = (step && step.input) || {};
  let lines = null;
  if (step?.name === "Edit" && (i.old_string != null || i.new_string != null)) lines = diffPair(i.old_string, i.new_string);
  else if (step?.name === "MultiEdit" && Array.isArray(i.edits)) {
    lines = [];
    i.edits.forEach((e, n) => {
      if (n > 0) lines.push({ sign: "…", text: "" });
      lines.push(...diffPair(e.old_string, e.new_string));
    });
  } else if (step?.name === "Write" && typeof i.content === "string") lines = diffPair("", i.content);
  if (!lines) return null;
  const added = lines.filter((l) => l.sign === "+").length;
  const removed = lines.filter((l) => l.sign === "-").length;
  const more = Math.max(0, lines.length - DIFF_MAX);
  return { lines: lines.slice(0, DIFF_MAX), added, removed, more };
}

// Claude asking with choices (AskUserQuestion), read off its screen: the
// transcript has the question only once it is answered. One question shows
// at a time, under a row of tabs when there are several:
//   ←  ☒ Colour  ☐ Toppings  ✔ Submit  →
//   Which toppings?
//   ❯ 1. [✔] Cheese
//          Melted mozzarella
//     2. [ ] Olives
//     3. [ ] Type something
//        Submit
//   Enter to select · Tab/Arrow keys to navigate · Esc to cancel
// and at the end a review: "Ready to submit your answers?" 1. Submit answers.
const Q_FOOT = /Enter to select\s*·/;
const Q_TAB = /([☐☒])\s+([^☐☒✔←→]+?)(?=\s{2,}|\s*[☐☒✔→]|\s*$)/gu;
const Q_ROW = /^(\s*)(❯\s*)?(\d+)\.\s+(?:\[([ ✔✓x])\]\s+)?(.*?)\s*$/u;
const Q_OWN = /^(?:type something|chat about this)\.?$/i;

export function screenQuestion(raw) {
  const lines = stripAnsi(String(raw || "")).split("\n").map((l) => l.replace(/\s+$/, ""));
  let foot = -1;
  for (let n = lines.length - 1; n >= Math.max(0, lines.length - 12); n -= 1) if (Q_FOOT.test(lines[n])) { foot = n; break; }
  const reviewAt = lines.findLastIndex((l) => /Ready to submit your answers\?/.test(l));
  if (reviewAt >= 0 && lines.slice(reviewAt).some((l) => /^\s*(?:❯\s*)?1\.\s*Submit answers/.test(l))) {
    const start = lines.findLastIndex((l, n) => n < reviewAt && /Review your answers/.test(l));
    const summary = [];
    for (const l of lines.slice(start + 1, reviewAt)) {
      const q = /^\s*●\s+(.*)$/.exec(l);
      const a = /^\s*→\s+(.*)$/.exec(l);
      if (q) summary.push({ question: q[1].trim(), answer: "" });
      else if (a && summary.length) summary[summary.length - 1].answer = a[1].trim();
    }
    return { review: true, summary, fp: `review:${JSON.stringify(summary)}` };
  }
  if (foot < 0) return null;
  // The tabs (or the single question's ☐ header), then the question, then rows.
  let tabsAt = -1;
  for (let n = foot - 1; n >= Math.max(0, foot - 40); n -= 1) if (/^\s*(?:←\s+)?[☐☒]\s+\S/u.test(lines[n])) { tabsAt = n; break; }
  if (tabsAt < 0) return null;
  const tabs = [...lines[tabsAt].matchAll(Q_TAB)].map((m) => ({ done: m[1] === "☒", label: m[2].trim() }));
  const options = [];
  let submitAt = -1;
  let col = null;
  const question = [];
  for (let n = tabsAt + 1; n < foot; n += 1) {
    const l = lines[n];
    if (/^\s*─{6,}/.test(l)) continue;
    const row = Q_ROW.exec(l);
    if (row) {
      const label = row[5].trim();
      if (Q_OWN.test(label)) { col = null; continue; }
      options.push({ n: Number(row[3]), label, description: "", checked: row[4] != null ? row[4] !== " " : null, row: options.length });
      col = row[1].length;
      continue;
    }
    if (!l.trim()) continue;
    if (!options.length) { question.push(l.trim()); continue; }
    if (/^\s*(?:❯\s*)?(?:Submit|Next)\s*$/.test(l)) { submitAt = n; col = null; continue; }
    if (col != null && l.length - l.trimStart().length > col) {
      const o = options[options.length - 1];
      o.description = `${o.description} ${l.trim()}`.trim();
    }
  }
  if (!question.length || !options.length) return null;
  const multi = options.some((o) => o.checked != null);
  // Where Submit sits among the rows, for walking the cursor there: after
  // the numbered rows above it, "Type something" included.
  const rowsAbove = submitAt < 0 ? 0 : lines.slice(tabsAt + 1, submitAt).filter((l) => Q_ROW.test(l)).length;
  const cursorRow = (() => {
    for (let n = tabsAt + 1; n < foot; n += 1) {
      const m = Q_ROW.exec(lines[n]);
      if (m && m[2]) return Number(m[3]) - 1;
      if (/^\s*❯\s*(?:Submit|Next)\s*$/.test(lines[n])) return rowsAbove;
    }
    return 0;
  })();
  const text = question.join(" ");
  return {
    review: false,
    question: text,
    tabs,
    multi,
    options: options.map(({ n, label, description, checked }) => ({ n, label, description, checked: !!checked })),
    cursorRow,
    submitRow: multi && submitAt >= 0 ? rowsAbove : null,
    fp: `${text}\n${options.map((o) => o.label).join("\n")}`,
  };
}

// The keys for an answer to the question on screen. Pick one: its number
// (Claude moves on by itself). Pick any: the numbers whose tick should
// change, then the cursor walked down to Submit and Enter.
export function answerKeys(q, chosen) {
  if (!q || q.review) return null;
  const want = new Set((chosen || []).filter((n) => q.options.some((o) => o.n === n)));
  if (!q.multi) {
    if (want.size !== 1) return null;
    const n = [...want][0];
    return n >= 1 && n <= 9 ? [String(n)] : null;
  }
  if (q.submitRow == null) return null;
  const flips = q.options.filter((o) => o.checked !== want.has(o.n)).map((o) => o.n);
  if (flips.some((n) => n < 1 || n > 9)) return null;
  const steps = q.submitRow - q.cursorRow;
  return [...flips.map(String), ...Array(Math.abs(steps)).fill(steps > 0 ? "down" : "up"), "enter"];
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
  // Only under the menu's title: a numbered list in the conversation above
  // would otherwise count as rows, and the cursor walk would miss.
  const lines = stripAnsi(String(raw || "")).split("\n");
  const top = lines.findLastIndex((l) => /Select model/.test(l));
  for (const line of top < 0 ? lines : lines.slice(top + 1)) {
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
