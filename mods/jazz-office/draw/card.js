// The agent card (drawer or float), its helper rows and a helper's own card.
import { div, image } from "gpui-kit";
import { v_flex, h_flex, Input } from "gpui-base";
import { layoutOptions } from "herdr";
import { C, statusOf } from "../core/theme.js";
import { safeId, truncate, formatDuration } from "../core/text.js";
import { dirtWords } from "../agents/dirt.js";
import { headWords } from "../agents/head.js";
import { CAST } from "../floor/identity.js";
import { HIRE, MAX_LIMIT, TALK, TALK_WORDS, inForce } from "../agents/permissions.js";
import { quickBlock } from "../agents/quick.js";
import { stop, line, wideKey, keyWords } from "./ui.js";
import { wantsHome } from "../office/home.js";

// The agent card. Layout option `card`: "drawer" (default) docks it to the
// floor's right edge, full height, and the floor reflows beside it (see
// CARD_DRAWER_W, place.js `reserve`); "float" is the old card over the floor.
function cardShell(view) {
  const drawer = layoutOptions().card !== "float";
  return v_flex().id("office-detail").absolute()
    .when(drawer, (el) => el.right(6).top(6).bottom(6).w(CARD_DRAWER_W - 12).overflow_y_scroll())
    .when(!drawer, (el) => el.right(12).top(12).w(268))
    .p(12).gap(6).rounded(12)
    .when(!!view.cardFocus, (el) => el.track_focus(view.cardFocus).on_key_down((e, cx) => view.cardKey(e, cx)))
    .on_click((_e, cx) => cx.stop_propagation())
    .on_mouse_down_out((_e, cx) => view.clear(cx))
    .bg(C.card).border(1).border_color(C.line);
}

const helperBusy = (h) => h.status === "working" || (!!h.command && h.status !== "blocked" && h.status !== "done");
const helperPose = (h) => (h.status === "blocked" ? "hand" : helperBusy(h) ? "type" : "doze");
const helperWord = (h) => (h.status === "blocked" ? "NEEDS YOU" : wantsHome(h.address) ? "WANTS TO GO HOME" : helperBusy(h) ? "BUSY" : statusOf(h.status).label);
const helperColor = (h) => (h.status === "blocked" ? statusOf("blocked").fg : helperBusy(h) ? statusOf("working").fg : C.dim);

// The helpers section of an agent's card: one row each; a row drills in.
function helperRows(helpers, view) {
  return v_flex().gap(2).mt(4).pt(6).border_t(1).border_color(C.line)
    .child(div().text_size(10).font_weight(700).text_color(C.dim).child(`helpers · ${helpers.length}`))
    .children(helpers.map((h) => stop(h_flex().id(`hrow-${safeId(h.address)}`).h(30).px(4).gap(8).items_center().rounded(6).cursor_pointer()
      .hover((s) => s.bg(C.chip))
      .on_click((_e, cx) => { cx.stop_propagation(); view.openHelper(h.parent, h.address, cx); })
      .child(image(`mods/jazz-office/assets/people/${h.cast}-${helperPose(h)}.svg`).w(18).h(22))
      .child(v_flex().flex_1()
        .child(div().text_size(11).font_weight(700).text_color(C.ink).child(truncate(h.name, 20)))
        .child(div().font_family("Geist Mono").text_size(9).text_color(C.soft).child(h.command ? truncate(h.command, 22) : "—")))
      .child(v_flex().items_end()
        .child(div().text_size(9).font_weight(700).text_color(helperColor(h)).child(helperWord(h)))
        .child(div().text_size(9).text_color(C.dim).child(formatDuration(h.statusMs) || "0s")))
      .child(div().text_size(11).text_color(C.dim).child("›")))));
}

