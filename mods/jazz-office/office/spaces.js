// Spaces (wings): picker, rename, archive, restore, delete, new, names.
import { spaces, demoOn } from "../core/source.js";
import { props, openOverlay, closeOverlay, shared, notify, run, setShared } from "herdr";
import { archivedIds, withArchived, without } from "../floor/archive.js";
import { unnamedSpaces, randomSpaceName } from "../floor/spacenames.js";

export class Spaces {
  // The header's space picker. The header block's `spaceFolder` prop, when
  // set, is where + New space starts (else Herdr's default: the focused
  // terminal's folder, else home).
  openSpaces() {
    const folder = typeof props()?.spaceFolder === "string" ? props().spaceFolder : null;
    openOverlay({ mod: "jazz-office", props: { role: "spaces", folder }, kind: "popup", width: 260, frame: "none" });
  }

  closePicker() {
    const overlay = props()?.overlay;
    if (overlay) closeOverlay(overlay);
  }

  // Both open Herdr's prompt, which runs the command with the typed name.
  renameSpace(id) {
    const space = spaces().find((s) => s.id === id);
    this.closePicker();
    if (!space || demoOn()) return;
    this.askName("Rename space", space.named ? space.name : "", { name: "space.rename", args: { id } }, "Empty: a random name.");
  }

  // Archive: put its tabs away and stop drawing it. Its terminals keep
  // running. Showing it would undo the settle, so another space is shown
  // first; the last space is never archived.
  archiveSpace(id) {
    const all = spaces();
    const space = all.find((s) => s.id === id);
    const hidden = archivedIds(shared("office.archive"));
    const others = all.filter((s) => s.id !== id && !hidden.has(s.id));
    if (!space || demoOn()) return this.closePicker();
    if (!others.length) {
      notify({ title: "Can't archive the last space", body: "Make another space first." });
      return this.closePicker();
    }
    if (space.active) run("space.select", { id: others[0].id });
    for (const tab of space.tabs || []) run("tab.settle", { id: tab.id });
    setShared("office.archive", withArchived(shared("office.archive"), space, Date.now()));
    this.closePicker();
  }

  unsettleSpace(id) {
    const space = spaces().find((s) => s.id === id);
    for (const tab of space?.tabs || []) run("tab.unsettle", { id: tab.id });
    setShared("office.archive", without(shared("office.archive"), id));
  }

  restoreSpace(id) {
    this.closePicker();
    if (demoOn()) return;
    this.unsettleSpace(id);
    run("space.select", { id });
  }

  // Delete now ends every terminal in it, so this never passes `confirmed`:
  // Herdr's own dialog asks first. The archive entry drops out on the floor's
  // next tick once the space is gone.
  deleteSpace(id) {
    this.closePicker();
    if (!id || demoOn()) return;
    run("space.close", { id });
  }

  newSpace(title = "New space") {
    const folder = props()?.folder;
    this.closePicker();
    if (demoOn()) return;
    this.askName(title, "", { name: "space.new", args: folder ? { folder } : {} }, "Empty: a random name.");
  }

  pickSpace(id) {
    run("space.select", { id });
    // The floor shows every wing: bring this one's strip into view (drawFloor).
    setShared("office.scrollTo", { space: id, at: Date.now() });
    const overlay = props()?.overlay;
    if (overlay) closeOverlay(overlay);
  }

  // A space left without a name gets a random one (spacenames.js). Asked once
  // per space for a few seconds, until Herdr's rename shows up in spaces().
  nameSpaces() {
    if (demoOn()) return;
    const all = spaces();
    const now = Date.now();
    this.spaceNaming = this.spaceNaming || new Map();
    const taken = all.map((s) => s.name);
    for (const space of unnamedSpaces(all)) {
      const asked = this.spaceNaming.get(space.id);
      if (asked && now - asked.at < 5000) continue;
      const name = randomSpaceName([...taken, ...[...this.spaceNaming.values()].map((a) => a.name)]);
      this.spaceNaming.set(space.id, { name, at: now });
      taken.push(name);
      run("space.rename", { id: space.id, name });
    }
    // Forget spaces that are gone or now have their name.
    const waiting = new Set(unnamedSpaces(all).map((s) => s.id));
    for (const id of [...this.spaceNaming.keys()]) if (!waiting.has(id)) this.spaceNaming.delete(id);
  }
}
