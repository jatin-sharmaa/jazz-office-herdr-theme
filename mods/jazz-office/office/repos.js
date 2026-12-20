// Repos and worktrees in wings: reading checkouts, room menus, add/remove.
import { demoOn, spaces } from "../core/source.js";
import { checking, shared, exec, setShared, openOverlay, props, run, pickFolder, notify, home } from "herdr";
import { cwdKey } from "../floor/people.js";
import { readCheckout } from "../floor/repos.js";
import { repoId, withWingRepo, parseWorktrees, pruneWingRepos, otherWingRepos, withoutWingRepo } from "../floor/wings.js";

export class Repos {
  // Every folder an agent is in and every repo a wing holds: which repo and
  // worktree, which branch, how far from upstream, what is uncommitted, and
  // each repo's worktrees. Floor copy only; others read office.repos. Repos
  // an agent is in are remembered in its wing (office.wingRepos).
  readRepos(cx) {
    if (this.readingRepos || demoOn() || checking()) return;
    this.readingRepos = true;
    cx.spawn(async (cx2) => {
      const prev = this.repos || { checkouts: {}, trees: {} };
      const checkouts = {};
      const trees = {};
      let wings = shared("office.wingRepos") && typeof shared("office.wingRepos") === "object" ? shared("office.wingRepos") : {};
      try {
        const asked = new Map();
        const read = async (machine, cwd) => {
          const k = cwdKey(machine, cwd);
          if (!asked.has(k)) asked.set(k, readCheckout(exec, cwd, machine ?? undefined).catch(() => undefined));
          const it = await asked.get(k);
          // undefined: could not ask (machine away); keep what it showed.
          if (it === undefined) { if (prev.checkouts?.[k]) checkouts[k] = prev.checkouts[k]; return prev.checkouts?.[k] || null; }
          if (it) checkouts[k] = it;
          return it;
        };
        const all = spaces();
        const repos = new Map();
        for (const person of this.peopleNow()) {
          if (!person.cwd) continue;
          const it = await read(person.machine, person.cwd);
          if (!it || !it.root) continue;
          repos.set(repoId(person.machine, it.root), { machine: person.machine ?? null, root: it.root });
          if (person.space && all.some((s) => s.id === person.space)) wings = withWingRepo(wings, person.space, { machine: person.machine ?? null, root: it.root, name: it.name });
        }
        for (const list of Object.values(wings)) {
          for (const r of Array.isArray(list) ? list : []) if (r && r.root) repos.set(repoId(r.machine, r.root), { machine: r.machine ?? null, root: r.root });
        }
        for (const [id, r] of repos) {
          let listed = null;
          try {
            const res = await exec("git", ["worktree", "list", "--porcelain"], { cwd: r.root, on: r.machine ?? undefined, timeout: 4000 });
            if (res.code === 0) listed = parseWorktrees(res.stdout);
          } catch { /* machine away */ }
          if (!listed) { if (prev.trees?.[id]) trees[id] = prev.trees[id]; continue; }
          trees[id] = listed;
          for (const t of listed) await read(r.machine, t.path);
        }
        wings = pruneWingRepos(wings, all.map((s) => s.id));
      } finally {
        this.readingRepos = false;
      }
      const next = { checkouts, trees };
      if (JSON.stringify(next) !== JSON.stringify(this.repos)) {
        this.repos = next;
        setShared("office.repos", next);
      }
      if (JSON.stringify(wings) !== JSON.stringify(shared("office.wingRepos") || {})) setShared("office.wingRepos", wings);
      cx2.notify();
    });
  }

  // A wing's, an alcove's or a repo's ⋯ menu (drawRoomMenu): a popup copy of
  // this mod. `space`: a space id; `repo`: a repo key from office.repos.
  openRoomMenu(target) {
    if (demoOn()) return;
    openOverlay({ mod: "jazz-office", props: { role: "roommenu", ...target }, kind: "popup", width: 250, frame: "none" });
  }

  // Worktrees, on any machine: the jazz-worktree dialog (fetch first,
  // <repo>/.claude/worktrees, new branches from origin's default). `stay`:
  // no new wing; the worktree shows up in this one as an empty alcove.
  newWorktree(machine, root) {
    this.closePicker();
    if (!root || demoOn()) return;
    openOverlay({ mod: "jazz-worktree", kind: "dialog", width: 440, height: 260, props: { folder: root, machine: machine ?? null, action: "new", stay: true } });
  }

