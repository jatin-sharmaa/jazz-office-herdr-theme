// The shop's rolling shutter. Closed, it rolls down over the office floor
// (lounge, wings, tickets, the card) with a CLOSED sign hanging on it; open,
// it waits rolled up above the floor, out of sight. Only the look changes:
// the agents keep working behind it, the header and the terminal stay as
// they are, and the sign shows who is working, who needs you and who is
// unread, so nothing is missed while it is down.
//
// The panel is always drawn, as tall as the floor; closing moves its top
// from -height to 0 and Herdr animates that natively (transition "top").
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { shared } from "herdr";
import { brandNow } from "../office/brand.js";
import { pulse } from "../core/motion.js";

export const SHUTTER = "office.shutter";
export const shutterClosed = () => shared(SHUTTER) === true;

// How tall one slat is, and the metal's colours.
const SLAT = 22;
const METAL = "#59626f";
const METAL_LIGHT = "#737d8b";
const GROOVE = "#363c46";
const BAR = "#2b3038";
const ROLL_DOWN = { duration: 1100, easing: "ease-in" };
const ROLL_UP = { duration: 900, easing: "ease-out" };

function slats(height) {
  const rows = [];
  const n = Math.ceil(height / SLAT) + 1;
  for (let i = 0; i < n; i += 1) {
    rows.push(div().w_full().h(SLAT).flex_shrink_0().bg(METAL)
      .child(div().w_full().h(2).bg(METAL_LIGHT))
      .child(div().w_full().h(SLAT - 5))
      .child(div().w_full().h(3).bg(GROOVE)));
  }
  return v_flex().absolute().left(0).top(0).right(0).bottom(0).overflow_hidden().children(rows);
}

// A padlock: shackle (a ring, half hidden by the body) and body.
function padlock() {
  return div().relative().w(22).h(24).flex_shrink_0()
    .child(div().absolute().left(4).top(0).w(14).h(14).rounded(7).border(3).border_color("#c9a227"))
    .child(div().absolute().left(0).top(9).w(22).h(15).rounded(3).bg("#e0b52e")
      .child(div().absolute().left(9).top(4).w(4).h(6).rounded(2).bg("#6b5410")));
}

function handle(id) {
  return div().id(id).w(46).h(8).rounded(4).bg("#9aa3af").border(1).border_color("#4a515c");
}

function lamp(color, on, id) {
  return div().id(id).w(8).h(8).rounded(4).bg(color).flex_shrink_0()
    .when(on, (el) => el.map(pulse("opacity", { from: 0.25, to: 1, period: 1100 }, { rest: 1 })));
}

// The sign on its two strings: CLOSED, the office's name, and who is inside.
function sign(model, view, drop) {
  const people = (model && model.all) || [];
  const count = (s) => people.filter((p) => p.status === s).length;
  const working = count("working");
  const blocked = count("blocked");
  const unread = count("done");
  const brand = brandNow(view.brand || {});
  const line = (id, color, text, blink) => h_flex().id(id).gap(6).items_center()
    .child(lamp(color, blink, `${id}-lamp`))
    .child(div().text_size(12).font_weight(600).text_color("#f3e6c8").child(text));
  return v_flex().items_center()
    // The strings it hangs from.
    .child(h_flex().w(200).justify_between().px(30)
      .child(div().w(2).h(drop).bg("#2a2a2a"))
      .child(div().w(2).h(drop).bg("#2a2a2a")))
    .child(v_flex().id("shutter-sign").w(300).px(18).py(14).gap(6).items_center().rounded(10)
      .bg("#7a4d24").border(3).border_color("#4e2f14")
      .child(div().font_family("Rockwell").font_weight(700).text_size(40).line_height(1).text_color("#ffd27a").child("CLOSED"))
      .child(div().font_family("Rockwell").font_weight(700).text_size(13).text_color("#f3e6c8").text_center()
        .child(String(brand.title || "").toUpperCase()))
      .child(div().w(220).h(1).bg("#a0703f").my(4))
      .child(v_flex().gap(4).items_start()
        .child(line("sign-working", "#5ce08a", working ? `${working} still working inside` : "Nobody working inside", false))
        .when(blocked > 0, (el) => el.child(line("sign-blocked", "#ffc14d", `${blocked} ${blocked === 1 ? "needs" : "need"} you`, true)))
        .when(unread > 0, (el) => el.child(line("sign-unread", "#4fd6e8", `${unread} finished, not looked at`, false))))
      .child(div().id("shutter-open").mt(8).px(14).h(28).flex().items_center().rounded(14).cursor_pointer()
        .bg("#ffd27a").text_size(12).font_weight(700).text_color("#3a2510")
        .hover((s) => s.bg("#ffe2a3"))
        .on_click((_e, cx) => { cx.stop_propagation(); view.toggleShutter(false); })
        .child("Open shop")));
}

export function drawShutter(model, view) {
  const closed = shutterClosed();
  const h = Math.max(200, Math.round(view.height || 460));
  const swallow = (el) => el
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_mouse_up("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => cx.stop_propagation())
    .on_scroll_wheel((_e, cx) => cx.stop_propagation());
  const panel = div().id("shutter").absolute().left(0).right(0).h(h)
    .top(closed ? 0 : -h - 4)
    .transition("top", closed ? ROLL_DOWN : ROLL_UP)
    .child(slats(h))
    // The bottom bar: two handles and the lock.
    // Clicking the bar lifts the shutter, like grabbing the handles.
    .child(h_flex().id("shutter-bar").absolute().left(0).right(0).bottom(0).h(30).px(40).items_center().justify_between().bg(BAR)
      .border_t(2).border_color("#1c2026")
      .when(closed, (el) => el.cursor_pointer().tooltip("Lift the shutter")
        .on_click((_e, cx) => { cx.stop_propagation(); view.toggleShutter(false); }))
      .child(handle("shutter-handle-l"))
      .child(padlock())
      .child(handle("shutter-handle-r")))
    .child(div().absolute().left(0).right(0).top(0).bottom(30).flex().justify_center().items_start().pt(0)
      // Hung about a fifth of the way down, nearer eye level.
      .child(sign(model, view, Math.max(34, Math.round(h * 0.2)))));
  return (closed ? swallow(panel) : panel);
}
