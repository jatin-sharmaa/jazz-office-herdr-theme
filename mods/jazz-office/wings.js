// Wings are for grouping only: a wing (a Herdr space) holds any number of
// repos, each repo any number of worktrees, each worktree its agents' desks.
//
// An agent sits in the repo and worktree its terminal is in now (its pane's
// folder), never the wing's own folder. A wing also remembers the repos it
// was given (+ Add repo) or has had agents in, so a repo or worktree nobody
// is in yet still has a room and an empty desk to hire into.
//
// office.repos (main.js, readRepos) = {
//   checkouts: { [cwdKey]: readCheckout(...) },   one per folder asked about
//   trees: { [repoId]: [{ path, branch }] },       `git worktree list`, main first
// }
// office.wingRepos = { [spaceId]: [{ machine, root, name }] }

import { cwdKey } from "./people.js";
import { REPO_RUG } from "./rooms.js";

export const WING_REPOS_STORE = "office.wingRepos.v1";

export const repoId = (machine, root) => JSON.stringify([machine || null, root || ""]);

const base = (path) => String(path || "").replace(/\/+$/, "").split("/").pop();

export function wingReposOf(all, spaceId) {
  const list = all && typeof all === "object" ? all[spaceId] : null;
  return Array.isArray(list) ? list.filter((r) => r && typeof r.root === "string") : [];
}

// Repos other wings hold on the same machine that this wing doesn't have yet, each once.
export function otherWingRepos(all, spaceId, machine) {
  const now = all && typeof all === "object" ? all : {};
  const mine = new Set(wingReposOf(now, spaceId).map((r) => r.root));
  const known = [];
  for (const id of Object.keys(now)) {
    if (id === spaceId) continue;
    for (const r of wingReposOf(now, id)) {
      if (mine.has(r.root) || (r.machine || null) !== (machine || null) || known.some((k) => k.root === r.root)) continue;
      known.push(r);
    }
  }
  return known;
}

export function withWingRepo(all, spaceId, repo) {
  const now = all && typeof all === "object" ? all : {};
  const list = wingReposOf(now, spaceId);
  const id = repoId(repo.machine, repo.root);
  if (list.some((r) => repoId(r.machine, r.root) === id)) return now;
  return { ...now, [spaceId]: [...list, { machine: repo.machine || null, root: repo.root, name: repo.name || base(repo.root) }] };
}

export function withoutWingRepo(all, spaceId, machine, root) {
  const now = all && typeof all === "object" ? all : {};
  const id = repoId(machine, root);
  return { ...now, [spaceId]: wingReposOf(now, spaceId).filter((r) => repoId(r.machine, r.root) !== id) };
}

// Forget wings that are gone.
export function pruneWingRepos(all, spaceIds) {
  const keep = new Set(spaceIds);
  const out = {};
  for (const [id, list] of Object.entries(all && typeof all === "object" ? all : {})) if (keep.has(id)) out[id] = list;
  return out;
}

export function syncWords(it) {
  if (!it) return "";
  if (!it.upstream) return "not pushed";
  return `↑${it.ahead} ↓${it.behind}`;
}

