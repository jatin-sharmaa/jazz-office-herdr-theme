// The rail (Hire / Standup bar, terminal side, floor toggle) and pane headers.
import { div, svg } from "gpui-kit";
import { h_flex, Input } from "gpui-base";
import { shared, run, layoutOptions } from "herdr";
import { openUpdate, updateNow } from "../office/update.js";
import { archivedIds } from "../floor/archive.js";
import { sfStatus } from "./sforg.js";
import { pruneButton } from "./prune.js";
import { shutterClosed } from "./shutter.js";
import { spaces, agents, panes } from "../core/source.js";
import { C, ART, statusOf } from "../core/theme.js";
import { safeId, truncate } from "../core/text.js";
import { dirtBadge } from "../agents/dirt.js";
import { HEAD_TINT, pressure } from "../agents/head.js";
import { withShells } from "../floor/people.js";
import { floorToggleSpec } from "../core/collapse.js";
import { stop, iconOf, fits, measure } from "./ui.js";
import { setLayoutOption } from "../office/layout.js";

function spaceChips() {
  const hidden = archivedIds(shared("office.archive"));
  const list = spaces().filter((s) => !hidden.has(s.id));
  const shown = list.slice(0, 4);
  const chips = shown.map((space) => stop(div().id(`space-${safeId(space.id)}`).px(8).h(22).flex().items_center().rounded(11)
    .bg(space.active ? C.hover : C.chip)
    .text_size(11).font_weight(600).text_color(space.active ? C.ink : C.soft)
    .cursor_pointer()
    .hover((s) => s.bg(C.hover))
    .on_click(() => run("space.select", { id: space.id }))
    .child(truncate(space.name || "wing", 16))));
  if (list.length > shown.length) chips.push(div().text_size(11).text_color(C.dim).child(`+${list.length - shown.length}`));
  return chips;
}

export function drawRail(view) {
  const active = spaces().find((s) => s.active);
  const tab = active?.tabs?.find((t) => t.active);
  // A narrow window drops the space / tab label and narrows the filter, then
  // shows Close shop, Prune and the terminal switch without words, then
  // drops the Salesforce org.
  const wide = fits(view, 1350);
  const roomy = fits(view, 1150);
  return measure(h_flex().id("office-rail"), view).size_full().items_center().px(10).gap(8).bg(C.header)
    .when(wide, (el) => el.child(div().text_size(12).text_color(C.soft).child(`${truncate(active?.name || "wing", 18)}  /  ${truncate(tab?.name || "tab", 18)}`)))
    .child(Input.new(view.filterInput).id("office-filter").w(wide ? 280 : roomy ? 200 : 150).h(24).px(8).rounded(6).border(1).border_color(C.line).bg(C.bg).text_size(12).text_color(C.ink))
    .child(stop(div().id("hire-btn").px(10).h(24).flex().items_center().rounded(6).bg(C.goodBg).text_size(12).font_weight(700).text_color(C.goodInk).cursor_pointer()
      .hover((s) => s.opacity(0.85))
      .on_click(() => view.openHire(active?.id || null, null, true))
      .child("+ Hire")))
    .child(stop(div().id("standup-btn").px(10).h(24).flex().items_center().rounded(6).bg(C.chip).text_size(12).font_weight(600).text_color(C.ink).cursor_pointer()
      .hover((s) => s.bg(C.hover))
      .on_click(() => view.openStandup())
      .child("Standup")))
    .child(shutterButton(view, roomy))
    .child(pruneButton(view, roomy))
    .child(div().flex_1())
    .when(fits(view, 950) && !!sfStatus(view), (el) => el.child(sfStatus(view)))
    .when(layoutOptions().update_check !== false, (el) => el.child(updateButton(roomy)))
    .child(stop(h_flex().id("desks-switch").px(8).h(24).gap(4).items_center().rounded(6).cursor_pointer()
      .hover((s) => s.bg(C.hover))
      .on_click(() => view.openDesks())
      .child(div().text_size(11).text_color(C.soft).child(`${withShells(agents(), panes(), spaces()).length} desks ▾`))))
    .child(terminalSideSwitch(view, roomy))
    .when(!(typeof view.terminalSideNow === "function" && view.terminalSideNow() === "right"), (el) => el.child(floorToggle(view)));
}

