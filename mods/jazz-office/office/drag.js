// Dragging desks, rooms and the lounge edge.
import { K } from "../core/scale.js";
import { demoOn, spaces, agents, panes } from "../core/source.js";
import { checking, run, notify } from "herdr";
import { moveSeat, swallowsClick } from "../floor/seats.js";
import { withShells } from "../floor/people.js";
import { writeJson, SEAT_STORE, LOUNGE_STORE } from "./store.js";

export class Drag {
  // Dragging a desk to another seat in its space. Office-only order: the
  // seat numbers in local storage, nothing in Herdr changes. Pointer
  // positions come from the floor's world element, in drawn pixels, and the
  // layout is in unscaled units, hence / K.
  pressDesk(address, space, e) {
    this.dragClick = null;
    this.deskPress = { address, space, x: e?.position?.x ?? 0, y: e?.position?.y ?? 0 };
  }

  moveDesk(e, cx) {
    if (this.roomPress) {
      if (this.roomDrag) return;
      const rx = e?.position?.x ?? 0;
      const ry = e?.position?.y ?? 0;
      if (Math.hypot(rx - this.roomPress.x, ry - this.roomPress.y) < 10) return;
      this.roomDrag = { id: this.roomPress.id, target: null };
      cx.notify();
      return;
    }
    const press = this.deskPress;
    if (!press) return;
    const x = e?.position?.x;
    const y = e?.position?.y;
    // Only the start of a drag is decided here; which desk it is over comes
    // from the desks themselves (overDesk), so there is no pointer math to
    // get wrong under the office's scale.
    if (this.deskDrag) return;
    if (Math.hypot((x ?? 0) - press.x, (y ?? 0) - press.y) < 10) return;
    // Kept so a drag that leaves the floor can put everything back.
    this.deskDrag = { address: press.address, space: press.space, before: this.seats };
    cx.notify();
  }

  // Live reorder: passing over another desk in the same space moves the
  // dragged desk into its seat right away, and the desks in between slide
  // over. The layout itself shows where it will land.
  overDesk(address, space, on, cx) {
    if (this.roomDrag) return this.overRoom(space, on, cx);
    const drag = this.deskDrag;
    if (drag && on && space !== drag.space) return this.overRoom(space, on, cx);
    if (drag && on && drag.target) {
      drag.target = null;
      cx.notify();
    }
    if (!drag || !on || space !== drag.space || address === drag.address) return;
    this.seats = moveSeat(this.seats, drag.space, drag.address, address);
    cx.notify();
  }

  // The room under the pointer during a room or desk drag: where it would
  // land. A desk over its own room has no target (that is a reorder).
  overRoom(space, on, cx) {
    const drag = this.roomDrag || this.deskDrag;
    if (!drag || !on) return;
    const own = this.roomDrag ? this.roomDrag.id : this.deskDrag.space;
    const target = space && space !== own ? space : null;
    if (drag.target === target) return;
    drag.target = target;
    cx.notify();
  }

  pressRoom(id, e) {
    this.dragClick = null;
    this.roomPress = { id, x: e?.position?.x ?? 0, y: e?.position?.y ?? 0 };
  }

  dropDesk(cx) {
    const room = this.roomDrag;
    this.roomPress = null;
    if (room) {
      this.roomDrag = null;
      this.dragClick = { moved: true, at: Date.now() };
      if (room.target && room.target !== room.id) this.moveRoom(room.id, room.target);
      if (cx) cx.notify();
      return;
    }
    const drag = this.deskDrag;
    this.deskPress = null;
    if (!drag) return;
    this.deskDrag = null;
    if (drag.target && drag.target !== drag.space) {
      this.seats = drag.before;
      this.dragClick = { moved: true, at: Date.now() };
      this.moveDeskToSpace(drag.address, drag.space, drag.target, cx);
      if (cx) cx.notify();
      return;
    }
    // Only a drag that really moved a desk swallows the click that follows.
    this.dragClick = { moved: this.seats !== drag.before, at: Date.now() };
    writeJson(SEAT_STORE, this.seats);
    if (cx) cx.notify();
  }

  cancelDeskDrag(cx) {
    if (this.roomPress || this.roomDrag) {
      this.roomPress = null;
      this.roomDrag = null;
      if (cx) cx.notify();
    }
    if (!this.deskPress && !this.deskDrag) return;
    if (this.deskDrag && this.deskDrag.before) this.seats = this.deskDrag.before;
    this.deskPress = null;
    this.deskDrag = null;
    if (cx) cx.notify();
  }

  // The release at the end of a drag is not also a click.
  consumeDragClick() {
    // A click means the button came back up: no press is pending any more.
    this.deskPress = null;
    const swallow = swallowsClick(this.dragClick);
    this.dragClick = null;
    return swallow;
  }

