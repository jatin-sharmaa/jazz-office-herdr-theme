// The office floor: wings, repo rooms, lounge, scrolling, and the card drawer.
import { MIN_K, setScale, floorTop } from "../core/scale.js";
import { div, svg, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { shared, layoutOptions } from "herdr";
import { C, ART, statusOf } from "../core/theme.js";
import { safeId, truncate } from "../core/text.js";
import { layoutFloor } from "../floor/place.js";
import { PLAIN_RUG } from "../floor/rooms.js";
import { activityOf } from "../floor/props.js";
import { syncWords } from "../floor/wings.js";
import { homeTilde, pillKey, menuDot, stop, castBody } from "./ui.js";
import { CARD_DRAWER_W, detailCard } from "./card.js";
import { needsBox, needsDock, NEEDS_GAP } from "./needs.js";
import { drawTicketsPanel } from "./tickets-panel.js";
import { drawSetupCard } from "./setup.js";
import { drawShutter } from "./shutter.js";
import { walkFor, personToken, deskArt } from "./desk.js";
import { pulse } from "../core/motion.js";

// Uncommitted files in a checkout, red when some are conflicted.
function dirtChip(info) {
  const files = Number(info?.files) || 0;
  const conflicts = Number(info?.conflicts) || 0;
  if (!files) return null;
  const hot = conflicts > 0;
  return div().px(6).h(16).flex().items_center().rounded(6).flex_shrink_0()
    .bg(hot ? C.hotBg : C.dirtBg).text_size(10).font_weight(700).text_color(hot ? C.hot : statusOf("blocked").fg)
    .child(hot ? `${conflicts} conflict${conflicts === 1 ? "" : "s"}` : `${files} changed`);
}

// How long each unread agent speaks before the next one takes a turn.
const UNREAD_TURN_MS = 6000;

// "Unread 12m · come look", from when it finished (since).
function unreadLine(person, now, count) {
  const at = person.changed || person.since;
  const mins = at ? Math.max(0, Math.round((now - at) / 60000)) : null;
  const ago = mins == null ? "" : mins < 1 ? " · just now" : mins < 60 ? ` · ${mins}m` : ` · ${Math.floor(mins / 60)}h ${mins % 60}m`;
  const more = count > 1 ? ` (${count} unread)` : "";
  return `I'm done, you haven't looked${ago}${more}`;
}

// A repo wing: the repo's strip (name, folder, counts, + New worktree, ⋯,
// fold), then an alcove per checkout with its branch, ahead/behind and
// uncommitted files. Alcoves are the drop targets for desks, by space id.
function drawRepoRug(world, rug, scene, view, drag, roomDrag) {
  const tint = rug.tint || PLAIN_RUG;
  const rid = safeId(rug.id);
  const sum = rug.summary || {};
  // What the repo's ⋯ menu shows (a popup copy reads nothing itself).
  const menu = () => ({
    repo: rug.key, space: rug.space, machine: rug.machine, root: rug.root, name: rug.name, folded: rug.folded, people: rug.people,
    trees: rug.alcoves.map((a) => ({ path: a.top, branch: a.info?.branch, main: !a.info?.linked, n: a.desks.length })),
  });
  world.child(div().id(`rug-${rid}`).absolute().left(rug.x).top(rug.y)
    .when(rug.last, (el) => el.right(12 + (scene.rightPad || 0) + (rug.inset || 0))).when(!rug.last, (el) => el.w(rug.w))
    .when(rug.bottomRow && scene.fits, (el) => el.bottom(12)).when(!(rug.bottomRow && scene.fits), (el) => el.h(rug.h))
    .rounded(16).bg(tint.fill).border(1).border_color(tint.edge));
  const people = sum.working + sum.idle + sum.blocked;
  world.child(h_flex().id(`repo-head-${rid}`).absolute().left(rug.x + 10).top(rug.y + 8).w(rug.w - 20).h(26).gap(8).items_center()
    .child(svg("mods/jazz-office/assets/ui/repo.svg").size(13).flex_shrink_0().text_color(C.soft))
    .child(div().text_size(11).font_weight(700).text_color(C.ink).flex_shrink_0().child(truncate(String(rug.name || "repo").toUpperCase(), 28)))
    .child(div().text_size(10).text_color(C.dim).min_w(0).overflow_hidden().whitespace_nowrap().text_ellipsis()
      .child(`${rug.root ? `${homeTilde(rug.root)} · ` : ""}${rug.count} worktree${rug.count === 1 ? "" : "s"} · ${people} ${people === 1 ? "person" : "people"}`))
    .child(div().flex_1())
    .when(rug.folded, (el) => el
      .when(sum.working > 0, (e2) => e2.child(div().text_size(10).text_color(statusOf("working").fg).child(`● ${sum.working} working`)))
      .when(sum.idle > 0, (e2) => e2.child(div().text_size(10).text_color(statusOf("idle").fg).child(`● ${sum.idle} idle`)))
      .when(sum.files > 0, (e2) => e2.child(div().text_size(10).text_color(statusOf("blocked").fg).child(`${sum.files} changed`))))
    .when(!rug.folded, (el) => el.child(pillKey(`repo-new-${rid}`, "+ New worktree", C.good, () => view.newWorktree(rug.machine, rug.root))))
    .child(menuDot(`repo-menu-${rid}`, () => view.openRoomMenu(menu()), "Repo actions"))
    .child(stop(div().id(`repo-fold-${rid}`).w(20).h(20).flex().items_center().justify_center().rounded(10).flex_shrink_0()
      .border(1).border_color(tint.edge).cursor_pointer().hover((st) => st.bg(`${C.wash}12`))
      .tooltip(rug.folded ? "Unfold" : "Fold into one strip")
      .on_click((_e, cx) => { cx.stop_propagation(); view.toggleRepoFold(rug.key); })
      .child(svg(rug.folded ? "mods/jazz-office/assets/ui/chevron-down.svg" : "mods/jazz-office/assets/ui/chevron-up.svg").size(11).text_color(C.soft)))));
  for (const a of rug.alcoves) {
    const aid = safeId(a.id);
    const it = a.info || {};
    // Desks are dragged between wings, not worktrees: an alcove is never a drop target.
    const target = false;
    const title = it.branch || String(a.top || "").split("/").pop() || "worktree";
    // Only linked worktrees get the dashed box; the main checkout sits open on the rug.
    world.child(div().id(`alcove-${aid}`).absolute().left(a.x).top(a.y).w(a.w).h(a.h).rounded(12)
      .when(!!it.linked, (el) => el.bg(C.shadeDeep).border(1).border_color(tint.edge).border_dashed())
      .on_hover((on, cx) => view.overRoom(a.space, on, cx))
      .on_mouse_up("left", (_e, cx) => view.dropDesk(cx)));
    world.child(v_flex().id(`alcove-head-${aid}`).absolute().left(a.x + 8).top(a.y + 6).w(a.w - 16).gap(2).px(4).py(2).rounded(6)
      .cursor_pointer().hover((st) => st.bg(`${C.wash}0c`))
      .on_hover((on, cx) => view.overRoom(a.space, on, cx))
      .on_mouse_up("left", (_e, cx) => view.dropDesk(cx))
      .on_click((_e, cx) => { cx.stop_propagation(); view.consumeDragClick(); })
      .child(h_flex().gap(6).items_center().h(18)
        .child(svg("mods/jazz-office/assets/ui/branch.svg").size(12).flex_shrink_0().text_color(C.soft))
        .child(div().min_w(0).flex_shrink(1).overflow_hidden().whitespace_nowrap().text_ellipsis().text_size(11).font_weight(700)
          .text_color(target ? C.accent : C.ink).child(title))
        .when(!it.linked, (el) => el.child(div().px(4).rounded(4).bg(C.soft).text_size(8).font_weight(800).text_color(C.floor).flex_shrink_0().child("MAIN")))
        .child(div().flex_1())
        .child(div().font_family("Geist Mono").text_size(9).text_color(C.soft).flex_shrink_0().child(syncWords(it)))
        .when(!!dirtChip(it), (el) => el.child(stop(div().id(`alcove-diff-${aid}`).rounded(6).cursor_pointer()
          .hover((st) => st.bg(`${C.wash}10`)).tooltip("View changes")
          .on_click((_e, cx) => { cx.stop_propagation(); view.openDiff(a.machine, a.top, it.branch || null); })
          .child(dirtChip(it)))))
        .child(menuDot(`alcove-menu-${aid}`, () => view.openRoomMenu({ alcove: true, space: a.space, machine: a.machine, path: a.top, branch: title, branchName: it.branch || null, linked: !!it.linked, people: a.desks.length }), "Worktree actions")))
      .child(div().text_size(9).text_color(C.dim).overflow_hidden().whitespace_nowrap().text_ellipsis()
        .child(homeTilde(a.top))));
    if (a.empty) {
      world.child(h_flex().id(`alcove-empty-${aid}`).absolute().left(a.x + 12).top(a.y + 46).w(a.w - 24).h(26)
        .px(10).rounded(8).bg(C.shade).items_center().gap(8)
        .child(div().text_size(10).text_color(C.dim).child("Empty desk: nobody in this worktree"))
        .child(div().flex_1())
        .child(pillKey(`alcove-hire-${aid}`, "Hire…", C.good, () => view.openHire(a.space, a.top))));
    }
  }
}

// The wing's strip over its repo rooms: name, counts, + Add repo, Hire…, ⋯.
function drawWingHead(world, rug, scene, view) {
  const rid = safeId(rug.id);
  const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
  // The wing's frame: around its strip and all its repo rooms.
  // During a wing drag: the wing under the pointer is where it would land.
  const roomDrag = view.roomDrag;
  const target = !!roomDrag && roomDrag.target === rug.space;
  const lifted = !!roomDrag && roomDrag.id === rug.space;
  world.child(div().id(`wing-frame-${rid}`).absolute().left(rug.x).top(rug.y).right(12 + (scene.rightPad || 0))
    .when(rug.bottomRow && scene.fits, (el) => el.bottom(12)).when(!(rug.bottomRow && scene.fits), (el) => el.h(rug.frameH || rug.h))
    .rounded(18).bg(rug.tint ? rug.tint.fill : `${C.wash}05`)
    .border(target ? 2 : 1).border_color(target ? C.accent : (rug.tint ? rug.tint.edge : C.loungeEdge))
    .when(lifted, (el) => el.opacity(0.55))
    .on_hover((on, cx) => view.overRoom(rug.space, on, cx)));
  world.child(h_flex().id(`wing-head-${rid}`).absolute().left(rug.x + 14).top(rug.y + 10).right(12 + (scene.rightPad || 0) + 14).h(rug.h - 8).gap(12).items_center()
    .on_hover((on, cx) => view.overRoom(rug.space, on, cx))
    // The name is the wing's handle: press and drag onto another wing.
    .child(h_flex().id(`wing-grab-${rid}`).gap(6).items_center().flex_shrink_0().px(4).rounded(6)
      .cursor_grab().hover((st) => st.bg(`${C.wash}10`)).tooltip("Drag onto another wing to move it there")
      .on_mouse_down("left", (e, _cx) => view.pressRoom(rug.space, e))
      .on_mouse_up("left", (_e, cx) => view.dropDesk(cx))
      .on_click((_e, cx) => { cx.stop_propagation(); view.consumeDragClick(); })
      .child(div().text_size(12).text_color(C.faint).child("⠿"))
      .child(div().font_family("Rockwell").font_weight(700).text_size(18).line_height(1).text_color(target ? C.accent : C.bubbleInk)
        .child(truncate(String(rug.name || "wing").toUpperCase(), 32))))
    .when(target, (el) => el.child(div().text_size(10).text_color(C.bubbleInk).flex_shrink_0().child("drop to put it here")))
    .child(div().text_size(11).text_color(C.soft).min_w(0).overflow_hidden().whitespace_nowrap().text_ellipsis()
      .child(`${n(rug.repoCount, "repo", "repos")} · ${n(rug.treeCount, "worktree", "worktrees")} · ${n(rug.peopleCount, "person", "people")}`))
    .child(div().flex_1())
    .when(rug.folded && !!rug.summary, (el) => el
      .when(rug.summary.working > 0, (e2) => e2.child(div().text_size(10).text_color(statusOf("working").fg).flex_shrink_0().child(`● ${rug.summary.working} working`)))
      .when(rug.summary.idle > 0, (e2) => e2.child(div().text_size(10).text_color(statusOf("idle").fg).flex_shrink_0().child(`● ${rug.summary.idle} idle`))))
    .child(pillKey(`wing-add-${rid}`, "+ Add repo", C.good, () => view.openAddRepo(rug.space)))
    .child(pillKey(`wing-hire-${rid}`, "Hire…", C.good, () => view.openHire(rug.space)))
    .child(menuDot(`wing-menu-${rid}`, () => view.openRoomMenu({ space: rug.space })))
    .child(stop(div().id(`wing-fold-${rid}`).w(22).h(22).flex().items_center().justify_center().rounded(11).flex_shrink_0()
      .border(1).border_color(rug.tint ? rug.tint.edge : C.loungeEdge).cursor_pointer().hover((st) => st.bg(`${C.wash}12`))
      .tooltip(rug.folded ? "Unfold this wing" : "Fold this wing")
      .on_click((_e, cx) => { cx.stop_propagation(); view.toggleWingFold(rug.space); })
      .child(svg(rug.folded ? "mods/jazz-office/assets/ui/chevron-down.svg" : "mods/jazz-office/assets/ui/chevron-up.svg").size(11).text_color(C.soft)))));
}

// The floor's scroll area. Behind the world, one see-through marker per wing,
// as tall as the pane and starting at the wing's strip: revealing a marker
// (ScrollHandle.scroll_to_item) puts that wing at the top of the floor.
function floorScroller(world, scene, view, k) {
  const wings = (scene.rugs || []).filter((r) => r.kind === "wing");
  const tall = Math.max(40, Math.floor((view.height || 400) / (k || 1)) - 4);
  const box = div().id("office-scroll").relative().size_full().overflow_y_scrollbar()
    .when(!!view.floorScroll, (el) => el.track_scroll(view.floorScroll))
    .child(world)
    .children(wings.map((r) => div().id(`wing-anchor-${safeId(r.space)}`).absolute().left(0).top(Math.max(0, r.y - 8)).w(1).h(tall)));
  const want = shared("office.scrollTo");
  if (view.floorScroll && want && want.at && want.at !== view.scrolledTo) {
    view.scrolledTo = want.at;
    const i = wings.findIndex((r) => r.space === want.space);
    if (i >= 0) {
      try { view.floorScroll.scroll_to_item(i + 1); } catch {}
    }
  }
  return box;
}

export function drawFloor(model, view) {
  // Layout works in unscaled units; the builders scale everything. At the
  // top size (K, or smaller with the Desk size option), unless the pane is
  // too short for the office: then the floor shrinks (down to MIN_K, or the
  // top if that is smaller) until it fits, and grows back when there is room.
  const lay = (k) => layoutFloor({ width: view.width / k, height: view.height / k, groups: model.groups, loungeW: view.loungeW, loungeSeats: view.loungeSeats, tickets: model.tickets ? true : "tab", lounge: layoutOptions().lounge === "hidden" ? "hidden" : "compact", reserve: model.selected && layoutOptions().card !== "float" ? CARD_DRAWER_W : 0, snug: typeof view.terminalSideNow === "function" && view.terminalSideNow() === "right", wander: { now: Date.now(), asleep: (address) => activityOf(address) === "nap" } });
  // The largest scale that fits: a smaller scale can fit more desks per row
  // and need fewer rows, so "shrink by the overflow" overshoots. A short
  // binary search over [low, top] finds the biggest one that fits.
  // "Fits" is judged at the app's zoom 1: view.height is in zoomed points,
  // so comparing against it would shrink the office by exactly the zoom and
  // the app's zoom would do nothing. Zooming in makes it bigger (and it may
  // scroll); only a pane too short at zoom 1 makes it shrink.
  const room = view.height * (view.zoom || 1);
  const fits = (k) => { const sc = lay(k); return { sc, ok: sc.contentH * k <= room + 1 }; };
  // The search runs up to nine layouts, so its answer is kept: the next
  // frames lay out once at that scale and search again only when the pane
  // changed size or zoom, or the floor's height at that scale did (people
  // came or went, a repo folded, a panel opened).
  const top = floorTop(layoutOptions().desk_size);
  const low = Math.min(MIN_K, top);
  const sizeKey = `${view.width}|${view.height}|${view.zoom || 1}|${top}`;
  const memo = view.floorFit;
  let k = top;
  let best = null;
  if (memo && memo.key === sizeKey && memo.k < top) {
    const t = fits(memo.k);
    if (t.ok && Math.abs(t.sc.contentH - memo.h) < 0.5) { k = memo.k; best = t; }
  }
  if (!best) {
    best = fits(top);
    if (!best.ok && low < top) {
      let lo = low;
      let hi = top;
      let found = null;
      for (let i = 0; i < 7; i += 1) {
        const mid = (lo + hi) / 2;
        const t = fits(mid);
        if (t.ok) { found = { k: mid, t }; lo = mid; } else hi = mid;
      }
      if (found) { k = found.k; best = found.t; } else { k = low; best = fits(low); }
    }
    view.floorFit = { key: sizeKey, k, h: best.sc.contentH };
  }
  k = setScale(k);
  let scene = best.sc;
  view.scaleNow = k;
  view.scene = scene;
  const drag = view.deskDrag;
  // At least the pane's height (min_h_full) and at least the content's, so
  // the bottom-anchored lounge, couch and rugs always have a real bottom.
  // Exactly worldH tall: the lounge is measured up from this bottom edge.
  const world = div().id("office-world").relative().w_full().min_h_full().h(scene.worldH || scene.contentH)
    .on_mouse_move((e, cx) => view.moveDesk(e, cx))
    .on_mouse_up("left", (_e, cx) => view.dropDesk(cx))
    .on_hover((on, cx) => { if (!on) view.cancelDeskDrag(cx); })
    .when(!!drag || !!view.roomDrag, (el) => el.cursor_grabbing());
  // The lounge and its furniture, unless the layout option hides it.
  if (!scene.loungeHidden) world
    .child(div().absolute().left(scene.lounge.x).top(scene.lounge.y).w(scene.lounge.w).h(scene.lounge.h).rounded(16).bg(C.lounge).border(1).border_color(C.loungeEdge))
    .child(div().absolute().left(scene.lounge.x + 12).top(scene.lounge.y + 8).text_size(10).font_weight(700).text_color(C.dim).child("LOUNGE"))
    // The coffee machine stands on a small table.
    .child(div().absolute().left(scene.coffee.x - 6).top(scene.coffee.y + scene.coffee.h - 6).w(scene.coffee.w + 12).h(7).rounded(2).bg(C.desk))
    .child(div().absolute().left(scene.coffee.x - 2).top(scene.coffee.y + scene.coffee.h + 1).w(5).h(26).bg(C.deskFront))
    .child(div().absolute().left(scene.coffee.x + scene.coffee.w - 3).top(scene.coffee.y + scene.coffee.h + 1).w(5).h(26).bg(C.deskFront))
    .child(image("mods/jazz-office/assets/furniture/coffee.svg").absolute().left(scene.coffee.x).top(scene.coffee.y).w(scene.coffee.w).h(scene.coffee.h))
    // Steam off the mug: two soft wisps that rise and fade, out of step.
    .child(div().id("steam-a").absolute().left(scene.coffee.x + 12).w(3).h(7).rounded(2).bg(ART.steam)
      .map(pulse("top", { from: scene.coffee.y + 54, to: scene.coffee.y + 42, period: 2200 }, { rest: scene.coffee.y + 48 }))
      .map(pulse("opacity", { from: 0.6, to: 0, period: 2200 }, { rest: 0.45 })))
    .child(div().id("steam-b").absolute().left(scene.coffee.x + 17).w(3).h(6).rounded(2).bg(ART.steam)
      .map(pulse("top", { from: scene.coffee.y + 52, to: scene.coffee.y + 38, period: 2900 }, { rest: scene.coffee.y + 44 }))
      .map(pulse("opacity", { from: 0.5, to: 0, period: 2900 }, { rest: 0.3 })))
    .child(image("mods/jazz-office/assets/furniture/shelf.svg").absolute().left(scene.shelf.x).top(scene.shelf.y).w(scene.shelf.w).h(scene.shelf.h))
    // The couch is drawn from shapes (same colors as couch.svg) so it can be
    // as wide as the lounge with one cushion under each seat: the svg keeps
    // its shape and its two cushions, so wider seats missed them.
    .child(div().absolute().left(scene.couch.x + 8).bottom(scene.couch.bottom + 22).w(scene.couch.w - 16).h(36).rounded(12).bg(ART.couchBack))
    .child(div().absolute().left(scene.couch.x + 4).bottom(scene.couch.bottom + 10).w(scene.couch.w - 8).h(28).rounded(10).bg(ART.couchSeat))
    .children((scene.couchSeats || []).map((c) => div().absolute().left(c - 28).bottom(scene.couch.bottom + 16).w(56).h(18).rounded(6).bg(ART.cushion)))
    .child(div().absolute().left(scene.couch.x + 2).bottom(scene.couch.bottom + 10).w(18).h(30).rounded(8).bg(ART.couchArm))
    .child(div().absolute().left(scene.couch.x + scene.couch.w - 20).bottom(scene.couch.bottom + 10).w(18).h(30).rounded(8).bg(ART.couchArm));

  const roomDrag = view.roomDrag;
  for (const rug of scene.rugs) {
    if (rug.kind === "repo") {
      drawRepoRug(world, rug, scene, view, drag, roomDrag);
      continue;
    }
    if (rug.kind === "wing") {
      drawWingHead(world, rug, scene, view);
      continue;
    }
    const tint = rug.tint || PLAIN_RUG;
    const rid = safeId(rug.id || "space");
    // Where a dragged desk or room would land: outlined in the focus color.
    const target = (drag && drag.target === rug.id) || (roomDrag && roomDrag.target === rug.id);
    const lifted = !!roomDrag && roomDrag.id === rug.id;
    world.child(div().id(`rug-${rid}`).absolute().left(rug.x).top(rug.y)
      .when(rug.last, (el) => el.right(12 + (scene.rightPad || 0) + (rug.inset || 0))).when(!rug.last, (el) => el.w(rug.w))
      .when(rug.bottomRow && scene.fits, (el) => el.bottom(12)).when(!(rug.bottomRow && scene.fits), (el) => el.h(rug.h)).rounded(16).bg(tint.fill)
      .border(target ? 2 : 1).border_color(target ? C.accent : tint.edge)
      .when(lifted, (el) => el.opacity(0.55))
      .on_hover((on, cx) => view.overRoom(rug.id, on, cx)));
    const hint = target ? (roomDrag ? "drop to put it here" : "drop to move the desk here") : "";
    // The name strip is the room's handle: press and drag onto another room.
    world.child(h_flex().id(`room-${rid}`).absolute().left(rug.x + 6).top(rug.y + 6).h(22).px(6).gap(5).items_center().rounded(6)
      .cursor_grab().hover((st) => st.bg(`${C.wash}10`))
      .on_mouse_down("left", (e, _cx) => view.pressRoom(rug.id, e))
      .on_mouse_up("left", (_e, cx) => view.dropDesk(cx))
      .on_hover((on, cx) => view.overRoom(rug.id, on, cx))
      .on_click((_e, cx) => { cx.stop_propagation(); view.consumeDragClick(); })
      .child(div().text_size(10).text_color(C.faint).child("⠿"))
      .child(div().text_size(11).font_weight(700).text_color(target ? C.accent : C.ink).child(truncate(String(rug.name || "wing").toUpperCase(), 28)))
      .when(!!rug.meta && !hint, (el) => el.child(div().text_size(10).text_color(C.dim).whitespace_nowrap().child(rug.meta)))
      .when(!!hint, (el) => el.child(div().text_size(10).text_color(C.bubbleInk).child(`· ${hint}`)))
      .when(!!rug.id, (el) => el.child(menuDot(`room-menu-${rid}`, () => view.openRoomMenu({ space: rug.id })))));
  }
  // Needs you is drawn on the root (below), pinned to the window; Tickets
  // stops above it.
  const needs = needsBox(view, model, scene.h);
  if (scene.ticketsPanel && model.tickets) drawTicketsPanel(world, scene, model, view, needs ? needs.h + NEEDS_GAP : 0);
  if (scene.ticketsTab) {
    const tab = scene.ticketsTab;
    world.child(stop(h_flex().id("tickets-show").absolute().left(tab.x).top(tab.y).w(tab.w).h(tab.h).px(10).gap(6).items_center()
      .rounded(8).bg(C.lounge).border(1).border_color(C.loungeEdge).cursor_pointer().hover((x) => x.bg(C.hover3))
      .tooltip("Show the Tickets panel")
      .on_click((_e, cx) => { cx.stop_propagation(); view.toggleTickets(); })
      .child(div().text_size(10).font_weight(700).text_color(C.dim).child("TICKETS"))
      .child(div().flex_1())
      .child(div().text_size(11).text_color(C.soft).child("▸"))));
  }
  // Seated people go down before the desks so the desk is drawn in front of them.
  const seated = (person) => scene.spots[person.address]?.where === "desk";
  const nowMs = Date.now();
  const walking = (person, spot) => {
    const w = walkFor(view, person.address, spot, nowMs);
    return { ...w, moving: nowMs < w.at + w.delay + w.dur };
  };
  for (const person of model.visible) {
    if (seated(person)) world.child(personToken(person, { ...scene.spots[person.address], walk: walking(person, scene.spots[person.address]) }, model, view));
  }
  for (const rug of scene.rugs) {
    for (const desk of rug.desks) {
      const person = model.visible.find((p) => p.address === desk.address);
      if (person) world.child(deskArt(desk, person, view, model.helpers ? model.helpers.get(person.address) || [] : [], rug.kind === "repo" ? person.space : rug.id, scene.spots[person.address]?.where || "desk"));
    }
  }
  // No small talk. The only thing said in the lounge is a reminder from an
  // agent that finished while you were looking elsewhere (Herdr's "done":
  // unread until you open its terminal, then it is "idle" and goes quiet).
  // With several unread, they take turns so the bubbles never overlap.
  const unread = model.visible.filter((p) => p.status === "done" && scene.spots[p.address] && !seated(p))
    .sort((a, b) => (a.changed || a.since || 0) - (b.changed || b.since || 0));
  if (unread.length) {
    const who = unread[Math.floor(nowMs / UNREAD_TURN_MS) % unread.length];
    scene.spots[who.address] = { ...scene.spots[who.address], talk: unreadLine(who, nowMs, unread.length) };
  }
  const talkers = [];
  for (const person of model.visible) {
    const spot = scene.spots[person.address];
    if (!spot || seated(person)) continue;
    const walk = walking(person, spot);
    world.child(personToken(person, { ...spot, walk }, model, view));
    if (spot.talk && !walk.moving && spot.bottom != null) talkers.push({ person, spot });
  }
  // Speech on top of everyone, so a neighbour or a name tag never covers it.
  // The bubble is edged in the speaker's own color with a tail down to them.
  // Above the speaker when it fits under the lounge's top edge (clear of the
  // LOUNGE label), else below them with the tail pointing up.
  const loungeTop = (scene.worldH || scene.contentH) - scene.lounge.y - 26;
  for (const { person, spot } of talkers) {
    const color = castBody(person.cast);
    const above = spot.bottom + 86;
    const fits = above + 28 <= loungeTop;
    const tail = div().absolute().left(0).right(0).flex().justify_center()
      .child(div().w(10).h(6).bg(color).rounded(3));
    // Kept inside the lounge, so a sitter at the couch's end isn't cut off.
    const bx = scene.lounge ? Math.max(scene.lounge.x - 8, Math.min(spot.x - 46, scene.lounge.x + scene.lounge.w - 192)) : spot.x - 46;
    world.child(div().absolute().left(bx).bottom(fits ? above : Math.max(4, spot.bottom - 26)).w(200).flex().justify_center()
      .child(stop(div().id(`unread-${safeId(person.address)}`).relative().px(8).py(3).rounded(9).bg(ART.paper).border(2).border_color(color)
        .cursor_pointer().tooltip("Open its terminal")
        .on_click((_e, cx) => { cx.stop_propagation(); view.focusAgent(person.address, cx); })
        .text_size(10).font_weight(600).text_color(ART.paperInk).whitespace_nowrap()
        .child(spot.talk)
        // The tail, part of the bubble so the two never come apart.
        .child(fits ? tail.bottom(-6) : tail.top(-6)))));
  }
  // Drag handle on the lounge's right edge. Drawn last so the people at the
  // first desk, whose boxes overlap this edge, do not swallow the press.
  if (!scene.loungeHidden) world.child((div().id("lounge-grip").absolute().left(scene.lounge.x + scene.lounge.w + 1).top(scene.lounge.y + 16).w(10)
    .h(Math.max(40, scene.lounge.h - 32))
    .flex().justify_center().cursor_col_resize()
    .hover((s2) => s2.bg(C.grip))
    .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); view.startLoungeDrag(e, scene.lounge.w, cx); })
    .child(div().w(2).h_full().rounded(1).bg(view.drag ? C.accent : C.grip))));
  if (!model.all.length) {
    world.child(div().absolute().left(scene.lounge.w + 48).top(80).text_size(14).text_color(C.soft).child("No agents yet. + Hire below starts one."));
  }

  // Clicking empty floor puts the card away; people and desks stop the click.
  const root = div().id("office-floor").relative().size_full().bg(C.floor)
    .on_size_change((size, cx) => view.resized(size, cx))
    .on_click((_e, cx) => { if (view.consumeDragClick()) return; if (!view.endLoungeDrag(cx)) view.clear(cx); })
    .on_mouse_move((e, cx) => view.moveLoungeDrag(e, cx))
    .on_mouse_up("left", (_e, cx) => { view.endLoungeDrag(cx); view.dropDesk(cx); })
    .child(floorScroller(world, scene, view, k));
  if (model.selected) root.child(detailCard(model, view));
  else { const setup = drawSetupCard(view); if (setup) root.child(setup); }
  // Last, so when it is down it covers everything on the floor.
  const dock = needsDock(view, model, scene, needs);
  if (dock) root.child(dock);
  root.child(drawShutter(model, view));
  return root;
}
