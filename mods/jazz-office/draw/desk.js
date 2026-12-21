// People and desks on the floor: name tags, bubbles, walking, monitors,
// helpers in front of a desk, the desk art.
import { div, image, svg } from "gpui-kit";
import { v_flex } from "gpui-base";
import { C, ART, statusOf, officeStatus } from "../core/theme.js";
import { truncate, safeId, fnv } from "../core/text.js";
import { SCREEN_W, STAR_ROWS, starRow, STAR_MS, FRAME_MS, screenRow } from "../floor/screens.js";
import { activityOf, activityProp, deskProps, deskProp } from "../floor/props.js";
import { castByIndex, castIndex } from "../floor/identity.js";
import { castBody, stop } from "./ui.js";
import { wantsHome } from "../office/home.js";
import { pulse, ticks } from "../core/motion.js";

// A helper that says its work is finished: a calm green bubble, no waving.
function homeBubble() {
  return div().absolute().top(-30).left(-22).w(152).px(8).py(4).rounded(8).bg(C.goodBg).border(1).border_color(C.good)
    .text_size(10).font_weight(700).text_color(C.goodInk)
    .child("Done · can I go home?");
}

// What they are asking, over their head. Same text the TUI's speech bubble
// shows (bubbleText): the question with the "(y/n)" taken off.
function bubble(person) {
  return div().absolute().top(-30).left(-22).w(152).px(8).py(4).rounded(8).bg(C.bubble).border(1).border_color(C.bubbleEdge)
    .text_size(10).font_weight(700).text_color(C.bubbleInk)
    .child(truncate(person.bubble || "needs your OK", 30));
}

// A mark before the name for the two states that want you, so they don't
// rest on the border colour alone: ! waiting on a question, ✓ finished and
// not looked at yet. (What an agent may do is on its card.)
const NAME_MARK = { blocked: "! ", done: "✓ " };

// A small nameplate: the name in a pill, its border in the status color, so
// the status is still there at a glance without a separate label.

function nameTag(person, selected) {
  const st = statusOf(person.status);
  const mark = NAME_MARK[person.status] || "";
  return div().px(8).h(18).flex().items_center().rounded(9).bg(person.focused ? C.accentSoft : selected ? C.chip : C.card2)
    .border(person.focused ? 2 : 1).border_color(person.focused ? C.accent : st.fg)
    .text_size(11).font_weight(700).text_color(selected ? C.ink : C.soft)
    .when(!!mark, (el) => el.child(div().text_color(st.fg).child(mark)))
    .child(truncate(person.name, 16));
}

// Herdr names a tab by its number until someone names it; a lone "2" under a
// desk says nothing, so only real names are shown.
const tabLabel = (name) => (name && !/^\d+$/.test(String(name).trim()) ? name : "");

// Under the name tag: who this desk reports to (a promoted helper) or how many
// report to it, else its tab, so the hierarchy reads off the floor.
function orgLine(person) {
  const reports = (person.reports || []).length;
  if (person.parentName) {
    return div().text_size(9).font_weight(700).text_color(C.accent)
      .child(truncate(`${"↳".repeat(Math.min(person.depth || 1, 3))} ${person.parentName}${reports ? ` · leads ${reports}` : ""}`, 24));
  }
  const tab = tabLabel(person.tabName);
  if (reports) return div().text_size(9).font_weight(700).text_color(C.accent).child(truncate(`leads ${reports}${tab ? ` · ${tab}` : ""}`, 24));
  return div().text_size(9).text_color(C.dim).child(truncate(tab, 20));
}

// The raised arm, drawn apart from the body so it can wave. Measured off the
// hand SVGs (viewBox 80x96 drawn at 68x80): the arm is x 58..70, the hand is a
// circle at (64, 22). The body art is the same pose with that arm taken out.
// In calm, someone who needs you waves only for their first WAVE_MS of
// waiting, then holds the hand up: a loop repaints the window 30 times a
// second, and a question can wait for hours. The header's QUESTIONS and the
// ! on their name still say so.
const WAVE_MS = 20000;
const stillWaving = (person) => Date.now() - (person.since || 0) < WAVE_MS;

function wavingArm(person, id, urgent) {
  const color = castBody(person.cast);
  return div().id(`arm-${id}`).absolute().left(46).w(16).h(30)
    .map(pulse("top", { from: 14, to: 4, period: 360 }, { urgent, rest: 4 }))
    .child(div().absolute().left(3).top(6).w(10).h(20).rounded(5).bg(color))
    .child(div().id(`palm-${id}`).absolute().top(0).size(14).rounded(7).bg(color)
      .map(pulse("left", { from: -3, to: 6, period: 240 }, { urgent, rest: 0 })));
}

