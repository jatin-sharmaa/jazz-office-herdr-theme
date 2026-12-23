// The Standup dialog. Two tabs on one list of agents:
// Agents are grouped by wing; a wing's box ticks all of it.
// - Ask for status: each picked agent is asked what it did, what is next and
//   what blocks it; the answers fill in as a board (office/standup.js).
// - Give a job: one line typed into each picked agent.
import { div } from "gpui-kit";
import { h_flex, v_flex, Input } from "gpui-base";
import { shared } from "herdr";
import { C, statusOf, officeStatus } from "../core/theme.js";
import { truncate } from "../core/text.js";
import { demoOn } from "../core/source.js";
import { stop, wideKey } from "./ui.js";

// Demo agents can't be typed into, whatever the layout says.
const sendOn = () => !demoOn() && shared("office.allowSend") === true;

function tab(view, mode, label) {
  const on = (view.standupMode || "status") === mode;
  return stop(div().id(`standup-tab-${mode}`).px(10).h(26).flex().items_center().rounded(6).cursor_pointer()
    .bg(on ? C.hover : C.clear).text_size(12).font_weight(on ? 700 : 500).text_color(on ? C.ink : C.soft)
    .hover((s) => s.bg(C.hover))
    .on_click((_e, cx) => view.standupTab(mode, cx))
    .child(label));
}

function check(on, disabled = false) {
  return div().size(14).flex().items_center().justify_center().rounded(3).border(1).flex_shrink_0()
    .border_color(on ? C.accent : C.line).when(on, (el) => el.bg(C.accent)).when(disabled, (el) => el.opacity(0.4))
    .text_size(10).font_weight(800).text_color(C.card).child(on ? "✓" : "");
}

function statusChip(status) {
  const st = statusOf(officeStatus(status));
  return div().text_size(10).font_weight(700).text_color(st.fg).flex_shrink_0().child(st.label || status);
}

// Rows grouped by wing, in wing order: [{ wing, wingName, rows }].
function byWing(rows) {
  const groups = [];
  for (const r of rows) {
    const last = groups[groups.length - 1];
    if (last && last.wing === r.wing) last.rows.push(r);
    else groups.push({ wing: r.wing, wingName: r.wingName, rows: [r] });
  }
  return groups;
}

const wingTitle = (name) => div().text_size(11).font_weight(800).text_color(C.soft).child(truncate(String(name || "wing").toUpperCase(), 30));

function picker(view) {
  const people = view.standupPeople();
  const picked = new Set(view.standupPicked(people).map((p) => p.address));
  return v_flex().flex_1().min_h(0).gap(6)
    .child(div().text_size(12).font_weight(700).text_color(C.soft).child("Who"))
    .child(v_flex().id("standup-who").flex_1().min_h(0).gap(2).overflow_y_scroll()
      .when(!people.length, (el) => el.child(div().p(8).text_size(12).text_color(C.dim).child("No agents here.")))
      .children(byWing(people).map((g, gi) => {
        const can = g.rows.filter((p) => p.status !== "blocked");
        const n = can.filter((p) => picked.has(p.address)).length;
        return v_flex().gap(2).when(gi > 0, (el) => el.mt(6))
          .child(stop(h_flex().id(`standup-wing-${gi}`).h(26).px(6).gap(8).items_center().rounded(6)
            .when(can.length > 0, (el) => el.cursor_pointer().hover((s) => s.bg(C.hover)).on_click((_e, cx) => view.standupPickWing(g.wing, cx)))
            .child(check(can.length > 0 && n === can.length, !can.length))
            .child(wingTitle(g.wingName))
            .child(div().text_size(10).text_color(C.dim).child(`${n} of ${can.length}`))))
          .children(g.rows.map((p) => {
            const blocked = p.status === "blocked";
            return stop(h_flex().id(`standup-who-${p.address}`).h(30).pl(28).pr(6).gap(8).items_center().rounded(6)
              .when(!blocked, (el) => el.cursor_pointer().hover((s) => s.bg(C.hover)).on_click((_e, cx) => view.standupPick(p.address, cx)))
              .child(check(picked.has(p.address), blocked))
              .child(div().text_size(12).font_weight(600).text_color(blocked ? C.dim : C.ink).flex_shrink_0().child(truncate(p.name, 22)))
              .child(div().flex_1().min_w(0).overflow_hidden().whitespace_nowrap().text_ellipsis().text_size(11).text_color(C.dim).child(p.where))
              .child(blocked ? div().text_size(10).text_color(C.dim).child("waiting on you") : statusChip(p.status)));
          }));
      })))
    .child(div().text_size(11).text_color(C.dim).child("Ticked at first: everyone idle or finished. Helpers report to their parent, so they aren't listed."));
}

function sendButton(id, label, count, action) {
  const on = sendOn() && count > 0;
  return stop(div().id(id).px(12).h(32).flex().items_center().rounded(8).flex_shrink_0()
    .bg(on ? C.goodBg : C.chip).text_color(on ? C.goodInk : C.dim).font_weight(700).cursor_pointer()
    .when(on, (el) => el.hover((s) => s.opacity(0.85)))
    .on_click((_e, cx) => action(cx))
    .child(sendOn() ? label : "Sending is off"));
}

function line(word, text, color = C.ink) {
  return h_flex().gap(8).items_start()
    .child(div().w(52).flex_shrink_0().text_size(10).font_weight(700).text_color(C.dim).child(word))
    .child(div().flex_1().min_w(0).text_size(12).text_color(color).child(text));
}

