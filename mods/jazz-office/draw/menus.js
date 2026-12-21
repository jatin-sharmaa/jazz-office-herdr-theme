// The ⋯ menus and pickers: spaces, a room or worktree or wing, desks, a ticket.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex, Input } from "gpui-base";
import { shared, props } from "herdr";
import { archiveList, archivedIds, daysLeft, ARCHIVE_DAYS } from "../floor/archive.js";
import { spaces, agents, panes, terminals } from "../core/source.js";
import { statusOf, C } from "../core/theme.js";
import { safeId, truncate, dirBase } from "../core/text.js";
import { withShells, parentMap, treeOrder } from "../floor/people.js";
import { stop, smallKey, wideKey } from "./ui.js";

export function drawSpaces(view) {
  const archive = archiveList(shared("office.archive"));
  const hidden = archivedIds(archive);
  // Numbered from every space: Herdr's ⌃1-⌃9 count archived ones too.
  const rows = spaces().map((space, i) => [space, i]).filter(([space]) => !hidden.has(space.id)).map(([space, i]) => {
    const st = space.status ? statusOf(space.status) : null;
    return stop(h_flex().id(`pick-space-${safeId(space.id)}`).h(30).px(10).gap(8).items_center().rounded(6).cursor_pointer()
      .bg(space.active ? C.chip : C.clear)
      .hover((s) => s.bg(C.raised))
      .on_click(() => view.pickSpace(space.id))
      .child(div().size(7).rounded(4).bg(st ? st.fg : C.faint))
      .child(div().flex_1().text_size(12).font_weight(space.active ? 700 : 500).text_color(C.ink).child(truncate(space.name || "space", 22)))
      .child(stop(div().id(`rename-space-${safeId(space.id)}`).w(20).h(20).flex().items_center().justify_center().rounded(4)
        .text_size(11).text_color(C.dim).cursor_pointer().hover((s) => s.bg(C.hover).text_color(C.ink))
        .on_click((_e, cx) => { cx.stop_propagation(); view.renameSpace(space.id); })
        .child("✎")))
      .child(smallKey(`archive-space-${safeId(space.id)}`, "archive", C.dim, () => view.archiveSpace(space.id)))
      .child(div().w(18).text_size(10).text_color(C.dim).child(i < 8 ? `⌃${i + 1}` : "")));
  });
  const add = stop(h_flex().id("new-space").h(30).px(10).gap(8).items_center().rounded(6).cursor_pointer()
    .hover((s) => s.bg(C.raised))
    .on_click(() => view.newSpace())
    .child(div().w(7).text_size(12).text_color(C.good).child("+"))
    .child(div().flex_1().text_size(12).font_weight(600).text_color(C.good).child("New space"))
    .child(div().text_size(10).text_color(C.dim).child(props()?.folder ? dirBase(props().folder) || "" : "")));
  const now = Date.now();
  const live = new Map(spaces().map((sp) => [sp.id, sp]));
  const kept = archive.filter((e) => live.has(e.id));
  const archivedRows = kept.map((entry) => h_flex().id(`archived-${safeId(entry.id)}`).h(28).px(10).gap(6).items_center().rounded(6)
    .child(div().flex_1().text_size(12).text_color(C.soft).child(truncate(live.get(entry.id).name || entry.name || "space", 16)))
    .child(div().text_size(10).text_color(C.dim).child(`${daysLeft(entry, now)}d left`))
    .child(smallKey(`restore-space-${safeId(entry.id)}`, "restore", C.good, () => view.restoreSpace(entry.id)))
    .child(smallKey(`delete-space-${safeId(entry.id)}`, "delete", C.danger, () => view.deleteSpace(entry.id))));
  return v_flex().id("office-spaces").w_full().p(6).gap(2).rounded(10).bg(C.card).border(1).border_color(C.line)
    .children(rows)
    .child(div().h(1).mx(4).my(2).bg(C.line))
    .child(add)
    .when(archivedRows.length > 0, (el) => el
      .child(div().h(1).mx(4).my(2).bg(C.line))
      .child(div().px(10).pt(2).text_size(10).font_weight(700).text_color(C.dim).child(`ARCHIVED · deleted after ${ARCHIVE_DAYS} days`))
      .children(archivedRows));
}