export function personToken(person, spot, model, view) {
  const id = safeId(person.address);
  const st = statusOf(person.status);
  const blocked = person.status === "blocked";
  const waving = blocked && stillWaving(person);
  const seated = spot.where === "desk";
  // At the desk the hands are on the keyboard (deskArt), so the body is drawn
  // without its resting arms; otherwise there would be four hands.
  const lounging = spot.where === "lounge";
  // On an errand they hold what they went for (a book from the shelf, a
  // coffee from the machine); otherwise their usual lounge activity.
  const activity = !lounging ? null : spot.errand ? spot.errand.carry || null : activityOf(person.address);
  const walking = !!spot.walk && spot.walk.moving;
  const pose = blocked ? "wave"
    : seated && person.status === "working" ? "type"
      : lounging ? (activity === "nap" ? "doze" : "sit")
        : spot.pose;
  // Seated and lounging people are drawn smaller: the desk needs room for the
  // monitor, the couch for a neighbour.
  const scale = seated || spot.where === "lounge" ? 0.8 : 1;
  const body = div().id(`bob-${id}`).relative().w(Math.round(72 * scale)).h(Math.round(80 * scale))
    .map(pulse("top", blocked
      ? { from: 0, to: -10, period: 620 }
      : walking
        ? { from: 0, to: -4, period: 440 }
        : person.status === "working"
        ? { from: 0, to: 2, period: 520 }
        : { from: 0, to: 3, period: 2800 }, { urgent: waving }))
    .when(blocked, (el) => el.child(wavingArm(person, id, waving)))
    .child(image(`mods/jazz-office/assets/people/${person.cast}-${pose}.svg`).absolute().left(Math.round(2 * scale)).top(0).w(Math.round(68 * scale)).h(Math.round(80 * scale)))
    // Held in front of the body, so drawn after it.
    .when(!!activity && activity !== "nap", (el) => el.child(activityProp(activity, id)));
  // A walk: as long as the distance needs at a stroll, after a small delay
  // of their own (see walkFor), the same for both axes so the path is straight.
  const pace = { duration: spot.walk ? spot.walk.dur : 900, delay: spot.walk ? spot.walk.delay : 0, easing: "ease-in-out" };
  const card = v_flex().id(spot.bottom != null ? `whoin-${id}` : `who-${id}`)
    .w(108).items_center().cursor_pointer()
    // Seated people are part of their desk: pressing them drags it too.
    .when(seated, (el) => el
      .on_mouse_down("left", (e, _cx) => view.pressDesk(person.address, person.space, e))
      .on_mouse_up("left", (_e, cx) => view.dropDesk(cx)))
    .on_click((e, cx) => { cx.stop_propagation(); if (view.consumeDragClick()) return; view.focusAgent(person.address, cx, (e && e.click_count >= 2) === true); })
    .when(blocked, (el) => el.child(bubble(person)))
    .when(!blocked && wantsHome(person.address), (el) => el.child(homeBubble()))
    .child(body)
    // Just the name off the desk: the tab name is already under their desk
    // (deskArt), and seated people have both there instead.
    .when(!seated, (el) => el
      .child(nameTag(person, model.selected?.address === person.address)));
  // Lounge spots are measured up from the floor's bottom. "bottom" cannot be
  // animated, so the token sits on the bottom edge and is lifted by a
  // relative top offset, which can.
  if (spot.bottom != null) {
    return div().id(`who-${id}`).absolute().left(spot.x).bottom(0).w(108)
      .transition("left", pace)
      .child(card.relative().top(-spot.bottom).transition("top", pace));
  }
  return card.absolute().left(spot.x).top(spot.y).transition("left", pace).transition("top", pace);
}

// Still on their way somewhere (so a desk does not show their hands yet).
function walkingNow(view, address) {
  const w = view.walks && view.walks.get(address);
  return !!w && Date.now() < w.at + w.delay + w.dur;
}

