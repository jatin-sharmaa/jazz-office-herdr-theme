// Prune branches: delete local branches whose remote branch is gone.
//
// The same as
//   git fetch -p
//   git branch -vv | awk '/: gone]/{print $1}' | xargs git branch -D
// but read with for-each-ref (the awk also matches ": gone]" in a commit
// subject), previewed first, and never deleting:
//   - the current branch, or one checked out in any worktree;
//   - main, master, develop;
//   - a branch tracking a remote this fetch didn't update (its "gone" could
//     be stale);
//   - a branch that moved since the preview (checked again before deleting).
// "Gone" only means the remote branch was deleted, not that it was merged.
// Branches made with --no-track have no upstream and never show up.
import { exec } from "herdr";

export const KEEP = ["main", "master", "develop"];
const FIELDS = ["%(refname)", "%(objectname)", "%(objectname:short)", "%(upstream)", "%(upstream:remotename)", "%(upstream:track)", "%(subject)"];

function git(args, cwd, on, timeout = 30000) {
  return exec("git", args, { cwd, on: on ?? null, timeout });
}

const lastLine = (r, fallback) => (String(r.stderr || "").trim() || String(r.stdout || "").trim() || fallback).split("\n").slice(-3).join("\n");

// for-each-ref lines (fields joined by NUL) → [{ name, sha, short, upstream, remote, gone, subject }].
export function parseRefs(text) {
  const out = [];
  for (const line of String(text || "").split("\n")) {
    if (!line) continue;
    const [ref, sha, short, upstream, remote, track, ...rest] = line.split("\0");
    if (!ref || !ref.startsWith("refs/heads/")) continue;
    out.push({
      name: ref.slice("refs/heads/".length), sha, short, upstream: upstream || null, remote: remote || null,
      gone: !!upstream && /\[gone\]/.test(track || ""), subject: rest.join("\0"),
    });
  }
  return out;
}

// git worktree list --porcelain → the branch names checked out anywhere.
export function parseWorktrees(text) {
  const out = new Set();
  for (const line of String(text || "").split("\n")) {
    if (line.startsWith("branch refs/heads/")) out.add(line.slice("branch refs/heads/".length));
  }
  return out;
}

// Why a gone branch must stay, or null when it can go.
export function skipReason(ref, { current, checkedOut, fetched }) {
  if (ref.name === current) return "current branch";
  if (checkedOut.has(ref.name)) return "checked out in a worktree";
  if (KEEP.includes(ref.name)) return "protected";
  if (fetched && ref.remote && ref.remote !== fetched) return `tracks ${ref.remote}, not fetched`;
  return null;
}

// The branches with a gone upstream, each with skip: reason | null.
export function candidates(refs, ctx) {
  return refs.filter((r) => r.gone).map((r) => ({ name: r.name, sha: r.sha, short: r.short, subject: r.subject, skip: skipReason(r, ctx) }));
}

// The repo's top folder, or null when `cwd` isn't in a git checkout.
export async function repoRoot(cwd, on) {
  if (!cwd) return null;
  try {
    const r = await git(["rev-parse", "--show-toplevel"], cwd, on, 5000);
    return r.code === 0 ? String(r.stdout).trim() || null : null;
  } catch {
    return null;
  }
}

async function state(root, on) {
  const [head, trees, refs] = await Promise.all([
    git(["rev-parse", "--abbrev-ref", "HEAD"], root, on),
    git(["worktree", "list", "--porcelain"], root, on),
    git(["for-each-ref", `--format=${FIELDS.join("%00")}`, "refs/heads"], root, on),
  ]);
  if (refs.code !== 0) throw new Error(lastLine(refs, "git for-each-ref failed"));
  if (trees.code !== 0) throw new Error(lastLine(trees, "git worktree list failed"));
  const current = head.code === 0 ? String(head.stdout).trim() : null;
  return { current: current === "HEAD" ? null : current, checkedOut: parseWorktrees(trees.stdout), refs: parseRefs(refs.stdout) };
}

// The remote a plain `git fetch` updates: the current branch's, else origin.
async function fetchedRemote(root, on, current) {
  if (current) {
    const r = await git(["config", "--get", `branch.${current}.remote`], root, on, 5000);
    const name = String(r.stdout || "").trim();
    if (r.code === 0 && name && name !== ".") return name;
  }
  return "origin";
}

// git fetch -p, then the list. Throws (nothing listed) when the fetch fails.
export async function preview(cwd, on) {
  const root = await repoRoot(cwd, on);
  if (!root) throw new Error("This folder isn't in a git repository.");
  const fetch = await git(["fetch", "-p"], root, on, 120000);
  if (fetch.code !== 0) throw new Error(`git fetch -p failed, so nothing was checked:\n${lastLine(fetch, `exit code ${fetch.code}`)}`);
  const s = await state(root, on);
  const fetched = await fetchedRemote(root, on, s.current);
  return { root, fetched, current: s.current, list: candidates(s.refs, { ...s, fetched }) };
}

// "Deleted branch x (was abc1234)." → "abc1234".
export function deletedSha(stdout) {
  const m = /\(was ([0-9a-f]+)\)/.exec(String(stdout || ""));
  return m ? m[1] : null;
}

// Delete these previewed branches ([{ name, sha }]), checking each again
// first. → [{ name, ok, sha, message }]
export async function prune(root, picked, on) {
  const s = await state(root, on);
  const now = new Map(s.refs.map((r) => [r.name, r]));
  const out = [];
  for (const want of picked) {
    const ref = now.get(want.name);
    if (!ref) { out.push({ name: want.name, ok: false, sha: want.short || null, message: "already gone" }); continue; }
    // Its remote branch must still be gone: pushed again since the preview,
    // it is somebody's work again.
    const why = ref.sha !== want.sha ? "has new commits since the preview"
      : !ref.gone ? "its remote branch is back"
      : skipReason(ref, { ...s, fetched: null });
    if (why) { out.push({ name: want.name, ok: false, sha: ref.short, message: `kept: ${why}` }); continue; }
    const r = await git(["branch", "-D", want.name], root, on);
    if (r.code === 0) out.push({ name: want.name, ok: true, sha: deletedSha(r.stdout) || ref.short, message: String(r.stdout).trim() });
    else out.push({ name: want.name, ok: false, sha: ref.short, message: lastLine(r, "git branch -D failed") });
  }
  return out;
}
