// Standup: pick agents, then either ask them for a status (each answers with
// labels, agents/standup.js) or give them all one job.
//
// The round lives in shared "office.standup" { round, at, asked: [address] },
// so it outlives the dialog: reopening Standup shows the same board, and the
// floor posts a toast once everyone has answered.
import { agents, panes, terminals, spaces, demoOn } from "../core/source.js";
import { shared, setShared, openOverlay, hc, notify } from "herdr";
import { archivedIds } from "../floor/archive.js";
import { castByIndex } from "../floor/identity.js";
import { personName } from "../floor/people.js";
import { answerText, deliver } from "../agents/send.js";
import { askText, answerOf, newRound, screenAfterAsk, summaryText } from "../agents/standup.js";
import { lastWords } from "./home.js";

const FREE = new Set(["idle", "done"]);
const base = (p) => String(p || "").replace(/\/+$/, "").split("/").pop();

export class Standup {
  openStandup() {
    openOverlay({ mod: "jazz-office", props: { role: "standup" }, kind: "dialog", width: 600, height: 620, frame: "none" });
  }

  // Everyone Standup can ask: agents at a desk, not helpers (they report to
  // their parent), not in an archived wing. `free` ones are ticked at first.
  // In wing order (Herdr's space order), each with its wing's id and name.
  standupPeople() {
    const hidden = archivedIds(shared("office.archive"));
    const casts = shared("office.cast") || {};
    const byTerm = new Map(panes().map((p) => [p.terminal, p]));
    const parents = new Map(terminals().map((t) => [t.address, t.parent]));
    const wings = new Map(spaces().map((s, i) => [s.id, { name: s.name || "wing", order: s.index ?? i }]));
    return agents()
      .filter((a) => !hidden.has(a.space) && !parents.get(a.address))
      .map((a) => {
        const pane = byTerm.get(a.address);
        const where = [base(pane?.cwd), pane?.branch].filter(Boolean).join(" · ");
        const wing = wings.get(a.space);
        return { address: a.address, name: personName(a, pane, castByIndex(casts[a.address])), status: a.status, free: FREE.has(a.status), where,
          wing: a.space || "", wingName: wing?.name || a.space_name || "wing", order: wing?.order ?? 999 };
      })
      .sort((x, y) => x.order - y.order);
  }

  standupPicked(people) {
    if (!this.standupPicks) this.standupPicks = new Set(people.filter((p) => p.free).map((p) => p.address));
    const live = new Set(people.map((p) => p.address));
    return people.filter((p) => this.standupPicks.has(p.address) && live.has(p.address) && p.status !== "blocked");
  }

  standupPick(address, cx) {
    if (!this.standupPicks) this.standupPicks = new Set();
    if (this.standupPicks.has(address)) this.standupPicks.delete(address);
    else this.standupPicks.add(address);
    cx.notify();
  }

  // A wing's box: ticks every agent in it that can be asked, or unticks them
  // all when they are all ticked already.
  standupPickWing(wing, cx) {
    if (!this.standupPicks) this.standupPicks = new Set();
    const people = this.standupPeople().filter((p) => p.wing === wing && p.status !== "blocked");
    const all = people.length > 0 && people.every((p) => this.standupPicks.has(p.address));
    for (const p of people) {
      if (all) this.standupPicks.delete(p.address);
      else this.standupPicks.add(p.address);
    }
    cx.notify();
  }

  standupTab(mode, cx) {
    this.standupMode = mode;
    this.standupNew = false;
    this.note = null;
    cx.notify();
  }

  async sendEach(list, text) {
    let sent = 0, waiting = 0;
    for (const p of list) {
      const r = await deliver((args) => hc(args), p.address, text, shared("office.allowSend") === true);
      if (r.ok) sent += 1;
      else if (r.waiting) waiting += 1;
    }
    return { sent, waiting };
  }

  // Give a job: the same line to everyone picked.
  sendStandup(cx) {
    if (shared("office.allowSend") !== true) { this.note = "Sending is off."; cx.notify(); return; }
    const text = answerText(this.replyText);
    if (!text) { this.note = "Write the job first."; cx.notify(); return; }
    const list = this.standupPicked(this.standupPeople());
    if (!list.length) { this.note = "Pick someone first."; cx.notify(); return; }
    cx.spawn(async (cx2) => {
      const { sent, waiting } = await this.sendEach(list, text);
      this.note = waiting ? `Sent to ${sent}. Skipped ${waiting}: waiting on a question.` : `Sent to ${sent}.`;
      cx2.notify();
    });
  }

  // Ask for status: a new round, asked of everyone picked.
  askStatus(cx) {
    if (shared("office.allowSend") !== true || demoOn()) { this.note = "Sending is off."; cx.notify(); return; }
    const list = this.standupPicked(this.standupPeople());
    if (!list.length) { this.note = "Pick someone first."; cx.notify(); return; }
    const round = newRound();
    setShared("office.standup", { round, at: Date.now(), asked: list.map((p) => p.address), told: false });
    this.standupNew = false;
    this.standupSaid = new Map();
    this.note = null;
    cx.spawn(async (cx2) => {
      const { sent, waiting } = await this.sendEach(list, `${askText(round)}\n`);
      if (sent < list.length) this.note = `Asked ${sent} of ${list.length}${waiting ? `; ${waiting} waiting on a question` : ""}.`;
      cx2.notify();
    });
  }

