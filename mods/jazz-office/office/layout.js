// Layout options from the office's own controls: lounge, floor collapse,
// terminal side.
import { shared, appHome, readTextFile, writeTextFile, notify, layoutOptions, layout, checking, run } from "herdr";
import { floorCollapsed, findNode, TOP_ID, terminalSide, expandPlan, rememberSplit, collapseArgs, sideLayout } from "../collapse.js";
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