  removeWorktree(machine, path) {
    this.closePicker();
    if (!path || demoOn()) return;
    openOverlay({ mod: "jazz-worktree", kind: "dialog", width: 440, height: 260, props: { folder: path, machine: machine ?? null, action: "remove" } });
  }

  // A plain terminal in a worktree, in this wing.
  openTerminalIn(space, path) {
    this.closePicker();
    if (!space || !path || demoOn()) return;
    run("tab.new", { space, folder: path, focus: true });
  }

  openAddRepo(space) {
    if (!space || demoOn()) return;
    const s = spaces().find((x) => x.id === space);
    // This machine: the system folder picker, or a menu with it and the repos other wings hold.
    // Another machine: the typed-path popup (the picker can't browse it).
    if (!s?.machine) {
      if (otherWingRepos(shared("office.wingRepos"), space, null).length === 0) { this.pickRepo(space); return; }
      openOverlay({ mod: "jazz-office", props: { role: "addrepo", menu: true, space, machine: null }, kind: "popup", width: 300, frame: "none" });
      return;
    }
    openOverlay({ mod: "jazz-office", props: { role: "addrepo", space, machine: s?.machine ?? null }, kind: "popup", width: 320, frame: "none" });
  }

  // + Add repo on this machine: pick a folder; any folder inside a git checkout adds its repository.
  async pickRepo(space) {
    if (this.repoPicking) return;
    this.repoPicking = true;
    let path = null;
    try { path = await pickFolder({ prompt: "Add repo" }); } catch { path = null; } finally { this.repoPicking = false; }
    if (!path) return;
    let it = null;
    try { it = await readCheckout(exec, path.replace(/\/+$/, "")); } catch { it = null; }
    if (!it || !it.root) {
      notify({ title: "Not a git repository", body: `${path.replace(home().replace(/\/$/, ""), "~")} isn't inside a git checkout.`, level: "warning" });
      return;
    }
    setShared("office.wingRepos", withWingRepo(shared("office.wingRepos"), space, { machine: null, root: it.root, name: it.name }));
  }

  // + Add repo: any folder inside a git checkout adds its repository.
  addRepo(text, cx) {
    const p = props() || {};
    let path = String(text || "").trim().replace(/\/+$/, "");
    if (!path || this.repoBusy) return;
    if (path === "~" || path.startsWith("~/")) {
      if (p.machine) { this.repoError = `Give the full path on ${p.machine}.`; cx.notify(); return; }
      path = home().replace(/\/$/, "") + path.slice(1);
    }
    if (!path.startsWith("/")) { this.repoError = "Give a full path, or start it with ~/."; cx.notify(); return; }
    this.repoBusy = true;
    cx.notify();
    cx.spawn(async (cx2) => {
      let it = null;
      try { it = await readCheckout(exec, path, p.machine ?? undefined); } catch { it = null; }
      this.repoBusy = false;
      if (!it || !it.root) { this.repoError = "Not a git repository."; cx2.notify(); return; }
      setShared("office.wingRepos", withWingRepo(shared("office.wingRepos"), p.space, { machine: p.machine ?? null, root: it.root, name: it.name }));
      this.closePicker();
    });
  }

  // Take a repo off a wing (only when nobody in the wing is in it).
  removeWingRepo(space, machine, root) {
    this.closePicker();
    setShared("office.wingRepos", withoutWingRepo(shared("office.wingRepos"), space, machine, root));
    const fold = Array.isArray(shared("office.repoFold")) ? shared("office.repoFold") : [];
    const key = `${space}|${repoId(machine, root)}`;
    if (fold.includes(key)) setShared("office.repoFold", fold.filter((k) => k !== key));
  }

  toggleWingFold(space) {
    const list = Array.isArray(shared("office.wingFold")) ? shared("office.wingFold") : [];
    setShared("office.wingFold", list.includes(space) ? list.filter((k) => k !== space) : [...list, space]);
  }

  toggleRepoFold(key) {
    const list = Array.isArray(shared("office.repoFold")) ? shared("office.repoFold") : [];
    setShared("office.repoFold", list.includes(key) ? list.filter((k) => k !== key) : [...list, key]);
    this.closePicker();
  }
}
