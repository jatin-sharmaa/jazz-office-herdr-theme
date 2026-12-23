// The chat (role `chat`, office/chat.js): the focused Claude agent as a
// conversation. Header with Chat / Terminal, the messages and steps, the
// question card, and the box with its buttons and menus.
import { div } from "gpui-kit";
import { h_flex, v_flex, Input, TextView } from "gpui-base";
import { agents, panes, look } from "../core/source.js";
import { C, STATUS, statusOf, officeStatus, mix } from "../core/theme.js";
import { truncate, safeId, formatDuration } from "../core/text.js";
import { stepLabel, stepDetail, stepDiff, splitImages } from "../agents/chat.js";
import { chatTarget } from "../office/chat.js";
import { stop } from "./ui.js";
import { layoutOptions } from "herdr";
import { setLayoutOption } from "../office/layout.js";

const MONO = "Geist Mono";

// The chat's text size: Settings › Look › Chat text, or A− / A+ in its
// header. Every size below is relative to it (Normal is 13).
export const CHAT_SIZES = { small: 12, normal: 13, large: 15, larger: 17 };
const SIZE_ORDER = ["small", "normal", "large", "larger"];
let B = 13;
const chatSize = () => SIZE_ORDER.includes(layoutOptions().chat_text) ? layoutOptions().chat_text : "normal";
const STEPS_SHOWN = 6;

function button(id, label, { fg = C.ink, bg = null, edge = null, tip = null, bold = false, h = 28 } = {}, action) {
  return stop(div().id(id).h(h).px(10).flex().items_center().justify_center().rounded(7).flex_shrink_0().cursor_pointer()
    .when(!!bg, (el) => el.bg(bg))
    .when(!!edge, (el) => el.border(1).border_color(edge))
    .text_size(B - 1).text_color(fg).when(bold, (el) => el.font_weight(700))
    .hover((s) => s.opacity(0.85))
    .when(!!tip, (el) => el.tooltip(tip))
    .on_click((_e, cx) => { cx.stop_propagation(); action(cx); })
    .child(label));
}

const iconButton = (id, glyph, tip, action) => stop(div().id(id).w(28).h(28).flex().items_center().justify_center().rounded(6).flex_shrink_0()
  .text_size(15).text_color(C.soft).cursor_pointer().hover((s) => s.bg(C.hover)).tooltip(tip)
  .on_click((_e, cx) => { cx.stop_propagation(); action(cx); })
  .child(glyph));

function header(view, agent, name) {
  const st = statusOf(officeStatus(agent.status));
  return h_flex().h(44).flex_shrink_0().px(12).gap(10).items_center().border_b(1).border_color(C.line)
    .child(div().w(8).h(8).rounded(4).flex_shrink_0().bg(st.fg))
    .child(v_flex().flex_1().min_w(0)
      .child(h_flex().gap(8).items_center()
        .child(div().text_size(B).font_weight(700).text_color(C.ink).child(truncate(name, 28)))
        .child(div().text_size(B - 3).font_weight(700).text_color(st.fg).child(st.label || "")))
      .when(!!view.chatTitle, (el) => el.child(div().text_size(B - 2).text_color(C.dim).overflow_hidden().whitespace_nowrap().text_ellipsis().child(view.chatTitle))))
    .child(h_flex().p(2).rounded(7).bg(C.chip).flex_shrink_0()
      .child(stop(div().id("chat-tab-chat").h(24).px(10).flex().items_center().rounded(5).text_size(B - 1).font_weight(600)
        .bg(C.raised).text_color(C.bright)
        .child("Chat")))
      .child(stop(div().id("chat-tab-term").h(24).px(10).flex().items_center().rounded(5).text_size(B - 1).font_weight(600).text_color(C.dim).cursor_pointer()
        .hover((s) => s.text_color(C.ink))
        .tooltip("Show its terminal (Chat comes back from the terminal's header)")
        .on_click((_e, cx) => { cx.stop_propagation(); view.chatShowTerminal(); })
        .child("Terminal"))))
    .child(sizeButtons())
    .child(iconButton("chat-history", "◷", "Earlier conversations", (cx) => view.chatOpenHistory(cx)))
    .child(iconButton("chat-new", "+", "New conversation (/clear)", (cx) => view.chatNew(cx)));
}

