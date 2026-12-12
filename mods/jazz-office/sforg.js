// The Salesforce default org, as VS Code's Salesforce extensions show it:
// the project is the nearest folder with sfdx-project.json above the focused
// terminal; its default org is target-org in <project>/.sf/config.json, else
// in ~/.sf/config.json. Aliases are in ~/.sfdx/alias.json.
import { readTextFile, exec, home } from "herdr";

// Runs the sf CLI found on PATH, else under nvm or Homebrew, with its
// folder first on PATH so its node is found too.
export const FIND_SF = 'p=$(command -v sf 2>/dev/null); [ -x "$p" ] || for c in "$HOME"/.nvm/versions/node/*/bin/sf /opt/homebrew/bin/sf /usr/local/bin/sf "$HOME"/.local/bin/sf; do [ -x "$c" ] && p=$c; done; [ -x "$p" ] || { echo "The Salesforce CLI (sf) was not found." >&2; exit 127; }; PATH="$(dirname "$p"):$PATH"; export PATH';

export function sf(args, cwd, timeout = 60000) {
  return exec("/bin/sh", ["-c", `${FIND_SF}; exec "$p" "$@"`, "sf", ...args], { cwd: cwd || home(), timeout });
}

const shq = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;

// A shell line for a terminal tab: run sf with these args, then stay in a
// shell so the output can be read.
export function sfTabCommand(args) {
  return `${FIND_SF}; echo "+ sf ${args.map(shq).join(" ")}"; "$p" ${args.map(shq).join(" ")}; echo; echo "Finished. Close this tab when you are done."; exec "\${SHELL:-/bin/zsh}" -l`;
}

async function readJsonFile(path) {
  try {
    const text = await readTextFile(path);
    return text == null ? null : JSON.parse(text);
  } catch {
    return null;
  }
}

const parentDir = (dir) => {
  const d = String(dir).replace(/\/+$/, "");
  const i = d.lastIndexOf("/");
  return i <= 0 ? null : d.slice(0, i);
};

// The nearest folder at or above `cwd` with sfdx-project.json, or null.
export async function findProject(cwd) {
  let dir = cwd ? String(cwd).replace(/\/+$/, "") : null;
  for (let i = 0; dir && i < 12; i += 1) {
    if (dir === home()) return null;
    const p = await readJsonFile(`${dir}/sfdx-project.json`);
    if (p) return { root: dir, name: p.name || dir.slice(dir.lastIndexOf("/") + 1), loginUrl: p.sfdcLoginUrl || null };
    dir = parentDir(dir);
  }
  return null;
}

// { target, scope: "local" | "global" | null, alias, username }
export async function readDefault(root) {
  const local = await readJsonFile(`${root}/.sf/config.json`);
  const global = await readJsonFile(`${home()}/.sf/config.json`);
  const aliases = ((await readJsonFile(`${home()}/.sfdx/alias.json`)) || {}).orgs || {};
  const target = local?.["target-org"] || global?.["target-org"] || null;
  const scope = local?.["target-org"] ? "local" : global?.["target-org"] ? "global" : null;
  let alias = null;
  let username = null;
  if (target) {
    if (aliases[target]) { alias = target; username = aliases[target]; }
    else {
      username = target;
      alias = Object.keys(aliases).find((a) => aliases[a] === target) || null;
    }
  }
  return { target, scope, alias, username };
}

// Every authorised org: [{ alias, username, kind, devHub, expired, url }].
export async function listOrgs(cwd) {
  const r = await sf(["org", "list", "--skip-connection-status", "--json"], cwd, 60000);
  let data = null;
  try { data = JSON.parse(r.stdout); } catch { data = null; }
  if (!data || !data.result) throw new Error((r.stderr || r.stdout || "sf org list failed").trim().split("\n").pop());
  const res = data.result;
  const seen = new Map();
  const add = (o, scratch) => {
    if (!o || !o.username || seen.has(o.username)) return;
    const expired = scratch && (o.isExpired === true || o.status === "Expired" || o.status === "Deleted");
    seen.set(o.username, {
      alias: o.alias || null,
      username: o.username,
      kind: scratch ? "Scratch org" : o.isSandbox ? "Sandbox" : "Production",
      devHub: !!o.isDevHub,
      expired,
      expires: scratch ? o.expirationDate || null : null,
      url: o.instanceUrl || null,
    });
  };
  for (const o of res.nonScratchOrgs || []) add(o, false);
  for (const o of res.devHubs || []) add(o, false);
  for (const o of res.sandboxes || []) add(o, false);
  for (const o of res.other || []) add(o, false);
  for (const o of res.scratchOrgs || []) add(o, true);
  return [...seen.values()].sort((a, b) => String(a.alias || a.username).localeCompare(String(b.alias || b.username)));
}