// A helper that says its work is finished: Send home, or Not yet.
function homeBlock(address, view, id) {
  const said = view.homeReport(address);
  return v_flex().gap(6).mt(4).p(8).rounded(8).bg(C.goodBg).border(1).border_color(C.good)
    .child(div().text_size(12).font_weight(700).text_color(C.goodInk).child("My work is finished. Can I go home?"))
    .child(div().text_size(9).font_weight(700).text_color(C.goodInk).opacity(0.75).child("LAST SAID"))
    .child(div().px(8).py(6).rounded(6).bg(C.card).text_size(11).text_color(C.ink)
      .child(said == null ? "Reading…" : said || "Nothing to show: open its terminal to read the report."))
    .child(div().text_size(10).text_color(C.goodInk).child("Send home closes its terminal. Read its report first if you need it."))
    .child(h_flex().gap(6)
      .child(wideKey(`home-yes-${id}`, "Send home", C.good, (cx) => view.sendHome(address, cx)))
      .child(wideKey(`home-no-${id}`, "Not yet", C.soft, (cx) => view.keepHelper(address, cx))));
}

// One helper's own card, reached from its parent's. ← goes back.
function helperCard(parent, h, model, view) {
  const id = safeId(h.address);
  return cardShell(view)
    .child(h_flex().items_center().gap(8)
      .child(stop(div().id("detail-back").px(4).cursor_pointer().text_color(C.soft).hover((s) => s.text_color(C.ink)).on_click((_e, cx) => { cx.stop_propagation(); view.back(cx); }).child("←")))
      .child(image(`mods/jazz-office/assets/people/${h.cast}-${helperPose(h)}.svg`).w(30).h(36))
      .child(v_flex().flex_1().gap(1)
        .child(div().text_size(14).font_weight(800).text_color(C.ink).child(truncate(h.name, 18)))
        .child(div().text_size(11).font_weight(700).text_color(helperColor(h)).child(helperWord(h))))
      .child(stop(div().id("detail-close").px(6).cursor_pointer().text_color(C.dim).hover((s) => s.text_color(C.ink)).on_click((_e, cx) => view.clear(cx)).child("×"))))
    .child(line("helper of", parent.name))
    .child(line("status", `${helperWord(h)} for ${formatDuration(h.statusMs) || "0s"}`))
    .when(wantsHome(h.address), (el) => el.child(homeBlock(h.address, view, safeId(h.address))))
    .child(line("program", h.programName || "—"))
    .child(line("running", h.command || "—"))
    .when(!!h.notAllowed, (el) => el.child(v_flex().gap(4).mt(2).p(6).rounded(6).bg(C.dangerBg).border(1).border_color(C.dangerEdge)
      .child(div().text_size(11).font_weight(700).text_color(C.dangerInk).child(`Started against the rules: ${h.notAllowed}.`))
      .child(h_flex().gap(6)
        .child(wideKey(`allow-${id}`, "Allow this one", C.goodSoft, (cx) => view.allowHelper(h.address, cx)))
        .child(wideKey(`deny-${id}`, "End it", C.danger, (cx) => view.endHelper(h.address, cx))))))
    .when(h.status === "blocked", (el) => el.child(askBlock(h, model, view, id)))
    .child(h_flex().mt(4).gap(6)
      .child(wideKey(`peek-${id}`, "Peek at terminal", C.soft, () => view.peekHelper(h.address)))
      .child(wideKey(`promote-${id}`, "Promote to desk", C.goodSoft, (cx) => view.promoteHelper(h.address, cx))))
    .child(view.ending === h.address
      ? h_flex().gap(6).items_center()
        .child(wideKey(`end-ok-${id}`, "End it (stops and removes)", C.danger, (cx) => view.endHelper(h.address, cx)))
        .child(wideKey(`end-no-${id}`, "Cancel", C.dim, (cx) => view.cancelEnd(cx)))
      : h_flex().child(wideKey(`end-${id}`, "End", C.danger, (cx) => view.endHelper(h.address, cx))))
    .when(!!view.note && (!view.noteFor || view.noteFor === h.address), (el) => el.child(div().text_size(11).text_color(C.bubbleInk).child(view.note)));
}

