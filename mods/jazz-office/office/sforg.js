// The Salesforce default org in the bottom bar, and its picker (VS Code's
// "Set a Default Org" quick pick). Data and sf calls: ../sforg.js.
import { focused, shared, setShared, openOverlay, closeOverlay, props, run, notify, checking, exec } from "herdr";
import { InputState } from "gpui-base";
import { spaces, demoOn } from "../core/source.js";
import { findProject, readDefault, listOrgs, sf, sfTabCommand } from "../integrations/sforg.js";

export const SF_STATE = "office.sf";
export const SF_ORGS = "office.sfOrgs";
const DEFAULT_ALIAS = "devOrg";
const LOGIN = { production: "https://login.salesforce.com", sandbox: "https://test.salesforce.com" };

const orgName = (o) => (o.alias ? `${o.alias} - ${o.username}` : o.username);

export class SfOrg {
  // Rail only, every 2 s: the focused terminal's project and its default
  // org. Focus outside a Salesforce project (another repo, a mod pane) keeps
  // the last project shown; before any, the first repo of a wing that is one.
  watchSfOrg(cx) {
    if (this.role !== "rail" || checking() || demoOn()) return;
    let cwd = null;
    try { cwd = focused()?.cwd || null; } catch { cwd = null; }
    if (!this.sfCwd && !cwd) {
      const all = shared("office.wingRepos");
      const roots = all && typeof all === "object" ? Object.values(all).flat().filter((r) => r && !r.machine).map((r) => r.root) : [];
      if (!this.sfSeed) this.sfSeed = roots;
      cwd = this.sfSeed.shift() || null;
    }
    const now = Date.now();
    const moved = !!cwd && cwd !== this.sfCwd;
    if (!moved && now - (this.sfAt || 0) < 5000) return;
    if (this.sfBusy) return;
    if (moved) this.sfCwd = cwd;
    this.sfAt = now;
    this.sfBusy = true;
    if (!this.sfProjects) this.sfProjects = new Map();
    const at = this.sfCwd;
    cx.spawn(async (cx2) => {
      try {
        if (!at) return;
        if (!this.sfProjects.has(at)) this.sfProjects.set(at, await findProject(at));
        const found = this.sfProjects.get(at);
        if (found) this.sfLast = found;
        else if (!this.sfLast) this.sfCwd = null;
        const proj = found || this.sfLast;
        if (!proj) return;
        const before = JSON.stringify(shared(SF_STATE) || null);
        const next = { ...proj, ...(await readDefault(proj.root)) };
        if (JSON.stringify(next) !== before) {
          setShared(SF_STATE, next);
          cx2.notify();
        }
      } catch { /* next tick tries again */ } finally {
        this.sfBusy = false;
      }
    });
  }

  openOrgPicker() {
    if (!shared(SF_STATE)) return;
    openOverlay({ mod: "jazz-office", props: { role: "sforg" }, kind: "dialog", width: 600, height: 420, frame: "none" });
  }

  // "Open Default Org": sf org open, in the background (it opens the browser).
  openDefaultOrg() {
    const s = shared(SF_STATE);
    if (!s || !s.target) return;
    sf(["org", "open", "--target-org", s.target], s.root, 120000).then((r) => {
      if (r.code !== 0) notify({ title: "Couldn't open the org", body: (r.stderr || r.stdout || "").trim().split("\n").pop(), level: "warning" });
    });
    notify({ title: `Opening ${s.alias || s.username}…`, level: "info", timeout: 2500 });
  }

  // The picker's own setup (role "sforg").
  initOrgPicker() {
    this.sfStep = null;
    this.sfSel = 0;
    this.sfQuery = "";
    this.sfError = null;
    this.sfInput = InputState.new({ placeholder: "Select an org to set as the default, or type to filter" });
    this.sfInput.on("change", (_e, cx) => { this.sfQuery = this.sfInput.value(); this.sfSel = 0; cx.notify(); });
    this.sfInput.on("submit", (_e, cx) => this.sfSubmit(cx));
    this.sfInput.focus();
    this.refreshOrgs();
  }

