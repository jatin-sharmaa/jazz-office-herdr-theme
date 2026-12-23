// The office-claude block (agent strip): dials, turn progress, compact and refresh.
import { look } from "../core/source.js";
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { shared } from "herdr";
import { C, statusOf } from "../core/theme.js";
import { truncate } from "../core/text.js";
import { stop, fits, measure } from "./ui.js";
import { pulse } from "../core/motion.js";

// Claude sub-banner (design 2, "Gauges"): the focused Claude agent, read from
// the status-line feed (~/.claude/statusline.sh writes claude-status/<t>.json).
// The floor's tick puts it in shared "office.claude" and shows or hides the
// office-claude block. Each part hides when its figure is missing.
const layer = (el) => el.absolute().top(0).left(0).size_full();

function dial(id, pct, color, label, sub) {
  const p = Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : null;
  const box = div().id(id).relative().size(34).flex_shrink_0()
    // Track: a bordered circle; arc: rings/ring-<n>.svg tinted. Both are
    // anti-aliased (paint_path is not, which drew jagged octagons).
    .child(div().absolute().top(2).left(2).size(30).rounded_full().border(4).border_color(C.chip))
    .when(p != null && Math.round(p) > 0, (el) => el.child(layer(svg(`mods/jazz-office/assets/rings/ring-${Math.round(p)}.svg`).text_color(color))))
    .child(layer(div().flex().items_center().justify_center().font_family("Geist Mono").text_size(8).font_weight(700).text_color(p == null ? C.dim : color)
      .child(p == null ? "--" : `${Math.round(p)}`)));
  return h_flex().gap(8).items_center().flex_shrink_0()
    .child(box)
    .child(v_flex()
      .child(div().text_size(8).font_weight(600).text_color(C.soft).child(label))
      .child(div().text_size(9).text_color(sub.color || C.ink).child(sub.text)));
}

const tokens = (n) => {
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n >= 1e6) return `${(n / 1e6).toFixed(n % 1e6 === 0 ? 0 : 1)}M`;
  if (n >= 1000) return `${Math.floor(n / 1000)}k`;
  return String(n);
};

