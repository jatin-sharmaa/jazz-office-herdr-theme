// Layout options from the office's own controls: lounge, floor collapse,
// terminal side.
import { shared, setShared, appHome, readTextFile, writeTextFile, notify, layoutOptions, layout, checking, run } from "herdr";
import { floorCollapsed, findNode, TOP_ID, WORK_ID, terminalSide, expandPlan, rememberSplit, collapseArgs, sideLayout } from "../core/collapse.js";
import { readJson, FLOOR_STORE, writeJson } from "./store.js";

// Set one of the shown layout's options (Settings > Look) from the office's
// own controls: options live in settings.json under layouts.<layout>.<key>,
// and Herdr applies a change to that file at once. Nothing to do when the
// value is already chosen.
export async function setLayoutOption(key, value) {
  const name = shared("layout");
  if (typeof name !== "string" || !name) return;
  const path = `${appHome()}/settings.json`;
  let text = "{}";
  try { text = await readTextFile(path); } catch { text = "{}"; }
  let s = {};
  try { s = JSON.parse(text) || {}; } catch { return; }
  s.layouts = s.layouts && typeof s.layouts === "object" ? s.layouts : {};
  const mine = s.layouts[name] && typeof s.layouts[name] === "object" ? s.layouts[name] : {};
  if (mine[key] === value) return;
  s.layouts[name] = { ...mine, [key]: value };
  try {
    await writeTextFile(path, `${JSON.stringify(s, null, 2)}\n`, text);
  } catch (e) {
    notify({ title: "Couldn't save the setting", body: String(e?.message || e), level: "warning" });
  }
}

export class LayoutOptions {
  // The shop's shutter (draw/shutter.js): down over the floor, or up.
  // `closed` true/false sets it; leave it out to flip it. Kept in shared
  // state, so every copy of the mod draws the same and it survives a restart.
  toggleShutter(closed) {
    const now = shared("office.shutter") === true;
    const next = typeof closed === "boolean" ? closed : !now;
    if (next !== now) setShared("office.shutter", next);
  }

  // Rail copy, every 200ms: the terminal pane is Herdr's own and can't be
  // drawn over, so a closed shutter hides it. Closing: the shutter rolls down
  // over the floor first, then the terminal goes and the shutter (as wide as
  // the floor) spreads over its place. Opening: the terminal comes back at
  // once and the shutter rolls up.
  syncShutterTerminal(cx) {
    if (checking()) return;
    const closed = shared("office.shutter") === true;
    if (this.shutterWas === closed) return;
    const first = this.shutterWas === undefined;
    this.shutterWas = closed;
    if (this.shutterTimer) { this.shutterTimer = null; }
    if (!closed) {
      if (!first) run("layout.show", { id: WORK_ID });
      return;
    }
    // Already closed at start: hide it now, no roll to wait for.
    if (first) { run("layout.hide", { id: WORK_ID }); return; }
    const token = {};
    this.shutterTimer = token;
    cx.timer.after(1150, () => {
      if (this.shutterTimer === token && shared("office.shutter") === true) run("layout.hide", { id: WORK_ID });
    });
  }

  toggleLounge() {
    setLayoutOption("lounge", layoutOptions().lounge === "hidden" ? "compact" : "hidden");
  }

  // True when the floor band is pinned to the rail. Read during render so the
  // button follows layout() (including a collapse Herdr restored at start).
  floorIsCollapsed() {
    try {
      return floorCollapsed(layout());
    } catch {
      return false;
    }
  }

  // Collapse pins office-top to the rail. Expand puts back the split that was
  // saved first, or the layout file's weights when nothing was saved.
  toggleFloor() {
    if (checking()) return;
    let root = null;
    try {
      root = layout();
    } catch {
      return;
    }
    if (!findNode(root, TOP_ID)) return;
    // Collapse pins a height: only when the terminal is under the floor.
    if (terminalSide(root) === "right") return;
    if (floorCollapsed(root)) {
      for (const args of expandPlan(readJson(FLOOR_STORE))) run("layout.resize", args);
      return;
    }
    const saved = rememberSplit(root);
    if (saved) writeJson(FLOOR_STORE, saved);
    run("layout.resize", collapseArgs());
  }

  // "bottom" or "right": where the terminal sits next to the floor.
  terminalSideNow() {
    try {
      return terminalSide(layout());
    } catch {
      return "bottom";
    }
  }

  // A click on the rail switch or the palette: remember it as the layout
  // option and move the terminal at once.
  chooseTerminalSide(side) {
    setLayoutOption("terminal_side", side);
    this.setTerminalSide(side);
  }

  syncTerminalSide() {
    const want = layoutOptions().terminal_side;
    if (want !== "right" && want !== "bottom") return;
    if (want === this.terminalSideNow()) return;
    // A layout.set that did not take is not retried in a loop.
    if (Date.now() - (this.sideTried || 0) < 3000) return;
    this.sideTried = Date.now();
    this.setTerminalSide(want);
  }

  setTerminalSide(side) {
    if (checking()) return;
    let root = null;
    try {
      root = layout();
    } catch {
      return;
    }
    // Applied even on the current side, so a click also repairs the arrangement.
    const tree = sideLayout(root, side);
    if (tree) run("layout.set", { layout: tree });
  }
}
