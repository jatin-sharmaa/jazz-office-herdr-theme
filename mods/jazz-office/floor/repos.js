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

export function syncWords(it) {
  if (!it) return "";
  if (!it.upstream) return "not pushed";
  return `↑${it.ahead} ↓${it.behind}`;
}
