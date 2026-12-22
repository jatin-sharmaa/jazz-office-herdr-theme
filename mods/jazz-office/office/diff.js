// The diff window: open, refresh, close; review toasts after work.
import { demoOn } from "../core/source.js";
import { exec, openOverlay, props, setShared, notify, shared, closeOverlay, focused } from "herdr";
import { cwdKey } from "../floor/people.js";

// The diff window's git-diff answers requests for this tab id only.
const DIFF_TAB = "office-diff";

// What a branch is compared with: origin's default branch, else a local or
// remote main / master. A full ref, or null.
async function diffBase(root, on) {
  const git = async (args) => {
    try {
      const r = await exec("git", ["--no-optional-locks", ...args], { cwd: root, ...(on ? { on } : {}), timeout: 4000 });
      return r.code === 0 ? String(r.stdout || "").trim() : "";
    } catch {
      return "";
    }
  };
  const head = await git(["symbolic-ref", "-q", "refs/remotes/origin/HEAD"]);
  if (head) return head;
  for (const ref of ["refs/remotes/origin/main", "refs/remotes/origin/master", "refs/heads/main", "refs/heads/master"]) {
    if (await git(["rev-parse", "--verify", "-q", ref])) return ref;
  }
  return null;
}

export class Diff {
  // Code changes in a checkout: Herdr's git-diff viewer (file list, side by
  // side or unified) in a window, under a jazz-office title bar (role
  // "diffbar") that switches between uncommitted work and the branch against
  // origin's default branch. git-diff is asked through its shared request,
  // addressed to a tab id of our own so no tab's diff pane answers it.
  openDiff(machine, path, branch, mode = "work") {
    this.closePicker();
    if (!path || demoOn()) return;
    this.sendDiff({ root: path, on: machine ?? null, branch: branch || null, mode });
    const id = openOverlay({
      kind: "window",
      key: "office-diff",
      width: 0.82,
      height: 0.8,
      layout: {
        type: "column",
        children: [
          { type: "block", size: { px: 40 }, content: { mod: "jazz-office", props: { role: "diffbar" } } },
          { type: "block", content: { mod: "git-diff", props: { tab: DIFF_TAB } } },
        ],
      },
    });
    setShared("office.diffWindow", id);
  }

  // Ask the diff window for `mode` ("work" or "branch") in `root`.
  async sendDiff(target) {
    const { root, on, branch } = target;
    let mode = target.mode === "branch" ? "branch" : "work";
    let source = { kind: "work" };
    let base = null;
    if (mode === "branch") {
      base = await diffBase(root, on);
      if (base && branch) source = { kind: "branch", branch: `refs/heads/${branch}`, base };
      else {
        notify({ title: "No base branch", body: branch ? "Couldn't find origin's default branch here." : "This checkout isn't on a branch.", level: "warning" });
        mode = "work";
      }
    }
    setShared("office.diff", { root, on: on ?? null, branch: branch || null, mode, base, at: Date.now() });
    setShared("git-diff.open", { tab: DIFF_TAB, root, ...(on ? { on } : {}), source, at: Date.now() });
  }

  // A fingerprint of the checkout: HEAD, the status list and a checksum of
  // the diff. Read without taking locks.
  async diffPrint(root, on) {
    const g = "git --no-optional-locks -c core.fsmonitor=false";
    const script = `cd "$1" || exit 1; ${g} rev-parse HEAD 2>/dev/null; ${g} status --porcelain=v1 -uall 2>/dev/null; ${g} diff HEAD 2>/dev/null | cksum`;
    try {
      const r = await exec("/bin/sh", ["-c", script, "sh", root], { ...(on ? { on } : {}), timeout: 4000 });
      return r.code === 0 ? String(r.stdout || "") : null;
    } catch { return null; }
  }

  async checkDiffStale(cx) {
    const d = shared("office.diff");
    if (!d || !d.root || this.diffChecking || demoOn()) return;
    this.diffChecking = true;
    try {
      const print = await this.diffPrint(d.root, d.on);
      if (print == null) return;
      if (this.diffShownAt !== d.at) { this.diffShownAt = d.at; this.diffBase = print; this.diffStale = false; }
      else {
        const stale = print !== this.diffBase;
        if (stale !== this.diffStale) { this.diffStale = stale; cx.notify(); }
      }
    } finally { this.diffChecking = false; }
  }

  closeDiff() {
    const id = props()?.overlay || shared("office.diffWindow");
    if (id) closeOverlay(id);
    setShared("office.diffWindow", null);
  }

  // The checkout an agent is in (office.repos), with its uncommitted count.
  checkoutOf(person) {
    const repos = shared("office.repos");
    const co = repos && typeof repos === "object" ? repos.checkouts || {} : {};
    return person && person.cwd ? co[cwdKey(person.machine, person.cwd)] || null : null;
  }

  // View changes for the agent whose pane has the keyboard.
  diffFocused() {
    let address = null;
    try { address = focused()?.terminal || null; } catch { address = null; }
    const person = address ? this.peopleNow().find((p) => p.address === address) : null;
    const it = this.checkoutOf(person);
    if (!it || !it.top) {
      notify({ title: "No changes to show", body: person ? `${person.name} isn't in a git checkout.` : "Focus an agent's pane first.", level: "warning" });
      return;
    }
    this.openDiff(person.machine ?? null, it.top, it.branch || null);
  }

  // An agent that just finished work with uncommitted files: a toast that
  // opens its changes when clicked (Herdr's own "finished" toast goes to the
  // agent). Floor copy only, from tick().
  watchFinished() {
    if (demoOn()) return;
    const now = new Map();
    for (const person of this.peopleNow()) {
      now.set(person.address, person.status);
      const was = this.lastStatus ? this.lastStatus.get(person.address) : undefined;
      if (was !== "working" || (person.status !== "done" && person.status !== "idle")) continue;
      const it = this.checkoutOf(person);
      const files = Number(it?.files) || 0;
      if (!it || !it.top || files <= 0) continue;
      setShared("office.diffLast", { machine: person.machine ?? null, path: it.top, branch: it.branch || null, at: Date.now() });
      notify({
        title: `Review ${person.name}'s changes`,
        body: `${files} file${files === 1 ? "" : "s"} changed on ${it.branch || "this checkout"}. Click to view.`,
        action: { name: "jazz-office.diffLast" },
      });
    }
    this.lastStatus = now;
  }
}
