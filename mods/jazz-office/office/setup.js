// The setup checklist's state. The floor copy reads the machine (at start and
// every minute) and keeps the hidden items in data/jazz-office-setup.json,
// shared as "office.setupHidden". The palette's "Show the setup checklist"
// (rail copy) empties that list.
import { appHome, exec, readTextFile, writeTextFile, shared, setShared, layoutOptions, notify } from "herdr";
import { demoOn } from "../core/source.js";
import { jiraNow } from "../integrations/jira.js";
import { SETUP_SCRIPT, parseSetup, setupGaps } from "../integrations/setup.js";

const SETUP_FILE = () => `${appHome()}/data/jazz-office-setup.json`;

export async function loadSetupHidden() {
  try {
    const t = await readTextFile(SETUP_FILE());
    const j = t ? JSON.parse(t) : null;
    setShared("office.setupHidden", Array.isArray(j?.hidden) ? j.hidden : []);
  } catch { setShared("office.setupHidden", []); }
}

async function saveSetupHidden(hidden) {
  setShared("office.setupHidden", hidden);
  let before = null;
  try { before = await readTextFile(SETUP_FILE()); } catch {}
  try { await writeTextFile(SETUP_FILE(), `${JSON.stringify({ hidden }, null, 2)}\n`, before); }
  catch (e) { notify({ title: "Couldn't save the checklist", body: String(e?.message || e), level: "warning" }); }
}

export class Setup {
  async checkSetup() {
    try {
      const r = await exec("/bin/sh", ["-c", SETUP_SCRIPT, "sh", appHome()], { timeout: 4000 });
      this.setupFound = parseSetup(r?.stdout);
    } catch {
      // Keep the last answer. With none at all, say the check failed: the
      // helper and talk defaults wait for an answer, and would otherwise
      // never be applied (they then type their notices, as without a hook).
      if (!this.setupFound) this.setupFound = { failed: true };
    }
  }

  // What the card lists now: gaps not hidden. Nothing in demo mode.
  setupItems() {
    if (demoOn() || this.setupFound?.failed) return [];
    const opts = layoutOptions();
    const on = { strip: opts.agent_strip !== false, tickets: opts.tickets !== false };
    const hidden = new Set(shared("office.setupHidden") || []);
    return setupGaps(this.setupFound, on, !!jiraNow()).filter((g) => !hidden.has(g.key));
  }

  hideSetup(keys) {
    const hidden = new Set(shared("office.setupHidden") || []);
    for (const k of keys) hidden.add(k);
    saveSetupHidden([...hidden]);
  }

  showSetup() {
    saveSetupHidden([]);
  }
}
