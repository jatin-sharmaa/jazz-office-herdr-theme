// Small shared pieces of the office's drawing: click stoppers, keys, pills,
// menu dots, rules, icons, window buttons.
import { svg, image, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run } from "herdr";
import { C, ART } from "../core/theme.js";
import { truncate } from "../core/text.js";
import { CAST } from "../floor/identity.js";

export const castBody = (id) => CAST.find((c) => c.id === id)?.body || ART.body;

export function stop(el) {
  return el.on_mouse_down("left", (_e, cx) => cx.stop_propagation());
}

export function iconOf(program, size) {
  if (!program?.icon) return null;
  return program.tint ? svg(program.icon).size(size).text_color(C.soft) : image(program.icon).size(size);
}

export function rule(h = 36) {
  return div().w(1).h(h).flex_shrink_0().bg(C.loungeEdge);
}

// A small text button inside a picker row; the row's own click is stopped.
export function smallKey(id, label, color, action) {
  return stop(div().id(id).px(5).h(18).flex().items_center().rounded(4).text_size(10).text_color(color).cursor_pointer()
    .hover((s) => s.bg(C.hover))
    .on_click((_e, cx) => { cx.stop_propagation(); action(cx); })
    .child(label));
}

export function windowButtons(os) {
  const btn = (id, label, command) => stop(div().id(id).w(22).h(22).flex().items_center().justify_center()
    .rounded(4).text_size(12).text_color(C.soft).cursor_pointer()
    .hover((s) => s.bg(C.hover))
    .on_click(() => run(command))
    .child(label));
  return h_flex().gap(2).children([
    btn("win-min", "–", "window.minimize"),
    btn("win-max", os?.maximized ? "❐" : "□", "window.maximize"),
    btn("win-close", "×", "window.close"),
  ]);
}

export const keyWords = (keys) => (keys || []).join(" ");

// Keys in a fixed-width column so every value starts at the same x.
export function line(k, v) {
  return h_flex().gap(8)
    .child(div().w(64).flex_none().text_size(11).text_color(C.dim).child(k))
    .child(div().flex_1().text_size(11).text_color(C.ink).child(truncate(String(v ?? "—"), 28)));
}

// Whether a bar is at least `min` points wide (true until it has been measured).
export const fits = (view, min) => !Number.isFinite(view.barWidth) || view.barWidth >= min;
const measured = (view) => (size, cx) => view.barResized(size, cx);
export const measure = (el, view) => el.on_size_change(measured(view));

export function wideKey(id, label, color, action) {
  return stop(div().id(id).px(6).h(20).flex().items_center().rounded(4).bg(C.pillBg).border(1).border_color(color)
    .text_size(10).font_weight(700).text_color(color).cursor_pointer()
    .hover((s) => s.bg(C.hover))
    .on_click((_e, cx) => { cx.stop_propagation(); action(cx); })
    .child(label));
}

// The ⋯ button on a wing's, an alcove's or a repo's name strip.
export function menuDot(id, action, label = "Wing actions") {
  return stop(div().id(id).w(20).h(16).flex().items_center().justify_center().rounded(4).flex_shrink_0()
    .text_size(11).font_weight(700).text_color(C.dim).cursor_pointer()
    .hover((st) => st.bg(`${C.wash}18`).text_color(C.ink))
    .tooltip(label)
    .on_click((_e, cx) => { cx.stop_propagation(); action(); })
    .child("⋯"));
}

export function pillKey(id, label, color, action) {
  return stop(div().id(id).h(20).px(8).flex().items_center().rounded(10).flex_shrink_0()
    .border(1).border_color(color).text_size(10).font_weight(600).text_color(color).cursor_pointer()
    .hover((st) => st.bg(`${C.wash}12`))
    .on_click((_e, cx) => { cx.stop_propagation(); action(); })
    .child(label));
}

// A path with the home folder as ~, as the repo strip shows it.
export const homeTilde = (path) => String(path || "").replace(/^\/(?:Users|home)\/[^/]+/, "~");
