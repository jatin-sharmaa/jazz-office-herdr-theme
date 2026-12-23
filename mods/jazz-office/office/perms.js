// What an agent may do (hire, talk): the card's switches and grants.
import { terminals, agents, demoOn } from "../core/source.js";
import { shared, setShared, checking, hc, layoutOptions } from "herdr";
import { readPerms, settle, cardRecord, seedGrants, recordFor, LABEL, noticeText, MAX_LIMIT, TALK } from "../agents/permissions.js";
import { deliver } from "../agents/send.js";
import { readJson, GRANT_STORE, writeJson } from "./store.js";

// What the person set on each agent's card (see cardRecord in
// permissions.js): shared between the office's views, kept in local storage.
// Null until the floor has seeded it once from the labels.
export function cardGrants() {
  const live = shared("office.grants");
  if (live && typeof live === "object") return live;
  const saved = readJson(GRANT_STORE);
  return saved && typeof saved === "object" ? saved : null;
}

export function saveGrants(grants) {
  setShared("office.grants", grants);
  writeJson(GRANT_STORE, grants);
}

export class Perms {
  // An agent's permissions: its labels, never more than the card set, with
  // a change the person just made shown at once while hc label is on its way.
  permsOf(address) {
    return { ...this.settled(address).perms, ...(this.permPending && this.permPending.get(address) || {}) };
  }

  // What the labels give beyond the card (a grant made with hc label, maybe
  // by the agent itself), in words; empty when they agree.
  permsOutside(address) {
    if (this.permPending && this.permPending.has(address)) return [];
    return this.settled(address).extra;
  }

  // The labels settled against the card's record. The demo floor, and a
  // floor that has not seeded its record yet, take the labels at their word.
  settled(address) {
    const t = terminals().find((x) => x.address === address);
    const grants = demoOn() ? null : cardGrants();
    if (!grants) {
      const perms = readPerms(t && t.labels);
      return { perms, said: perms, extra: [] };
    }
    return settle(t && t.labels, cardRecord(grants, t));
  }

  // Note the person's choice on the card: an agent's permissions, or (with
  // perms null) that a helper is kept.
  recordGrant(address, perms, extra) {
    if (demoOn() || checking()) return;
    const t = terminals().find((x) => x.address === address);
    // Before the floor's first seed, start from the labels as they are, so
    // the other agents keep what they had.
    const grants = { ...(cardGrants() || seedGrants(terminals())) };
    const old = cardRecord(grants, t) || {};
    grants[address] = perms
      ? recordFor(t, perms, old.allowed ? { allowed: true, ...(extra || {}) } : extra)
      : { ...old, created: t && t.created_ms != null ? t.created_ms : null, ...(extra || {}) };
    saveGrants(grants);
  }

  // The card's Hire / Talk switches. Records the choice, writes the labels
  // where they differ from it, then (with sending on, and never into an
  // agent that is waiting on the person) tells the agent in one line what
  // changed from what its labels said.
  // `extra` goes into the record: { byDefault: true } marks a grant made by
  // the "Helpers" layout option, which a later change on the card replaces.
  setPerm(address, change, cx, extra = null) {
    const { perms, said } = this.settled(address);
    const before = { ...perms, ...(this.permPending && this.permPending.get(address) || {}) };
    const after = { ...before, ...change };
    if (!this.permPending) this.permPending = new Map();
    this.permPending.set(address, after);
    this.recordGrant(address, after, extra);
    if (cx) cx.notify();
    if (demoOn() || !cx) return;
    cx.spawn(async (cx2) => {
      const args = [];
      if (after.hire !== said.hire) args.push(`${LABEL.hire}=${after.hire}`);
      if (after.max !== said.max) args.push(`${LABEL.max}=${after.max}`);
      if (after.talk !== said.talk) args.push(`${LABEL.talk}=${after.talk}`);
      let ok = true;
      if (args.length) {
        try {
          const r = await hc(["label", String(address), ...args]);
          ok = !!r && r.code === 0;
        } catch {
          ok = false;
        }
      }
      if (!ok) {
        this.permPending.delete(address);
        if (!extra?.byDefault) this.tell(address, "Could not save that permission.");
        cx2.notify();
        return;
      }
      const text = noticeText(said, after);
      const who = this.personOf(address);
      // A default applied by the floor tick says nothing on the card.
      const say = (words) => { if (!extra?.byDefault) this.tell(address, words); };
      if (text && this.hookTells(address)) {
        say("Saved. The office hook tells the agent at its next prompt.");
      } else if (text && shared("office.allowSend") === true && who && who.status !== "blocked") {
        await deliver((a) => hc(a), address, text, true);
        say("Saved, and told the agent.");
      } else {
        say(text ? "Saved. Sending is off, so the agent was not told." : "Saved.");
      }
      // terminals() now carries the labels; drop the optimistic copy.
      setTimeout(() => { if (this.permPending) this.permPending.delete(address); }, 4000);
      cx2.notify();
    });
  }

  // True when the office hook (office-hook.py, a Claude Code hook) tells this
  // agent its rules, so the office types nothing into it: a Claude agent, and
  // the hook is set in ~/.claude/settings.json (the floor's setup check).
  hookTells(address) {
    if (this.setupFound?.officehook !== "1") return false;
    const t = terminals().find((x) => x.address === address);
    const a = agents().find((x) => x.address === address);
    return (t?.agent || a?.app) === "claude-code";
  }

  // The "Helpers" and "Talk" layout options (Settings > Look): every agent
  // may start up to N helpers and message whom Talk says, unless its card
  // says otherwise. Floor only, every tick, so a new agent has its labels
  // within seconds (the office hook reads them at its first prompt).
  // Top-level agents only: helpers get neither by default. An agent whose
  // card was set by hand keeps that; a default grant follows the options.
  applyHelperDefault(cx) {
    if (this.role !== "floor" || checking() || demoOn()) return;
    // Not before the setup check has answered: until then hookTells() can't
    // know the hook is set, and a notice would be typed in for nothing.
    if (!this.setupFound) return;
    const grants = cardGrants();
    if (!grants) return;
    const opts = layoutOptions();
    const n = Number.parseInt(opts.helpers ?? "2", 10);
    const max = Number.isInteger(n) && n >= 1 ? Math.min(MAX_LIMIT, n) : 0;
    const talk = TALK.includes(opts.talk) ? opts.talk : "space";
    const agentSet = new Set(agents().map((a) => a.address));
    for (const t of terminals()) {
      if (!agentSet.has(t.address) || t.parent || (t.state && t.state !== "live")) continue;
      if (this.permPending && this.permPending.has(t.address)) continue;
      const rec = cardRecord(grants, t);
      if (rec && !rec.byDefault && rec.hire != null) continue;
      const want = max ? { hire: "helpers", max, talk } : { hire: "off", talk };
      if (!rec && want.hire === "off" && want.talk === "off") continue;
      if (rec && rec.hire === want.hire && rec.talk === want.talk && (!max || rec.max === max)) continue;
      this.setPerm(t.address, want, cx, { byDefault: true });
    }
  }

  // A grant made outside the card: keep it (the card takes the labels'
  // values), or undo it (the labels go back to what the card set).
  keepOutside(address, cx) {
    this.setPerm(address, this.settled(address).said, cx);
  }

  undoOutside(address, cx) {
    this.setPerm(address, {}, cx);
  }
}
