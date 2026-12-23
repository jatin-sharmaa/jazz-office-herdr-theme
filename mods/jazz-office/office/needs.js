// The Needs you panel (draw/needs.js): everyone waiting on you, answered in
// place. Yes / No / Always send the same keys the card does (answer and
// confirmTrust in office/agent.js), with stay set, so the agent you are in
// keeps the terminal. A row leaves when its agent stops asking.
import { spaces } from "../core/source.js";
import { shared, setShared } from "herdr";

// After an answer the row says what was sent; if the same question is still
// up this long after, the buttons come back with a note.
export const SENT_GRACE_MS = 10000;

export class Needs {
  // [{ wing, wingName, rows: [person or helper] }], wings in Herdr's order,
  // and in each the longest waiting first. Helpers sit in their parent's wing.
  // `helpers`: the floor model's helper map when drawing (built once a frame).
  needsList(helpers = null) {
    const all = this.model?.all || this.peopleNow();
    const order = new Map(spaces().map((s, i) => [s.id, { name: s.name || "wing", order: s.index ?? i }]));
    const rows = all.filter((p) => p.status === "blocked").map((p) => ({ ...p, wing: p.space || "" }));
    for (const [parent, list] of helpers || this.helperMap()) {
      const lead = all.find((p) => p.address === parent);
      for (const h of list) {
        if (h.status !== "blocked" || rows.some((r) => r.address === h.address)) continue;
        rows.push({ ...h, wing: lead?.space || "", spaceName: lead?.spaceName || "", parentName: lead?.name || parent });
      }
    }
    const wings = new Map();
    for (const r of rows) {
      if (!wings.has(r.wing)) {
        const w = order.get(r.wing);
        wings.set(r.wing, { wing: r.wing, wingName: w?.name || r.spaceName || "wing", order: w?.order ?? 999, rows: [] });
      }
      wings.get(r.wing).rows.push(r);
    }
    const out = [...wings.values()].sort((a, b) => a.order - b.order);
    for (const w of out) w.rows.sort((a, b) => (b.statusMs || 0) - (a.statusMs || 0));
    // Forget answers for agents no longer asking.
    if (this.needsSent) {
      const asking = new Set(rows.map((r) => r.address));
      for (const a of Object.keys(this.needsSent)) if (!asking.has(a)) delete this.needsSent[a];
    }
    return out;
  }

  // What was just sent to an agent, for its row: { what, at, fp }.
  noteSent(address, what, fp) {
    if (!this.needsSent) this.needsSent = {};
    this.needsSent[address] = { what, at: Date.now(), fp: fp ?? null };
  }

  // "sent" while the answer is fresh, "stuck" when the same question is still
  // up after SENT_GRACE_MS, else null.
  sentState(row) {
    const s = this.needsSent?.[row.address];
    if (!s) return null;
    if (Date.now() - s.at < SENT_GRACE_MS) return { kind: "sent", what: s.what };
    if (s.fp != null && row.askFp != null && s.fp !== row.askFp) { delete this.needsSent[row.address]; return null; }
    return { kind: "stuck", what: s.what };
  }

  // An Always… armed for someone who is no longer asking is dropped, so it
  // can't be confirmed later against a different prompt.
  dropStaleTrust() {
    if (!this.trust) return;
    const who = this.personOf(this.trust.address);
    if (!who || who.status !== "blocked" || (this.trust.fp != null && who.askFp != null && who.askFp !== this.trust.fp)) this.trust = null;
  }

  // For the floor's redraw check: what changes the rows besides the people.
  needsSignature() {
    const now = Date.now();
    const sent = Object.entries(this.needsSent || {}).map(([a, s]) => `${a}:${s.what}:${now - s.at < SENT_GRACE_MS}`);
    return `${sent.join(",")}|${[...(this.sendingTo || [])].join(",")}`;
  }

  needsOpen() { return shared("office.needsOpen") !== false; }
  toggleNeeds(cx) { setShared("office.needsOpen", !this.needsOpen()); if (cx) cx.notify(); }

  needsAnswer(address, kind, cx) { this.answer(address, kind, cx, true); }
  needsArm(address, cx) { this.armTrust(address, cx, true); }
}