export function detailCard(model, view) {
  const person = model.selected;
  if (!person) return null;
  const helpers = (model.helpers && model.helpers.get(person.address)) || [];
  const drilled = view.drill ? helpers.find((h) => h.address === view.drill) : null;
  if (drilled) return helperCard(person, drilled, model, view);
  const st = statusOf(person.status);
  const shift = model.shift;
  const id = safeId(person.address);
  // A press anywhere else, including a terminal pane below, puts it away
  // (cardShell). Pressing a person reopens it on release, so that still works.
  return cardShell(view)
    .child(h_flex().items_center().gap(8)
      .child(image(`mods/jazz-office/assets/people/${person.cast}-${person.status === "blocked" ? "hand" : person.status === "idle" || person.status === "unsure" ? "doze" : "sit"}.svg`).w(36).h(42))
      .child(v_flex().flex_1().gap(1)
        .child(div().text_size(14).font_weight(800).text_color(C.ink).child(`${truncate(person.name, 20)}  ${person.programName}`))
        .child(div().text_size(11).font_weight(700).text_color(st.fg).child(st.label)))
      .child(stop(div().id("detail-close").px(6).cursor_pointer().text_color(C.dim).hover((s) => s.text_color(C.ink)).on_click((_e, cx) => view.clear(cx)).child("×"))))
    // Waiting on you: the question and its answers come first.
    .when(person.status === "blocked", (el) => el.child(askBlock(person, model, view, id)))
    .child(renameRow("name", person.name === person.castName ? person.name : `${person.name} (${person.castName})`, `rename-agent-${id}`,
      () => view.renameAgent(person.address)))
    .child(line("status", `${st.label} for ${person.assumed ? "~" : ""}${formatDuration(person.statusMs) || "0s"}`))
    .when(!!person.parentName, (el) => el.child(line("reports to", person.parentName)))
    .when((person.reports || []).length > 0, (el) => el.child(line("team", truncate(person.reports.join(", "), 34))))
    .when(!!shift, (el) => el.child(line("clock", `${formatDuration(shift.onShift)} on shift`)))
    .child(renameRow("tab", person.tabName || "—", `rename-${id}`, () => view.renameTab(person.address)))
    .child(lookRow(person, view))
    .child(permsBlock(person, model, view, id))
    .child(line("branch", person.branch || "—"))
    .child(line("changes", dirtWords(person.dirt) || "not read yet"))
    .child(line("context", headWords(person.head) || "not read yet"))
    .when(!!person.model, (el) => el.child(line("model", person.model)))
    .when(wantsHome(person.address), (el) => el.child(homeBlock(person.address, view, id)))
    .when(view.replyFor === person.address && !!view.replyInput, (el) => el.child(
      v_flex().gap(6).mt(4)
        .child(Input.new(view.replyInput).h(30).px(8).rounded(6).border(1).border_color(C.line).bg(C.bg).text_size(12).text_color(C.ink))
        .child(wideKey(`card-send-${id}`, model.allowSend ? "Send words" : "Sending is off", C.bubbleInk, (cx) => view.answer(person.address, "words", cx))),
    ))
    .when(person.status !== "shell", (el) => el.child(quickBlock(person, model, view, id)))
    .when(helpers.length > 0, (el) => el.child(helperRows(helpers, view)))
    .when(!!person.pane, (el) => el.child(view.ending === person.address
      ? h_flex().gap(6).mt(4)
        .child(wideKey(`end-agent-ok-${id}`, "End it (stops it, closes its pane)", C.danger, (cx) => view.endAgent(person.address, cx)))
        .child(wideKey(`end-agent-keep-${id}`, "Keep", C.soft, (cx) => view.armEnd(person.address, cx)))
      : h_flex().mt(4).child(wideKey(`end-agent-${id}`, "End agent…", C.danger, (cx) => view.armEnd(person.address, cx)))))
    .when(!!view.note && (!view.noteFor || view.noteFor === person.address), (el) => el.child(div().text_size(11).text_color(C.bubbleInk).child(view.note)));
}