// The ⋯ menus. A repo room (props.repo, with its worktrees in props.trees):
// hire into a worktree, new worktree, fold, take it off the wing. A worktree
// alcove (props.alcove): hire, a terminal there, remove it. A wing
// (props.space): show, hire, add a repo, rename, archive, close. The floor
// passes what the menu shows, so this popup copy reads nothing itself.
export function drawRoomMenu(view) {
  const p = props() || {};
  const all = spaces();
  const row = (id, label, color, action, extra = null) => stop(h_flex().id(id).h(28).px(10).gap(8).items_center().rounded(6).cursor_pointer()
    .hover((s) => s.bg(C.raised))
    .on_click((_e, cx) => { cx.stop_propagation(); action(); })
    .child(div().flex_1().min_w(0).overflow_hidden().whitespace_nowrap().text_ellipsis().text_size(12).text_color(color).child(label))
    .when(!!extra, (el) => el.child(div().flex_shrink_0().text_size(10).text_color(C.dim).child(extra))));
  const note = (id, label, extra) => h_flex().id(id).h(28).px(10).gap(8).items_center()
    .child(div().flex_1().text_size(12).text_color(C.dim).child(label))
    .child(div().text_size(10).text_color(C.dim).child(extra));
  const sep = () => div().h(1).mx(4).my(2).bg(C.line);
  const head = (text) => div().px(10).pt(4).pb(2).text_size(10).font_weight(700).text_color(C.dim).child(text);
  const box = v_flex().id("office-room-menu").w_full().p(6).gap(1).rounded(10).bg(C.card).border(1).border_color(C.line);
  if (p.repo) {
    const trees = Array.isArray(p.trees) ? p.trees : [];
    return box
      .child(head(truncate(String(p.name || "repo").toUpperCase(), 30)))
      .when(trees.length > 0, (el) => el.child(div().px(10).text_size(10).text_color(C.dim).child("Hire into…")))
      .children(trees.map((t, i) => stop(h_flex().id(`repo-tree-${i}`).h(28).px(10).gap(8).items_center().rounded(6).cursor_pointer()
        .hover((x) => x.bg(C.raised))
        .on_click((_e, cx) => { cx.stop_propagation(); view.openHire(p.space, t.path); })
        .child(svg("mods/jazz-office/assets/ui/branch.svg").size(11).flex_shrink_0().text_color(C.soft))
        .child(div().flex_1().min_w(0).overflow_hidden().whitespace_nowrap().text_ellipsis().text_size(12).text_color(C.ink).child(t.branch || "worktree"))
        .when(!!t.main, (el) => el.child(div().text_size(9).font_weight(800).text_color(C.soft).child("MAIN")))
        .child(div().font_family("Geist Mono").text_size(9).text_color(C.dim).child(t.n ? `${t.n} here` : "empty")))))
      .child(sep())
      .child(row("repo-menu-new", "+ New worktree…", C.good, () => view.newWorktree(p.machine, p.root)))
      .child(row("repo-menu-prune", "Prune gone branches…", C.ink, () => view.openPrune(p.root, p.machine), "asks first"))
      .child(row("repo-menu-fold", p.folded ? "Unfold the room" : "Fold into one strip", C.ink, () => view.toggleRepoFold(p.repo)))
      .child(sep())
      .child(p.people > 0
        ? note("repo-menu-remove", "Remove from wing", "agents are in it")
        : row("repo-menu-remove", "Remove from wing", C.danger, () => view.removeWingRepo(p.space, p.machine, p.root), "files stay"));
  }
  if (p.alcove) {
    return box
      .child(head(truncate(String(p.branch || "worktree").toUpperCase(), 30)))
      .child(row("alcove-menu-hire", "Hire here…", C.good, () => view.openHire(p.space, p.path)))
      .child(row("alcove-menu-term", "Open a terminal here", C.ink, () => view.openTerminalIn(p.space, p.path)))
      .child(row("alcove-menu-diff", "View changes", C.ink, () => view.openDiff(p.machine, p.path, p.branchName)))
      .when(!!p.linked, (el) => el
        .child(sep())
        .child(p.people > 0
          ? note("alcove-menu-remove", "Remove worktree", "agents are in it")
          : row("alcove-menu-remove", "Remove worktree…", C.danger, () => view.removeWorktree(p.machine, p.path), "branch stays")));
  }
  const space = all.find((s) => s.id === p.space);
  if (!space) return box.child(head("This wing is gone"));
  return box
    .child(head(truncate(String(space.name || "wing").toUpperCase(), 30)))
    .child(row("room-menu-open", "Show this wing", C.ink, () => view.pickSpace(space.id)))
    .child(row("room-menu-hire", "Hire…", C.good, () => view.openHire(space.id)))
    .child(row("room-menu-add", "+ Add repo…", C.good, () => { view.closePicker(); view.openAddRepo(space.id); }))
    .child(row("room-menu-rename", "Rename…", C.ink, () => view.renameSpace(space.id), space.named ? null : "named after its folder"))
    .when(all.indexOf(space) > 0, (el) => el.child(row("room-menu-up", "Move up", C.ink, () => { view.closePicker(); view.moveSpaceBy(space.id, -1); })))
    .when(all.indexOf(space) < all.length - 1, (el) => el.child(row("room-menu-down", "Move down", C.ink, () => { view.closePicker(); view.moveSpaceBy(space.id, 1); })))
    .child(sep())
    .child(row("room-menu-archive", "Archive", C.soft, () => view.archiveSpace(space.id), "keeps it running"))
    .child(row("room-menu-close", "Close wing…", C.danger, () => view.deleteSpace(space.id), "ends its terminals"));
}

