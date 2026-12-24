// The chat: the focused Claude agent as a conversation in place of its
// terminal (role `chat`, draw/chat.js). It reads the session transcript
// (agents/chat-read.pl) and the agent's screen, and types into the agent as
// the person would. The terminal keeps running underneath: the rail swaps
// the two in the `office-view` stack (syncChatView).
import { exec, hc, appHome, shared, focused, layoutOptions, checking, run, layout } from "herdr";
import { agents, panes, demoOn } from "../core/source.js";
import { readAsk } from "../agents/ask.js";
import { deliverAsPerson, deliverChatKeys, deliverKeys, deliverAnswerKeys } from "../agents/send.js";
import { parseChatRead, parseLines, chatItems, screenFacts, modelRows, modelKeys, BUILTIN_COMMANDS, completing, pick, screenQuestion, answerKeys, splitImages, imageMarks } from "../agents/chat.js";
import { modelName } from "../agents/transcript.js";
import { setLayoutOption } from "./layout.js";
import { VIEW_ID, CHAT_ID, TERM_ID, chatStack } from "../core/collapse.js";

const READER = () => `${appHome()}/mods/jazz-office/agents/chat-read.pl`;
// Images pasted into the chat: saved here, kept a week.
const IMAGES = () => `${appHome()}/data/chat-images`;
const CLIPBOARD_PNG = [
  "on run argv",
  "set d to the clipboard as «class PNGf»",
  "set fh to open for access (POSIX file (item 1 of argv)) with write permission",
  "set eof fh to 0",
  "write d to fh",
  "close access fh",
  "end run",
];
const isClaude = (a) => !!a && (a.app === "claude-code" || a.program?.key === "claude");
const MAX_EVENTS = 4000;
const PENDING_MS = 90000;
// A read that has not come back by then is given up on.
const READ_STUCK_MS = 20000;
const within = (promise, ms) => Promise.race([promise, new Promise((_ok, fail) => setTimeout(() => fail(new Error("timed out")), ms))]);

// The Claude agent the chat follows: the focused terminal, when it is one.
export function chatTarget() {
  let address = null;
  try { address = focused()?.terminal || null; } catch { address = null; }
  if (!address || /[^A-Za-z0-9_-]/.test(address)) return null;
  const agent = agents().find((a) => a.address === address);
  return isClaude(agent) ? agent : null;
}

// Chat or Terminal: the layout option, chat by default.
export const chatWanted = () => layoutOptions().agent_view !== "terminal";

export class Chat {
  // ---- the rail: which of the two the stack shows ----

  // Rail copy, every 300ms. The layout needs the `office-view` stack (a
  // personal layout from before it is given one once), then the stack shows
  // the chat while the focused agent is Claude and Chat is chosen.
  syncChatView() {
    if (checking()) return;
    let root = null;
    try { root = layout(); } catch { return; }
    if (!chatStack(root, "has")) {
      if (Date.now() - (this.chatStackTried || 0) < 5000) return;
      this.chatStackTried = Date.now();
      const tree = chatStack(root, "add");
      if (tree) run("layout.set", { layout: tree });
      return;
    }
    const want = !demoOn() && chatWanted() && !!chatTarget() ? CHAT_ID : TERM_ID;
    if (this.chatShows === want) return;
    this.chatShows = want;
    run("layout.select", { stack: VIEW_ID, child: want });
  }

  // ---- the chat copy: reading ----

