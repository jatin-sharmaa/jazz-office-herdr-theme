import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { shared } from "herdr";
import { statusOf, C } from "../core/theme.js";
import { stop, homeTilde } from "./ui.js";

// The diff window's title bar: what it shows, Uncommitted or against the
// base branch, Refresh and Close. Presses elsewhere on it drag the window.
export function drawDiffBar(view) {
  const d = shared("office.diff") || {};
  const mode = d.mode === "branch" ? "branch" : "work";
  const baseName = String(d.base || "main").replace(/^refs\/(remotes\/|heads\/)/, "");
  const option = (value, label, tip) => {
    const on = mode === value;
    return stop(div().id(`diff-mode-${value}`).px(8).h(22).flex().items_center().rounded(5).cursor_pointer()
      .bg(on ? C.accentSoft : C.clear).text_size(11).font_weight(on ? 700 : 500).text_color(on ? C.accent : C.soft)
      .when(!on, (el) => el.hover((s) => s.bg(C.hover)))
      .tooltip(tip)
      .on_click(() => view.sendDiff({ ...d, mode: value }))
      .child(label));
  };
  const button = (id, label, tip, action) => stop(div().id(id).px(8).h(24).flex().items_center().rounded(6).cursor_pointer()
    .bg(C.chip).text_size(11).font_weight(600).text_color(C.ink).hover((s) => s.bg(C.hover))
    .tooltip(tip).on_click(() => action()).child(label));
  return h_flex().id("diff-bar").size_full().px(12).gap(10).items_center().bg(C.header).border_b(1).border_color(C.line)
    .child(svg("mods/jazz-office/assets/ui/branch.svg").size(13).flex_shrink_0().text_color(C.soft))
    .child(div().text_size(12).font_weight(700).text_color(C.ink).flex_shrink_0().child(d.branch || "detached"))
    .child(div().min_w(0).flex_shrink(1).overflow_hidden().whitespace_nowrap().text_ellipsis().text_size(10).text_color(C.dim)
      .child(d.root ? homeTilde(d.root) : ""))
    .child(div().flex_1())
    .child(h_flex().h(26).px(2).gap(2).items_center().rounded(6).bg(C.chip)
      .child(option("work", "Uncommitted", "What is not committed yet"))
      .when(!!d.branch, (el) => el.child(option("branch", `vs ${baseName}`, `Every commit on this branch since ${baseName}`))))
    .when(!!view.diffStale, (el) => el.child(h_flex().h(24).px(8).gap(5).items_center().rounded(6).flex_shrink_0()
      .bg(C.dirtBg).border(1).border_color(statusOf("blocked").fg)
      .child(div().text_size(11).text_color(statusOf("blocked").fg).child("⚠"))
      .child(div().text_size(11).font_weight(600).text_color(statusOf("blocked").fg).child("Files changed since shown: refresh"))))
    .child(view.diffStale
      ? stop(div().id("diff-refresh").px(8).h(24).flex().items_center().rounded(6).cursor_pointer()
        .bg(statusOf("blocked").fg).text_size(11).font_weight(700).text_color(C.screen).hover((s) => s.opacity(0.85))
        .tooltip("Read the changes again").on_click(() => view.sendDiff(d)).child("Refresh"))
      : button("diff-refresh", "Refresh", "Read the changes again", () => view.sendDiff(d)))
    .child(button("diff-close", "Close", "Close this window", () => view.closeDiff()));
}