  refreshOrgs() {
    const s = shared(SF_STATE);
    if (!s || checking() || demoOn()) return;
    this.sfLoading = true;
    listOrgs(s.root).then((orgs) => {
      setShared(SF_ORGS, { at: Date.now(), orgs });
      this.sfLoading = false;
      this.sfError = null;
    }).catch((e) => {
      this.sfLoading = false;
      this.sfError = String(e?.message || e);
    });
  }

  // What the list shows now: [{ id, icon, label, detail, current, act }].
  sfItems() {
    const s = shared(SF_STATE) || {};
    const q = String(this.sfQuery || "").trim().toLowerCase();
    const match = (it) => !q || `${it.label} ${it.detail || ""}`.toLowerCase().includes(q);
    const step = this.sfStep;
    if (!step) {
      const orgs = (shared(SF_ORGS)?.orgs || []).map((o) => ({
        id: `org:${o.username}`, icon: "org", label: orgName(o),
        detail: [o.kind, o.devHub ? "Dev Hub" : null, o.expired ? "expired" : null].filter(Boolean).join(" · "),
        current: s.username === o.username || (!!s.target && (s.target === o.alias || s.target === o.username)),
        dim: o.expired, act: (cx) => this.setDefaultOrg(o, cx),
      }));
      const cmds = [
        { id: "auth", icon: "+", label: "SFDX: Authorize an Org", act: (cx) => this.sfGo({ kind: "auth", stage: "url" }, cx) },
        { id: "hub", icon: "+", label: "SFDX: Authorize a Dev Hub", act: (cx) => this.sfGo({ kind: "hub", stage: "url" }, cx) },
        { id: "scratch", icon: "+", label: "SFDX: Create a Default Scratch Org…", act: (cx) => this.sfScratchDefs(cx) },
        { id: "clean", icon: "-", label: "SFDX: Remove Deleted and Expired Orgs", act: (cx) => this.sfRun(["org", "list", "--clean", "--no-prompt"], "sf: clean orgs", cx) },
      ];
      return [...cmds.filter(match), ...orgs.filter(match)];
    }
    if (step.stage === "url") {
      const list = [
        s.loginUrl ? { id: "u-proj", label: "Project Default", detail: s.loginUrl, url: s.loginUrl } : null,
        { id: "u-prod", label: "Production", detail: LOGIN.production, url: LOGIN.production },
        { id: "u-sand", label: "Sandbox", detail: LOGIN.sandbox, url: LOGIN.sandbox },
        { id: "u-custom", label: "Custom", detail: "Enter a custom login URL", url: null },
      ].filter(Boolean);
      return list.filter(match).map((u) => ({ ...u, icon: "", act: (cx) => this.sfGo(u.url ? { ...step, stage: "alias", url: u.url } : { ...step, stage: "custom" }, cx) }));
    }
    if (step.stage === "def") {
      return (step.defs || []).filter((d) => !q || d.toLowerCase().includes(q))
        .map((d) => ({ id: `def:${d}`, icon: "", label: d, act: (cx) => this.sfGo({ ...step, stage: "alias", def: d }, cx) }));
    }
    return [];
  }

  // A text step (custom URL, alias, days): what the input asks for.
  sfPrompt() {
    const step = this.sfStep;
    if (!step) return null;
    if (step.stage === "custom") return "Enter a custom login URL (Enter to confirm, Esc to cancel)";
    if (step.stage === "alias") return `Enter an org alias or press Enter for the default (${DEFAULT_ALIAS})`;
    if (step.stage === "days") return "Enter the number of days (1–30) the scratch org lasts, or press Enter for 7";
    if (step.stage === "url") return "Pick the login URL for the org";
    if (step.stage === "def") return "Pick a scratch org definition file";
    return null;
  }

  sfGo(step, cx) {
    this.sfStep = step;
    this.sfSel = 0;
    this.sfQuery = "";
    this.sfError = null;
    this.sfInput.set_value("");
    this.sfInput.focus();
    if (cx) cx.notify();
  }

