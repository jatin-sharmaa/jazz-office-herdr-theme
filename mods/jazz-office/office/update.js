// "A newer Jazz Office is out": about once a day the rail reads version.js
// from GitHub's main branch; when it is newer than this copy's, everyone gets
// one toast per new version and an Update chip in the header until they
// update or hide it. The popup shows the steps; nothing is updated for them.
// Layout option `update_check` (Settings > Look) turns it off.
import { appHome, readTextFile, writeTextFile, setShared, shared, notify, openOverlay, layoutOptions, exec, run } from "herdr";
import { VERSION, LATEST_URL, REPO_URL } from "../version.js";
import { demoOn, spaces } from "../core/source.js";
import { cachedCatalog } from "./hire.js";
import { versionIn, newer, updateCommand } from "../core/versions.js";

export { updateCommand };

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
// What was read and told: { checked, latest, told, hidden }.
const STATE_FILE = () => `${appHome()}/data/jazz-office-update.json`;
// Where install.sh was run from: { path }. Written by install.sh.
const SOURCE_FILE = () => `${appHome()}/data/jazz-office-source.json`;

// The update to show, or null: from office.update, only while it is newer
// than this copy (after an install the reloaded mod has the new VERSION).
export function updateNow() {
  const u = shared("office.update");
  return u && u.latest && newer(u.latest, VERSION) ? u : null;
}

async function readJsonFile(path) {
  try {
    const t = await readTextFile(path);
    const v = t ? JSON.parse(t) : null;
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
}

// The state file and its text as read (writeTextFile writes only over that
// same text, so two copies can't both claim one toast).
async function readState() {
  let raw = null;
  try { raw = await readTextFile(STATE_FILE()); } catch { raw = null; }
  let state = {};
  try { const v = raw ? JSON.parse(raw) : null; if (v && typeof v === "object") state = v; } catch { /* rewritten below */ }
  return { state, raw };
}

// True when written; false when another copy wrote first (or it failed).
async function writeState(state, raw) {
  try { await writeTextFile(STATE_FILE(), JSON.stringify(state), raw); return true; } catch { return false; }
}

// What the update agent is asked: the same steps as the command, done the
// way the repo's CLAUDE.md says (it asks which extras first, and before
// replacing files the person changed).
export function updateTask(latest) {
  return [
    `Jazz Office ${latest} is out; this office runs ${VERSION}. Update it from this folder:`,
    "1. Run `git pull`. If it can't pull cleanly (local changes, another branch), stop and tell me what's in the way.",
    "2. Reinstall as CLAUDE.md says under \"When someone asks you to install it\": ask me which extras I want, and whether to pass --update, before running ./install.sh.",
    "3. Tell me what it reported, problems first.",
  ].join("\n");
}

// The popup's "Update with Claude": a new Claude agent in the repo install.sh
// ran from, in the current wing, given updateTask. Returns false when it
// can't (no repo known, or Claude Code isn't installed).
export function updateWithAgent(latest) {
  const source = shared("office.update")?.source;
  if (!source || !latest || demoOn()) return false;
  const catalog = cachedCatalog() || [];
  const claude = catalog.find((a) => a && a.key === "claude" && a.installed && Array.isArray(a.run));
  const argv = claude ? claude.run : catalog.length ? null : ["claude"];
  if (!argv) return false;
  const args = { argv, task: updateTask(latest), folder: source, name: "Update Jazz Office", focus: true };
  const here = spaces().find((x) => x.active);
  if (here?.id && !here.machine) args.space = here.id;
  run("tab.new", args);
  return true;
}

// One check. `force`: read GitHub now, not only once a day (the palette).
// Every copy that runs it agrees through the state file, so a toast goes out
// once per version.
export async function checkForUpdate(force = false) {
  if (demoOn()) return;
  if (layoutOptions().update_check === false) { setShared("office.update", null); return; }
  const { state, raw } = await readState();
  let latest = typeof state.latest === "string" ? state.latest : null;
  if (force || !state.checked || Date.now() - state.checked > DAY) {
    try {
      const r = await fetch(LATEST_URL, { headers: { "Cache-Control": "no-cache" } });
      const v = r.ok ? versionIn(await r.text()) : null;
      // Only a good read counts as checked: offline, it tries again next hour.
      if (v) { latest = v; state.checked = Date.now(); state.latest = v; }
    } catch {
      /* offline or GitHub down: keep what was read last */
    }
  }
  const source = (await readJsonFile(SOURCE_FILE()))?.path || null;
  const available = latest && newer(latest, VERSION) ? latest : null;
  setShared("office.update", available
    ? { latest: available, current: VERSION, hidden: state.hidden === available, source, checked: state.checked || null }
    : { latest: null, current: VERSION, checked: state.checked || null });
  const tell = !!available && state.told !== available;
  if (tell) state.told = available;
  // Only the copy whose write lands posts the toast.
  if (await writeState(state, raw) && tell) {
    notify({
      title: `Jazz Office ${available} is available`,
      body: `You have ${VERSION}. Click for how to update.`,
      level: "info",
      timeout: 15000,
      action: { name: "jazz-office.update" },
    });
  }
}

// The rail: check now (a recent read is reused) and every hour after.
export function startUpdates(cx) {
  const run = (c) => c.spawn(async (c2) => {
    try { await checkForUpdate(false); } catch (e) { console.error("jazz-office: update check failed", e); }
    c2.notify();
  });
  run(cx);
  cx.timer.every(HOUR, (cx2) => run(cx2));
}

// The popup's start: a check from the palette reads GitHub now.
export function startUpdatePopup(view, given, cx) {
  if (!given.check) return;
  view.updateChecking = true;
  cx.spawn(async (c2) => {
    try { await checkForUpdate(true); } catch { /* the popup says what it knows */ }
    view.updateChecking = false;
    c2.notify();
  });
}

// "Hide until the next version": the chip goes, the next version brings it back.
export async function hideUpdate() {
  const u = shared("office.update");
  if (!u || !u.latest) return;
  setShared("office.update", { ...u, hidden: true });
  const { state, raw } = await readState();
  state.hidden = u.latest;
  await writeState(state, raw);
}

export function openUpdate(check = false) {
  openOverlay({ mod: "jazz-office", props: { role: "update", check }, kind: "popup", width: 460, frame: "none" });
}

export function openReleaseNotes() {
  exec("open", [`${REPO_URL}/commits/main`]).catch(() => {});
}
