// Helpers (sub-agents): the card's drill-in, end, promote, peek, allow.
import { terminals, panes, demoOn } from "../source.js";
import { hc, run, checking, shared, openOverlay, setShared } from "herdr";
import { officeStatus } from "../theme.js";
import { castByIndex, helperCast } from "../identity.js";
import { helpersByParent } from "../people.js";
import { LABEL, seedGrants, pruneGrants, violations } from "../permissions.js";
import { cardGrants, saveGrants } from "./perms.js";

export class Helpers {
  // Helpers per parent, with what each runs, how long it has been in its
  // status, and for a blocked one what it asks (read like any blocked agent).
  helperMap() {
    const now = Date.now();
    const out = new Map();
    for (const [parent, list] of helpersByParent(terminals(), panes(), 12)) {
      // Looks unique at the desk: not the parent's, not a sibling's.
      const taken = new Set([this.casts && Number.isInteger(this.casts[parent]) ? castByIndex(this.casts[parent]).id : null]);
      out.set(parent, list.map((h) => {
        const look = helperCast(h.address, taken);
        taken.add(look.id);
        const status = officeStatus(h.status);
        const seen = this.since[h.address];
        if (!seen || seen.status !== status) this.since[h.address] = { status, at: now, assumed: !seen };
        const read = this.heads.get(h.address);
        const asking = status === "blocked" && read && read.ask ? read.ask : null;
        return {
          ...h,
          status,
          command: this.commands.get(h.address) || null,
          statusMs: now - this.since[h.address].at,
          // The name the starter gave it (`hc run --name`), if any.
          title: h.name || null,
          name: h.name || h.program?.name || h.address,
          programName: h.program?.name || "",
          cast: look.id,
          ask: asking ? asking.ask : null,
          askCommand: asking ? asking.command : [],
          said: asking ? asking.said : [],
          choice: asking ? asking.choice : null,
          helper: true,
          notAllowed: this.violations ? this.violations.get(h.address) || null : null,
        };
      }));
    }
    return out;
  }

  // Open the parent's card drilled into one helper.
  openHelper(parent, address, cx) {
    this.selected = parent;
    this.drill = address;
    this.note = null;
    this.takeKeys(address || parent);
    if (cx) cx.notify();
  }

  back(cx) {
    this.drill = null;
    this.ending = null;
    this.note = null;
    if (cx) cx.notify();
  }

  // End a helper: stop its program and remove it. Two presses, because it
  // kills the process and its unread output goes with it.
  endHelper(address, cx) {
    if (this.ending !== address) {
      this.ending = address;
      this.note = null;
      if (cx) cx.notify();
      return;
    }
    this.ending = null;
    if (demoOn() || !cx) return;
    cx.spawn(async (cx2) => {
      try {
        await hc(["kill", String(address)]);
      } catch {
        /* already gone is fine */
      }
      let ok = false;
      try {
        const r = await hc(["rm", String(address)]);
        ok = !!r && r.code === 0;
      } catch {
        ok = false;
      }
      this.drill = null;
      this.note = ok ? "Helper ended." : "Could not end it.";
      cx2.notify();
    });
  }

  cancelEnd(cx) {
    this.ending = null;
    if (cx) cx.notify();
  }

  // Give a helper its own tab, and so its own desk (Herdr's terminal.keep,
  // the "Keep" in its peek). The card goes back to the parent.
  promoteHelper(address, cx) {
    if (!demoOn()) run("terminal.keep", { terminal: address, place: "tab" });
    this.drill = null;
    this.note = "Promoted to a desk.";
    if (cx) cx.notify();
  }

  // By default every helper gets its own desk: each live sub-agent without a
  // pane is kept in a tab once (Herdr's terminal.keep), so it sits at a desk
  // and the floor shows who started it. One started against its parent's
  // permissions is left for the card's Allow / End. Set the shared value
  // "office.autoPromote" to false to keep helpers at their parent's desk.
  autoPromote() {
    if (checking() || demoOn() || shared("office.autoPromote") === false) return;
    if (!this.autoPromoted) this.autoPromoted = new Set();
    for (const list of helpersByParent(terminals(), panes(), 999).values()) {
      for (const h of list) {
        if (this.autoPromoted.has(h.address)) continue;
        if (this.violations && this.violations.has(h.address)) continue;
        this.autoPromoted.add(h.address);
        run("terminal.keep", { terminal: h.address, place: "tab" });
      }
    }
  }

  // A sub-agent has no pane: peek at it over the tab (Keep there makes it one).
  // Herdr's own peek, but from the office-peek clone, whose button says
  // "promote to desk" instead of "keep": a window with that bar over the
  // helper's live terminal.
  peekHelper(address, cx) {
    if (!demoOn()) {
      openOverlay({
        kind: "window",
        key: `office-peek-${address}`,
        width: 0.6,
        height: 0.55,
        layout: {
          type: "column",
          children: [
            { type: "block", size: { px: 32 }, content: { mod: "office-peek", props: { terminal: address } } },
            { type: "block", content: { terminal: address } },
          ],
        },
      });
    }
    if (cx) cx.notify();
  }

  // Keep a helper that was started against the rules.
  allowHelper(address, cx) {
    if (!this.violations) this.violations = new Map();
    this.violations.delete(address);
    this.recordGrant(address, null, { allowed: true });
    if (cx) cx.notify();
    if (demoOn() || !cx) return;
    cx.spawn(async (cx2) => {
      try { await hc(["label", String(address), `${LABEL.allowed}=1`]); } catch { /* next tick shows it again */ }
      cx2.notify();
    });
  }

  // Every tick: which helpers were started against their parent's
  // permissions, as the card set them (a label an agent wrote itself does
  // not count). With enforce "end", those are stopped and removed once, but
  // only when the labels agree: a helper flagged only because of a grant
  // made outside the card is shown, never ended, since that grant may be the
  // person's own from another Herdr client.
  watchHelpers(cx) {
    if (checking() || demoOn()) return;
    const list = terminals();
    let grants = cardGrants();
    if (!grants && list.length) {
      grants = seedGrants(list);
      saveGrants(grants);
    }
    const pruned = pruneGrants(grants, list);
    if (pruned !== grants) {
      grants = pruned;
      saveGrants(grants);
    } else if (grants && !shared("office.grants")) {
      // Loaded from local storage: share it so the views stop re-reading it.
      setShared("office.grants", grants);
    }
    this.violations = violations(list, grants || undefined);
    if (shared("office.enforce") !== "end" || !this.violations.size) return;
    const byLabels = violations(list);
    if (!this.ended) this.ended = new Set();
    for (const [address, reason] of this.violations) {
      if (this.ended.has(address) || !byLabels.has(address)) continue;
      this.ended.add(address);
      cx.spawn(async (cx2) => {
        try { await hc(["kill", String(address)]); } catch { /* already gone */ }
        try { await hc(["rm", String(address)]); } catch { /* already gone */ }
        this.note = `Ended a helper: ${reason}.`;
        cx2.notify();
      });
    }
  }
}