  sfScratchDefs(cx) {
    const s = shared(SF_STATE);
    if (!s || !s.root) { this.sfError = "Open the org picker from a Salesforce project."; cx.notify(); return; }
    exec("/bin/sh", ["-c", "ls config/*.json 2>/dev/null"], { cwd: s.root, timeout: 5000 }).then((r) => {
      const defs = String(r.stdout || "").split("\n").map((x) => x.trim()).filter(Boolean);
      if (!defs.length) { this.sfError = "No definition files in config/ (for example config/project-scratch-def.json)."; cx.notify(); return; }
      this.sfGo({ kind: "scratch", stage: "def", defs }, cx);
    }).catch((e) => { this.sfError = `Couldn't list config/: ${String(e?.message || e)}`; cx.notify(); });
  }

  sfMove(delta, cx) {
    const n = this.sfItems().length;
    if (!n) return;
    this.sfSel = (this.sfSel + delta + n) % n;
    cx.notify();
  }

  // Enter: the highlighted item, or the text step's value.
  sfSubmit(cx) {
    const step = this.sfStep;
    const text = String(this.sfInput.value() || "").trim();
    if (step && step.stage === "custom") {
      if (!/^https:\/\/\S+$/.test(text)) { this.sfError = "Enter a URL that starts with https://"; cx.notify(); return; }
      this.sfGo({ ...step, stage: "alias", url: text }, cx);
      return;
    }
    if (step && step.stage === "alias") {
      const alias = text || DEFAULT_ALIAS;
      if (!/^[\w.@-]+$/.test(alias)) { this.sfError = "An alias has no spaces or quotes."; cx.notify(); return; }
      if (step.kind === "scratch") { this.sfGo({ ...step, stage: "days", alias }, cx); return; }
      const args = ["org", "login", "web", "--alias", alias, "--instance-url", step.url, step.kind === "hub" ? "--set-default-dev-hub" : "--set-default"];
      this.sfRun(args, step.kind === "hub" ? "sf: authorize dev hub" : "sf: authorize org", cx);
      return;
    }
    if (step && step.stage === "days") {
      const days = text ? Number.parseInt(text, 10) : 7;
      if (!Number.isInteger(days) || days < 1 || days > 30) { this.sfError = "Enter a number from 1 to 30."; cx.notify(); return; }
      this.sfRun(["org", "create", "scratch", "--definition-file", step.def, "--alias", step.alias, "--duration-days", String(days), "--set-default"], "sf: scratch org", cx);
      return;
    }
    const items = this.sfItems();
    const it = items[Math.min(this.sfSel, items.length - 1)];
    if (it) it.act(cx);
  }

  // sf config set target-org in the project (VS Code sets it there too).
  setDefaultOrg(org, cx) {
    const s = shared(SF_STATE);
    if (!s) return;
    const target = org.alias || org.username;
    this.sfBusyText = `Setting ${target}…`;
    cx.notify();
    sf(["config", "set", `target-org=${target}`], s.root, 60000).then((r) => {
      this.sfBusyText = null;
      if (r.code !== 0) {
        this.sfError = (r.stderr || r.stdout || "sf config set failed").trim().split("\n").pop();
        cx.notify();
        return;
      }
      setShared(SF_STATE, { ...s, target, scope: "local", alias: org.alias, username: org.username });
      const id = props()?.overlay;
      if (id) closeOverlay(id);
    }).catch((e) => {
      this.sfBusyText = null;
      this.sfError = `sf didn't run: ${String(e?.message || e)}`;
      cx.notify();
    });
  }

  // Commands that need a browser or take a while run in a new terminal tab
  // in the project, where their output stays (VS Code's output panel).
  sfRun(args, name, cx) {
    const s = shared(SF_STATE);
    if (!s) return;
    const space = spaces().find((x) => x.active);
    const spec = { argv: ["/bin/sh", "-c", sfTabCommand(args)], folder: s.root, name, focus: true };
    if (space?.id) spec.space = space.id;
    run("tab.new", spec);
    setShared(SF_ORGS, null);
    const id = props()?.overlay;
    if (id) closeOverlay(id);
    if (cx) cx.notify();
  }
}
