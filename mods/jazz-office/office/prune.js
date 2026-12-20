// Prune branches (git work in ../prune.js): the rail's button for the
// focused terminal's repo, a repo's ⋯ menu item, and the dialog (role
// "prune"): fetch and preview, pick, delete, then what was deleted.
import { focused, openOverlay, closeOverlay, props, checking } from "herdr";
import { spaces, demoOn } from "../core/source.js";
import { repoRoot, preview, prune } from "../integrations/prune.js";

export class Prune {
  // Rail only, every 2 s: is the focused terminal in a git repo? The button
  // is off when it isn't.
  watchPruneRepo(cx) {
    if (this.role !== "rail" || checking() || demoOn() || this.pruneBusy) return;
    let f = null;
    try { f = focused(); } catch { f = null; }
    const cwd = f?.cwd || null;
    const machine = (f?.space && spaces().find((s) => s.id === f.space)?.machine) || null;
    const at = `${machine || ""}|${cwd || ""}`;
    if (at === this.pruneAt) return;
    this.pruneAt = at;
    if (!this.pruneRoots) this.pruneRoots = new Map();
    if (this.pruneRoots.has(at)) {
      this.pruneRepo = this.pruneRoots.get(at);
      cx.notify();
      return;
    }
    this.pruneBusy = true;
    cx.spawn(async (cx2) => {
      try {
        const root = await repoRoot(cwd, machine);
        const repo = root ? { root, machine } : null;
        this.pruneRoots.set(at, repo);
        if (this.pruneAt === at) this.pruneRepo = repo;
        cx2.notify();
      } finally {
        this.pruneBusy = false;
      }
    });
  }

  openPrune(root, machine) {
    if (typeof this.closePicker === "function") this.closePicker();
    if (!root || demoOn()) return;
    openOverlay({ mod: "jazz-office", props: { role: "prune", folder: root, machine: machine ?? null }, kind: "dialog", width: 560, height: 460, frame: "none" });
  }

  // The dialog's own setup (role "prune").
  initPrune(given, cx) {
    this.pr = { phase: "loading", folder: given.folder || null, machine: given.machine ?? null, root: null, list: [], picked: new Set(), results: [], error: null };
    if (checking()) return;
    cx.spawn(async (cx2) => {
      try {
        const p = await preview(this.pr.folder, this.pr.machine);
        const can = p.list.filter((b) => !b.skip);
        this.pr = { ...this.pr, ...p, phase: can.length ? "list" : "empty", picked: new Set(can.map((b) => b.name)) };
      } catch (e) {
        this.pr = { ...this.pr, phase: "error", error: String(e?.message || e) };
      }
      cx2.notify();
    });
  }

  prunePick(name, cx) {
    const picked = new Set(this.pr.picked);
    if (picked.has(name)) picked.delete(name); else picked.add(name);
    this.pr = { ...this.pr, picked };
    cx.notify();
  }

  pruneConfirm(cx) {
    const want = this.pr.list.filter((b) => !b.skip && this.pr.picked.has(b.name));
    if (!want.length || this.pr.phase !== "list") return;
    this.pr = { ...this.pr, phase: "deleting" };
    cx.notify();
    cx.spawn(async (cx2) => {
      try {
        this.pr = { ...this.pr, phase: "done", results: await prune(this.pr.root, want, this.pr.machine) };
      } catch (e) {
        this.pr = { ...this.pr, phase: "error", error: `Nothing was deleted: ${String(e?.message || e)}` };
      }
      cx2.notify();
    });
  }

  pruneClose() {
    const id = props()?.overlay;
    if (id) closeOverlay(id);
  }
}