  // The board: one row per agent asked, with its answer when there is one.
  // An agent that answered in words (not the command) shows what it printed
  // after the question, read once it has stopped working.
  standupBoard() {
    const r = shared("office.standup");
    if (!r?.round) return null;
    const byAddr = new Map(terminals().map((t) => [t.address, t]));
    const people = new Map(this.standupPeople().map((p) => [p.address, p]));
    if (!this.standupSaid || this.standupSaidRound !== r.round) { this.standupSaid = new Map(); this.standupSaidRound = r.round; }
    const rows = r.asked.map((address) => {
      const t = byAddr.get(address);
      const p = people.get(address);
      const answer = t ? answerOf(t.labels, r.round) : null;
      const status = p?.status || t?.status || "gone";
      if (!answer && t && status !== "working" && Date.now() - r.at > 8000) this.readStandupScreen(address, r.round);
      return { address, name: p?.name || t?.name || address, where: p?.where || "", status, answer, said: answer ? null : this.standupSaid.get(address) || null, gone: !t,
        wing: p?.wing || "", wingName: p?.wingName || "Gone", order: p?.order ?? 1000 };
    }).sort((x, y) => x.order - y.order);
    return { ...r, rows, answered: rows.filter((x) => x.answer || x.said).length };
  }

  readStandupScreen(address, round) {
    if (!this.standupRead) this.standupRead = new Map();
    const last = this.standupRead.get(address) || 0;
    if (Date.now() - last < 15000) return;
    this.standupRead.set(address, Date.now());
    const said = this.standupSaid;
    hc(["read", String(address), "--lines", "120"]).then((res) => {
      // A read that lands after a new round has started belongs to the old one.
      if (this.standupSaid !== said || this.standupSaidRound !== round) return;
      const after = res && res.code === 0 ? screenAfterAsk(res.stdout, round) : null;
      const words = after ? lastWords(after) : null;
      if (words && !/hc label/.test(words)) said.set(address, words);
    }).catch(() => {});
  }

  // The board's Reply: opens the box under one agent's answer.
  openStandupReply(address, cx) {
    this.standupReplyTo = this.standupReplyTo === address ? null : address;
    this.standupReplyNote = null;
    if (this.standupReplyTo && this.standupReplyInput) {
      this.standupReplyInput.set_value("");
      this.standupReplyInput.focus();
    }
    cx.notify();
  }

  // Types what is in the box into that one agent. What was sent stays under
  // its answer for this round.
  replyStandup(cx) {
    const address = this.standupReplyTo;
    if (!address || !this.standupReplyInput) return;
    if (shared("office.allowSend") !== true) { this.standupReplyNote = "Sending is off."; cx.notify(); return; }
    const raw = this.standupReplyInput.value();
    const text = answerText(raw);
    if (!text) return;
    const round = shared("office.standup")?.round;
    cx.spawn(async (cx2) => {
      const r = await deliver((args) => hc(args), address, text, true);
      if (r.ok) {
        if (!this.standupSent || this.standupSentRound !== round) { this.standupSent = new Map(); this.standupSentRound = round; }
        this.standupSent.set(address, [...(this.standupSent.get(address) || []), text.trim()]);
        this.standupReplyInput.set_value("");
        this.standupReplyTo = null;
        this.standupReplyNote = null;
      } else this.standupReplyNote = r.waiting ? "It is waiting on a question: answer that on its card first." : "Couldn't send.";
      cx2.notify();
    });
  }

  standupSentTo(address) {
    const round = shared("office.standup")?.round;
    return this.standupSent && this.standupSentRound === round ? this.standupSent.get(address) || [] : [];
  }

  copyStandup(cx) {
    const b = this.standupBoard();
    if (!b) return;
    const when = new Date(b.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    if (typeof cx.write_to_clipboard === "function") {
      cx.write_to_clipboard(summaryText(when, b.rows));
      this.note = "Copied.";
    } else this.note = "Couldn't copy here.";
    cx.notify();
  }

  // Floor, every 3 ticks: one toast when everyone asked has answered, or
  // after five minutes with what is in.
  watchStandup() {
    if (this.role !== "floor" || this.ticks % 3 !== 0) return;
    const r = shared("office.standup");
    if (!r?.round || r.told) return;
    const byAddr = new Map(terminals().map((t) => [t.address, t]));
    const live = r.asked.filter((a) => byAddr.has(a));
    const done = live.filter((a) => answerOf(byAddr.get(a).labels, r.round)).length;
    const late = Date.now() - r.at > 5 * 60000;
    if (live.length && done < live.length && !late) return;
    setShared("office.standup", { ...r, told: true });
    notify({
      title: !live.length ? "Standup: nobody left to answer" : done === live.length ? "Standup: everyone answered" : `Standup: ${done} of ${live.length} answered`,
      body: "Click to see the answers.",
      action: { name: "jazz-office.standup" },
    });
  }
}