  // A room dropped on another takes that room's place in Herdr's space
  // order (the floor, the header's wings and ⌃1-⌃9 all follow it).
  moveRoom(id, target) {
    if (checking() || demoOn()) return;
    const all = spaces();
    const index = all.findIndex((s) => s.id === target);
    if (index < 0 || !all.some((s) => s.id === id)) return;
    run("space.move", { id, index: index + 1 });
  }

  // Move up / Move down from a wing's ⋯ menu: one step in Herdr's order.
  moveSpaceBy(id, step) {
    if (checking() || demoOn()) return;
    const all = spaces();
    const from = all.findIndex((s) => s.id === id);
    const to = from + step;
    if (from < 0 || to < 0 || to >= all.length) return;
    this.moveRoom(id, all[to].id);
  }

  // A desk dropped in another wing: its terminal moves there, still running.
  // Herdr has no move-tab-to-space command, so: park it (pane away, process
  // kept), show the target wing, keep it as a new tab there, give the tab its
  // old name, and go back to the wing that was shown. A wing's last desk is
  // refused: an empty space closes.
  moveDeskToSpace(address, from, to, cx) {
    if (checking() || demoOn() || !cx) return;
    const all = spaces();
    const src = all.find((s) => s.id === from);
    const dst = all.find((s) => s.id === to);
    if (!src || !dst) return;
    if ((src.machine ?? null) !== (dst.machine ?? null)) {
      notify({ title: "Can't move between machines", body: `${src.name} and ${dst.name} are on different machines.`, level: "warning" });
      return;
    }
    const inSrc = withShells(agents(), panes(), all).filter((a) => a.space === from);
    if (inSrc.length <= 1) {
      notify({ title: "That's the last desk in " + (src.name || "this wing"), body: "Moving it would close the wing. Add another desk there first.", level: "warning" });
      return;
    }
    const pane = panes().find((p) => p && p.terminal === address);
    const tab = pane ? (src.tabs || []).find((t) => t.id === pane.tab) : null;
    // Numbered tabs are Herdr's automatic names; only a given name is carried over.
    const tabName = tab && tab.name && !/^\d+$/.test(String(tab.name)) ? tab.name : null;
    const shown = all.find((s) => s.active)?.id || null;
    // Not a helper to auto-promote while it is between panes.
    if (!this.autoPromoted) this.autoPromoted = new Set();
    this.autoPromoted.add(address);
    cx.spawn(async (cx2) => {
      const sleep = (ms) => new Promise((resolve) => cx2.timer.after(ms, () => resolve()));
      const paneOf = () => panes().find((p) => p && p.terminal === address) || null;
      run("terminal.park", { terminal: address });
      for (let i = 0; i < 30 && paneOf(); i += 1) await sleep(100);
      if (paneOf()) {
        notify({ title: "Couldn't move the desk", body: "Herdr did not release its pane.", level: "error" });
        return;
      }
      run("space.select", { id: to });
      await sleep(150);
      run("terminal.keep", { terminal: address, place: "tab" });
      let placed = null;
      for (let i = 0; i < 40 && !(placed = paneOf()); i += 1) await sleep(100);
      if (placed && tabName) run("tab.rename", { id: placed.tab, name: tabName });
      if (shown && shown !== to) run("space.select", { id: shown });
      if (!placed) notify({ title: "Desk is between wings", body: `It is still running (${address}). Peek it from the sidebar and Keep it.`, level: "warning" });
      cx2.notify();
    });
  }

  // Dragging the lounge edge. Positions are window coordinates; only the
  // difference from where the press started matters.
  startLoungeDrag(e, width, cx) {
    this.drag = { x: e?.position?.x ?? 0, w: width };
    this.dragged = false;
    cx.notify();
  }

  moveLoungeDrag(e, cx) {
    if (!this.drag) return;
    const x = e?.position?.x;
    if (!Number.isFinite(x)) return;
    // The pointer moves in real pixels; the lounge width is in unscaled units.
    const w = Math.round(this.drag.w + (x - this.drag.x) / (this.scaleNow || K));
    if (w !== this.loungeW) {
      this.loungeW = w;
      this.dragged = true;
      cx.notify();
    }
  }

  // True when a drag just ended, so the release is not also a click on the floor.
  endLoungeDrag(cx) {
    if (!this.drag) return false;
    const was = this.dragged;
    this.drag = null;
    this.dragged = false;
    if (Number.isFinite(this.loungeW)) writeJson(LOUNGE_STORE, { w: this.loungeW });
    if (cx) cx.notify();
    return was;
  }
}