function resetIn(at) {
  if (!Number.isFinite(at)) return null;
  const secs = Math.round(at - Date.now() / 1000);
  if (secs <= 0) return "now";
  const d = Math.floor(secs / 86400), h = Math.floor((secs % 86400) / 3600), m = Math.floor((secs % 3600) / 60);
  return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function elapsed(ms) {
  const s = Math.floor((Number.isFinite(ms) ? ms : 0) / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : m > 0 ? `${m}m ${s % 60}s` : `${s}s`;
}


const ctxColor = (p) => (p >= 90 ? C.red : p >= 70 ? statusOf("blocked").fg : statusOf("working").fg);
const rateColor = (p) => (p > 80 ? C.red : p > 60 ? statusOf("blocked").fg : statusOf("working").fg);
const bannerRule = () => div().w(1).h(30).flex_shrink_0().bg(C.loungeEdge);

// Shown once context passes 50%. Pressing it types /compact into that agent.
// Waits while the agent is mid-turn or asking, and needs sending switched on.
function compactButton(d, view) {
  const sent = !!(view.compacting && view.compacting[d.address]);
  const busy = d.status === "working" || d.status === "blocked";
  const allowed = shared("office.allowSend") === true;
  const ready = !sent && !busy && allowed;
  const hot = d.ctx_pct >= 70;
  const label = sent ? "Compacting…" : !allowed ? "Compact (sending off)" : busy ? "Compact when idle" : "Compact";
  return stop(h_flex().id("compact-btn").h(26).px(10).gap(6).items_center().flex_shrink_0().rounded(13)
    .bg(ready ? (hot ? C.accentSoft : C.chip) : C.chip)
    .border(1).border_color(ready ? (hot ? C.accent : statusOf("blocked").fg) : C.loungeEdge)
    .when(ready, (el) => el.cursor_pointer().hover((s) => s.bg(C.accentHover)).on_click((_e, cx) => view.compactClaude(cx)))
    .when(!ready, (el) => el.opacity(0.75))
    .child(div().text_size(11).text_color(ready ? C.accent : C.soft).child("⇣"))
    .child(div().text_size(10).font_weight(700).text_color(ready ? C.bubbleInk : C.soft).child(label)));
}

// Re-reads the shown agent's feed. Shows how old the figures are, since the
// status line only writes after a reply or on its refresh interval.
function refreshButton(d, view) {
  const busy = !!view.claudeRefreshing;
  const age = d && Number.isFinite(d.updated) ? Math.max(0, Math.round(Date.now() / 1000 - d.updated)) : null;
  const ageText = age == null ? null : age < 60 ? `${age}s ago` : age < 3600 ? `${Math.floor(age / 60)}m ago` : `${Math.floor(age / 3600)}h ago`;
  return stop(h_flex().id("claude-refresh").h(26).px(8).gap(5).items_center().flex_shrink_0().rounded(13).cursor_pointer()
    .border(1).border_color(busy ? C.accent : C.loungeEdge)
    .hover((s) => s.bg(`${C.wash}12`))
    .on_click((_e, cx) => view.refreshClaude(cx))
    .child(svg("mods/jazz-office/assets/ui/refresh.svg").size(13).text_color(busy ? C.accent : C.soft))
    .when(!!ageText, (el) => el.child(div().text_size(8).text_color(C.soft).child(ageText))));
}

// The turn's progress: from your message going in to Claude's answer. How
// long a reply takes is not known ahead, so without a task list the bar
// slides while it works; with one it fills by tasks done. Full when answered.
const TURN_W = 170, SLIDER_W = 46;

function turnProgress(d) {
  if (!d || !Number.isFinite(d.turnStart)) return null;
  const done = Number.isFinite(d.turnEnd);
  const asking = !done && d.status === "blocked";
  const t = d.tasks && d.tasks.total > 0 ? d.tasks : null;
  const color = done ? statusOf("done").fg : asking ? statusOf("blocked").fg : statusOf("working").fg;
  const ms = (done ? d.turnEnd : Date.now()) - d.turnStart;
  const label = done ? "ANSWERED" : asking ? "NEEDS YOU" : "WORKING";
  const time = done ? `in ${elapsed(ms)}` : elapsed(ms);
  const track = div().id("turn-track").relative().w(TURN_W).h(4).rounded(2).bg(C.chip).overflow_hidden();
  let bar;
  if (done) {
    bar = track.child(div().absolute().top(0).left(0).h_full().w(TURN_W).rounded(2).bg(color));
  } else if (t) {
    const w = Math.max(4, Math.round((t.done / t.total) * TURN_W));
    bar = track.child(div().id("turn-fill").absolute().top(0).left(0).h_full().w(w).rounded(2).bg(color)
      .transition("width", { duration: 400 }));
  } else {
    bar = track.child(div().id("turn-slide").absolute().top(0).h_full().w(SLIDER_W).rounded(2).bg(color)
      .when(!asking, (el) => el.map(pulse("left", { from: 0, to: TURN_W - SLIDER_W, period: 1800 }, { rest: Math.round((TURN_W - SLIDER_W) / 2) })))
      .when(asking, (el) => el.left(0).w(TURN_W).opacity(0.6)));
  }
  const sub = t ? [`${t.done}/${t.total} tasks`, !done && t.current ? t.current : null].filter(Boolean).join(" · ") : null;
  return v_flex().gap(3).w(TURN_W).flex_shrink_0()
    .child(h_flex().gap(6).items_center()
      .child(div().text_size(8).font_weight(700).text_color(color).child(label))
      .child(div().font_family("Geist Mono").text_size(9).text_color(C.ink).child(time)))
    .child(bar)
    .when(!!sub, (el) => el.child(div().text_size(8).text_color(C.soft).whitespace_nowrap().overflow_hidden().text_ellipsis().child(truncate(sub, 40))));
}

export function drawClaude(view) {
  const d = look("office.claude");
  const root = measure(h_flex().id("office-claude"), view).size_full().items_center().p(1).px(17).gap(18).bg(C.line)
    .border_b(1).border_color(C.loungeEdge).text_color(C.ink).overflow_hidden();
  const mark = div().size(30).rounded(15).flex().items_center().justify_center().flex_shrink_0().bg(C.accentSoft).border(1).border_color(C.accent)
    .child(svg("mods/jazz-office/assets/ui/claude-mark.svg").size(15).text_color(C.accent));
  if (!d || d.empty) {
    return root.child(mark.opacity(0.5)).child(div().text_size(11).text_color(C.soft)
      .child("No Claude agent running. Start Claude Code at a desk and its session shows here."))
      .child(div().flex_1()).child(refreshButton(null, view));
  }
  // The name is a button: it focuses the agent the banner is showing.
  const nameButton = stop(h_flex().id("claude-name").gap(4).items_center().rounded(4).cursor_pointer()
    .hover((st) => st.bg(`${C.wash}12`))
    .on_click(() => view.focusClaude())
    .child(div().text_size(11).font_weight(700).text_color(C.bubbleInk).child(truncate(d.name || "", 18)))
    .when(!!d.model, (el) => el.child(div().text_size(11).text_color(C.ink).child(`· ${d.model}`)))
    .when(d.focused === false, (el) => el.child(div().ml(4).px(5).rounded(4).bg(C.chip).text_size(8).font_weight(700).text_color(C.soft).child("LAST FOCUSED"))));
  if (d.waiting || d.nofeed) {
    const words = d.nofeed
      ? "No figures: this project uses its own status line, or ours is not set up."
      : "Waiting for its status line: it writes after the next reply.";
    const note = div().id("strip-nofeed").text_size(9).text_color(C.soft).child(words)
      .when(!!d.nofeed, (el) => el.tooltip("The strip reads what claude/statusline.sh writes. A project whose .claude/settings.json sets its own statusLine keeps it, so its agents show no figures here and are not in ALL AGENTS TODAY. install.sh sets ours up."));
    return root.child(mark).child(v_flex().child(nameButton).child(note))
      .when(!!turnProgress(d), (el) => el.child(bannerRule()).child(turnProgress(d)))
      .child(div().flex_1()).child(refreshButton(null, view));
  }
  const ctx = Number.isFinite(d.ctx_pct) ? d.ctx_pct : null;
  // Over 200k from the figures when known: right after /compact the feed says
  // 0% with a stale exceeds_200k flag.
  // The tokens sent with the last turn when known: Claude Code's percentage
  // is of its usable window (about 400k of a 1M model), not of ctx_size.
  const ctxUsed = d.in_last > 0 ? d.in_last : ctx != null && Number.isFinite(d.ctx_size) ? (ctx / 100) * d.ctx_size : null;
  const over = ctxUsed != null ? ctxUsed > 200000 : d.over_200k;
  const ctxSub = ctx === 0 ? { text: "fresh after compact", color: C.soft }
    : over ? { text: "over 200k", color: statusOf("blocked").fg }
    : { text: Number.isFinite(d.ctx_size) && d.in_last > 0 ? `${tokens(d.in_last)} of ${tokens(d.ctx_size)}` : ctx == null ? "waiting for first reply" : `${Math.round(ctx)}% used` };
  const fromTranscript = d.source === "transcript";
  const total = (n) => (n == null ? "—" : tokens(n));
  const whoLine = [d.dir, d.agent ? `agent ${d.agent}` : null, d.reports > 0 ? `leads ${d.reports}` : null, d.parentName ? `↳ ${d.parentName}` : null].filter(Boolean).join(" · ");
  const counts = [
    d.staged > 0 ? [`${d.staged} staged`, statusOf("working").fg] : null,
    d.modified > 0 ? [`${d.modified} modified`, statusOf("blocked").fg] : null,
    d.ahead > 0 ? [`${d.ahead} unpushed`, statusOf("blocked").fg] : null,
  ].filter(Boolean);
  return root
    .child(h_flex().gap(10).items_center().flex_shrink_0()
      .child(mark)
      .child(v_flex()
        .child(nameButton)
        .child(div().text_size(9).text_color(C.soft).child(truncate(whoLine, 44)))))
    .child(bannerRule())
    .child(h_flex().gap(18).items_center().flex_shrink_0()
      .child(dial("dial-context", ctx, ctx == null ? C.dim : ctxColor(ctx), "CONTEXT", ctxSub))
      .when(Number.isFinite(d.five_h), (el) => el.child(dial("dial-session", d.five_h, rateColor(d.five_h), "SESSION",
        { text: resetIn(d.five_h_at) ? `resets in ${resetIn(d.five_h_at)}` : "5-hour window" })))
      .when(Number.isFinite(d.seven_d) && fits(view, 1100), (el) => el.child(dial("dial-weekly", d.seven_d, rateColor(d.seven_d), "WEEKLY",
        { text: resetIn(d.seven_d_at) ? `resets in ${resetIn(d.seven_d_at)}` : "7-day window" })))
      .when(ctx != null && ctx > 50, (el) => el.child(compactButton(d, view))))
    .when(!!turnProgress(d) && fits(view, 980), (el) => el.child(bannerRule()).child(turnProgress(d)))
    .when(!!d.branch, (el) => el.child(bannerRule()).child(v_flex().min_w(0).flex_shrink(1).overflow_hidden()
      .child(h_flex().gap(6).items_center()
        .child(svg("mods/jazz-office/assets/ui/branch.svg").size(13).flex_shrink_0().text_color(C.soft))
        .child(div().text_size(10).font_weight(700).text_color(C.ink).child(truncate(d.branch, 24)))
        .when(!!d.hash, (row) => row.child(div().font_family("Geist Mono").text_size(9).text_color(C.soft).child(d.hash)))
        .when(!!d.msg, (row) => row.child(div().text_size(10).text_color(C.soft).whitespace_nowrap().text_ellipsis().child(d.msg))))
      .child(h_flex().gap(6).text_size(9)
        .when(!counts.length, (row) => row.child(div().text_color(C.dim).child("clean")))
        .children(counts.map(([text, color], i) => h_flex().gap(6)
          .when(i > 0, (x) => x.child(div().text_color(C.dim).child("·")))
          .child(div().text_color(color).child(text)))))))
    .child(div().flex_1())
    .child(h_flex().gap(18).items_center().flex_shrink_0()
      // This agent's whole session, which can be older than today: the
      // header's TODAY is every agent's spend since midnight.
      // From the transcript (the project has its own status line): no cost.
      .child(v_flex().id("session-cost").items_end()
        .tooltip(fromTranscript
          ? "This project has its own status line, so these figures come from the session's transcript, and its cost is not known here (nor counted in TODAY)."
          : "This agent's spend since its session started (API list prices). The header's TODAY counts every agent since midnight.")
        .child(div().font_family("Geist Mono").text_size(16).font_weight(700).text_color(fromTranscript ? C.soft : C.bubbleInk)
          .child(fromTranscript ? "—" : `$${(Number(d.cost) || 0).toFixed(2)}`))
        .child(div().text_size(9).text_color(C.soft).child(fromTranscript ? "cost not known" : "whole session")))
      // Tokens: the last turn and the whole session, in and out.
      // A narrow window drops the token table, then elapsed time, then the
      // weekly dial, then the turn bar.
      .when(fits(view, 1450), (row) => row.child(h_flex().id("token-table").gap(8).font_family("Geist Mono").text_size(9).text_color(C.soft)
        .tooltip("Tokens sent to (in) and written by (out) the model: the last turn, and the whole session")
        .child(v_flex().items_start().child(div().text_color(C.dim).child("tokens")).child(div().child("in")).child(div().child("out")))
        .child(v_flex().items_end().child(div().text_color(C.dim).child("turn")).child(div().text_color(C.ink).child(tokens(d.in_last))).child(div().text_color(C.ink).child(tokens(d.out_last))))
        .child(v_flex().items_end().child(div().text_color(C.dim).child("session")).child(div().child(total(d.in_total))).child(div().child(total(d.out_total))))))
      .when(fits(view, 1250), (row) => row.child(v_flex().items_end()
        .child(div().font_family("Geist Mono").text_size(12).font_weight(700).text_color(C.ink).child(elapsed(d.duration_ms)))
        .child(div().text_size(8).text_color(C.soft).child("elapsed"))))
      .child(refreshButton(d, view)));
}