// Close shop / Open shop: rolls the shutter (draw/shutter.js) down or up.
function shutterButton(view, words = true) {
  const closed = shutterClosed();
  return stop(h_flex().id("shutter-btn").px(10).h(24).gap(6).items_center().rounded(6).cursor_pointer()
    .bg(closed ? ART.signButton : C.chip).text_size(12).font_weight(600).text_color(closed ? ART.signButtonInk : C.ink)
    .hover((s) => s.bg(closed ? ART.signButtonHover : C.hover))
    .tooltip(closed ? "Roll the shutter up (⌘⇧K)" : "Roll the shutter down over the office (⌘⇧K)")
    .on_click(() => view.toggleShutter())
    .child(svg("mods/jazz-office/assets/ui/shutter.svg").size(13).text_color(closed ? ART.signButtonInk : C.soft))
    .when(words, (el) => el.child(closed ? "Open shop" : "Close shop")));
}

// Check for updates: reads GitHub now and opens the update popup (up to
// date, or the new version with Update with Claude). With a newer version
// known it says so. Gone when Settings > Look turns update checks off.
function updateButton(words = true) {
  const u = updateNow();
  const label = u ? `Update ${u.latest}` : "Check for updates";
  return stop(h_flex().id("update-btn").px(words ? 10 : 8).h(24).items_center().rounded(6).cursor_pointer()
    .bg(u ? C.accentSoft : C.chip).when(!!u, (el) => el.border(1).border_color(C.accent))
    .text_size(12).font_weight(u ? 700 : 600).text_color(u ? C.bubbleInk : C.ink)
    .hover((s) => s.bg(u ? C.accentHover : C.hover))
    .tooltip(u ? `Jazz Office ${u.latest} is available: click for how to update` : "Check GitHub for a newer Jazz Office")
    .on_click(() => openUpdate(!u))
    .child(words ? label : u ? "Update" : "Updates"));
}

// Where the terminal sits: under the office floor or on its right.
function terminalSideSwitch(view, words = true) {
  const side = typeof view.terminalSideNow === "function" ? view.terminalSideNow() : "bottom";
  const option = (value, label) => {
    const on = side === value;
    return stop(div().id(`terminal-${value}`).px(8).h(20).flex().items_center().rounded(5).cursor_pointer()
      .bg(on ? C.accentSoft : C.clear).text_size(11).font_weight(on ? 700 : 500).text_color(on ? C.accent : C.soft)
      .when(!on, (el) => el.hover((s) => s.bg(C.hover)))
      .tooltip(`Terminal ${value === "right" ? "on the right" : "at the bottom"}`)
      .on_click(() => view.chooseTerminalSide(value))
      .child(label));
  };
  return h_flex().id("terminal-side").h(24).px(2).gap(2).items_center().rounded(6).bg(C.chip)
    .when(words, (el) => el.child(div().px(6).text_size(10).text_color(C.dim).child("Terminal")))
    .child(option("bottom", "Bottom"))
    .child(option("right", "Right"));
}

// Far right of the Hire / Standup bar. A chevron, not a word: up collapses
// the floor, down brings it back. The hover tooltip and the screen-reader
// label say which.
function floorToggle(view) {
  const collapsed = typeof view.floorIsCollapsed === "function" && view.floorIsCollapsed();
  const spec = floorToggleSpec(collapsed);
  const color = collapsed ? C.accent : C.ink;
  return stop(div().id("floor-toggle").size(24).flex().items_center().justify_center().rounded(6).cursor_pointer()
    .role("button")
    .accessibility_label(spec.label)
    .tooltip(spec.label)
    .bg(collapsed ? C.accentSoft : C.chip)
    .hover((s) => s.bg(collapsed ? C.accentHover : C.hover))
    .on_click(() => view.toggleFloor())
    .child(svg(spec.icon).size(14).text_color(color)));
}