// The floor's groups for one wing: its title strip, a room per repo with an
// alcove per worktree, then "loose desks" for agents outside any git repo.
// `people` are the wing's visible people.
export function wingGroups(space, people, repos, wingRepos, { folded = new Set(), filtered = false, tint = null } = {}) {
  const checkouts = (repos && repos.checkouts) || {};
  const trees = (repos && repos.trees) || {};
  const machine = space.machine ?? null;
  const rooms = new Map();
  const room = (root, name) => {
    const id = repoId(machine, root);
    if (!rooms.has(id)) rooms.set(id, { id, root, name: name || base(root), alcoves: new Map() });
    return rooms.get(id);
  };
  for (const r of wingReposOf(wingRepos, space.id)) if ((r.machine || null) === machine) room(r.root, r.name);
  const loose = [];
  for (const person of people) {
    const it = person.cwd ? checkouts[cwdKey(person.machine, person.cwd)] : null;
    if (!it || !it.root || !it.top) { loose.push(person); continue; }
    const r = room(it.root, it.name);
    if (!r.alcoves.has(it.top)) r.alcoves.set(it.top, { top: it.top, info: it, people: [] });
    r.alcoves.get(it.top).people.push(person);
  }

  const groups = [];
  const out = [];
  let i = 0;
  let treeCount = 0;
  for (const r of rooms.values()) {
    // Every worktree git knows, main first, then any an agent is in that the
    // list missed (it was read before the worktree was made).
    const listed = Array.isArray(trees[r.id]) ? trees[r.id] : [{ path: r.root }];
    const order = [];
    for (const t of listed) if (t && t.path && !order.includes(t.path)) order.push(t.path);
    for (const top of r.alcoves.keys()) if (!order.includes(top)) order.push(top);
    const alcoves = [];
    for (const top of order) {
      const a = r.alcoves.get(top);
      const people = a ? a.people : [];
      if (!people.length && filtered) continue;
      const info = checkouts[cwdKey(machine, top)] || (a && a.info) || { top, branch: (listed.find((t) => t.path === top) || {}).branch || base(top), linked: top !== r.root };
      alcoves.push({ id: `${space.id}|${top}`, space: space.id, machine, top, info, people });
    }
    treeCount += alcoves.length;
    if (!alcoves.length) continue;
    const peopleHere = alcoves.flatMap((a) => a.people);
    const summary = { working: 0, idle: 0, blocked: 0, files: 0, conflicts: 0 };
    for (const p of peopleHere) {
      if (p.status === "working") summary.working += 1;
      else if (p.status === "blocked") summary.blocked += 1;
      else summary.idle += 1;
    }
    for (const a of alcoves) {
      summary.files += Number(a.info?.files) || 0;
      summary.conflicts += Number(a.info?.conflicts) || 0;
    }
    const key = `${space.id}|${r.id}`;
    i += 1;
    out.push({
      id: `repo:${key}`,
      kind: "repo",
      key,
      space: space.id,
      machine,
      name: r.name,
      root: r.root,
      tint: REPO_RUG,
      // Someone who needs you unfolds the room.
      folded: folded.has(key) && summary.blocked === 0,
      summary,
      alcoves,
      people: peopleHere,
    });
  }
  groups.push({
    id: `wing:${space.id}`,
    kind: "wing",
    space: space.id,
    name: space.name || "wing",
    repoCount: out.length,
    treeCount,
    peopleCount: people.length,
    tint: tint || null,
    people: [],
  });
  groups.push(...out);
  if (loose.length) groups.push({ id: space.id, name: "NO REPO", meta: `${loose.length} ${loose.length === 1 ? "person" : "people"} · not in a git repo`, tint: REPO_RUG, people: loose });
  return groups;
}

// The worktrees a wing knows, for the Hire dialog: [{ repo, path, branch, main }].
export function wingTrees(spaceId, machine, repos, wingRepos) {
  const trees = (repos && repos.trees) || {};
  const checkouts = (repos && repos.checkouts) || {};
  const out = [];
  for (const r of wingReposOf(wingRepos, spaceId)) {
    if ((r.machine || null) !== (machine ?? null)) continue;
    const listed = Array.isArray(trees[repoId(r.machine, r.root)]) ? trees[repoId(r.machine, r.root)] : [{ path: r.root }];
    for (const t of listed) {
      const info = checkouts[cwdKey(machine, t.path)];
      out.push({ repo: r.name || base(r.root), path: t.path, branch: info?.branch || t.branch || base(t.path), main: t.path === r.root });
    }
  }
  return out;
}

// `git worktree list --porcelain`: [{ path, branch }], prunable and bare ones left out.
export function parseWorktrees(stdout) {
  const out = [];
  for (const block of String(stdout || "").split(/\n\n+/)) {
    const lines = block.split("\n");
    const path = lines.find((l) => l.startsWith("worktree "))?.slice(9);
    if (!path || lines.some((l) => l === "bare" || l.startsWith("prunable"))) continue;
    const branch = lines.find((l) => l.startsWith("branch "))?.slice(7).replace(/^refs\/heads\//, "") ?? null;
    out.push({ path, branch });
  }
  return out;
}
