// Acting on one agent: focus, keys, card answers, rename, look, end, trust.
import { demoOn, spaces } from "../core/source.js";
import { run, openOverlay, shared, hc, home } from "herdr";
import { pickCast } from "../floor/identity.js";
import { answerText, deliver, deliverKeys } from "../agents/send.js";
import { writeJson, CAST_STORE } from "./store.js";

export class AgentActions {
  pin(address, cx) {
    if (this.selected === address) return;
    this.selected = address;
    this.note = null;
    cx.notify();
  }

  // The card takes the keyboard while it shows someone who needs you, so a
  // bare Y or N answers them instead of going to whatever pane had focus.
  takeKeys(address) {
    const person = this.personOf(address);
    if (this.cardFocus && person && person.status === "blocked") {
      this.cardFocus.focus();
      return true;
    }
    return false;
  }

  cardKey(e, cx) {
    const key = e?.keystroke || e?.key || "";
    const address = this.drill || this.selected;
    if (!address) return;
    if (key === "escape") { this.clear(cx); cx.stop_propagation(); return; }
    const kind = key === "y" ? "approve" : key === "n" ? "deny" : key === "s" ? "s" : null;
    if (kind) { cx.stop_propagation(); this.answer(address, kind, cx); return; }
    if (key === "shift-a" || key === "A") {
      cx.stop_propagation();
      // Only the agent this card shows: an Always… armed on the Needs you
      // panel for someone else is replaced, never confirmed from here.
      if (this.trust && this.trust.address === address) this.confirmTrust(cx);
      else this.armTrust(address, cx);
    }
  }

  // A click focuses the agent and shows no card, which was getting in the
  // way. The card opens for a double-click (`card`), for someone who needs
  // you (it is where Y / N live), and when one is already open it follows
  // the click to the new agent.
  focusAgent(address, cx, card = false) {
    const who0 = this.personOf(address);
    const open = card || !!this.selected || (who0 && who0.status === "blocked");
    this.selected = open ? address : null;
    this.drill = null;
    // Always show their terminal, like any other agent: the pane below
    // switches to them and the focus frame moves. Someone with a hand up then
    // gets the keyboard back on the card, so a bare Y or N answers them
    // (agent.focus is fire and forget, so give it a moment first).
    if (!demoOn()) run("agent.focus", { terminal: address });
    const who = this.personOf(address);
    if (this.cardFocus && who && who.status === "blocked") {
      setTimeout(() => {
        if (this.selected === address && !this.drill) this.takeKeys(address);
      }, 250);
    }
    if (cx) cx.notify();
  }

  clear(cx) {
    this.selected = null;
    this.drill = null;
    this.replyFor = null;
    this.note = null;
    if (cx) cx.notify();
  }

  // End an agent: closes its pane, which ends its terminal. Two presses on
  // the card (armEnd, then endAgent), never one.
  armEnd(address, cx) {
    this.ending = this.ending === address ? null : address;
    if (cx) cx.notify();
  }

  endAgent(address, cx) {
    const person = this.personOf(address);
    this.ending = null;
    if (person?.pane && !demoOn()) {
      run("pane.close", { pane: person.pane });
      this.selected = null;
    }
    if (cx) cx.notify();
  }

  // Herdr's own rename prompt for that person's pane: the name the floor,
  // the card and the pane header show. An empty name gives the cast name back.
  renameAgent(address, cx) {
    const person = this.personOf(address);
    if (person?.pane && !demoOn()) {
      this.askName("Rename agent", person.name, { name: "pane.rename", args: { pane: person.pane } }, `Empty: ${person.castName} again.`);
    }
    if (cx) cx.notify();
  }

  // The card's Look row: give this agent that look (and its cast name, unless
  // they have been renamed). Office-only, kept with the other looks.
  pickLook(address, index, cx) {
    this.casts = pickCast(this.casts, address, index);
    this.ensure();
    writeJson(CAST_STORE, this.casts);
    if (cx) cx.notify();
  }