export function drawPane(view) {
  const pane = panes().find((p) => p.pane === view.paneId);
  if (!pane) return div().id("office-pane-empty");
  const meta = (shared("office.meta") || {})[pane.terminal] || {};
  const st = pane.status ? statusOf(pane.status === "working" || pane.status === "blocked" || pane.status === "done" || pane.status === "idle" ? pane.status : "unsure") : null;
  const agent = agents().find((a) => a.address === pane.terminal);
  const claude = !!agent && (agent.app === "claude-code" || agent.program?.key === "claude");
  // The person's name, as on the floor; a pane someone renamed keeps its name.
  let person = null;
  try { person = view.personOf(pane.terminal); } catch { person = null; }
  const program = pane.program?.name || "";
  const name = (pane.name && pane.name !== program ? pane.name : person?.name) || pane.name || program || "Terminal";
  const where = [meta.branch, meta.dir].filter(Boolean).join(" · ");
  const id = safeId(pane.pane);
  const used = meta.used != null && Number.isFinite(Number(meta.used)) ? Math.round(Number(meta.used)) : null;
  return h_flex().id(`office-pane-${id}`).size_full().pl(10).pr(6).gap(8).items_center().bg(C.card2)
    .on_hover((on, cx) => { view.hovered = on; cx.notify(); })
    .on_click(() => run("pane.focus", { pane: pane.pane }))
    .when(!!pane.program, (el) => el.child(iconOf(pane.program, 14)))
    .child(div().flex_shrink_0().font_weight(700).text_size(12).text_color(C.ink).child(truncate(name, 22)))
    .child(div().flex_1().min_w(0).overflow_hidden().whitespace_nowrap().text_ellipsis().text_size(11).text_color(C.dim).child(where))
    .when(meta.files > 0, (el) => el.child(paneChip(`files-${id}`, `${dirtBadge(meta.files).replace(/^\+/, "")} changed`, meta.conflicts > 0 ? C.hot : C.soft,
      meta.conflicts > 0 ? "Uncommitted files, some with conflicts" : "Uncommitted files in its folder")))
    .when(used != null, (el) => el.child(paneChip(`ctx-${id}`, `ctx ${used}%`, HEAD_TINT[pressure(meta.used)] || C.dim, "How full its context window is")))
    .when(!!st, (el) => el.child(h_flex().flex_shrink_0().gap(5).items_center()
      .child(div().w(7).h(7).rounded(4).bg(st.fg))
      .child(div().text_size(10).font_weight(700).text_color(st.fg).child(st.label))))
    // A Claude agent: the same Chat | Terminal switch as the chat's header.
    .when(claude, (el) => el.child(h_flex().flex_shrink_0().p(2).rounded(6).bg(C.chip)
      .child(stop(div().id(`chat-${id}`).h(20).px(8).flex().items_center().rounded(4).text_size(11).font_weight(600).text_color(C.dim).cursor_pointer()
        .hover((s) => s.text_color(C.ink))
        .tooltip("Show it as a chat")
        .on_click((_e, cx) => { cx.stop_propagation(); setLayoutOption("agent_view", "chat"); })
        .child("Chat")))
      .child(div().h(20).px(8).flex().items_center().rounded(4).bg(C.raised).text_size(11).font_weight(600).text_color(C.bright).child("Terminal"))))
    .child(h_flex().flex_shrink_0().gap(1)
      .child(paneButton(`split-${id}`, "◫", "Split right", view.hovered, () => run("pane.split", { pane: pane.pane, direction: "right" })))
      .child(paneButton(`zoom-${id}`, pane.zoomed ? "⤡" : "⤢", pane.zoomed ? "Unzoom" : "Zoom", view.hovered, () => run("pane.zoom", { pane: pane.pane })))
      .child(paneButton(`close-${id}`, "✕", "Close the pane (ends its terminal)", view.hovered, () => run("pane.close", { pane: pane.pane }))));
}

function paneChip(id, label, color, tip) {
  return div().id(id).flex_shrink_0().h(18).px(6).flex().items_center().rounded(5).bg(C.chip)
    .text_size(10).font_weight(700).text_color(color).tooltip(tip).child(label);
}

// Always there, so nothing moves on hover; faint until the header is.
function paneButton(id, glyph, tip, lit, action) {
  return stop(div().id(id).w(22).h(20).flex().items_center().justify_center().rounded(4).text_size(12)
    .text_color(lit ? C.soft : C.faint).cursor_pointer()
    .hover((s) => s.bg(C.hover).text_color(C.ink))
    .tooltip(tip)
    .on_click((_e, cx) => { cx.stop_propagation(); action(); })
    .child(glyph));
}
