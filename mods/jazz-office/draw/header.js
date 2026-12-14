// The office-header block: name and tagline, counters, wing badges.
import { div } from "gpui-kit";
import { h_flex, v_flex, Input } from "gpui-base";
import { setShared, shared, window as osWindow, layoutOptions } from "herdr";
import { archivedIds } from "../archive.js";
import { agents, spaces, panes, look } from "../source.js";
import { C, statusOf, officeStatus } from "../theme.js";
import { safeId, truncate } from "../text.js";
import { withShells } from "../people.js";
import { wingReposOf } from "../wings.js";
import { stop, rule, windowButtons } from "./ui.js";

// Header (design A, "Marquee"): office name and tagline, three counters that
// filter the floor, and the wings (spaces) as badges.
const HEADER_WINGS = 3;
const URGENCY = { blocked: 4, done: 3, working: 2, idle: 1 };

// One counter tile: big number over a small caps word; a press filters the floor.
function counterTile(id, n, word, color, status, active, alert, compact = false) {
  const lit = alert && n > 0;
  // Compact header: one pill, number beside the word.
  if (compact) {
    return stop(h_flex().id(id).h(28).px(10).gap(6).items_center().rounded(14).cursor_pointer().flex_shrink_0()
      .bg(active ? C.hover : lit ? C.accentSoft : C.card2)
      .when(lit || active, (el) => el.border(1).border_color(lit ? statusOf("blocked").fg : C.loungeEdge))
      .hover((s) => s.bg(lit ? C.accentHover : C.chip))
      .on_click(() => setShared("office.status", active ? "" : status))
      .child(div().font_family("Geist Mono").font_weight(700).text_size(14).line_height(1).text_color(n > 0 ? color : C.faint).child(String(n)))
      .child(div().text_size(10).font_weight(600).text_color(lit ? C.bubbleInk : n > 0 ? C.soft : C.faint).child(word)));
  }
  return stop(v_flex().id(id).min_w(76).px(12).py(6).rounded(8).cursor_pointer()
    .bg(active ? C.hover : lit ? C.accentSoft : C.card2)
    .when(lit || active, (el) => el.border(1).border_color(lit ? statusOf("blocked").fg : C.loungeEdge))
    .hover((s) => s.bg(lit ? C.accentHover : C.chip))
    .on_click(() => setShared("office.status", active ? "" : status))
    // Nothing there: number and word both dim, so live counts stand out.
    .child(div().font_family("Geist Mono").font_weight(700).text_size(20).line_height(1).text_color(n > 0 ? color : C.faint).child(String(n)))
    .child(div().text_size(10).font_weight(600).text_color(lit ? C.bubbleInk : n > 0 ? C.soft : C.faint).child(word)));
}

// A wing badge: status dot (its most urgent agent), name, head count, and
// how many repos the wing holds.
function wingBadge(space, staff, view, repos = 0) {
  const st = space.status ? statusOf(officeStatus(space.status)) : null;
  return stop(h_flex().id(`wing-${safeId(space.id)}`).h(28).px(12).gap(6).items_center().flex_shrink_0().rounded(14).cursor_pointer()
    .bg(space.active ? C.accentSoft : C.chip)
    .when(space.active, (el) => el.border(1).border_color(C.accent))
    .hover((s) => s.bg(space.active ? C.accentHover : C.hover))
    .on_click(() => view.pickSpace(space.id))
    .child(div().size(7).rounded(4).bg(st ? st.fg : C.faint))
    .child(div().text_size(12).font_weight(space.active ? 600 : 500).text_color(space.active ? C.bubbleInk : C.ink).child(truncate(space.name || "wing", 18)))
    .child(div().text_size(11).text_color(space.active ? C.peopleInk : C.soft).child(`${staff} ${staff === 1 ? "person" : "people"}`))
    .when(repos > 0, (el) => el.child(div().px(5).rounded(7).bg(space.active ? C.header : C.hover).text_size(9).font_weight(700).text_color(C.bubbleInk)
      .child(`${repos} ${repos === 1 ? "repo" : "repos"}`))));
}

// Office name and tagline. Defaults here; a team sets its own in the layout:
// office-header's props { "title": "...", "tagline": "..." }. Both are shown
// in capitals, the tagline between dashes and spread to the title's width.
export const TITLE = "Jazz Incorporation";
export const TAGLINE = "Creating PRs since 2015";

