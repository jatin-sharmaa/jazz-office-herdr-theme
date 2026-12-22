// Hire, Standup and the desks picker.
import { demoOn, spaces, panes, agents } from "../core/source.js";
import { shared, openOverlay, props, run, closeOverlay, setShared, hc } from "herdr";
import { newHirePane } from "../floor/people.js";
import { answerText, deliver } from "../agents/send.js";
import { readJson, CATALOG_STORE } from "./store.js";

// The installed-agent list is slow to build (knownAgents() probes every program),
// so it is looked up once by the floor in the background, kept in shared state
// and local storage, and the Hire dialog shows that copy at once.
export function cachedCatalog() {
  const live = shared("office.catalog");
  if (Array.isArray(live)) return live;
  const saved = readJson(CATALOG_STORE);
  return Array.isArray(saved) ? saved : null;
}

export class Hire {
  // `folder`: the worktree the hire sits in (else the dialog lets you pick).
  // `ask`: the dialog asks for the space first (from the bottom bar or palette).
  openHire(space, folder = null, ask = false) {
    this.closePicker();
    openOverlay({
      mod: "jazz-office",
      props: { role: "hire", space: space || null, folder: folder || null, ask: !!ask },
      kind: "dialog",
      width: 420,
      height: 720,
      frame: "none",
    });
  }

  openDesks() {
    openOverlay({ mod: "jazz-office", props: { role: "desks" }, kind: "popup", width: 280, frame: "none" });
  }

  pickDesk(address) {
    run("agent.focus", { terminal: address });
    const overlay = props()?.overlay;
    if (overlay) closeOverlay(overlay);
  }

  openStandup() {
    openOverlay({
      mod: "jazz-office",
      props: { role: "standup" },
      kind: "dialog",
      width: 440,
      height: 280,
      frame: "none",
    });
  }

  closeHire() {
    const id = props()?.overlay;
    if (id) closeOverlay(id);
  }

  hireName() {
    const raw = this.nameInput ? String(this.nameInput.value() || "") : "";
    return raw.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 60);
  }

  hireAgentName() {
    const raw = this.agentNameInput ? String(this.agentNameInput.value() || "") : "";
    return raw.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 40);
  }

  // Start a hire with tab.new, then give its pane the agent name, if one was
  // typed. tab.new does not say which pane it made, so the space's tabs are
  // noted first and the new one is found after. If it is not there yet, the
  // floor copy (which keeps ticking after this dialog closes) finishes it.
  hire(args, space) {
    const name = this.hireAgentName();
    const tabs = (space?.tabs || []).map((t) => t.id);
    run("tab.new", args);
    if (!name || !space?.id || demoOn()) return;
    const pending = { space: space.id, tabs, name, at: Date.now() };
    const pane = newHirePane(spaces(), panes(), pending);
    if (pane) run("pane.rename", { pane, name });
    else setShared("office.hireNames", [...(shared("office.hireNames") || []), pending]);
  }

  nameHires() {
    const list = shared("office.hireNames");
    if (!Array.isArray(list) || !list.length) return;
    const now = Date.now();
    const left = [];
    for (const pending of list) {
      const pane = newHirePane(spaces(), panes(), pending);
      if (pane) run("pane.rename", { pane, name: pending.name });
      else if (now - (pending.at || 0) < 30000) left.push(pending);
    }
    setShared("office.hireNames", left);
  }

  sendStandup(cx) {
    if (shared("office.allowSend") !== true) {
      this.note = "Sending is off.";
      cx.notify();
      return;
    }
    const text = answerText(this.replyText);
    if (!text) {
      this.note = "Write the job first.";
      cx.notify();
      return;
    }
    const idle = agents().filter((agent) => agent.status === "idle").slice(0, 12);
    cx.spawn(async (cx2) => {
      let sent = 0;
      let waiting = 0;
      for (const agent of idle) {
        const result = await deliver((args) => hc(args), agent.address, text, shared("office.allowSend") === true);
        if (result.ok) sent += 1;
        else if (result.waiting) waiting += 1;
      }
      this.note = waiting ? `Sent to ${sent}. Skipped ${waiting}: waiting on a question.` : `Sent to ${sent}.`;
      cx2.notify();
    });
  }
}
