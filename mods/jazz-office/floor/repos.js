// Which spaces are checkouts of one git repository, so the floor can put them
// in one wing: the repo is the wing, each checkout (main or worktree) an
// alcove inside it.
//
// A space's checkout is where its first terminal is now, else its folder, the
// same place the shipped Spaces sidebar and worktree dialog use. Reads are
// ref-only plus one lock-free status (dirt.js), so the floor never takes a
// lock in somebody's repository.

import { dirtArgs, countDirt } from "../agents/dirt.js";

export function spacePlace(space, ps) {
  if (!space) return null;
  const tabs = new Set((space.tabs || []).map((t) => t.id));
  return (ps || []).find((p) => tabs.has(p.tab) && p.cwd)?.cwd || space.folder || null;
}

const base = (path) => String(path || "").replace(/\/+$/, "").split("/").pop();

// A repo's name from its git folder: the folder holding .git, a bare repo's own
// name, or the folder holding a hidden bare repo (<project>/.bare).
export function repoName(common) {
  if (common.endsWith("/.git")) return base(common.slice(0, -5));
  const own = base(common);
  return own === ".bare" ? base(common.slice(0, -own.length - 1)) : own.replace(/\.git$/, "");
}

// A path made absolute against `from`, with . and .. folded away.
function absolute(path, from) {
  const raw = path.startsWith("/") ? path : `${String(from).replace(/\/+$/, "")}/${path}`;
  const out = [];
  for (const part of raw.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return `/${out.join("/")}`;
}

const trim = (r) => String(r?.stdout || "").replace(/\n$/, "");

// One checkout: its repo (key = machine + common git dir), branch, how far
// from upstream, and uncommitted counts. null: not a git checkout.
export async function readCheckout(exec, cwd, on) {
  const opts = { cwd, on, timeout: 4000 };
  // No --path-format: git before 2.31 prints that flag back. --git-common-dir
  // can be relative to the folder asked about, so it is resolved here.
  const [top, common] = await Promise.all([
    exec("git", ["rev-parse", "--show-toplevel"], opts),
    exec("git", ["rev-parse", "--git-common-dir"], opts),
  ]);
  if (top.code !== 0 || common.code !== 0) return null;
  const topDir = trim(top);
  const repo = absolute(trim(common), cwd);
  const [head, counts, status] = await Promise.all([
    exec("git", ["symbolic-ref", "-q", "HEAD"], opts),
    exec("git", ["rev-list", "--left-right", "--count", "HEAD...@{upstream}"], opts),
    exec("git", dirtArgs(topDir), opts),
  ]);
  const upstream = counts.code === 0;
  const [ahead, behind] = upstream ? trim(counts).trim().split(/\s+/).map(Number) : [0, 0];
  const dirt = status.code === 0 ? countDirt(status.stdout) : { files: null, conflicts: null };
  return {
    key: JSON.stringify([on || null, repo]),
    name: repoName(repo),
    root: repo.endsWith("/.git") ? repo.slice(0, -5) : repo,
    top: topDir,
    linked: repo !== `${topDir}/.git`,
    branch: head.code === 0 ? trim(head).replace(/^refs\/heads\//, "") : "(detached)",
    upstream,
    ahead: ahead || 0,
    behind: behind || 0,
    files: dirt.files,
    conflicts: dirt.conflicts,
  };
}

// Repos that get a wing of their own: two or more spaces in it, or any space
// in a linked worktree (so a worktree always shows whose it is). Returns
// key -> { key, name, root, ids }, ids main checkout first, then space order.
export function repoSets(allSpaces, info, hidden = new Set()) {
  const byKey = new Map();
  for (const space of allSpaces || []) {
    if (!space?.id || hidden.has(space.id)) continue;
    const it = info && info[space.id];
    if (!it || !it.key) continue;
    if (!byKey.has(it.key)) byKey.set(it.key, { key: it.key, name: it.name, root: it.root, ids: [], linked: false });
    const set = byKey.get(it.key);
    set.ids.push(space.id);
    if (it.linked) set.linked = true;
  }
  const out = new Map();
  for (const [key, set] of byKey) {
    if (set.ids.length < 2 && !set.linked) continue;
    set.ids.sort((a, b) => (info[a].linked ? 1 : 0) - (info[b].linked ? 1 : 0));
    out.set(key, set);
  }
  return out;
}

const URGENT = { blocked: 4, done: 3, working: 2, idle: 1 };

// The floor's groups with each repo's spaces folded into one wing. `groups`
// are groupsOf's (spaces with someone visible); an alcove for a space with
// nobody in it is kept unless the floor is filtered, so a fresh worktree still
// has a desk to hire into.
export function nestRepos(groups, allSpaces, info, { hidden = new Set(), folded = new Set(), filtered = false, rooms = new Map() } = {}) {
  const sets = repoSets(allSpaces, info, hidden);
  if (!sets.size) return groups;
  const byId = new Map(groups.map((g) => [g.id, g]));
  const spaceById = new Map((allSpaces || []).map((s) => [s.id, s]));
  const out = [];
  const done = new Set();
  const placed = new Set();
  for (const space of allSpaces || []) {
    if (!space?.id || hidden.has(space.id)) continue;
    const it = info[space.id];
    const set = it && sets.get(it.key);
    if (!set) {
      if (byId.has(space.id)) { out.push(byId.get(space.id)); placed.add(space.id); }
      continue;
    }
    if (done.has(set.key)) continue;
    done.add(set.key);
    const alcoves = [];
    for (const id of set.ids) {
      placed.add(id);
      const sp = spaceById.get(id);
      const people = byId.get(id)?.people || [];
      if (!people.length && filtered) continue;
      alcoves.push({ id, name: sp?.name || "", named: !!sp?.named, active: !!sp?.active, info: info[id], people });
    }
    if (!alcoves.length) continue;
    const people = alcoves.flatMap((a) => a.people);
    const summary = { working: 0, idle: 0, blocked: 0, files: 0, conflicts: 0 };
    for (const p of people) {
      if (p.status === "working") summary.working += 1;
      else if (p.status === "blocked") summary.blocked += 1;
      else summary.idle += 1;
    }
    for (const a of alcoves) {
      summary.files += Number(a.info?.files) || 0;
      summary.conflicts += Number(a.info?.conflicts) || 0;
    }
    out.push({
      id: `repo:${set.key}`,
      kind: "repo",
      key: set.key,
      name: set.name,
      root: set.root,
      tint: rooms.get(set.ids[0]) || null,
      // Someone who needs you unfolds the wing.
      folded: folded.has(set.key) && summary.blocked === 0,
      summary,
      alcoves,
      people,
    });
  }
  for (const g of groups) if (!placed.has(g.id)) out.push(g);
  return out;
}

// The header's wings: each grouped repo once, where its first space would be.
// Items are { kind: "space", space } or { kind: "repo", key, name, ids, active, status }.
export function headerWings(wings, info) {
  const sets = repoSets(wings, info);
  const items = [];
  const seen = new Set();
  for (const space of wings) {
    const set = info[space.id] && sets.get(info[space.id].key);
    if (!set) { items.push({ kind: "space", space }); continue; }
    if (seen.has(set.key)) continue;
    seen.add(set.key);
    const members = wings.filter((s) => set.ids.includes(s.id));
    let status = null;
    for (const s of members) if (s.status && (URGENT[s.status] || 0) > (URGENT[status] || 0)) status = s.status;
    items.push({ kind: "repo", key: set.key, name: set.name, ids: set.ids, active: members.some((s) => s.active), status, spaces: members });
  }
  return items;
}

export function syncWords(it) {
  if (!it) return "";
  if (!it.upstream) return "not pushed";
  return `↑${it.ahead} ↓${it.behind}`;
}