// How a person's latest move should be drawn: remembered per person so a
// walk keeps its pace across redraws. Slow (WALK_SPEED units a second), each
// person setting off after their own short delay so a crowd does not move as
// one. Desk-to-desk moves (a drag) stay quick.
const WALK_SPEED = 55;
export function walkFor(view, address, spot, now) {
  if (!view.walks) view.walks = new Map();
  const frame = spot.bottom != null ? "b" : "t";
  const v = frame === "b" ? spot.bottom : spot.y;
  const key = `${frame}|${Math.round(spot.x)}|${Math.round(v)}`;
  const prev = view.walks.get(address);
  if (!prev) {
    const w = { key, x: spot.x, v, frame, where: spot.where, dur: 900, delay: 0, at: now - 10000 };
    view.walks.set(address, w);
    return w;
  }
  if (prev.key !== key) {
    const dv = prev.frame === frame ? v - prev.v : 160;
    const dist = Math.hypot(spot.x - prev.x, dv);
    // Only walks within the lounge are a slow stroll. Moves on the office
    // floor (back to a desk after an approval, up to the front) stay brisk,
    // and a desk drag is quicker still.
    const stroll = prev.where === "lounge" && spot.where === "lounge";
    const drag = prev.where === "desk" && spot.where === "desk";
    const w = {
      key, x: spot.x, v, frame, where: spot.where, at: now,
      dur: drag ? 260 : stroll ? Math.round(Math.min(8000, Math.max(1100, (dist / WALK_SPEED) * 1000))) : 900,
      delay: stroll ? fnv(`${address}|${key}`) % 1500 : 0,
    };
    view.walks.set(address, w);
    return w;
  }
  return prev;
}

// Two rows of twelve cells, the TUI's monitor. A working desk whose job is
// known shows it on the top row with the chugging bar underneath; otherwise the
// status screen from screens.js, cycled natively with .frames().
const CHUG = "▁▂▃▄▅▆▇▆▅▄▃▂";
const chugFrames = () => [0, 1, 2, 3].map((f) => {
  const shift = (f * 3) % CHUG.length;
  return CHUG.slice(shift) + CHUG.slice(0, shift);
});
const centered = (text) => {
  const t = String(text || "").slice(0, SCREEN_W);
  const left = Math.floor((SCREEN_W - t.length) / 2);
  return " ".repeat(left) + t + " ".repeat(SCREEN_W - t.length - left);
};

function monitorText(person, id) {
  const st = statusOf(person.status);
  const mono = (el) => el.font_family("Geist Mono").text_size(8).whitespace_nowrap();
  if (person.status === "shell") {
    return v_flex().items_start()
      .child(mono(div()).text_color(st.fg).child("$"))
      .child(mono(div().id(`cur-${id}`)).text_color(st.fg).map(ticks(["▌", " "], 520)));
  }
  if (person.status === "idle" || person.status === "done") {
    const rows = [];
    for (let r = 0; r < STAR_ROWS; r += 1) {
      rows.push(mono(div().id(`star${r}-${id}`)).text_size(6).text_color(ART.star).map(ticks(starRow(r), STAR_MS)));
    }
    return v_flex().children(rows);
  }
  if (person.status === "working" && person.command) {
    return v_flex()
      .child(mono(div()).font_weight(700).text_color(C.screenInk).child(centered(person.command)))
      .child(mono(div().id(`chug-${id}`)).text_color(st.fg).map(ticks(chugFrames(), FRAME_MS)));
  }
  return v_flex()
    .child(mono(div().id(`scr0-${id}`)).text_color(st.fg).map(ticks(screenRow(person.status, 0), FRAME_MS)))
    .child(mono(div().id(`scr1-${id}`)).text_color(st.fg).map(ticks(screenRow(person.status, 1), FRAME_MS)));
}

// The desk faces you and the person sits behind it on the left, like the TUI's
// cubicles: the desk front covers their lower half, two hands tap on the
// keyboard while they work, and the monitor on the right shows what is going on.
// A sub-agent (started with `hc run`) sitting at the front corner of the desk
// of whoever started it: a small blob in a look of its own, bobbing while it
// works, a ! while it needs you. Clicking it peeks at its terminal.
// Sub-agents (started with `hc run`) stand in front of the desk of whoever
// started them, spread across it, up to three side by side. Busy (its
// agent says working, or it runs a command; a plain command reports no
// status) bobs; a ! means it needs you; otherwise it dozes, faded. What each
// one runs is in the agent's card. Clicking one opens it there.
// Three across the whole desk front, 64px apart so their labels have room;
// more show as +N on the last label.
const HELPERS_SHOWN = 3;

function helperState(helper) {
  const st = officeStatus(helper.status);
  return { st, busy: st === "working" || (!!helper.command && st !== "blocked" && st !== "done") };
}