  // Herdr's own rename prompt, opened with the current name filled in (and
  // selected), so editing starts from it. Save runs the rename command.
  askName(title, value, command, hint) {
    openOverlay({
      mod: "prompt",
      props: { title, value: value || "", hint, command },
      kind: "dialog",
      width: 420,
    });
  }

  renameTab(address, cx) {
    const person = this.personOf(address);
    if (person?.tab && !demoOn()) {
      this.askName("Rename tab", person.tabName, { name: "tab.rename", args: { id: person.tab } }, "Empty: called by its number again.");
    }
    if (cx) cx.notify();
  }

  // A shell, no agent: the hire picks their own directory.
  pickTerminal() {
    const space = spaces().find((s) => s.id === this.spaceId) || spaces().find((s) => s.active);
    const args = { focus: true };
    const name = this.hireName();
    if (name) args.name = name;
    if (space?.id) args.space = space.id;
    const folder = this.hireFolderFor(space);
    if (folder) args.folder = folder;
    this.hire(args, space);
    this.closeHire();
  }

  // Where a hire starts. From a repo or a worktree: that folder (hireFolder,
  // set by the alcove or menu it came from, or a repo chip). From the wing:
  // no folder of its own. On this machine that is the home folder, given
  // outright, because tab.new with no folder would use the space's folder
  // (wherever the space was first made). On another machine Herdr decides.
  hireFolderFor(space) {
    if (this.hireFolder) return this.hireFolder;
    if (space?.machine) return null;
    try { return home() || null; } catch { return null; }
  }

  pickAgent(agent) {
    if (!agent || !Array.isArray(agent.run)) return;
    const space = spaces().find((s) => s.id === this.spaceId) || spaces().find((s) => s.active);
    const args = { argv: agent.run, focus: true };
    const name = this.hireName();
    if (name) args.name = name;
    if (space?.id) args.space = space.id;
    const folder = this.hireFolderFor(space);
    if (folder) args.folder = folder;
    this.hire(args, space);
    this.closeHire();
  }

  personOf(address) {
    const person = (this.model?.all || this.peopleNow()).find((item) => item.address === address);
    if (person) return person;
    for (const list of this.helperMap().values()) {
      const h = list.find((item) => item.address === address);
      if (h) return h;
    }
    return null;
  }

  // stay: from the Needs you panel. Sends without focusing the agent or
  // opening its card, and notes what was sent (sentTo) for the panel's row.
  answer(address, kind, cx, stay = false) {
    if (!stay) this.selected = address;
    if (this.isSending(address)) return;
    if (kind === "s") {
      this.replyFor = address;
      this.note = null;
      if (cx) cx.notify();
      return;
    }
    const person = this.personOf(address);
    if (!person || person.status !== "blocked") {
      this.tell(address, "They are not waiting on you.");
      if (cx) cx.notify();
      return;
    }
    if (!demoOn() && !stay) run("agent.focus", { terminal: address });
    if (shared("office.allowSend") !== true) {
      this.tell(address, stay ? "Sending is off, so nothing was sent." : "Sending is off. Focused them.");
      if (cx) cx.notify();
      return;
    }
    if (!cx) return;
    if (kind === "words") {
      const text = answerText(this.replyText);
      if (!text) {
        this.tell(address, "Nothing to send.");
        cx.notify();
        return;
      }
      cx.spawn(async (cx2) => {
        const result = await deliver((args) => hc(args), address, text, true, { answering: true });
        this.tell(address, result.ok ? `answered ${person.name}` : `could not answer ${person.name}`);
        if (result.ok && this.clocks) this.clocks.answer();
        cx2.notify();
      });
      return;
    }
    const choice = person.choice;
    if (!choice) {
      this.tell(address, `still reading ${person.name}'s screen, try again in a second`);
      cx.notify();
      return;
    }
    this.setSending(address, true);
    cx.notify();
    cx.spawn(async (cx2) => {
      try {
        let live = null;
        try {
          live = await this.liveChoice(address, person.askFp, choice);
        } catch {
          live = null;
        }
        if (!live) {
          this.tell(address, `${person.name}'s prompt changed, so nothing was sent`);
          return;
        }
        const keys = kind === "approve" ? live.approve : live.deny;
        const result = await deliverKeys((args) => hc(args), address, keys, shared("office.allowSend") === true);
        this.tell(address, result.ok ? `sent ${keys.join(" ")} to ${person.name}` : `could not answer ${person.name}`);
        if (result.ok) this.noteSent(address, kind === "approve" ? "Yes" : "No", person.askFp);
        if (result.ok && this.clocks) this.clocks.answer();
      } finally {
        this.setSending(address, false);
        cx2.notify();
      }
    });
  }

