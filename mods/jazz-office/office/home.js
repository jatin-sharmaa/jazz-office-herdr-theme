// Going home: a helper says its work is finished, the office asks you.
//
// The helper signals with a label on its own terminal:
//   hc label $HC_TERMINAL_ID office.done=1
// Every new helper agent is told this once (when sending is on): typed in,
// or for Claude Code with the office hook set, by the hook (office-hook.py). While the
// label is set and the helper is not working, its desk shows "Done · can I
// go home?", a toast asks once, and the card offers Send home (close its
// terminal) or Not yet (the label is cleared and it is told to stay).
// Nothing is ended without your press.
import { terminals, agents, panes, demoOn } from "../core/source.js";
import { hc, run, checking, shared, setShared, notify } from "herdr";
import { deliver } from "../agents/send.js";
import { readJson, writeJson, HOME_STORE } from "./store.js";

export const DONE_LABEL = "office.done";

const HOME_NOTICE = `<hc from="office">When your task is finished and you have reported back, run: hc label $HC_TERMINAL_ID ${DONE_LABEL}=1 then wait. That asks the person whether you can go home; do not exit or end yourself.</hc>`;
const STAY_NOTICE = `<hc from="office">Not yet: please stay. Your parent or the person may have more for you. Run hc label $HC_TERMINAL_ID ${DONE_LABEL}=1 again when you are finished.</hc>`;

// True when this terminal is a live helper that says it is finished.
export function wantsHome(address) {
  const t = terminals().find((x) => x.address === address);
  if (!t || !t.parent || (t.state && t.state !== "live")) return false;
  if ((t.labels || {})[DONE_LABEL] !== "1") return false;
  return t.status !== "working";
}

