// Popups and dialogs: spaces, desks, room and ticket menus, ticket add,
// brand editor, Hire, Add repo, Standup, and the diff window's title bar.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex, Input } from "gpui-base";
import { shared, props } from "herdr";
import { archiveList, archivedIds, daysLeft, ARCHIVE_DAYS } from "../floor/archive.js";
import { spaces, agents, panes, terminals, look } from "../core/source.js";
import { statusOf, C } from "../core/theme.js";
import { safeId, truncate, dirBase } from "../core/text.js";
import { castByIndex } from "../floor/identity.js";
import { withShells, parentMap, treeOrder, personName } from "../floor/people.js";
import { wingTrees, otherWingRepos } from "../floor/wings.js";
import { stop, smallKey, homeTilde, wideKey, iconOf } from "./ui.js";

export function drawSpaces(view) {
  const archive = archiveList(shared("office.archive"));
  const hidden = archivedIds(archive);
  // Numbered from every space: Herdr's ⌃1-⌃9 count archived ones too.
  const rows = spaces().map((space, i) => [space, i]).filter(([space]) => !hidden.has(space.id)).map(([space, i]) => {
    const st = space.status ? statusOf(space.status) : null;
    return stop(h_flex().id(`pick-space-${safeId(space.id)}`).h(30).px(10).gap(8).items_center().rounded(6).cursor_pointer()
      .bg(space.active ? C.chip : "#00000000")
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
        .bg(a.focused ? C.chip : "#00000000")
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

// The diff window's title bar: what it shows, Uncommitted or against the
// base branch, Refresh and Close. Presses elsewhere on it drag the window.
export function drawDiffBar(view) {
  const d = shared("office.diff") || {};
  const mode = d.mode === "branch" ? "branch" : "work";
  const baseName = String(d.base || "main").replace(/^refs\/(remotes\/|heads\/)/, "");
  const option = (value, label, tip) => {
    const on = mode === value;
    return stop(div().id(`diff-mode-${value}`).px(8).h(22).flex().items_center().rounded(5).cursor_pointer()
      .bg(on ? C.accentSoft : "#00000000").text_size(11).font_weight(on ? 700 : 500).text_color(on ? C.accent : C.soft)
      .when(!on, (el) => el.hover((s) => s.bg(C.hover)))
      .tooltip(tip)
      .on_click(() => view.sendDiff({ ...d, mode: value }))
      .child(label));
  };
  const button = (id, label, tip, action) => stop(div().id(id).px(8).h(24).flex().items_center().rounded(6).cursor_pointer()
    .bg(C.chip).text_size(11).font_weight(600).text_color(C.ink).hover((s) => s.bg(C.hover))
    .tooltip(tip).on_click(() => action()).child(label));
  return h_flex().id("diff-bar").size_full().px(12).gap(10).items_center().bg(C.header).border_b(1).border_color(C.line)
    .child(svg("mods/jazz-office/assets/ui/branch.svg").size(13).flex_shrink_0().text_color(C.soft))
    .child(div().text_size(12).font_weight(700).text_color(C.ink).flex_shrink_0().child(d.branch || "detached"))
    .child(div().min_w(0).flex_shrink(1).overflow_hidden().whitespace_nowrap().text_ellipsis().text_size(10).text_color(C.dim)
      .child(d.root ? homeTilde(d.root) : ""))
    .child(div().flex_1())
    .child(h_flex().h(26).px(2).gap(2).items_center().rounded(6).bg(C.chip)
      .child(option("work", "Uncommitted", "What is not committed yet"))
      .when(!!d.branch, (el) => el.child(option("branch", `vs ${baseName}`, `Every commit on this branch since ${baseName}`))))
    .when(!!view.diffStale, (el) => el.child(h_flex().h(24).px(8).gap(5).items_center().rounded(6).flex_shrink_0()
      .bg(C.dirtBg).border(1).border_color(statusOf("blocked").fg)
      .child(div().text_size(11).text_color(statusOf("blocked").fg).child("⚠"))
      .child(div().text_size(11).font_weight(600).text_color(statusOf("blocked").fg).child("Files changed since shown: refresh"))))
    .child(view.diffStale
      ? stop(div().id("diff-refresh").px(8).h(24).flex().items_center().rounded(6).cursor_pointer()
        .bg(statusOf("blocked").fg).text_size(11).font_weight(700).text_color(C.screen).hover((s) => s.opacity(0.85))
        .tooltip("Read the changes again").on_click(() => view.sendDiff(d)).child("Refresh"))
      : button("diff-refresh", "Refresh", "Read the changes again", () => view.sendDiff(d)))
    .child(button("diff-close", "Close", "Close this window", () => view.closeDiff()));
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

export function drawBrandEditor(view) {
  const field = (label, state) => v_flex().gap(4)
    .child(div().text_size(10).font_weight(700).text_color(C.soft).child(label))
    .child(Input.new(state).h(28).px(8).rounded(6).border(1).border_color(C.line).bg(C.bg).text_size(12).text_color(C.ink));
  return v_flex().id("office-brand").w_full().p(12).gap(10).rounded(10).bg(C.card).border(1).border_color(C.line)
    .child(div().text_size(12).font_weight(700).text_color(C.ink).child("Office name"))
    .child(field("TITLE", view.brandTitle))
    .child(field("TAGLINE", view.brandTagline))
    .child(div().text_size(10).text_color(C.dim).child("Shown in capitals. Keep the tagline shorter than the title. Saved for you only."))
    .child(h_flex().gap(6)
      .child(wideKey("brand-save", "Save", C.good, () => view.saveBrand(view.brandTitle.value(), view.brandTagline.value())))
      .child(wideKey("brand-reset", "Reset", C.soft, () => view.saveBrand("", "")))
      .child(div().flex_1())
      .child(wideKey("brand-cancel", "Cancel", C.soft, () => view.closePicker())));
}

export function drawTicketAdd(view) {
  return v_flex().id("office-ticket-add").w_full().p(10).gap(8).rounded(10).bg(C.card).border(1).border_color(C.line)
    .child(div().text_size(12).font_weight(700).text_color(C.ink).child("Add tickets"))
    .child(div().text_size(10).text_color(C.dim).child("One or more keys. They are pinned until an agent picks them up."))
    .child(Input.new(view.ticketInput).h(28).px(8).rounded(6).border(1).border_color(C.line).bg(C.bg).text_size(12).text_color(C.ink))
    .child(h_flex().child(wideKey("ticket-add-ok", "Add", C.good, () => view.addTicketText(view.ticketInput.value()))));
}

export function drawHire(view) {
  const spaceId = view.spaceId;
  const space = spaces().find((s) => s.id === spaceId) || spaces().find((s) => s.active);
  const catalog = Array.isArray(view.catalog) ? view.catalog : null;
  return v_flex().id("office-hire").size_full().p(16).gap(10).bg(C.card).text_color(C.ink)
    .child(h_flex().items_center().justify_between()
      .child(div().text_size(16).font_weight(800).child("Hire"))
      .child(stop(div().id("hire-close").cursor_pointer().text_color(C.dim).on_click(() => view.closeHire()).child("close"))))
    .child(div().text_size(12).text_color(C.soft).child(space ? `New tab in ${truncate(space.name || "this wing", 32)} · ${homeTilde(view.hireFolder || space.folder) || "home"}` : "New tab in the current wing"))
    .when(!!view.hireAsk && spaces().length > 1, (el) => el.child(hireSpaces(space, view)))
    .when(!!space, (el) => el.child(hireWhere(space, view)))
    .when(!!view.nameInput, (el) => el.child(Input.new(view.nameInput).id("hire-name").h(30).px(8).rounded(6).border(1).border_color(C.line).bg(C.bg).text_size(12).text_color(C.ink)))
    .when(!!view.agentNameInput, (el) => el.child(Input.new(view.agentNameInput).id("hire-agent-name").h(30).px(8).rounded(6).border(1).border_color(C.line).bg(C.bg).text_size(12).text_color(C.ink)))
    .child(div().flex_1().overflow_y_scrollbar().child(catalogBody(catalog, view)));
}

function hireChip(id, label, on, onClick, tag = null) {
  return stop(h_flex().id(id).h(24).px(8).gap(4).items_center().rounded(12).cursor_pointer()
    .bg(on ? C.accentSoft : C.chip).when(on, (el) => el.border(1).border_color(C.accent))
    .hover((x) => x.bg(on ? C.accentHover : C.hover))
    .on_click((_e, cx) => { cx.stop_propagation(); onClick(); cx.notify(); })
    .child(div().text_size(11).text_color(on ? C.bubbleInk : C.ink).child(label))
    .when(!!tag, (el) => el.child(div().text_size(8).font_weight(800).text_color(C.soft).child(tag))));
}

const stepLabel = (text) => div().w_full().text_size(10).font_weight(700).text_color(C.dim).child(text);

// Step 1 (bottom bar / palette): which space. Picking one clears the repo pick.
function hireSpaces(space, view) {
  return v_flex().id("hire-spaces").gap(6)
    .child(stepLabel("1 · SPACE"))
    .child(h_flex().flex_wrap().gap(4)
      .children(spaces().map((s, i) => hireChip(`hire-space-${i}`, truncate(s.name || "space", 24), s.id === space?.id,
        () => { if (view.spaceId !== s.id) { view.spaceId = s.id; view.hireFolder = null; } },
        s.active ? "HERE" : null))));
}

// Where the hire sits: one chip per worktree the wing knows, by repo.
function hireWhere(space, view) {
  const repos = look("office.repos") && typeof look("office.repos") === "object" ? look("office.repos") : {};
  const trees = wingTrees(space.id, space.machine ?? null, repos, look("office.wingRepos"));
  const step = view.hireAsk && spaces().length > 1 ? "2 · REPO" : "REPO";
  if (!trees.length) return v_flex().gap(4).child(stepLabel(step))
    .child(div().text_size(11).text_color(C.dim).child("No repos in this space: it starts in the space's folder."));
  const byRepo = new Map();
  for (const t of trees) {
    if (!byRepo.has(t.repo)) byRepo.set(t.repo, []);
    byRepo.get(t.repo).push(t);
  }
  return v_flex().id("hire-where").gap(6).when(trees.length > 6, (el) => el.max_h(170).overflow_y_scrollbar())
    .child(stepLabel(step))
    .child(h_flex().child(hireChip("hire-tree-none", "No repo · space folder", !view.hireFolder, () => { view.hireFolder = null; })))
    .children([...byRepo].map(([repo, list], r) => h_flex().flex_wrap().gap(4).items_center()
      .child(div().w_full().text_size(10).font_weight(700).text_color(C.dim).child(String(repo).toUpperCase()))
      .children(list.map((t, i) => {
        const on = view.hireFolder === t.path;
        return stop(h_flex().id(`hire-tree-${r}-${i}`).h(24).px(8).gap(4).items_center().rounded(12).cursor_pointer()
          .bg(on ? C.accentSoft : C.chip).when(on, (el) => el.border(1).border_color(C.accent))
          .hover((x) => x.bg(on ? C.accentHover : C.hover))
          .on_click((_e, cx) => { cx.stop_propagation(); view.hireFolder = on ? null : t.path; cx.notify(); })
          .child(div().text_size(11).text_color(on ? C.bubbleInk : C.ink).child(truncate(t.branch || "worktree", 28)))
          .when(t.main, (el) => el.child(div().text_size(8).font_weight(800).text_color(C.soft).child("MAIN"))));
      }))));
}

// + Add repo: a folder, or one of the repos other wings hold.
export function drawAddRepo(view) {
  const p = props() || {};
  const known = otherWingRepos(shared("office.wingRepos"), p.space, p.machine);
  const wing = spaces().find((s) => s.id === p.space);
  // This machine: a menu: the folder picker first, then the repos other wings hold.
  if (p.menu) {
    const item = (id, action) => stop(v_flex().id(id).px(10).py(5).rounded(6).cursor_pointer()
      .hover((x) => x.bg(C.raised))
      .on_click((_e, cx) => { cx.stop_propagation(); action(cx); }));
    return v_flex().id("office-add-repo").w_full().p(6).gap(2).rounded(10).bg(C.card).border(1).border_color(C.line)
      .child(div().px(10).pt(4).pb(2).text_size(12).font_weight(700).text_color(C.ink).child(`Add a repo to ${truncate(wing?.name || "this wing", 24)}`))
      .child(item("add-repo-pick", () => { view.closePicker(); view.pickRepo(p.space); })
        .child(div().text_size(12).text_color(C.good).child("Choose a folder…")))
      .child(div().mx(10).my(4).h(1).bg(C.line))
      .child(div().px(10).text_size(10).font_weight(700).text_color(C.dim).child("IN OTHER WINGS"))
      .children(known.slice(0, 8).map((r, i) => item(`add-known-${i}`, (cx) => view.addRepo(r.root, cx))
        .child(div().text_size(12).text_color(C.ink).child(r.name || r.root))
        .child(div().text_size(10).text_color(C.dim).child(homeTilde(r.root)))))
      .when(!!view.repoError, (el) => el.child(div().px(10).text_size(11).text_color(C.danger).child(view.repoError)));
  }
  return v_flex().id("office-add-repo").w_full().p(10).gap(8).rounded(10).bg(C.card).border(1).border_color(C.line)
    .child(div().text_size(12).font_weight(700).text_color(C.ink).child(`Add a repo to ${truncate(wing?.name || "this wing", 24)}`))
    .child(div().text_size(10).text_color(C.dim).child("Any folder inside a git checkout. Its worktrees come with it."))
    .child(Input.new(view.repoInput).h(28).px(8).rounded(6).border(1).border_color(view.repoError ? C.danger : C.line).bg(C.bg).text_size(12).text_color(C.ink))
    .when(!!view.repoError, (el) => el.child(div().text_size(11).text_color(C.danger).child(view.repoError)))
    .when(known.length > 0, (el) => el
      .child(div().text_size(10).font_weight(700).text_color(C.dim).child("IN OTHER WINGS"))
      .children(known.slice(0, 6).map((r, i) => stop(v_flex().id(`add-known-${i}`).px(8).py(4).rounded(6).cursor_pointer()
        .hover((x) => x.bg(C.raised))
        .on_click((_e, cx) => { cx.stop_propagation(); view.addRepo(r.root, cx); })
        .child(div().text_size(12).text_color(C.ink).child(r.name || r.root))
        .child(div().text_size(10).text_color(C.dim).child(homeTilde(r.root)))))))
    .child(h_flex().child(wideKey("add-repo-ok", view.repoBusy ? "Checking…" : "Add", C.good, (cx) => view.addRepo(view.repoInput.value(), cx))));
}

function catalogBody(catalog, view) {
  if (view.catalogError) return div().text_size(12).text_color(C.danger).child(view.catalogError);
  if (!catalog) return div().text_size(12).text_color(C.dim).child("Looking up agents…");
  const installed = catalog.filter((a) => a && a.installed && Array.isArray(a.run));
  const missing = catalog.filter((a) => a && !a.installed);
  // A plain shell first: cd wherever you want, then start the agent yourself.
  // Once it runs, Herdr detects it and it takes a desk like any other hire.
  const terminal = stop(h_flex().id("hire-terminal").h(36).px(8).items_center().gap(8).rounded(8).cursor_pointer()
    .hover((s) => s.bg(C.chip))
    .on_click(() => view.pickTerminal())
    .child(div().size(16).text_size(13).font_weight(700).text_color(C.soft).child(">_"))
    .child(div().text_size(13).font_weight(600).child("Terminal"))
    .child(div().text_size(11).text_color(C.dim).child("pick your own directory"))
    .child(div().flex_1())
    .child(div().text_size(11).text_color(C.goodSoft).child("open")));
  const rows = [terminal, ...installed.map((agent, i) => stop(h_flex().id(`hire-${i}`).h(36).px(8).items_center().gap(8).rounded(8).cursor_pointer()
    .hover((s) => s.bg(C.chip))
    .on_click(() => view.pickAgent(agent))
    .child(iconOf(agent, 16) || div().size(16))
    .child(div().text_size(13).font_weight(600).child(agent.name || agent.key || "agent"))
    .child(div().flex_1())
    .child(div().text_size(11).text_color(C.goodSoft).child("start"))))];
  for (const agent of missing.slice(0, 6)) {
    rows.push(h_flex().h(32).px(8).items_center().gap(8)
      .child(div().text_size(12).text_color(C.dim).child(agent.name || agent.key || "agent"))
      .child(div().flex_1())
      .child(div().text_size(11).text_color(C.faint).child("not installed")));
  }
  return v_flex().gap(4).children(rows);
}

export function drawStandup(view) {
  const idle = agents().filter((a) => a.status === "idle");
  const casts = shared("office.cast") || {};
  const send = shared("office.allowSend") === true;
  const names = idle.map((a) => personName(a, null, castByIndex(casts[a.address])));
  return v_flex().id("office-standup").size_full().p(16).gap(10).bg(C.card).text_color(C.ink)
    .child(h_flex().justify_between().items_center()
      .child(div().text_size(16).font_weight(800).child("Standup"))
      .child(stop(div().id("standup-close").cursor_pointer().text_color(C.dim).on_click(() => view.closeHire()).child("close"))))
    .child(div().text_size(12).text_color(C.soft).child(idle.length ? `Idle: ${names.join(", ")}` : "Nobody is idle."))
    .child(div().text_size(12).text_color(send ? C.bubbleInk : C.dim).child(send
      ? "This types the same line into each idle terminal."
      : "Sending is off. Set the floor prop send to true after you have checked it. Nothing is typed."))
    .when(!!view.replyInput, (el) => el.child(Input.new(view.replyInput).h(34).px(8).rounded(6).border(1).border_color(C.line).bg(C.bg).text_size(12).text_color(C.ink)))
    .child(stop(div().id("standup-send").px(12).h(32).flex().items_center().rounded(8).bg(send ? C.goodBg : C.chip).text_color(send ? C.goodInk : C.dim).font_weight(700).cursor_pointer()
      .on_click((_e, cx) => view.sendStandup(cx))
      .child(send ? `Send to ${idle.length}` : "Sending is off")))
    .when(!!view.note, (el) => el.child(div().text_size(12).text_color(C.bubbleInk).child(view.note)));
}