function helperBlob(helper, i, view, more = 0) {
  const id = safeId(helper.address);
  const cast = helper.cast || castByIndex(castIndex(helper.address)).id;
  const { st, busy } = helperState(helper);
  const pose = st === "blocked" ? "hand" : busy ? "sit" : "doze";
  // Lower than the desk front's top, so they stand in front of it with
  // room under them for their label.
  const top = 52;
  // Its name if whoever started it gave one (`hc run --name lint`), else
  // what it runs.
  const label = helper.title || helper.command || "";
  return stop(div().id(`helper-${id}`).absolute().left(3 + i * 64).w(30).h(34).cursor_pointer()
    .on_click((_e, cx) => { cx.stop_propagation(); view.openHelper(helper.parent, helper.address, cx); })
    // Busy and idle are placed the same way (a loop) so they line up exactly;
    // idle just breathes slowly instead of bobbing.
    .map(pulse("top", busy ? { from: top, to: top - 3, period: 480 + i * 70 } : { from: top - 1, to: top - 2, period: 3200 }, { urgent: st === "blocked" }))
    .child(image(`mods/jazz-office/assets/people/${cast}-${pose}.svg`).w(30).h(34).opacity(busy || st === "blocked" ? 1 : 0.7))
    // A one-liner under each: what it runs, else its name.
    // Both labels stay inside the card's frame (desk-local -14..178).
    .when(!!label, (el) => el.child(div().absolute().top(33).left(-15).w(60).flex().justify_center()
      .child(div().px(3).rounded(4).bg(`${C.bg}cc`).font_family("Geist Mono").text_size(8).font_weight(700)
        .text_color(busy ? statusOf("working").fg : st === "blocked" ? statusOf("blocked").fg : C.dim).whitespace_nowrap()
        .child(truncate(label, more > 0 ? 6 : 10) + (more > 0 ? ` +${more}` : "")))))
    .when(st === "blocked", (el) => el.child(div().absolute().top(-12).left(11).text_size(12).font_weight(800).text_color(statusOf("blocked").fg).child("!")))
    // Started against its parent's permissions: a red ring and a tag.
    .when(!!helper.notAllowed, (el) => el
      .child(div().absolute().left(-3).top(-3).w(36).h(40).rounded(18).border(2).border_color(C.dangerEdge))
      .child(div().absolute().top(-14).left(-10).w(50).flex().justify_center()
        .child(div().px(3).rounded(4).bg(C.dangerBg).text_size(8).font_weight(800).text_color(C.dangerInk).child("not allowed")))));
}


// Where someone is when they are not at their desk, for its nameplate.
const AWAY_WORDS = { lounge: "☕ in the lounge", shelf: "at the shelf" };

// Claude desks, other agents and plain terminals look different: a Claude
// desk has a warm trim and Claude's spark on its front, another agent its
// program's icon (or initial), a plain terminal a steel front with >_.
export const isClaude = (person) => person.app === "claude-code" || /^claude/.test(person.programKey || "");
function deskKind(person) {
  if (isClaude(person)) return "claude";
  if (person.status === "shell") return "shell";
  return "agent";
}
function deskBadge(kind, person, id) {
  const box = div().id(`badge-${id}`).absolute().left(68).top(53).w(20).h(16).rounded(4).flex().items_center().justify_center();
  if (kind === "claude") {
    return box.bg(ART.claudeBadge).border(1).border_color(ART.claude).tooltip("Claude Code")
      .child(svg("mods/jazz-office/assets/ui/claude-mark.svg").size(10).text_color(ART.claude));
  }
  if (kind === "shell") {
    return box.bg(ART.badge).border(1).border_color(ART.shellEdge).tooltip("Terminal")
      .child(div().font_family("Geist Mono").text_size(7).font_weight(700).text_color(ART.shellInk).child(">_"));
  }
  const name = person.programName || person.app || "agent";
  return box.bg(ART.badge).border(1).border_color(C.faint).tooltip(name)
    .child(person.icon
      ? image(person.icon).size(11)
      : div().text_size(8).font_weight(700).text_color(C.soft).child(String(name).slice(0, 1).toUpperCase()));
}