  // Chat copy, every second: the transcript's new lines and the screen.
  watchChat(cx) {
    if (checking() || demoOn()) return;
    const agent = chatTarget();
    if (!agent) return;
    const address = agent.address;
    // Before the busy check: a read that never comes back must not keep the
    // chat on the agent it was reading (chatSwitch drops it with the token).
    if (address !== this.chatAddr) { this.chatSwitch(address); cx.notify(); }
    // Not blocked any more: no question card, whatever the last read saw.
    if (agent.status !== "blocked" && (this.chatAsk || this.chatQuestion)) {
      this.chatAsk = null; this.chatQuestion = null; this.chatTrust = null; this.chatScreenKey = null;
      cx.notify();
    }
    if (this.chatReading && Date.now() - (this.chatReadAt || 0) < READ_STUCK_MS) return;
    if (this.chatReading) this.chatToken = {};
    const cwd = panes().find((p) => p && p.terminal === address)?.cwd || "";
    this.chatCwd = cwd;
    // Another Claude agent in the same folder: its newest transcript could
    // be theirs, so only the office hook's note for this terminal counts.
    const crowded = !!cwd && agents().some((a) => a.address !== address && isClaude(a) && panes().some((p) => p && p.terminal === a.address && p.cwd === cwd));
    this.chatReading = true;
    this.chatReadAt = Date.now();
    const token = this.chatToken;
    cx.spawn(async (cx2) => {
      let changed = false;
      try {
        const r = await exec("/usr/bin/perl", [READER(), "read", `${appHome()}/claude-status`, address, cwd, String(this.chatOff || 0), this.chatPath || "", "", crowded ? "1" : ""], { timeout: 8000 });
        if (token !== this.chatToken) return;
        const { head, events } = parseChatRead(r?.stdout);
        if (head && !head.none) {
          if (head.reset || head.path !== this.chatPath) { this.chatEvents = []; this.chatCut = !!head.cut; changed = true; }
          this.chatPath = head.path;
          this.chatVia = head.via;
          this.chatOff = head.off;
          if (events.length) {
            this.chatEvents = (this.chatEvents || []).concat(events);
            if (this.chatEvents.length > MAX_EVENTS) { this.chatEvents = this.chatEvents.slice(-MAX_EVENTS); this.chatCut = true; }
            changed = true;
          }
        } else if (head && head.none && this.chatPath) {
          this.chatPath = null; this.chatEvents = []; changed = true;
        }
        if (!this.chatLoaded) { this.chatLoaded = true; changed = true; }
        if (changed) this.chatRebuild();
        const screen = await within(hc(["read", address, "--lines", "60"]), 8000);
        if (token !== this.chatToken) return;
        const raw = (screen && screen.stdout) || "";
        const facts = screenFacts(raw);
        const blocked = agents().find((a) => a.address === address)?.status === "blocked";
        // A question with choices; else a yes/no prompt. Both off its screen.
        const question = blocked ? screenQuestion(raw) : null;
        const ask = blocked && !question ? readAsk(raw) : null;
        const key = JSON.stringify([facts, ask && ask.fp, ask && ask.ask, question && question.fp, question && question.cursorRow]);
        if (key !== this.chatScreenKey) { this.chatScreenKey = key; changed = true; }
        this.chatScreen = facts;
        if ((question && question.fp) !== (this.chatQuestion && this.chatQuestion.fp)) {
          this.chatPicks = question && !question.review ? question.options.filter((o) => o.checked).map((o) => o.n) : [];
        }
        this.chatQuestion = question;
        this.chatAsk = ask && ask.ask ? ask : null;
        if (!this.chatAsk) this.chatTrust = null;
      } catch {
        /* the next second reads again */
      } finally {
        // Only this read's own flag: an older one dropped by chatSwitch or
        // the stuck check must not clear the read that replaced it.
        if (token === this.chatToken) this.chatReading = false;
      }
      if (changed) cx2.notify();
    });
  }

  // Another agent: start over, and give its box the keyboard.
  chatSwitch(address) {
    this.chatAddr = address;
    this.chatToken = {};
    this.chatPath = null;
    this.chatOff = 0;
    this.chatEvents = [];
    this.chatItems = [];
    this.chatCut = false;
    this.chatScreen = null;
    this.chatScreenKey = null;
    this.chatAsk = null;
    this.chatQuestion = null;
    this.chatPicks = [];
    this.chatTrust = null;
    this.chatOpen = new Set();
    this.chatMenu = null;
    this.chatPast = null;
    this.chatPending = [];
    this.chatImages = [];
    this.chatNote = null;
    this.chatReading = false;
    this.chatLoaded = false;
    this.chatStick = true;
    if (this.chatInput) {
      this.chatInput.set_value("");
      try { this.chatInput.focus(); } catch { /* not on screen yet */ }
    }
  }

  chatRebuild() {
    const items = chatItems(this.chatEvents);
    // A message sent from the box shows at once, until the transcript has it.
    const said = new Set(items.filter((i) => i.kind === "user").map((i) => i.text.trim()));
    const now = Date.now();
    this.chatPending = (this.chatPending || []).filter((p) => !said.has(splitImages(p.text).text) && now - p.at < PENDING_MS);
    this.chatItems = items;
    let model = null;
    let title = null;
    for (const e of this.chatEvents) {
      if (e.k === "model") model = e.model;
      if (e.k === "title") title = e.text;
    }
    this.chatModelId = model;
    this.chatTitle = title;
    // Follow the end while it was in view (or after sending); a person
    // reading further up is left where they are.
    if (this.chatStick || this.chatAtEnd()) this.chatScrollPending = true;
    this.chatStick = false;
    this.chatLoaded = true;
  }