export function drawDesks(view) {
  const all = withShells(agents(), panes(), spaces());
  const parents = parentMap(terminals());
  const rows = [];
  for (const space of spaces()) {
    const mine = all.filter((a) => a.space === space.id);
    if (!mine.length) continue;
    rows.push(div().id(`desks-head-${safeId(space.id)}`).px(10).pt(6).h(22).text_size(10).font_weight(700).text_color(C.dim).child(truncate(space.name || "space", 26)));
    for (const [a, depth] of treeOrder(mine, parents)) {
      const st = statusOf(a.status);
      const name = a.pane_name || a.tab_name || a.program?.name || "terminal";
      const label = depth ? `${"  ".repeat(depth - 1)}↳ ${name}` : name;
      rows.push(stop(h_flex().id(`pick-desk-${safeId(a.address)}`).h(28).px(10).gap(8).items_center().rounded(6).cursor_pointer()
        .bg(a.focused ? C.chip : C.clear)
        .hover((s) => s.bg(C.raised))
        .on_click(() => view.pickDesk(a.address))
        .child(div().size(7).rounded(4).bg(st.fg))
        .child(div().flex_1().text_size(12).font_weight(a.focused ? 700 : 500).text_color(C.ink).child(truncate(label, 26)))
        .child(div().text_size(10).text_color(C.dim).child(a.status === "shell" ? "shell" : truncate(a.tab_name || "", 10)))));
    }
  }
  if (!rows.length) rows.push(div().p(10).text_size(12).text_color(C.dim).child("No desks"));
  return v_flex().id("office-desks").w_full().p(6).gap(2).rounded(10).bg(C.card).border(1).border_color(C.line).children(rows);
}

// The ⋯ of a ticket: jump to Jira, rename it here (the name is the office's
// own; Jira is not changed), pin, done, remove.
export function drawTicketMenu(view) {
  const key = props()?.key;
  const t = view.ticketOf(key);
  const box = v_flex().id("office-ticket-menu").w_full().p(6).gap(1).rounded(10).bg(C.card).border(1).border_color(C.line);
  if (!t) return box.child(div().p(10).text_size(12).text_color(C.soft).child("This ticket is gone."));
  const row = (id, label, color, action, extra = null) => stop(h_flex().id(id).h(28).px(10).gap(8).items_center().rounded(6).cursor_pointer()
    .hover((s) => s.bg(C.raised))
    .on_click((_e, cx) => { cx.stop_propagation(); action(cx); })
    .child(div().flex_1().text_size(12).text_color(color).child(label))
    .when(!!extra, (el) => el.child(div().text_size(10).text_color(C.dim).child(extra))));
  const sep = () => div().h(1).mx(4).my(2).bg(C.line);
  const people = (agents() || []).filter((a) => t.agents && t.agents[a.address]);
  return box
    .child(v_flex().px(10).pt(4).pb(4).gap(2)
      .child(div().font_family("Geist Mono").text_size(12).font_weight(700).text_color(C.bubbleInk).child(t.key))
      .when(!!t.title, (el) => el.child(div().text_size(11).line_height(1.35).text_color(C.ink).child(t.title)))
      .when(!!t.text, (el) => el.child(div().text_size(10).text_color(C.dim).max_h(40).overflow_hidden().child(`“${t.text}”`))))
    .when(view.ticketRenaming, (el) => el.child(v_flex().px(6).py(4).gap(6)
      .child(Input.new(view.ticketInput).h(28).px(8).rounded(6).border(1).border_color(C.line).bg(C.bg).text_size(12).text_color(C.ink))
      .child(h_flex().gap(6)
        .child(wideKey("ticket-rename-ok", "Save name", C.good, () => view.renameTicket(t.key, view.ticketInput.value())))
        .child(wideKey("ticket-rename-clear", "Clear name", C.soft, () => view.renameTicket(t.key, ""))))))
    .when(!view.ticketRenaming, (el) => el
      .child(row("ticket-jira", "Open in Jira", C.ink, () => view.openJira(t.key)))
      .child(row("ticket-rename", "Rename…", C.ink, (cx) => { view.ticketRenaming = true; view.ticketInput.focus(); cx.notify(); }, t.label ? truncate(t.label, 16) : null))
      .child(row("ticket-pin", t.pinned ? "Unpin" : "Pin", C.ink, () => view.setTicket(t.key, { pinned: !t.pinned }), t.pinned ? null : "keep it without an agent"))
      .when(people.length > 0, (e2) => e2.child(sep()).children(people.map((a) => row(`ticket-agent-${safeId(a.address)}`,
        `Go to ${truncate(a.pane_name || a.title || a.address, 18)}`, C.ink, (cx) => { view.closePicker(); view.focusAgent(a.address, cx); }, a.status || null))))
      .child(sep())
      .when(!!t.pr, (e2) => e2.child(row("ticket-pr", "Open PR", C.ink, () => view.openPr(t.pr), t.pr.split("/pull/")[1] ? `#${t.pr.split("/pull/")[1]}` : null)))
      .child(t.done
        ? row("ticket-reopen", "Reopen", C.good, () => view.setTicket(t.key, { done: null, doneBy: null }), "back to open")
        : row("ticket-done", "Mark done", C.good, () => view.setTicket(t.key, { done: Date.now(), doneBy: "hand", pinned: false }), "a PR does it too"))
      .child(row("ticket-remove", "Remove", C.danger, () => view.setTicket(t.key, { removed: Date.now(), pinned: false }), "back if mentioned again")));
}