// "1:42 PM" for a transcript timestamp (today), else "23 Dec, 1:42 PM".
export function clock(ts) {
  const d = ts ? new Date(ts) : null;
  if (!d || Number.isNaN(d.getTime())) return "";
  // Built by hand: the runtime's toLocaleTimeString ignores its options
  // and gives "02:48:54 PM".
  const h = d.getHours();
  const time = `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return d.toDateString() === new Date().toDateString() ? time : `${d.getDate()} ${MONTHS[d.getMonth()]}, ${time}`;
}

// Markdown as Herdr draws it: bold, lists, code, links; selectable, so it
// can be copied. Raw HTML stays text.
const md = (id, text, size = B) => TextView.markdown(id, String(text || "")).raw_html(false).selectable(true).text_size(size).text_color(C.ink);

// A− / A+: one step smaller or larger, kept as the layout option.
function sizeButtons() {
  const at = SIZE_ORDER.indexOf(chatSize());
  const step = (d) => {
    const next = SIZE_ORDER[Math.max(0, Math.min(SIZE_ORDER.length - 1, at + d))];
    if (next !== SIZE_ORDER[at]) setLayoutOption("chat_text", next);
  };
  const key = (id, label, tip, on, d) => stop(div().id(id).h(24).px(6).flex().items_center().rounded(5).text_size(12).font_weight(700)
    .text_color(on ? C.soft : C.faint)
    .when(on, (el) => el.cursor_pointer().hover((s) => s.bg(C.hover)).on_click((_e, cx) => { cx.stop_propagation(); step(d); }))
    .tooltip(tip)
    .child(label));
  return h_flex().flex_shrink_0()
    .child(key("chat-smaller", "A−", "Smaller text", at > 0, -1))
    .child(key("chat-larger", "A+", "Larger text", at < SIZE_ORDER.length - 1, 1));
}

function userBubble(view, it, i, names) {
  const from = it.from ? (it.from === "office" ? "the office" : names.get(it.from) || it.from) : null;
  const when = clock(it.ts);
  return v_flex().id(`chat-u-${i}`).items_end().gap(3)
    .when(!!from || !!when, (el) => el.child(div().text_size(B - 3).text_color(C.dim).child([from ? `from ${from}` : null, when].filter(Boolean).join(" · "))))
    .child(v_flex().max_w("85%").px(12).py(8).gap(6).rounded(10).bg(from ? C.chip : C.bubble)
      .when(!!it.text, (el) => el.child(md(`chat-u-${i}-md`, truncate(it.text, 4000)).text_color(from ? C.soft : C.bubbleInk)))
      // Pasted screenshots: counted, not shown (the transcript keeps them
      // only as data for the model).
      .when(it.images > 0, (el) => el.child(h_flex().gap(5).items_center().self_end()
        .child(div().w(12).h(9).rounded(2).border(1).border_color(from ? C.dim : C.bubbleInk).opacity(0.7))
        .child(div().text_size(B - 3).text_color(from ? C.dim : C.bubbleInk).opacity(0.8).child(it.images === 1 ? "1 image" : `${it.images} images`)))));
}

function reply(it, i) {
  return div().id(`chat-t-${i}`).w_full().child(md(`chat-t-${i}-md`, it.text));
}

function stepRow(view, s, i, j) {
  const l = stepLabel(s);
  const open = view.chatOpen && view.chatOpen.has(s.id);
  const dot = !s.done ? C.accent : s.error ? C.red : C.good;
  const diff = stepDiff(s);
  const detail = open && !diff ? stepDetail(s) : "";
  return v_flex().when(j > 0, (el) => el.border_t(1).border_color(C.line))
    .child(stop(h_flex().id(`chat-s-${safeId(s.id || `${i}-${j}`)}`).h(30).px(10).gap(8).items_center().cursor_pointer()
      .hover((st) => st.bg(C.hover2))
      .on_click((_e, cx) => { cx.stop_propagation(); view.chatToggleStep(s.id, cx); })
      .child(div().w(7).h(7).rounded(4).flex_shrink_0().bg(dot))
      .child(div().flex_shrink_0().text_size(B - 1).font_weight(600).text_color(C.soft).child(truncate(l.verb, 24)))
      .child(div().flex_1().min_w(0).overflow_hidden().whitespace_nowrap().text_ellipsis().font_family(MONO).text_size(B - 2).text_color(C.ink).child(l.what || ""))
      .when(!!l.meta, (el) => el.child(div().flex_shrink_0().max_w("35%").overflow_hidden().whitespace_nowrap().text_ellipsis().text_size(B - 2).text_color(C.dim).child(l.meta)))
      .when(!!diff && diff.added > 0, (el) => el.child(div().flex_shrink_0().font_family(MONO).text_size(B - 2).text_color(C.good).child(`+${diff.added}`)))
      .when(!!diff && diff.removed > 0, (el) => el.child(div().flex_shrink_0().font_family(MONO).text_size(B - 2).text_color(C.red).child(`−${diff.removed}`)))
      .child(div().w(10).flex_shrink_0().text_size(B - 3).text_color(C.dim).child(open ? "▾" : "▸"))))
    .when(open && !!diff, (el) => el.child(diffView(s, diff, i, j)))
    .when(open && !!detail, (el) => el.child(div().px(12).py(8).bg(C.card2).font_family(MONO).text_size(B - 2).line_height(1.5).text_color(s.error ? C.dangerInk : C.soft).child(detail)));
}

// An edit the way VS Code shows it: removed lines on red, added on green,
// with a sign column; long lines wrap.
function diffView(s, diff, i, j) {
  const id = `chat-d-${safeId(s.id || `${i}-${j}`)}`;
  return v_flex().id(id).py(6).bg(C.card2).font_family(MONO).text_size(B - 2).line_height(1.5)
    .children(diff.lines.map((l, n) => {
      const removed = l.sign === "-";
      const added = l.sign === "+";
      if (l.sign === "…") return div().id(`${id}-${n}`).h(1).my(4).bg(C.line);
      return h_flex().id(`${id}-${n}`).items_start().px(4)
        .when(removed, (el) => el.bg(mix(C.red, C.card2, 0.8)))
        .when(added, (el) => el.bg(mix(C.good, C.card2, 0.82)))
        .child(div().w(16).flex_shrink_0().text_color(removed ? C.red : added ? C.good : C.faint).child(l.sign.trim()))
        .child(div().flex_1().min_w(0).text_color(removed ? C.dangerInk : added ? C.ink : C.dim).child(l.text || " "));
    }))
    .when(diff.more > 0, (el) => el.child(div().px(20).pt(4).text_color(C.dim).child(`${diff.more} more lines: open the terminal for the rest`)));
}

function steps(view, it, i) {
  const key = it.steps[0]?.id || `g${i}`;
  const all = view.chatOpen && view.chatOpen.has(`all:${key}`);
  const hidden = all ? 0 : Math.max(0, it.steps.length - STEPS_SHOWN);
  const shown = it.steps.slice(hidden);
  return v_flex().id(`chat-g-${i}`).rounded(8).border(1).border_color(C.line).overflow_hidden()
    .when(hidden > 0, (el) => el.child(stop(div().id(`chat-more-${i}`).h(26).px(10).flex().items_center().text_size(B - 2).text_color(C.dim).cursor_pointer().border_b(1).border_color(C.line)
      .hover((s) => s.bg(C.hover2))
      .on_click((_e, cx) => { cx.stop_propagation(); view.chatToggleStep(`all:${key}`, cx); })
      .child(`${hidden} earlier step${hidden === 1 ? "" : "s"}`))))
    .children(shown.map((s, j) => stepRow(view, s, i, j)));
}

function command(it, i) {
  return v_flex().id(`chat-c-${i}`).gap(4).items_end()
    .child(div().px(10).py(5).rounded(8).bg(C.chip).font_family(MONO).text_size(B - 1).text_color(C.ink).child(`${it.name}${it.args ? ` ${it.args}` : ""}`))
    .when(!!it.out, (el) => el.child(div().text_size(B - 2).text_color(C.dim).child(truncate(it.out, 600))));
}

const note = (text, i) => div().id(`chat-n-${i}`).w_full().flex().justify_center().text_size(B - 2).text_color(C.dim).child(text);

function item(view, it, i, names) {
  if (it.kind === "user") return userBubble(view, it, i, names);
  if (it.kind === "text") return reply(it, i);
  if (it.kind === "steps") return steps(view, it, i);
  if (it.kind === "cmd") return command(it, i);
  return note(truncate(it.text, 300), i);
}

// The agent is waiting on a question: what it asks, the command, and the
// answers its screen offers.
function askCard(view, ask) {
  const amber = STATUS.blocked.fg;
  const shape = ask.choice?.shape;
  const answerable = shape === "y/n" || shape === "menu" || shape === "cursor";
  const armed = view.chatTrust && view.chatTrust.fp === ask.fp ? view.chatTrust : null;
  const cmd = (ask.command || []).join("\n");
  return v_flex().id("chat-ask").gap(10).p(12).rounded(10).border(1).border_color(amber).bg(C.dirtBg)
    .child(div().text_size(B - 3).font_weight(700).text_color(amber).child("NEEDS YOU"))
    .child(div().text_size(B).font_weight(600).text_color(C.ink).child(ask.ask))
    .when(!!cmd, (el) => el.child(div().px(10).py(6).rounded(6).bg(C.card2).font_family(MONO).text_size(B - 2).text_color(C.ink).child(truncate(cmd, 800))))
    .child(view.chatAnswering
      ? div().text_size(B - 1).text_color(C.dim).child("Sending…")
      : armed
        ? h_flex().gap(8).items_center().flex_wrap()
          .child(div().text_size(B - 1).text_color(C.ink).child(`Allow "${truncate(armed.label, 60)}" from now on?`))
          .child(button("chat-always-yes", "Yes, always", { bg: C.goodBg, fg: C.goodInk, bold: true }, (cx) => view.chatAnswer("always", cx)))
          .child(button("chat-always-no", "Cancel", { edge: C.line }, (cx) => { view.chatTrust = null; cx.notify(); }))
        : h_flex().gap(8).items_center().flex_wrap()
          .when(answerable, (el) => el
            .child(button("chat-yes", "Yes", { bg: C.goodBg, fg: C.goodInk, bold: true, h: 32 }, (cx) => view.chatAnswer("approve", cx)))
            .when(!!ask.choice?.always, (e2) => e2.child(button("chat-always", "Always…", { edge: C.line, h: 32, tip: ask.choice.always.label }, (cx) => view.chatAnswer("always", cx))))
            .child(button("chat-no", "No", { edge: C.line, h: 32 }, (cx) => view.chatAnswer("deny", cx))))
          .child(button("chat-ask-term", answerable ? "Open terminal" : "Answer in the terminal", { edge: answerable ? null : amber, fg: answerable ? C.soft : amber, h: 32 }, () => view.chatShowTerminal())));
}

// Claude asks with choices (one question at a time, as its screen shows
// them). Pick one: a click answers. Pick any: tick, then Next. At the end,
// its review: Submit answers.
function questionCard(view, q) {
  const amber = STATUS.blocked.fg;
  const card = v_flex().id("chat-question").gap(10).p(12).rounded(10).border(1).border_color(amber).bg(C.dirtBg);
  const busy = view.chatAnswering;
  const sending = div().text_size(B - 1).text_color(C.dim).child("Sending…");
  const terminal = button("chat-q-term", q.review ? "Change in the terminal" : "Write my own in the terminal", { fg: C.soft, h: 32 }, () => view.chatShowTerminal());
  if (q.review) {
    return card
      .child(div().text_size(B - 3).font_weight(700).text_color(amber).child("NEEDS YOU · CHECK YOUR ANSWERS"))
      .children(q.summary.map((x, n) => v_flex().id(`chat-q-sum-${n}`).gap(1)
        .child(div().text_size(B - 1).text_color(C.soft).child(x.question))
        .child(div().text_size(B).font_weight(600).text_color(C.ink).child(`→ ${x.answer || "—"}`))))
      .child(busy ? sending : h_flex().gap(8).items_center().flex_wrap()
        .child(button("chat-q-submit", "Submit answers", { bg: C.goodBg, fg: C.goodInk, bold: true, h: 32 }, (cx) => view.chatSendAnswer([], cx)))
        .child(terminal));
  }
  const picks = view.chatPicks || [];
  const many = q.tabs.length > 1;
  const at = q.tabs.findIndex((t) => !t.done);
  return card
    .child(h_flex().gap(8).items_center().flex_wrap()
      .child(div().text_size(B - 3).font_weight(700).text_color(amber).child("NEEDS YOU"))
      .when(many, (el) => el.children(q.tabs.map((t, n) => div().id(`chat-q-tab-${n}`).px(6).h(18).flex().items_center().rounded(4)
        .bg(t.done ? C.goodBg : n === at ? C.chip : null).text_size(B - 3).font_weight(700)
        .text_color(t.done ? C.goodInk : n === at ? C.ink : C.dim).child(`${t.done ? "✓ " : ""}${t.label}`))))
      .when(!many && !!q.tabs[0], (el) => el.child(div().px(6).h(18).flex().items_center().rounded(4).bg(C.chip).text_size(B - 3).font_weight(700).text_color(C.soft).child(q.tabs[0].label)))
      .child(div().text_size(B - 3).text_color(C.dim).child(q.multi ? "pick any" : "pick one")))
    .child(div().text_size(B).font_weight(600).text_color(C.ink).child(q.question))
    .children(q.options.map((o) => {
      const on = q.multi && picks.includes(o.n);
      return stop(h_flex().id(`chat-q-o-${o.n}`).gap(10).px(10).py(7).items_start().rounded(8)
        .border(1).border_color(on ? C.accent : C.line).bg(on ? C.chip : C.card2)
        .when(!busy, (el) => el.cursor_pointer().hover((s) => s.border_color(C.accent))
          .on_click((_e, cx) => { cx.stop_propagation(); view.chatPick(o.n, cx); }))
        .child(div().w(18).flex_shrink_0().text_size(B).text_color(on ? C.accent : C.dim).child(q.multi ? (on ? "☑" : "☐") : `${o.n}.`))
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(div().text_size(B - 1).font_weight(600).text_color(C.ink).child(o.label))
          .when(!!o.description, (el) => el.child(div().text_size(B - 2).text_color(C.dim).child(o.description)))));
    }))
    .child(busy ? sending : h_flex().gap(8).items_center().flex_wrap()
      .when(q.multi, (el) => el.child(button("chat-q-next", many ? "Next" : "Submit", { bg: C.goodBg, fg: C.goodInk, bold: true, h: 32 }, (cx) => view.chatSendAnswer(picks, cx))))
      .child(terminal));
}

// What shows over the box: completion, the model menu, earlier
// conversations or the /clear check.
function overBox(view) {
  const m = view.chatMenu;
  const panel = (id, title, rows, extra = null) => v_flex().id(id).mx(12).mb(6).p(6).gap(2).rounded(10).bg(C.card).border(1).border_color(C.line).shadow_md()
    .child(h_flex().h(24).px(6).items_center()
      .child(div().flex_1().text_size(B - 2).font_weight(700).text_color(C.dim).child(title))
      .child(stop(div().id(`${id}-x`).px(6).text_size(B - 2).text_color(C.dim).cursor_pointer().hover((s) => s.text_color(C.ink))
        .on_click((_e, cx) => { cx.stop_propagation(); view.chatCloseMenu(cx); }).child("Close"))))
    .children(rows)
    .when(!!extra, (el) => el.child(extra));
  const row = (id, label, sub, action, { on = true, mark = false } = {}) => stop(h_flex().id(id).h(sub ? 36 : 28).px(8).gap(10).items_center().rounded(6)
    .when(on, (el) => el.cursor_pointer().hover((s) => s.bg(C.hover2)).on_click((_e, cx) => { cx.stop_propagation(); action(cx); }))
    .child(v_flex().flex_1().min_w(0)
      .child(div().text_size(B - 1).font_weight(mark ? 700 : 500).text_color(on ? C.ink : C.dim).overflow_hidden().whitespace_nowrap().text_ellipsis().child(label))
      .when(!!sub, (el) => el.child(div().text_size(B - 3).text_color(C.dim).overflow_hidden().whitespace_nowrap().text_ellipsis().child(sub))))
    .when(mark, (el) => el.child(div().text_size(B - 2).text_color(C.good).child("✓"))));
  if (m?.kind === "model") {
    if (!m.rows) return panel("chat-models", "MODEL", [div().px(8).py(6).text_size(B - 1).text_color(C.dim).child("Reading its model menu…")]);
    return panel("chat-models", "MODEL · for this conversation", m.rows.map((r) => row(`chat-model-${r.n}`, r.label, r.note, (cx) => view.chatPickModel(r.n, cx), { on: !r.off, mark: r.current })));
  }
  if (m?.kind === "history") {
    if (!m.rows) return panel("chat-hist", "EARLIER CONVERSATIONS", [div().px(8).py(6).text_size(B - 1).text_color(C.dim).child("Reading…")]);
    const now = Date.now() / 1000;
    const rows = m.rows.slice(0, 12).map((r, i) => row(`chat-hist-${i}`, r.title || "(untitled)", `${r.path === view.chatPath ? "this one · " : ""}${formatDuration((now - r.mtime) * 1000)} ago`, (cx) => view.chatShowPast(r.path, r.title, cx), { mark: r.path === view.chatPath }));
    return panel("chat-hist", "EARLIER CONVERSATIONS · read only", rows.length ? rows : [div().px(8).py(6).text_size(B - 1).text_color(C.dim).child("None in this folder.")]);
  }
  if (m?.kind === "switch") {
    return panel("chat-switch", "SWITCH MODEL?", [div().px(8).py(4).text_size(B - 1).text_color(C.ink).child(`Switching to ${m.label} now re-reads the whole conversation, so its next answer is slower and uses more tokens.`)],
      h_flex().px(6).py(4).gap(8)
        .child(button("chat-switch-yes", `Switch to ${truncate(m.label, 20)}`, { bg: C.accent, fg: C.bright, bold: true }, (cx) => view.chatConfirmSwitch(true, cx)))
        .child(button("chat-switch-no", "Keep the current one", { edge: C.line }, (cx) => view.chatConfirmSwitch(false, cx))));
  }
  if (m?.kind === "clear") {
    return panel("chat-clear", "NEW CONVERSATION", [div().px(8).py(4).text_size(B - 1).text_color(C.ink).child("Clear this conversation? It stays under Earlier conversations.")],
      h_flex().px(6).py(4).gap(8)
        .child(button("chat-clear-yes", "Clear", { bg: C.dangerBg, fg: C.dangerInk, bold: true }, (cx) => view.chatNew(cx)))
        .child(button("chat-clear-no", "Cancel", { edge: C.line }, (cx) => view.chatCloseMenu(cx))));
  }
  const list = view.chatCompletions();
  if (!list) return null;
  if (list.kind === "file" && list.loading) return panel("chat-files", "FILES", [div().px(8).py(6).text_size(B - 1).text_color(C.dim).child("Reading the repo's files…")]);
  if (!list.items.length) return null;
  return panel(list.kind === "file" ? "chat-files" : "chat-cmds", list.kind === "file" ? "FILES · Enter takes the first" : "COMMANDS · Enter takes the first",
    list.items.map((x, i) => row(`chat-pick-${i}`, list.kind === "file" ? x.name : `/${x.name}`, list.kind === "file" ? null : `${x.desc || ""}${x.where ? ` · ${x.where}` : ""}${x.menu ? " · opens in the terminal" : ""}`, (cx) => view.chatComplete(x, cx))));
}

function box(view, agent) {
  const working = agent.status === "working";
  const mode = view.chatScreen?.mode || { label: "Mode" };
  const strip = look("office.claude");
  const ctx = strip && strip.address === agent.address && Number.isFinite(Number(strip.ctx_pct)) ? `ctx ${Math.round(Number(strip.ctx_pct))}%` : null;
  const can = view.chatCan();
  return v_flex().mx(12).mb(10).rounded(12).border(1).border_color(view.chatAsk ? C.line : C.accent).bg(C.chip).flex_shrink_0()
    .when((view.chatImages || []).length > 0, (el) => el.child(h_flex().px(10).pt(8).gap(6).flex_wrap()
      .children(view.chatImages.map((_p, i) => h_flex().id(`chat-img-${i}`).h(24).pl(8).pr(2).gap(4).items_center().rounded(6).bg(C.raised)
        .child(div().w(12).h(9).rounded(2).border(1).border_color(C.soft))
        .child(div().text_size(B - 2).text_color(C.ink).child(`Image ${i + 1}`))
        .child(stop(div().id(`chat-img-x-${i}`).w(18).h(18).flex().items_center().justify_center().rounded(4).text_size(B - 3).text_color(C.dim).cursor_pointer()
          .hover((s) => s.bg(C.hover).text_color(C.ink)).tooltip("Remove it")
          .on_click((_e, cx) => { cx.stop_propagation(); view.chatDropImage(i, cx); })
          .child("✕")))))))
    .child(Input.new(view.chatInput).h(42).px(12).text_size(B).text_color(C.ink))
    .child(h_flex().h(40).px(6).gap(4).items_center().border_t(1).border_color(C.line)
      .child(iconButton("chat-plus", "+", "Add a file (@)", (cx) => view.chatInsert("@", cx)))
      .child(iconButton("chat-image", view.chatPasting ? "…" : "▣", "Paste an image from the clipboard (copy a screenshot first: Cmd-Ctrl-Shift-4)", (cx) => view.chatPasteImage(cx)))
      .child(iconButton("chat-slash", "/", "Commands", (cx) => view.chatInsert("/", cx)))
      .child(button("chat-model", view.chatModelLabel(), { bg: C.raised, fg: C.ink, tip: "The model for this conversation (Claude Code's /model, this session only)", h: 26 }, (cx) => view.chatOpenModels(cx)))
      .when(!!ctx, (el) => el.child(div().pl(6).text_size(B - 2).text_color(C.dim).child(ctx)))
      .child(div().flex_1())
      .child(button("chat-mode", `⚡ ${mode.label}`, { fg: C.ink, tip: "Its permission mode. Click for the next one (Shift-Tab)", h: 26 }, (cx) => view.chatNextMode(cx)))
      .when(working, (el) => el.child(button("chat-stop", "■", { bg: C.dangerBg, fg: C.dangerInk, tip: "Stop (Esc)", h: 30 }, (cx) => view.chatStop(cx))))
      .child(button("chat-send", view.chatSending ? "…" : "↑", { bg: can ? C.accent : C.chip, fg: can ? C.bright : C.dim, bold: true, tip: can ? "Send (Enter)" : "Sending is off in this layout", h: 30 }, (cx) => view.chatSubmit(cx))));
}

export function drawChat(view) {
  B = CHAT_SIZES[chatSize()];
  const agent = chatTarget();
  const root = v_flex().id("office-chat").size_full().rounded(10).border(1).border_color(C.line).bg(C.card).overflow_hidden();
  if (!agent) {
    return root.child(v_flex().flex_1().items_center().justify_center().gap(6)
      .child(div().text_size(B).text_color(C.soft).child("Pick a Claude agent on the floor"))
      .child(div().text_size(B - 2).text_color(C.dim).child("Its conversation shows here; other agents show their terminal.")));
  }
  const pane = panes().find((p) => p && p.terminal === agent.address);
  let person = null;
  try { person = view.personOf(agent.address); } catch { person = null; }
  const name = person?.name || pane?.name || agent.name || agent.address;
  const names = new Map(agents().map((a) => [a.address, a.name || a.address]));
  const past = view.chatPast;
  const items = past ? past.items || [] : view.chatItems || [];
  const children = [];
  if ((past ? past.cut : view.chatCut) && items.length) children.push(note("Earlier messages: in the terminal, or under ◷.", "cut"));
  items.forEach((it, i) => children.push(item(view, it, i, names)));
  if (!past) {
    for (const [i, p] of (view.chatPending || []).entries()) children.push(userBubble(view, splitImages(p.text), `p${i}`, names));
    if (view.chatQuestion) children.push(questionCard(view, view.chatQuestion));
    else if (view.chatAsk) children.push(askCard(view, view.chatAsk));
    else if (agent.status === "working") children.push(div().id("chat-working").text_size(B - 1).text_color(C.accent).child(`✻ ${view.chatScreen?.working || "Working…"}`));
    if (!items.length && !(view.chatPending || []).length && !view.chatAsk && !view.chatQuestion) {
      children.push(note(!view.chatLoaded ? "Reading the conversation…" : "No conversation yet: say something below.", "empty"));
    }
  } else if (!past.items) children.push(note("Reading…", "past"));
  if (view.chatScrollPending && view.chatScroll) {
    view.chatScrollPending = false;
    try { view.chatScroll.scroll_to_item(children.length - 1); } catch { /* fine */ }
  }
  const list = v_flex().id("chat-list").flex_1().min_h(0).px(14).py(12).gap(14).overflow_y_scrollbar()
    .when(!!view.chatScroll, (el) => el.track_scroll(view.chatScroll))
    .children(children);
  return root
    .child(header(view, agent, name))
    .when(!!past, (el) => el.child(h_flex().h(32).px(12).gap(8).items_center().bg(C.infoBg).flex_shrink_0()
      .child(div().flex_1().text_size(B - 2).text_color(C.soft).overflow_hidden().whitespace_nowrap().text_ellipsis().child(`Earlier: ${past.title || "a conversation"} · read only`))
      .child(button("chat-live", "Back to the live one", { edge: C.line, h: 24 }, (cx) => view.chatBackToLive(cx)))))
    .child(list)
    .when(!!view.chatNote, (el) => el.child(div().px(14).pb(6).text_size(B - 2).text_color(C.warmInk).child(view.chatNote)))
    .when(!past, (el) => el.child(overBox(view) || div()).child(box(view, agent)));
}