export function drawHeader(view) {
  const saved = look("office.brand") || {};
  const title = String(saved.title || view.brand?.title || TITLE).toUpperCase();
  const tagline = String(saved.tagline || view.brand?.tagline || TAGLINE);
  // Pressing the name opens its editor.
  const named = (el) => stop(el.id("office-name").cursor_pointer().rounded(4).on_click((_e, cx) => { cx.stop_propagation(); view.openBrandEditor(); }));
  const list = agents();
  const counts = { working: 0, blocked: 0, idle: 0 };
  for (const agent of list) if (agent.status in counts) counts[agent.status] += 1;
  const status = typeof shared("office.status") === "string" ? shared("office.status") : "";
  const os = osWindow();
  const mac = os?.platform === "macos" && !os?.fullscreen;
  const now = new Date();
  // EE dd MMM h:mm a, e.g. "Fri 11 Dec 10:46 AM".
  const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const hour = now.getHours() % 12 || 12;
  const hm = `${DAYS[now.getDay()]} ${String(now.getDate()).padStart(2, "0")} ${MONTHS[now.getMonth()]} `
    + `${hour}:${String(now.getMinutes()).padStart(2, "0")} ${now.getHours() < 12 ? "AM" : "PM"}`;
  // Wings: every space not archived; the shown one always among the badges.
  const hidden = archivedIds(shared("office.archive"));
  const wings = spaces().filter((s) => !hidden.has(s.id));
  const staff = new Map();
  for (const a of withShells(list, panes(), spaces())) staff.set(a.space, (staff.get(a.space) || 0) + 1);
  const wingRepos = look("office.wingRepos");
  const items = wings;
  let shown = items.slice(0, HEADER_WINGS);
  const active = items.find((it) => it.active);
  if (active && !shown.includes(active)) shown = [...shown.slice(0, HEADER_WINGS - 1), active];
  const more = items.length - shown.length;
  const filtering = typeof shared("office.filter") === "string" && shared("office.filter") !== "";
  const ct = look("office.costToday");
  const costToday = ct && Number.isFinite(ct.total) ? ct : null;
  // Layout option `header`: "compact" is one 48px line (no tagline, pill
  // counters, no filter box: the rail has one).
  const compact = layoutOptions().header === "compact";
  const ruleH = compact ? 22 : 36;
  return h_flex().id("office-header").size_full().items_center().when(!compact, (el) => el.pt(15).pb(10)).pl(16).pr(16).gap(compact ? 10 : 14).text_color(C.ink)
    .border_b(2).border_color(C.accent)
    .when(mac, (el) => el.pl(84))
    .when(compact, (el) => el.child(named(div()).font_family("Rockwell").font_weight(700).text_size(18).line_height(1).text_color(C.bubbleInk).flex_shrink_0()
      .tooltip(tagline).child(title)))
    .when(!compact, (el) => el.child(named(v_flex()).tooltip("Rename the office").gap(2).flex_shrink_0()
      .child(div().font_family("Rockwell").font_weight(700).text_size(24).line_height(1).text_color(C.bubbleInk).child(title))
      // Tagline spread letter by letter so it spans exactly the title's width
      // (w 0 + min width 100%: only the title sets the column's width).
      .child(h_flex().w(0).min_w_full().justify_between().font_family("Rockwell").text_size(13).text_color(C.accent)
        .children([...`— ${tagline.toUpperCase()} —`].map((ch) => div().child(ch === " " ? "\xa0" : ch))))))
    .child(rule(ruleH))
    .child(h_flex().gap(6).flex_shrink_0()
      .child(counterTile("count-working", counts.working, "WORKING", statusOf("working").fg, "working", status === "working", false, compact))
      .child(counterTile("count-idle", counts.idle, "IDLE", C.idleTile, "idle", status === "idle", false, compact))
      .child(counterTile("count-questions", counts.blocked, "QUESTIONS", statusOf("blocked").fg, "blocked", status === "blocked", true, compact)))
    .child(rule(ruleH))
    .child(h_flex().id("wings-area").flex_1().min_w(0).gap(6).items_center()
      .child(h_flex().id("wings").flex_shrink(1).min_w(0).gap(6).items_center().overflow_hidden()
      .child(div().text_size(10).font_weight(600).text_color(C.soft).mr(2).child("WINGS"))
      .children(shown.map((it) => wingBadge(it, staff.get(it.id) || 0, view, wingReposOf(wingRepos, it.id).length)))
      .when(more > 0, (el) => el.child(stop(div().id("wings-more").h(28).px(10).flex().items_center().rounded(14).bg(C.chip)
        .cursor_pointer().hover((s) => s.bg(C.hover)).on_click(() => view.openSpaces())
        .text_size(12).text_color(C.soft).child(`+${more}`)))))
      // Outside the clipped row, so a narrow window never hides it.
      .child(stop(h_flex().id("new-wing").size(28).items_center().justify_center().flex_shrink_0().rounded(14).cursor_pointer()
        .border(1).border_color(C.good).hover((s) => s.bg(C.goodHover))
        .on_click(() => view.newSpace("New wing"))
        .child(div().text_size(16).font_weight(600).text_color(C.good).child("+")))))
    .when(!!view.filterInput && !compact, (el) => el.child(Input.new(view.filterInput).id("header-filter").w(220).h(28).px(10).rounded(14).flex_shrink_0()
      .border(1).border_color(filtering ? C.accent : C.loungeEdge).bg(C.card2).text_size(12).text_color(C.ink)))
    .when(!!costToday, (el) => el.child(v_flex().id("cost-today").items_end().flex_shrink_0()
      .tooltip(`${costToday.sessions} Claude session${costToday.sessions === 1 ? "" : "s"} active today (a session started earlier counts in full)`)
      .child(div().font_family("Geist Mono").text_size(16).font_weight(700).line_height(1).text_color(C.bubbleInk).child(`$${costToday.total.toFixed(2)}`))
      .child(div().text_size(9).font_weight(600).text_color(C.soft).child("TODAY"))))
    .child(rule(ruleH))
    .child(div().font_family("Geist Mono").font_weight(800).text_size(13).text_color(C.ink).pl(4).flex_shrink_0().whitespace_nowrap().child(hm))
    .when(!!os?.buttons, (el) => el.child(windowButtons(os)));
}
