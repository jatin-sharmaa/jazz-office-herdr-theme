// The Needs you panel, under Tickets in the floor's left column (office/needs.js).
// One row per agent waiting on you, grouped by wing, longest wait first:
// the question, the command, Yes / No / Always… and Open chat.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { statusOf, C } from "../core/theme.js";
import { safeId, truncate } from "../core/text.js";
import { stop, wideKey, keyWords, castBody } from "./ui.js";

// Minutes: the floor redraws about every 10 s, so seconds would jump.
const waited = (ms) => {
  const m = Math.floor(Math.max(0, ms || 0) / 60000);
  return m < 1 ? "<1m" : m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`;
};

// The command in one line: the agent's own words, else the screen's lines
// without the tool heading ("Bash command"); several lines show the first
// with "+N lines" (the box's tooltip has them all).
function cmdLine(cmd) {
  if (cmd.length < 2) return cmd[0] || "";
  const body = /^(?:bash|shell|run)?\s*command$/i.test(cmd[0].trim()) ? cmd.slice(1) : cmd;
  const more = body.length - 1;
  return more > 0 ? `${body[0]}  (+${more} ${more === 1 ? "line" : "lines"})` : body[0];
}

function needsRow(r, view, model) {
  const id = safeId(r.address);
  const amber = statusOf("blocked").fg;
  const choice = r.choice;
  const sent = view.sentState(r);
  const armed = view.trust && view.trust.address === r.address ? view.trust : null;
  const canSend = model.allowSend && !!choice;
  // The agent's own words for it ("approve Bash: git push", without the
  // "approve"), else the command lines read off its screen, less tips.
  const own = r.askMsg ? r.askMsg.replace(/^approve\s+/i, "") : null;
  const cmd = own ? [own] : (r.askCommand || []).filter((l) => l && !/^tip:/i.test(l));
  const where = [r.parentName ? `helper of ${r.parentName}` : null, r.dir || null].filter(Boolean).join(" · ");
  const openChat = (strong) => wideKey(`needs-open-${id}`, "Open chat", strong ? amber : C.soft, (cx) => view.focusAgent(r.address, cx));
  let actions;
  if (view.isSending(r.address)) {
    actions = div().text_size(10).text_color(C.soft).child("Sending…");
  } else if (sent && sent.kind === "sent") {
    actions = div().text_size(10).text_color(C.goodSoft).child(`Sent ${sent.what} · waiting for ${truncate(r.name, 14)} to move on…`);
  } else if (armed) {
    actions = h_flex().gap(5).flex_wrap()
      .child(wideKey(`needs-A-ok-${id}`, `Confirm: ${truncate(armed.label, 30)}`, C.warmInk, (cx) => view.confirmTrust(cx)))
      .child(wideKey(`needs-A-no-${id}`, "Cancel", C.dim, (cx) => view.cancelTrust(cx)));
  } else if (canSend) {
    actions = h_flex().gap(5).items_center()
      .child(wideKey(`needs-y-${id}`, "Yes", C.goodSoft, (cx) => view.needsAnswer(r.address, "approve", cx)))
      .child(wideKey(`needs-n-${id}`, "No", C.danger, (cx) => view.needsAnswer(r.address, "deny", cx)))
      .when(!!choice.always, (el) => el.child(wideKey(`needs-A-${id}`, "Always…", C.warmInk, (cx) => view.needsArm(r.address, cx))))
      .child(div().flex_1())
      .child(openChat(false));
  } else {
    actions = h_flex().child(openChat(true));
  }
  // A message about this agent (an answer that didn't go) comes first.
  const told = view.note && view.noteFor === r.address && !sent ? view.note : null;
  const foot = told ? { text: told, color: amber }
    : sent && sent.kind === "stuck" ? { text: `Sent ${sent.what}, but it is still asking: open its chat`, color: amber }
    : !model.allowSend ? { text: "Sending is off in this layout, so answer in its chat", color: C.dim }
    : !choice ? { text: "Couldn't read the question from its screen", color: C.dim }
    : armed ? { text: `Always sends ${keyWords(armed.keys)}`, color: C.dim }
    : sent ? null
    : { text: `Yes sends ${keyWords(choice.approve)} · No sends ${keyWords(choice.deny)}`, color: C.dim };
  return v_flex().id(`needs-${id}`).w_full().gap(4).px(8).py(7).border_t(1).border_color(C.loungeEdge)
    .child(h_flex().gap(6).items_center()
      .child(div().size(10).rounded(5).flex_shrink_0().bg(r.body || castBody(r.cast)))
      .child(stop(div().id(`needs-name-${id}`).text_size(11).font_weight(700).text_color(C.bubbleInk).cursor_pointer()
        .hover((x) => x.text_color(C.bright)).tooltip("Open its chat")
        .on_click((_e, cx) => { cx.stop_propagation(); view.focusAgent(r.address, cx); })
        .child(truncate(r.name || r.address, 16))))
      .when(!!where, (el) => el.child(div().min_w(0).flex_1().text_size(9).text_color(C.dim).whitespace_nowrap().overflow_hidden().text_ellipsis().child(where)))
      .when(!where, (el) => el.child(div().flex_1()))
      .child(div().font_family("Geist Mono").text_size(9).text_color(amber).flex_shrink_0().child(waited(r.statusMs))))
    .when(!!r.ask && sent?.kind !== "sent", (el) => el.child(div().text_size(11).line_height(1.35).text_color(C.ink).child(truncate(r.ask, 140))))
    .when(cmd.length > 0, (el) => el.child(div().px(6).py(3).rounded(4).bg(C.screen).border(1).border_color(C.line)
      .font_family("Geist Mono").text_size(10).text_color(sent?.kind === "sent" ? C.soft : C.screenInk).whitespace_nowrap().overflow_hidden().text_ellipsis()
      .when(cmd.length > 1, (box) => box.tooltip(cmd.join("\n")))
      .child(truncate(cmdLine(cmd), 80))))
    .child(actions)
    .when(!!foot, (el) => el.child(div().text_size(9).text_color(foot.color).child(foot.text)));
}

const ROW_H = 122;
const WING_H = 22;
const HEAD_H = 30;
export const NEEDS_GAP = 8;

// The rows, and how tall the panel will be (for the Tickets column to stop
// above it). Null when nobody is waiting. `room`: the window's height in the
// floor's units; the list takes at most about 45% of it, then scrolls.
export function needsBox(view, model, room) {
  const groups = view.needsList(model.helpers);
  const count = groups.reduce((n, g) => n + g.rows.length, 0);
  if (!count) return null;
  const open = view.needsOpen();
  const cap = Math.max(140, Math.min(360, Math.round((room || 600) * 0.45)));
  const want = count * ROW_H + (groups.length > 1 ? groups.length * WING_H : 0);
  const listH = open ? Math.min(cap, want) : 0;
  return { groups, count, open, listH, h: HEAD_H + listH + 2 };
}

export function drawNeeds(view, model, box) {
  if (!box) return null;
  const { groups, count, open, listH } = box;
  const amber = statusOf("blocked").fg;
  const panel = v_flex().id("needs-panel").w_full().rounded(12).bg(C.dirtBg).border(1).border_color(amber).overflow_hidden().shadow_md()
    .child(stop(h_flex().id("needs-head").h(HEAD_H).flex_shrink_0().px(10).gap(7).items_center().cursor_pointer().hover((x) => x.bg(C.hover2))
      .tooltip(open ? "Fold the panel" : "Show who is waiting on you")
      .on_click((_e, cx) => { cx.stop_propagation(); view.toggleNeeds(cx); })
      .child(div().size(7).rounded(4).bg(amber))
      .child(div().text_size(10).font_weight(700).text_color(amber).child("NEEDS YOU"))
      .child(div().h(16).px(6).flex().items_center().rounded(8).bg(amber).text_size(10).font_weight(700).text_color(C.card2).child(String(count)))
      .child(div().flex_1())
      .child(div().text_size(10).text_color(C.dim).child(open ? "▾ fold" : "▸ show"))));
  if (!open) return panel;
  const list = v_flex().id("needs-list").w_full().h(listH).overflow_y_scrollbar();
  for (const g of groups) {
    if (groups.length > 1) {
      list.child(div().h(WING_H).flex_shrink_0().px(8).pt(6).border_t(1).border_color(C.loungeEdge)
        .text_size(9).font_weight(700).text_color(C.dim).child(truncate(String(g.wingName).toUpperCase(), 30)));
    }
    for (const r of g.rows) list.child(needsRow(r, view, model));
  }
  return panel.child(list);
}

// On the floor's root, so it stays in view however the floor is scrolled:
// the bottom of the left column, or the bottom left with no column.
export function needsDock(view, model, scene, box) {
  const panel = drawNeeds(view, model, box);
  if (!panel) return null;
  const col = scene.lounge && scene.lounge.w > 0;
  return stop(v_flex().id("needs-dock").absolute().bottom(12).left(col ? scene.lounge.x : 12).w(col ? scene.lounge.w : 300)
    .on_click((_e, cx) => cx.stop_propagation())
    .child(panel));
}