// The helper's last words from its screen (hc read): the last text block
// Claude printed ("⏺ …" and its indented lines), skipping tool calls and
// its own note about asking to go home. Null when none is found.
export function lastWords(screen) {
  const lines = String(screen || "").split("\n");
  const blocks = [];
  let cur = null;
  for (const raw of lines) {
    const m = raw.match(/^[⏺●•]\s+(.*)$/);
    if (m) {
      cur = /^[A-Za-z_][\w.-]*\(/.test(m[1]) ? null : [m[1]];
      if (cur) blocks.push(cur);
      continue;
    }
    if (cur && /^ {2}\S/.test(raw)) cur.push(raw.trim());
    else cur = null;
  }
  const words = blocks.map((b) => b.join(" ").replace(/\s+/g, " ").trim())
    .filter((t) => t && !/office\.done|go home/i.test(t));
  const last = words[words.length - 1];
  return last ? (last.length > 420 ? `${last.slice(0, 419)}…` : last) : null;
}

const key = (t) => `${t.address}:${t.created_ms ?? ""}`;

export class Home {
  // Floor, every 3 ticks: tell new helper agents how to say they are done,
  // and ask (one toast each) about helpers that just said so.
  watchHome() {
    if (this.role !== "floor" || checking() || demoOn() || this.ticks % 3 !== 0) return;
    if (!this.setupFound) return; // see applyHelperDefault
    if (!this.homeTold) this.homeTold = new Set(readJson(HOME_STORE) || []);
    if (!this.homeAsked) this.homeAsked = new Set();
    const live = terminals().filter((t) => t.parent && (!t.state || t.state === "live"));
    const agentSet = new Set(agents().map((a) => a.address));
    const send = shared("office.allowSend") === true;
    let told = false;
    for (const t of live) {
      if (send && agentSet.has(t.address) && !this.homeTold.has(key(t)) && t.status !== "blocked") {
        this.homeTold.add(key(t));
        told = true;
        // A Claude helper hears it from the office hook instead.
        if (!this.hookTells(t.address)) deliver((a) => hc(a), t.address, HOME_NOTICE, true).catch(() => {});
      }
      if (wantsHome(t.address)) {
        if (this.homeAsked.has(key(t))) continue;
        this.homeAsked.add(key(t));
        this.readReport(t.address);
        const name = this.personOf(t.address)?.name || t.name || t.address;
        notify({
          title: `${name}: my work is finished`,
          body: "Can I go home? Click to answer.",
          action: { name: "jazz-office.homeNext" },
        });
      } else {
        this.homeAsked.delete(key(t));
      }
    }
    if (told) {
      const keep = new Set(live.map(key));
      writeJson(HOME_STORE, [...this.homeTold].filter((k) => keep.has(k)));
    }
  }

  // Read once what the helper last said, for its go-home box.
  readReport(address) {
    if (!this.homeReports) this.homeReports = new Map();
    hc(["read", String(address), "--lines", "150"]).then((r) => {
      const words = r && r.code === 0 ? lastWords(r.stdout) : null;
      this.homeReports.set(address, words || "");
    }).catch(() => this.homeReports.set(address, ""));
  }

  homeReport(address) {
    if (!this.homeReports) this.homeReports = new Map();
    if (!this.homeReports.has(address) && !demoOn()) {
      this.homeReports.set(address, null);
      this.readReport(address);
    }
    return this.homeReports.get(address);
  }

  // jazz-office.homeNext (a toast's action): open the card of the first
  // helper asking, on its own desk, or drilled in from its parent's.
  homeNext() {
    const t = terminals().find((x) => wantsHome(x.address));
    if (t) setShared("office.cardFor", { address: t.address, parent: t.parent, at: Date.now() });
  }

  // Send home: close its terminal. One press, since it asked. A helper at a
  // desk has a pane: closing it ends the program and its tab, like End agent.
  // One without a pane is stopped and removed. `cx` is optional (commands).
  sendHome(address, cx = null) {
    if (demoOn()) return;
    if (this.selected === address) this.selected = null;
    this.drill = null;
    this.tellParent(address);
    const pane = this.personOf(address)?.pane || panes().find((p) => p && p.terminal === address)?.pane || null;
    const done = (ok) => { this.note = ok ? "Sent home." : "Could not send it home."; if (cx) cx.notify(); };
    if (pane) {
      run("pane.close", { pane });
      done(true);
      return;
    }
    (async () => {
      try { await hc(["kill", String(address)]); } catch { /* already stopped */ }
      try { const r = await hc(["rm", String(address)]); done(!!r && r.code === 0); } catch { done(false); }
    })();
    if (cx) cx.notify();
  }

  // One line to the parent that its helper went home (sending on, and never
  // into a parent that is waiting on the person).
  tellParent(address) {
    if (shared("office.allowSend") !== true) return;
    const t = terminals().find((x) => x.address === address);
    if (!t || !t.parent) return;
    const parent = terminals().find((x) => x.address === t.parent);
    if (!parent || parent.status === "blocked" || (parent.state && parent.state !== "live")) return;
    const name = this.personOf(address)?.name || t.name || address;
    const text = `<hc from="office">Your helper ${name} (${address}) finished and went home: its terminal is closed. Don't send it anything more.</hc>`;
    deliver((a) => hc(a), t.parent, text, true).catch(() => {});
  }

  // jazz-office.homeYes: send home the first helper that is asking.
  homeYes() {
    const t = terminals().find((x) => wantsHome(x.address));
    if (t) this.sendHome(t.address);
    else notify({ title: "Nobody is asking to go home", level: "info" });
  }

  // Not yet: clear its label and tell it to stay (with sending on).
  keepHelper(address, cx) {
    if (demoOn() || !cx) return;
    cx.spawn(async (cx2) => {
      try { await hc(["label", String(address), `${DONE_LABEL}=`]); } catch { /* next tick shows it again */ }
      if (shared("office.allowSend") === true) await deliver((a) => hc(a), address, STAY_NOTICE, true);
      this.note = "Asked it to stay.";
      cx2.notify();
    });
  }
}
