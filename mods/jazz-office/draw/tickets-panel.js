// The Tickets panel in the floor's left column.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { shared } from "herdr";
import { statusOf, C } from "../core/theme.js";
import { safeId, truncate } from "../core/text.js";
import { ago } from "../integrations/tickets.js";
import { jiraNow, openJiraEditor } from "../integrations/jira.js";
import { stop, menuDot, pillKey } from "./ui.js";
import { drawNeeds } from "./needs.js";

// The Tickets panel: a lounge-like column on the right. Each card is a Jira
// key the person named to an agent (tickets.js), with who has it and how they
// are doing. Active first (an agent still has it), then pinned, then parked;
// last, folded, the ones done this week (a PR was created, or marked by hand).
const TICKET_TINT = { blocked: "blocked", working: "working", done: "done", idle: "idle", shell: "idle", unsure: "unsure" };

function ticketCard(t, view, now) {
  const id = safeId(t.key);
  const st = t.status ? statusOf(TICKET_TINT[t.status] || "unsure") : null;
  const people = t.live || [];
  return stop(v_flex().id(`ticket-${id}`).w_full().p(8).gap(4).rounded(10).bg(C.ticketCard).border(1)
    .border_color(t.status === "blocked" ? statusOf("blocked").fg : C.ticketEdge)
    .cursor_pointer().hover((x) => x.bg(C.hover4))
    .on_click((_e, cx) => { cx.stop_propagation(); view.openTicketMenu(t.key); })
    .child(h_flex().gap(6).items_center()
      .child(div().size(7).rounded(4).flex_shrink_0().bg(st ? st.fg : C.faint))
      .child(stop(div().id(`ticket-key-${id}`).font_family("Geist Mono").text_size(11).font_weight(700).text_color(C.bubbleInk)
        .cursor_pointer().hover((x) => x.text_color(C.bright)).tooltip("Open in Jira")
        .on_click((_e, cx) => { cx.stop_propagation(); view.openJira(t.key); })
        .child(t.key)))
      .when(!!t.pinned, (el) => el.child(div().text_size(9).text_color(C.dim).child("PINNED")))
      .when(!!t.done && !!t.pr, (el) => el.child(stop(div().id(`ticket-pr-${id}`).h(16).px(5).flex().items_center().rounded(8).bg(C.card2)
        .text_size(9).font_weight(700).text_color(C.good).cursor_pointer().hover((x) => x.text_color(C.bright))
        .tooltip(t.pr)
        .on_click((_e, cx) => { cx.stop_propagation(); view.openPr(t.pr); })
        .child(`PR${t.pr.split("/pull/")[1] ? ` #${t.pr.split("/pull/")[1]}` : ""}`))))
      .when(!!t.done && !t.pr, (el) => el.child(div().text_size(9).text_color(C.dim).child("DONE")))
      .child(div().flex_1())
      .child(div().text_size(9).text_color(C.dim).flex_shrink_0().child(ago(t.done || t.last, now)))
      .child(menuDot(`ticket-menu-${id}`, () => view.openTicketMenu(t.key), "Ticket actions")))
    .child(div().text_size(10).line_height(1.35).text_color(t.label || t.title ? C.ink : C.soft).max_h(28).overflow_hidden()
      .child(t.label || t.title || t.text || "Added by hand"))
    .when(people.length > 0, (el) => el.child(h_flex().flex_wrap().gap(4)
      .children(people.slice(0, 4).map((p) => {
        const ps = statusOf(TICKET_TINT[p.status] || "unsure");
        return stop(h_flex().id(`ticket-${id}-${safeId(p.address)}`).h(18).px(6).gap(4).items_center().rounded(9).bg(C.card2)
          .cursor_pointer().hover((x) => x.bg(C.hover2))
          .tooltip(`${ps.label}${p.spaceName ? ` · ${p.spaceName}` : ""}${p.branch ? ` · ${p.branch}` : ""}`)
          .on_click((_e, cx) => { cx.stop_propagation(); view.focusAgent(p.address, cx); })
          .child(div().size(6).rounded(3).bg(ps.fg))
          .child(div().text_size(9).text_color(C.ink).child(truncate(p.name || p.address, 14))));
      }))
      .when(people.length > 4, (e2) => e2.child(div().text_size(9).text_color(C.dim).child(`+${people.length - 4}`))))));
}

// How far above the world's bottom edge the window's bottom edge is, plus 12.
export const windowBottom = (scene) => 12 + Math.max(0, (scene.worldH || 0) - (scene.h || scene.worldH || 0));

export function drawTicketsPanel(world, scene, model, view) {
  const pane = scene.ticketsPanel;
  const tv = model.tickets;
  const now = Date.now();
  const parkedOpen = shared("office.ticketsParked") === true;
  const doneOpen = shared("office.ticketsDone") === true;
  const doneList = tv.done || [];
  const head = (text, n) => h_flex().w_full().pt(6).pb(2).gap(6).items_center()
    .child(div().text_size(9).font_weight(700).text_color(C.dim).child(text))
    .child(div().text_size(9).text_color(C.dim).child(String(n)));
  const empty = !tv.active.length && !tv.pinned.length && !tv.parked.length && !doneList.length;
  const list = v_flex().id("tickets-list").flex_1().min_h(0).w_full().gap(6).overflow_y_scrollbar()
    .when(empty, (el) => el.child(v_flex().pt(18).px(6).gap(6)
      .child(div().text_size(11).text_color(C.soft).child("No tickets yet."))
      .child(div().text_size(10).line_height(1.4).text_color(C.dim)
        .child("Name one to an agent (\"let's work on PROJ-123\") and it shows up here, with who has it."))))
    .when(tv.active.length > 0, (el) => el.child(head("ON IT", tv.active.length)).children(tv.active.map((t) => ticketCard(t, view, now))))
    .when(tv.pinned.length > 0, (el) => el.child(head("PINNED", tv.pinned.length)).children(tv.pinned.map((t) => ticketCard(t, view, now))))
    .when(tv.parked.length > 0, (el) => el
      .child(stop(h_flex().id("tickets-parked").w_full().pt(6).pb(2).gap(6).items_center().rounded(4).cursor_pointer().hover((s) => s.bg(C.hover2))
        .on_click((_e, cx) => { cx.stop_propagation(); view.toggleParked(); })
        .child(div().text_size(9).font_weight(700).text_color(C.dim).child(`${parkedOpen ? "▾" : "▸"} PARKED`))
        .child(div().text_size(9).text_color(C.dim).child(String(tv.parked.length)))
        .child(div().flex_1())
        .child(div().text_size(9).text_color(C.dim).child("no agent on it"))))
      .when(parkedOpen, (e2) => e2.children(tv.parked.map((t) => ticketCard(t, view, now)))))
    .when(doneList.length > 0, (el) => el
      .child(stop(h_flex().id("tickets-done").w_full().pt(6).pb(2).gap(6).items_center().rounded(4).cursor_pointer().hover((s) => s.bg(C.hover2))
        .on_click((_e, cx) => { cx.stop_propagation(); view.toggleDoneList(); })
        .child(div().text_size(9).font_weight(700).text_color(C.dim).child(`${doneOpen ? "▾" : "▸"} DONE`))
        .child(div().text_size(9).text_color(C.dim).child(String(doneList.length)))
        .child(div().flex_1())
        .when(tv.doneToday > 0, (e2) => e2.child(div().text_size(9).text_color(C.dim).child(`${tv.doneToday} today`)))))
      .when(doneOpen, (e2) => e2.children(doneList.map((t) => ticketCard(t, view, now)))));
  // Under the lounge, down to the bottom of the window (not of a floor taller
  // than it, so Needs you, under Tickets, is in view without scrolling).
  const needs = drawNeeds(view, model);
  world.child(v_flex().id("tickets-column").absolute().left(pane.x).top(pane.y).w(pane.w).bottom(windowBottom(scene)).gap(8)
    .child(v_flex().id("tickets-panel").w_full().flex_1().min_h(0)
    .rounded(16).bg(C.lounge).border(1).border_color(C.loungeEdge).px(10).pt(8).pb(10).gap(4)
    .child(h_flex().w_full().gap(6).items_center()
      .child(div().text_size(10).font_weight(700).text_color(C.dim).child("TICKETS"))
      .child(div().text_size(10).text_color(C.dim).child(String(tv.active.length + tv.pinned.length)))
      .child(div().flex_1())
      .when(Object.keys(view.ticketStore().tickets || {}).length > 0, (el) => {
        const armed = Date.now() - (view.ticketsClearArmed || 0) < 4000;
        return el.child(pillKey("tickets-clear", armed ? "Clear all?" : "Clear", C.danger, (cx) => {
          if (armed) view.clearTickets();
          else { view.ticketsClearArmed = Date.now(); setTimeout(() => { view.ticketsClearArmed = 0; }, 4000); }
          cx.notify();
        }));
      })
      .child(pillKey("tickets-add", "+ Add", C.good, () => view.openTicketAdd()))
      .child(stop(div().id("tickets-jira").h(20).px(4).flex().items_center().rounded(10)
        .text_size(9).font_weight(700).text_color(C.dim).cursor_pointer().hover((x) => x.bg(`${C.wash}12`).text_color(C.ink))
        .tooltip(jiraNow() ? `Jira site: ${jiraNow().site}` : "Set the Jira site")
        .on_click((_e, cx) => { cx.stop_propagation(); openJiraEditor(); })
        .child("JIRA")))
      .child(stop(div().id("tickets-hide").w(20).h(20).flex().items_center().justify_center().rounded(10)
        .text_size(11).text_color(C.dim).cursor_pointer().hover((x) => x.bg(`${C.wash}12`).text_color(C.ink))
        .tooltip("Hide the Tickets panel")
        .on_click((_e, cx) => { cx.stop_propagation(); view.toggleTickets(); })
        .child("▾"))))
    .child(list))
    .when(!!needs, (el) => el.child(needs)));
}