export function deskArt(desk, person, view, helpers = [], space = null, where = "desk") {
  // Off at the lounge or shelf: the desk's nameplate says where they went,
  // so they are not read as two people.
  const away = AWAY_WORDS[where] || null;
  const st = statusOf(person.status);
  const typing = person.status === "working";
  const here = typing || person.status === "shell";
  const id = safeId(person.address);
  const color = castBody(person.cast);
  const [propA, propB] = deskProps(person.address);
  const dragging = view.deskDrag && view.deskDrag.address === person.address;
  const kind = deskKind(person);
  return div().id(`desk-${id}`).absolute().left(desk.x + 4).top(desk.y + 4).w(164).h(128).cursor_pointer()
    // Desks slide to their new seat after a drop.
    .transition("left", { duration: 260, easing: "ease-in-out" })
    .transition("top", { duration: 260, easing: "ease-in-out" })
    .when(dragging, (el) => el.opacity(0.7))
    .on_mouse_down("left", (e, _cx) => view.pressDesk(person.address, space, e))
    // Every release ends the press, wherever it lands; a move with no
    // button down must never start a drag.
    .on_mouse_up("left", (_e, cx) => view.dropDesk(cx))
    .on_hover((on, cx) => view.overDesk(person.address, space, on, cx))
    .on_click((e, cx) => { cx.stop_propagation(); if (view.consumeDragClick()) return; view.focusAgent(person.address, cx, (e && e.click_count >= 2) === true); })
    // Their pane has the keyboard: Herdr's own focus color, as on the pane
    // border below. On screen but not focused (a split tab): a faint outline.
    .when(person.focused || person.shown, (el) => el.child(div().absolute().left(-14).top(-8).w(192).h(138).rounded(12)
      .border(person.focused ? 2 : 1).border_color(person.focused ? C.accent : C.loungeEdge)
      .bg(person.focused ? C.accentWash : C.clear)))
    .child(div().absolute().left(68).top(0).w(66).h(36).rounded(3).bg(C.screen).border(2)
      .border_color(here ? st.fg : kind === "claude" ? `${ART.claude}99` : C.faint)
      .px(3).py(3).overflow_hidden()
      .child(monitorText(person, id)))
    .child(div().absolute().left(98).top(36).w(6).h(4).bg(C.faint))
    // Asleep: the Zzz floats over their empty desk, not over them in the lounge.
    .when(person.status === "idle" || person.status === "unsure", (el) => el.child(
      div().id(`zzz-${id}`).absolute().left(14).top(4).text_size(12).font_weight(700).text_color(C.dim)
        .map(pulse("opacity", { from: 0.3, to: 1, period: 1600 }, { rest: 0.8 }))
        .map(pulse("top", { from: 18, to: 6, period: 1600 }, { rest: 10 }))
        .map(ticks(["z", "z Z", "z Z z", "z Z z"], 600, { rest: "z Z z" })),
    ))
    .child(div().absolute().left(0).top(40).w(164).h(10).rounded(2).bg(C.desk))
    .child(deskProp(propA, 42, 41, `${id}-a`, typing))
    .child(deskProp(propB, 142, 41, `${id}-b`, typing))
    .child(div().absolute().left(12).top(42).w(28).h(5).rounded(1).bg(C.chip))
    // Only once they have had time to walk over: the desk is drawn at once
    // but the person takes 900ms to get there.
    .when(typing && person.statusMs >= 1000 && !walkingNow(view, person.address), (el) => el
      .child(div().id(`tapl-${id}`).absolute().left(12).w(9).h(5).rounded(3).bg(color).map(pulse("top", { from: 40, to: 37, period: 260 })))
      .child(div().id(`tapr-${id}`).absolute().left(31).w(9).h(5).rounded(3).bg(color).map(pulse("top", { from: 37, to: 40, period: 310 }))))
    .child(div().absolute().left(6).top(50).w(152).h(22).rounded(2).bg(kind === "shell" ? ART.steel : C.deskFront))
    // A Claude desk's warm edge along the top of its front.
    .when(kind === "claude", (el) => el.child(div().absolute().left(6).top(50).w(152).h(2).rounded(1).bg(ART.claude)))
    .child(deskBadge(kind, person, id))
    .children(helpers.slice(0, HELPERS_SHOWN).map((helper, i) => helperBlob(helper, i, view,
      i === HELPERS_SHOWN - 1 ? Math.max(0, helpers.length - HELPERS_SHOWN) : 0)))
    // Name and tab at the bottom of the (taller) desk card.
    .child(v_flex().absolute().left(0).top(93).w(164).items_center().pb(4)
      .child(nameTag(person, false))
      .child(away ? div().text_size(9).text_color(C.soft).child(away) : orgLine(person)));
}