// The TUI card's blocked section: what they are stuck on, what they last said,
// and the keys each answer will send, read off their screen before you press.
function askBlock(person, model, view, id) {
  const choice = person.choice;
  const armed = view.trust && view.trust.address === person.address ? view.trust : null;
  const block = v_flex().gap(4).mt(4).pt(6).border_t(1).border_color(C.line)
    .child(div().text_size(10).font_weight(700).text_color(C.bubbleInk).child("stuck on"))
    .child(div().text_size(12).text_color(C.ink).child(person.ask ? truncate(person.ask, 160) : "could not spot the question"));
  if (person.askCommand && person.askCommand.length) {
    const box = v_flex().mt(2).px(6).py(4).rounded(4).bg(C.screen).border(1).border_color(C.line);
    for (const [i, row] of person.askCommand.entries()) {
      box.child(div().font_family("Geist Mono").text_size(11).text_color(i ? C.soft : C.ink).child(truncate(row, 90)));
    }
    block.child(box);
  }
  if (person.said && person.said.length) {
    block.child(div().mt(2).text_size(10).font_weight(700).text_color(C.dim).child("last said"));
    for (const said of person.said) block.child(div().text_size(11).text_color(C.soft).child(truncate(said, 120)));
  }
  if (!choice) return block.child(div().text_size(10).text_color(C.dim).child("reading their screen…"));
  block.child(h_flex().gap(6).mt(4).flex_wrap().children([
    wideKey(`card-y-${id}`, "Y", C.goodSoft, (cx) => view.answer(person.address, "approve", cx)),
    wideKey(`card-n-${id}`, "N", C.danger, (cx) => view.answer(person.address, "deny", cx)),
    wideKey(`card-s-${id}`, "S words", C.bubbleInk, (cx) => view.answer(person.address, "s", cx)),
  ]));
  if (choice.always) {
    block.child(armed
      ? h_flex().gap(6).items_center()
        .child(wideKey(`card-A-ok-${id}`, `Confirm: ${truncate(choice.always.label, 26)}`, C.warmInk, (cx) => view.confirmTrust(cx)))
        .child(wideKey(`card-A-no-${id}`, "Cancel", C.dim, (cx) => view.cancelTrust(cx)))
      : wideKey(`card-A-${id}`, `A always · ${truncate(choice.always.label, 30)}`, C.warmInk, (cx) => view.armTrust(person.address, cx)));
  }
  return block.child(div().text_size(9).text_color(C.dim).child(model.allowSend
    // The keys each button sends stay visible, just out of the buttons.
    ? `press Y or N · Y sends ${keyWords(choice.approve)} · N sends ${keyWords(choice.deny)}`
    : `Y ${keyWords(choice.approve)} · N ${keyWords(choice.deny)} · sending is off, buttons focus only`));
}

// A row of choices, the current one filled.
function choices(id, options, current, label, pick) {
  return h_flex().gap(3).flex_wrap().children(options.map((opt) => {
    const on = opt === current;
    return stop(div().id(`${id}-${opt}`).px(6).h(18).flex().items_center().rounded(4).cursor_pointer()
      .bg(on ? C.goodBg : C.infoBg).border(1).border_color(on ? C.goodSoft : C.line)
      .text_size(10).font_weight(on ? 700 : 500).text_color(on ? C.goodInk : C.soft)
      .hover((s2) => s2.bg(on ? C.goodBg : C.chip))
      .on_click((_e, cx) => { cx.stop_propagation(); pick(opt, cx); })
      .child(label(opt)));
  }));
}