  // Whether the list was at its end: new lines then keep it there.
  chatAtEnd() {
    const s = this.chatScroll;
    if (!s) return true;
    try {
      return s.offset().y + s.viewport_size().height >= s.content_size().height - 40;
    } catch {
      return true;
    }
  }

  chatModelLabel() {
    const name = modelName(this.chatModelId) || "Model";
    const effort = this.chatScreen?.effort;
    return effort ? `${name} · ${effort}` : name;
  }

  // ---- typing ----

  chatCan() { return shared("office.allowSend") === true; }

  chatSay(text, cx) {
    this.chatNote = text;
    if (cx) cx.notify();
  }

  // Enter or the send button. An open completion list takes the first
  // match instead; a command that opens a menu of its own shows the terminal.
  chatSubmit(cx) {
    const text = String(this.chatInput?.value() || "");
    const list = this.chatCompletions();
    if (list && list.items.length) { this.chatComplete(list.items[0], cx); return; }
    const images = this.chatImages || [];
    if (!text.trim() && !images.length) return;
    if (images.length && /^\//.test(text.trim())) { this.chatSay("A command can't carry images: send them with a message.", cx); return; }
    this.chatImages = [];
    this.chatSend([text.trim(), imageMarks(images)].filter(Boolean).join("\n\n"), cx);
  }

  // ▣: the image on the clipboard, saved as a file the message points to
  // (Claude reads it). Copy a screenshot first (Cmd-Ctrl-Shift-4).
  chatPasteImage(cx) {
    if (!cx || this.chatPasting) return;
    if ((this.chatImages || []).length >= 5) { this.chatSay("Five images at most in one message.", cx); return; }
    this.chatPasting = true;
    cx.notify();
    cx.spawn(async (cx2) => {
      try {
        const dir = IMAGES();
        try { await exec("/bin/mkdir", ["-p", dir], { timeout: 5000 }); } catch { /* osascript says */ }
        const file = `${dir}/paste-${Date.now()}.png`;
        let r = null;
        try { r = await exec("/usr/bin/osascript", [...CLIPBOARD_PNG.flatMap((l) => ["-e", l]), file], { timeout: 10000 }); } catch { r = null; }
        if (!r || r.code !== 0) { this.chatNote = "No image on the clipboard: copy a screenshot first (Cmd-Ctrl-Shift-4)."; return; }
        this.chatImages = [...(this.chatImages || []), file];
        this.chatNote = null;
        try { this.chatInput?.focus(); } catch { /* fine */ }
        // Our own folder only: pastes older than a week go.
        exec("/usr/bin/find", [dir, "-name", "paste-*.png", "-mtime", "+7", "-delete"], { timeout: 5000 }).catch(() => {});
      } finally {
        this.chatPasting = false;
        cx2.notify();
      }
    });
  }

  chatDropImage(i, cx) {
    this.chatImages = (this.chatImages || []).filter((_p, n) => n !== i);
    cx.notify();
  }

  chatSend(text, cx, { clearBox = true } = {}) {
    const address = this.chatAddr;
    if (!address || !cx) return;
    if (!this.chatCan()) { this.chatSay("Sending is off in this layout: type in the terminal.", cx); return; }
    if (this.chatAsk || this.chatQuestion) { this.chatSay("It is waiting on the question above: answer that first.", cx); return; }
    if (this.chatSending) return;
    const command = /^\/([\w:.-]+)/.exec(text);
    const builtin = command ? BUILTIN_COMMANDS.find((c) => c.name === command[1]) : null;
    this.chatSending = true;
    if (clearBox && this.chatInput) this.chatInput.set_value("");
    if (!command) this.chatPending = [...(this.chatPending || []), { text, at: Date.now() }];
    this.chatStick = true;
    this.chatNote = null;
    cx.notify();
    cx.spawn(async (cx2) => {
      try {
        const r = await deliverAsPerson(exec, address, text, this.chatCan());
        if (!r.ok) {
          this.chatPending = (this.chatPending || []).filter((p) => p.text !== text);
          if (clearBox && this.chatInput && !this.chatInput.value()) this.chatInput.set_value(text);
          this.chatNote = r.waiting ? "It is waiting on a question: answer that first." : `Couldn't send it${r.error ? `: ${r.error}` : "."}`;
        } else if (builtin?.menu) {
          setLayoutOption("agent_view", "terminal");
          this.chatNote = null;
        }
      } finally {
        this.chatSending = false;
        cx2.notify();
      }
    });
  }

  chatKeys(keys, cx, then) {
    const address = this.chatAddr;
    if (!address || !cx) return;
    if (!this.chatCan()) { this.chatSay("Sending is off in this layout: use the terminal.", cx); return; }
    cx.spawn(async (cx2) => {
      const r = await deliverChatKeys((args) => hc(args), address, keys, this.chatCan());
      if (!r.ok) this.chatNote = "Couldn't press that key.";
      if (then) then(r.ok);
      cx2.notify();
    });
  }

  chatStop(cx) { this.chatKeys(["esc"], cx); }

  chatNextMode(cx) {
    if (this.chatAsk || this.chatQuestion) { this.chatSay("Answer the question first.", cx); return; }
    this.chatKeys(["shift+tab"], cx);
  }

  // ---- the model: Claude Code's own /model menu, picked for this session ----

  chatOpenModels(cx) {
    const address = this.chatAddr;
    if (!address || !cx) return;
    if (this.chatAsk || this.chatQuestion) { this.chatSay("Answer the question first.", cx); return; }
    if (agents().find((a) => a.address === address)?.status === "working") { this.chatSay("Change the model once it has stopped working.", cx); return; }
    if (!this.chatCan()) { this.chatSay("Sending is off in this layout: type /model in the terminal.", cx); return; }
    this.chatMenu = { kind: "model", rows: null };
    cx.notify();
    cx.spawn(async (cx2) => {
      const r = await deliverAsPerson(exec, address, "/model", true);
      let rows = [];
      for (let i = 0; r.ok && i < 6 && !rows.length; i += 1) {
        await new Promise((done) => setTimeout(done, 350));
        const screen = await hc(["read", address, "--lines", "40"]);
        rows = modelRows(screen?.stdout);
      }
      if (this.chatMenu?.kind !== "model") return;
      if (!rows.length) {
        this.chatMenu = null;
        this.chatNote = "Couldn't read the model menu: pick it in the terminal.";
      } else this.chatMenu = { kind: "model", rows };
      cx2.notify();
    });
  }

  // Mid-conversation Claude Code asks once more ("Switch model? … the full
  // history gets re-read"): that costs tokens, so the chat asks you too.
  chatPickModel(n, cx) {
    const rows = this.chatMenu?.rows || [];
    const row = rows.find((r) => r.n === n);
    const keys = modelKeys(rows, n);
    this.chatMenu = null;
    if (!keys) { this.chatKeys(["esc"], cx); this.chatSay("That model can't be picked here.", cx); return; }
    const address = this.chatAddr;
    this.chatKeys(keys, cx, (ok) => {
      if (!ok) return;
      cx.spawn(async (cx2) => {
        for (let i = 0; i < 5; i += 1) {
          await new Promise((done) => setTimeout(done, 300));
          const screen = await hc(["read", address, "--lines", "20"]);
          if (/Switch model\?/.test(screen?.stdout || "")) {
            this.chatMenu = { kind: "switch", label: row?.label || "that model" };
            cx2.notify();
            return;
          }
        }
      });
    });
  }

  chatConfirmSwitch(yes, cx) {
    this.chatMenu = null;
    this.chatKeys(yes ? ["enter"] : ["down", "enter", "esc"], cx);
  }

  // Closes the chat's menu; the model menu is also closed in the agent.
  chatCloseMenu(cx) {
    const was = this.chatMenu;
    this.chatMenu = null;
    if (was?.kind === "model") this.chatKeys(["esc"], cx);
    else if (was?.kind === "switch") this.chatConfirmSwitch(false, cx);
    else if (cx) cx.notify();
  }

  // ---- new chat and earlier conversations ----

  chatNew(cx) {
    if (this.chatMenu?.kind !== "clear") { this.chatMenu = { kind: "clear" }; cx.notify(); return; }
    this.chatMenu = null;
    this.chatSend("/clear", cx, { clearBox: false });
  }

  chatOpenHistory(cx) {
    if (!this.chatCwd || !cx) return;
    this.chatMenu = { kind: "history", rows: null };
    cx.notify();
    cx.spawn(async (cx2) => {
      let rows = [];
      try {
        const r = await exec("/usr/bin/perl", [READER(), "list", this.chatCwd], { timeout: 8000 });
        rows = parseLines(r?.stdout);
      } catch { rows = []; }
      if (this.chatMenu?.kind === "history") this.chatMenu = { kind: "history", rows };
      cx2.notify();
    });
  }

  // An earlier conversation, read only, in place of the live one.
  chatShowPast(path, title, cx) {
    this.chatMenu = null;
    if (!path || path === this.chatPath) { this.chatPast = null; cx.notify(); return; }
    this.chatPast = { path, title, items: null };
    cx.notify();
    cx.spawn(async (cx2) => {
      try {
        const r = await exec("/usr/bin/perl", [READER(), "read", `${appHome()}/claude-status`, this.chatAddr || "x", this.chatCwd || "", "0", "", path], { timeout: 8000 });
        const { events, head } = parseChatRead(r?.stdout);
        if (this.chatPast?.path === path) this.chatPast = { path, title, items: chatItems(events), cut: !!head?.cut };
      } catch {
        if (this.chatPast?.path === path) this.chatPast = { path, title, items: [] };
      }
      cx2.notify();
    });
  }

  chatBackToLive(cx) {
    this.chatPast = null;
    this.chatStick = true;
    cx.notify();
  }

  // ---- the box's helpers: + and / and completion ----

  chatInsert(prefix, cx) {
    if (!this.chatInput) return;
    const now = String(this.chatInput.value() || "");
    const next = prefix === "/" ? (now.startsWith("/") ? now : "/") : `${now}${now && !/\s$/.test(now) ? " " : ""}@`;
    this.chatInput.set_value(next);
    try { this.chatInput.focus(); } catch { /* fine */ }
    if (prefix === "@") this.chatLoadFiles(cx);
    cx.notify();
  }

  // What the box is completing, with its matches: { kind, items }.
  chatCompletions() {
    if (!this.chatInput) return null;
    const c = completing(this.chatInput.value());
    if (!c) return null;
    if (c.kind === "command") {
      const custom = (this.chatCommands && this.chatCommands.cwd === this.chatCwd ? this.chatCommands.list : []) || [];
      const all = [...custom.map((x) => ({ name: x.name, desc: x.desc || (x.skill ? "Skill" : "Command"), where: x.where })), ...BUILTIN_COMMANDS];
      return { kind: "command", items: pick(all, c.query, (x) => x.name) };
    }
    const files = this.chatFiles && this.chatFiles.cwd === this.chatCwd ? this.chatFiles.list : null;
    return { kind: "file", items: files ? pick(files, c.query, (x) => x, 8).map((p) => ({ name: p })) : [], loading: !files };
  }

  chatComplete(item, cx) {
    if (!this.chatInput || !item) return;
    const text = String(this.chatInput.value() || "");
    const c = completing(text);
    if (!c) return;
    if (c.kind === "command") this.chatInput.set_value(`/${item.name} `);
    else this.chatInput.set_value(`${text.slice(0, c.start)}@${item.name} `);
    try { this.chatInput.focus(); } catch { /* fine */ }
    cx.notify();
  }

  // On every change of the box: load what its completion needs.
  chatTyped(cx) {
    const c = completing(this.chatInput?.value());
    if (c?.kind === "file") this.chatLoadFiles(cx);
    if (c?.kind === "command") this.chatLoadCommands(cx);
    cx.notify();
  }

  chatLoadFiles(cx) {
    const cwd = this.chatCwd;
    if (!cwd || (this.chatFiles && this.chatFiles.cwd === cwd && Date.now() - this.chatFiles.at < 60000) || this.chatFilesLoading) return;
    this.chatFilesLoading = true;
    cx.spawn(async (cx2) => {
      let list = [];
      try {
        const r = await exec("git", ["-C", cwd, "ls-files", "--cached", "--others", "--exclude-standard"], { timeout: 8000 });
        list = String(r?.stdout || "").split("\n").filter(Boolean).slice(0, 20000);
      } catch { list = []; }
      this.chatFiles = { cwd, list, at: Date.now() };
      this.chatFilesLoading = false;
      cx2.notify();
    });
  }

  chatLoadCommands(cx) {
    const cwd = this.chatCwd;
    if (!cwd || (this.chatCommands && this.chatCommands.cwd === cwd && Date.now() - this.chatCommands.at < 60000) || this.chatCommandsLoading) return;
    this.chatCommandsLoading = true;
    cx.spawn(async (cx2) => {
      let list = [];
      try {
        const r = await exec("/usr/bin/perl", [READER(), "commands", cwd], { timeout: 8000 });
        list = parseLines(r?.stdout);
      } catch { list = []; }
      this.chatCommands = { cwd, list, at: Date.now() };
      this.chatCommandsLoading = false;
      cx2.notify();
    });
  }

  // ---- steps and the question ----

  chatToggleStep(id, cx) {
    if (!this.chatOpen) this.chatOpen = new Set();
    if (this.chatOpen.has(id)) this.chatOpen.delete(id);
    else this.chatOpen.add(id);
    this.chatStick = false;
    cx.notify();
  }

  // Yes / No / Always on the question card: the same keys and the same
  // check as the card and Needs you (the screen is read again right before
  // sending, and nothing goes if the prompt changed). Always takes a second
  // press.
  chatAnswer(kind, cx) {
    const address = this.chatAddr;
    const ask = this.chatAsk;
    if (!address || !ask || !cx) return;
    if (!this.chatCan()) { this.chatSay("Sending is off in this layout: answer in the terminal.", cx); return; }
    if (kind === "always" && !this.chatTrust) {
      if (!ask.choice?.always) { this.chatSay("This question has no \"don't ask again\".", cx); return; }
      this.chatTrust = { fp: ask.fp, label: ask.choice.always.label };
      cx.notify();
      return;
    }
    if (this.chatAnswering) return;
    this.chatAnswering = true;
    cx.notify();
    cx.spawn(async (cx2) => {
      try {
        let live = null;
        try { live = await this.liveChoice(address, ask.fp, ask.choice); } catch { live = null; }
        if (!live) { this.chatNote = "The question changed, so nothing was sent."; if (this.chatAsk === ask) this.chatAsk = null; return; }
        let keys = null;
        if (kind === "always") {
          const armed = this.chatTrust;
          keys = live.always && armed && live.always.label === armed.label ? live.always.keys : null;
        } else keys = kind === "approve" ? live.approve : live.deny;
        if (!keys) { this.chatNote = "The question changed, so nothing was sent."; return; }
        const r = await deliverKeys((args) => hc(args), address, keys, this.chatCan());
        this.chatNote = r.ok ? null : "Couldn't answer it.";
        if (r.ok) this.chatAnswered = { fp: ask.fp, what: kind === "approve" ? "Yes" : kind === "deny" ? "No" : "Always", at: Date.now() };
      } finally {
        this.chatTrust = null;
        this.chatAnswering = false;
        cx2.notify();
      }
    });
  }

  // A choice on the question card. Pick one: sent at once. Pick any:
  // ticked here, sent with Next.
  chatPick(n, cx) {
    const q = this.chatQuestion;
    if (!q || q.review || this.chatAnswering) return;
    if (!q.multi) { this.chatSendAnswer([n], cx); return; }
    const now = this.chatPicks || [];
    this.chatPicks = now.includes(n) ? now.filter((x) => x !== n) : [...now, n];
    cx.notify();
  }

  // Type the answer: the screen is read again first, and nothing goes
  // unless the same question is still there.
  chatSendAnswer(chosen, cx) {
    const address = this.chatAddr;
    const q = this.chatQuestion;
    if (!address || !q || !cx || this.chatAnswering) return;
    if (!this.chatCan()) { this.chatSay("Sending is off in this layout: answer in the terminal.", cx); return; }
    const keys = q.review ? ["1"] : answerKeys(q, chosen);
    if (!keys) { this.chatSay(q.multi ? "Open the terminal to answer this one." : "Pick an answer first.", cx); return; }
    this.chatAnswering = true;
    cx.notify();
    cx.spawn(async (cx2) => {
      try {
        const live = await hc(["read", address, "--lines", "60"]);
        const now = screenQuestion((live && live.stdout) || "");
        if (!now || now.fp !== q.fp || (!q.review && now.cursorRow !== q.cursorRow)) { this.chatNote = "The question changed, so nothing was sent."; if (this.chatQuestion === q) this.chatQuestion = null; return; }
        const r = await deliverAnswerKeys((args) => hc(args), address, keys, this.chatCan());
        this.chatNote = r.ok ? null : "Couldn't answer it.";
        if (r.ok) this.chatQuestion = null;
      } finally {
        this.chatAnswering = false;
        cx2.notify();
      }
    });
  }

  // The Terminal button and Chat: the layout option, so it stays chosen.
  chatShowTerminal() { setLayoutOption("agent_view", "terminal"); }
  chatShowChat() { setLayoutOption("agent_view", "chat"); }
}