  // The last message for one agent: the card shows it only on that agent's
  // card, the Needs you panel on that agent's row.
  tell(address, text) {
    this.note = text;
    this.noteFor = address || null;
  }

  // An answer on its way to an agent: further clicks for it are ignored until
  // it has gone, so a double click can't answer the next prompt too.
  isSending(address) { return !!this.sendingTo && this.sendingTo.has(address); }
  setSending(address, on) {
    if (!this.sendingTo) this.sendingTo = new Set();
    if (on) this.sendingTo.add(address); else this.sendingTo.delete(address);
  }

  // "Yes, and don't ask again" changes what the agent does from now on, so it
  // takes two presses, and both the digit/walk and the label are checked again
  // right before sending. Ported from herdr-office armTrust / confirmTrust.
  armTrust(address, cx, stay = false) {
    const person = this.personOf(address);
    if (!stay) this.selected = address;
    if (!person || person.status !== "blocked" || !person.choice?.always) {
      this.tell(address, "Their prompt does not offer a \"don't ask again\".");
    } else {
      this.trust = { address, name: person.name, keys: person.choice.always.keys, label: person.choice.always.label, menu: person.choice.menu || null, stay, fp: person.askFp ?? null };
      this.tell(address, null);
    }
    if (cx) cx.notify();
  }

  cancelTrust(cx) {
    this.trust = null;
    if (cx) cx.notify();
  }

  confirmTrust(cx) {
    const armed = this.trust;
    if (!armed || !cx) return;
    this.trust = null;
    const person = this.personOf(armed.address);
    if (!person || person.status !== "blocked") {
      this.tell(armed.address, `${armed.name} is not waiting on you any more`);
      cx.notify();
      return;
    }
    if (!demoOn() && !armed.stay) run("agent.focus", { terminal: armed.address });
    if (shared("office.allowSend") !== true) {
      this.tell(armed.address, armed.stay ? "Sending is off, so nothing was sent." : "Sending is off. Focused them.");
      cx.notify();
      return;
    }
    if (this.isSending(armed.address)) return;
    this.setSending(armed.address, true);
    cx.notify();
    cx.spawn(async (cx2) => {
      try {
        let live = null;
        try {
          live = await this.liveChoice(armed.address, armed.fp, armed.menu ? armed : person.choice);
        } catch {
          live = null;
        }
        const now = live?.always;
        if (!now || now.label !== armed.label || (!armed.menu && now.keys.join() !== armed.keys.join())) {
          this.tell(armed.address, `${armed.name}'s prompt changed, so nothing was sent`);
          return;
        }
        const keys = armed.menu ? now.keys : armed.keys;
        const result = await deliverKeys((args) => hc(args), armed.address, keys, shared("office.allowSend") === true);
        this.tell(armed.address, result.ok ? `granted: ${armed.label}` : `could not answer ${armed.name}`);
        if (result.ok) this.noteSent(armed.address, "Always", person.askFp);
        if (result.ok && this.clocks) this.clocks.answer();
      } finally {
        this.setSending(armed.address, false);
        cx2.notify();
      }
    });
  }
}