// Under an answer: what you wrote to it this round, and the reply box when
// its Reply is open.
function replyPart(view, r) {
  const sent = view.standupSentTo(r.address);
  const open = view.standupReplyTo === r.address && !!view.standupReplyInput;
  return v_flex().gap(4)
    .children(sent.map((t) => line("YOU", t, C.bubbleInk)))
    .when(open, (el) => el.child(h_flex().gap(6).items_center().mt(2)
      .child(Input.new(view.standupReplyInput).id(`standup-reply-${r.address}`).flex_1().h(30).px(8).rounded(6).border(1).border_color(C.accent).bg(C.bg).text_size(12).text_color(C.ink))
      .child(sendButton(`standup-reply-send-${r.address}`, "Send", 1, (cx) => view.replyStandup(cx)).h(30))))
    .when(open && !!view.standupReplyNote, (el) => el.child(div().text_size(11).text_color(C.bubbleInk).child(view.standupReplyNote)));
}

function boardRow(view, r) {
  const waiting = r.gone ? "Gone: its terminal has closed."
    : r.status === "working" ? "Working: answers after its turn."
      : "Asked, no answer yet.";
  return v_flex().gap(4).p(8).rounded(8).bg(C.chip)
    .child(h_flex().gap(8).items_center()
      .child(div().text_size(12).font_weight(700).text_color(C.ink).flex_shrink_0().child(truncate(r.name, 24)))
      .child(div().flex_1().min_w(0).overflow_hidden().whitespace_nowrap().text_ellipsis().text_size(11).text_color(C.dim).child(r.where))
      .when(!r.gone, (el) => el.child(statusChip(r.status))
        .child(wideKey(`standup-reply-${r.address}-key`, view.standupReplyTo === r.address ? "Cancel" : "Reply", C.soft, (cx) => view.openStandupReply(r.address, cx)))))
    .when(!!r.answer, (el) => el
      .child(line("DID", r.answer.did || "–"))
      .child(line("NEXT", r.answer.next || "–"))
      .child(r.answer.blocked
        ? div().px(6).py(3).rounded(5).bg(C.dangerBg).child(line("BLOCKED", r.answer.blocked, C.dangerInk))
        : line("BLOCKED", "nothing", C.dim)))
    .when(!r.answer && !!r.said, (el) => el.child(line("SAID", r.said, C.soft)))
    .when(!r.answer && !r.said, (el) => el.child(div().text_size(11).text_color(C.dim).child(waiting)))
    .child(replyPart(view, r));
}

function board(view, b) {
  const when = new Date(b.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const blocked = b.rows.filter((r) => r.answer?.blocked).length;
  return v_flex().flex_1().min_h(0).gap(8)
    .child(h_flex().gap(8).items_center()
      .child(div().flex_1().text_size(12).text_color(C.soft)
        .child(`Asked at ${when} · ${b.answered} of ${b.rows.length} answered${blocked ? ` · ${blocked} blocked` : ""}`))
      .child(wideKey("standup-copy", "Copy summary", C.soft, (cx) => view.copyStandup(cx)))
      .child(wideKey("standup-new", "New round", C.good, (cx) => { view.standupNew = true; view.note = null; cx.notify(); })))
    .child(v_flex().id("standup-board").flex_1().min_h(0).gap(6).overflow_y_scroll()
      .children(byWing(b.rows).map((g, gi) => v_flex().gap(6).when(gi > 0, (el) => el.mt(6))
        .child(wingTitle(g.wingName))
        .children(g.rows.map((r) => boardRow(view, r))))));
}

export function drawStandup(view) {
  const mode = view.standupMode || "status";
  const b = mode === "status" ? view.standupBoard() : null;
  const showBoard = !!b && !view.standupNew;
  const count = showBoard ? 0 : view.standupPicked(view.standupPeople()).length;
  const root = v_flex().id("office-standup").size_full().p(16).gap(10).bg(C.card).text_color(C.ink)
    .child(h_flex().gap(6).items_center()
      .child(div().text_size(16).font_weight(800).mr(8).child("Standup"))
      .child(tab(view, "status", "Ask for status"))
      .child(tab(view, "job", "Give a job"))
      .child(div().flex_1())
      .child(stop(div().id("standup-close").cursor_pointer().text_color(C.dim).hover((s) => s.text_color(C.ink)).on_click(() => view.closeHire()).child("close"))));
  if (mode === "status") {
    if (showBoard) root.child(board(view, b));
    else {
      root.child(picker(view))
        .child(div().text_size(11).text_color(C.soft).child("Each agent is asked what it did, what's next and what blocks it, and answers with one hc label command. Answers fill in here; a toast says when everyone has answered."))
        .child(h_flex().gap(8).items_center()
          .child(sendButton("standup-ask", `Ask ${count} for status`, count, (cx) => view.askStatus(cx)))
          .when(!!b, (el) => el.child(wideKey("standup-back", "Back to answers", C.soft, (cx) => { view.standupNew = false; cx.notify(); }))));
    }
  } else {
    root.child(picker(view))
      .when(!!view.replyInput, (el) => el.child(Input.new(view.replyInput).h(34).px(8).rounded(6).border(1).border_color(C.line).bg(C.bg).text_size(12).text_color(C.ink)))
      .child(sendButton("standup-send", `Send to ${count}`, count, (cx) => view.sendStandup(cx)));
  }
  return root.when(!!view.note, (el) => el.child(div().text_size(12).text_color(C.bubbleInk).child(view.note)));
}