// What this agent may do: hire helpers (and how many), talk to whom. Saved
// as labels on its terminal; the last line says what is actually in force,
// which is "asked" and "watched", never "blocked" (Herdr has no gate).
// The switches show what the card set; a grant made outside it (hc label,
// maybe by the agent itself) is shown under them, to keep or undo.
function permsBlock(person, model, view, id) {
  const p = view.permsOf(person.address);
  const outside = typeof view.permsOutside === "function" ? view.permsOutside(person.address) : [];
  const hireWord = { off: "Off", helpers: "Helpers" };
  const talkWord = { off: "Off", family: "Family", space: "Wing", all: "Anyone" };
  return v_flex().gap(5).mt(4).pt(6).border_t(1).border_color(C.line)
    .child(div().text_size(10).font_weight(700).text_color(C.dim).child("permissions"))
    .child(h_flex().gap(8).items_center()
      .child(div().w(64).flex_none().text_size(11).text_color(C.dim).child("hire"))
      .child(choices(`hire-${id}`, HIRE, p.hire, (o) => hireWord[o], (o, cx) => view.setPerm(person.address, { hire: o }, cx)))
      .when(p.hire !== "off", (el) => el.child(h_flex().gap(3).items_center()
        .child(stop(div().id(`max-dn-${id}`).px(5).h(18).flex().items_center().rounded(4).bg(C.infoBg).text_size(11).text_color(C.soft).cursor_pointer()
          .hover((s) => s.bg(C.hover))
          .on_click((_e, cx) => { cx.stop_propagation(); view.setPerm(person.address, { max: Math.max(1, p.max - 1) }, cx); }).child("−")))
        .child(div().text_size(11).font_weight(700).text_color(C.ink).child(`${p.max}`))
        .child(stop(div().id(`max-up-${id}`).px(5).h(18).flex().items_center().rounded(4).bg(C.infoBg).text_size(11).text_color(C.soft).cursor_pointer()
          .hover((s) => s.bg(C.hover))
          .on_click((_e, cx) => { cx.stop_propagation(); view.setPerm(person.address, { max: Math.min(MAX_LIMIT, p.max + 1) }, cx); }).child("+"))))))
    .child(h_flex().gap(8).items_center()
      .child(div().w(64).flex_none().text_size(11).text_color(C.dim).child("talk"))
      .child(choices(`talk-${id}`, TALK, p.talk, (o) => talkWord[o], (o, cx) => view.setPerm(person.address, { talk: o }, cx))))
    .when(outside.length > 0, (el) => el.child(v_flex().gap(4).p(6).rounded(6).bg(C.dangerBg).border(1).border_color(C.dangerEdge)
      .child(div().text_size(10).font_weight(700).text_color(C.dangerInk)
        .child(`Its labels also say: ${outside.join(", ")}. Not set on this card, so not counted.`))
      .child(h_flex().gap(6)
        .child(wideKey(`perm-keep-${id}`, "Keep it", C.goodSoft, (cx) => view.keepOutside(person.address, cx)))
        .child(wideKey(`perm-undo-${id}`, "Undo it", C.danger, (cx) => view.undoOutside(person.address, cx))))))
    .child(div().text_size(9).text_color(C.dim).child(`${TALK_WORDS[p.talk]}. ${inForce(p, model.enforce)}`));
}

// Pick a look: the seven blobs, the current one ringed. Clicking one gives it
// to this agent; whoever had it gets the next free one.
function lookRow(person, view) {
  return h_flex().gap(8).items_center()
    .child(div().w(64).flex_none().text_size(11).text_color(C.dim).child("look"))
    .child(h_flex().flex_1().gap(2).children(CAST.map((cast, i) => {
      const on = cast.id === person.cast;
      return stop(div().id(`look-${safeId(person.address)}-${cast.id}`).w(24).h(26).rounded(6).cursor_pointer()
        .border(on ? 2 : 1).border_color(on ? C.ink : C.clear)
        .hover((s2) => s2.bg(C.chip))
        .on_click((_e, cx) => { cx.stop_propagation(); view.pickLook(person.address, i, cx); })
        .child(image(`mods/jazz-office/assets/people/${cast.id}-sit.svg`).w(20).h(23).ml(1)));
    })));
}

// A card row with a Rename key: Herdr asks for the new name.
function renameRow(k, v, id, action) {
  return h_flex().gap(8).items_center()
    .child(div().w(64).flex_none().text_size(11).text_color(C.dim).child(k))
    .child(div().flex_1().text_size(11).text_color(C.ink).child(truncate(String(v ?? "—"), 22)))
    .child(stop(div().id(id).px(6).h(18).flex().items_center().rounded(4).text_size(10).text_color(C.soft).cursor_pointer()
      .hover((s) => s.bg(C.hover))
      .on_click((_e, cx) => { cx.stop_propagation(); action(); cx.notify(); })
      .child("Rename")));
}

// Width the floor keeps free on its right for the drawer card (unscaled).
export const CARD_DRAWER_W = 292;
