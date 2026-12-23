// The Needs you panel, under Tickets in the floor's left column (office/needs.js).
// One row per agent waiting on you, grouped by wing, longest wait first:
// the question, the command, Yes / No / Always… and Open chat.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { statusOf, C } from "../core/theme.js";
import { safeId, truncate } from "../core/text.js";
import { stop, wideKey, keyWords, castBody } from "./ui.js";

const waited = (ms) => {
  const s = Math.max(0, Math.round((ms || 0) / 1000));
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
};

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
    : !model.allowSend ? { text: "Sending is off (Settings › Look), so answer in its chat", color: C.dim }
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
    .when(!!r.ask && !sent, (el) => el.child(div().text_size(11).line_height(1.35).text_color(C.ink).child(truncate(r.ask, 140))))
    .when(cmd.length > 0, (el) => el.child(div().px(6).py(3).rounded(4).bg(C.screen).border(1).border_color(C.line)
      .font_family("Geist Mono").text_size(10).text_color(sent ? C.soft : C.screenInk).whitespace_nowrap().overflow_hidden().text_ellipsis()
      .child(truncate(cmd.length > 1 ? cmd[cmd.length - 1] : cmd[0], 80))))
    .child(actions)
    .when(!!foot, (el) => el.child(div().text_size(9).text_color(foot.color).child(foot.text)));
}

// The panel, or null when nobody is waiting. `fill`: grow to its content up
// to a cap, then scroll.
export function drawNeeds(view, model) {
  const groups = view.needsList();
  const count = groups.reduce((n, g) => n + g.rows.length, 0);
  if (!count) return null;
  const amber = statusOf("blocked").fg;
  const open = view.needsOpen();
  const panel = v_flex().id("needs-panel").w_full().flex_shrink_0().rounded(12).bg(C.dirtBg).border(1).border_color(amber).overflow_hidden()
    .child(stop(h_flex().id("needs-head").h(30).px(10).gap(7).items_center().cursor_pointer().hover((x) => x.bg(C.hover2))
      .tooltip(open ? "Fold the panel" : "Show who is waiting on you")
      .on_click((_e, cx) => { cx.stop_propagation(); view.toggleNeeds(cx); })
      .child(div().size(7).rounded(4).bg(amber))
      .child(div().text_size(10).font_weight(700).text_color(amber).child("NEEDS YOU"))
      .child(div().h(16).px(6).flex().items_center().rounded(8).bg(amber).text_size(10).font_weight(700).text_color(C.card2).child(String(count)))
      .child(div().flex_1())
      .child(div().text_size(10).text_color(C.dim).child(open ? "▾ fold" : "▸ show"))));
  if (!open) return panel;
  const list = v_flex().id("needs-list").w_full().max_h(360).overflow_y_scrollbar();
  for (const g of groups) {
    if (groups.length > 1) {
      list.child(div().px(8).pt(6).pb(2).border_t(1).border_color(C.loungeEdge)
        .text_size(9).font_weight(700).text_color(C.dim).child(truncate(String(g.wingName).toUpperCase(), 30)));
    }
    for (const r of g.rows) list.child(needsRow(r, view, model));
  }
  return panel.child(list);
}
