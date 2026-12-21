// The Hire dialog (which space, where, which agent) and Standup.
import { div } from "gpui-kit";
import { h_flex, v_flex, Input } from "gpui-base";
import { shared } from "herdr";
import { spaces, agents, look } from "../core/source.js";
import { C } from "../core/theme.js";
import { truncate } from "../core/text.js";
import { castByIndex } from "../floor/identity.js";
import { personName } from "../floor/people.js";
import { wingTrees } from "../floor/wings.js";
import { stop, homeTilde, iconOf } from "./ui.js";

export function drawHire(view) {
  const spaceId = view.spaceId;
  const space = spaces().find((s) => s.id === spaceId) || spaces().find((s) => s.active);
  const catalog = Array.isArray(view.catalog) ? view.catalog : null;
  return v_flex().id("office-hire").size_full().p(16).gap(10).bg(C.card).text_color(C.ink)
    .child(h_flex().items_center().justify_between()
      .child(div().text_size(16).font_weight(800).child("Hire"))
      .child(stop(div().id("hire-close").cursor_pointer().text_color(C.dim).hover((s) => s.text_color(C.ink)).on_click(() => view.closeHire()).child("close"))))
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
      .child(stop(div().id("standup-close").cursor_pointer().text_color(C.dim).hover((s) => s.text_color(C.ink)).on_click(() => view.closeHire()).child("close"))))
    .child(div().text_size(12).text_color(C.soft).child(idle.length ? `Idle: ${names.join(", ")}` : "Nobody is idle."))
    .child(div().text_size(12).text_color(send ? C.bubbleInk : C.dim).child(send
      ? "This types the same line into each idle terminal."
      : "Sending is off. Set the floor prop send to true after you have checked it. Nothing is typed."))
    .when(!!view.replyInput, (el) => el.child(Input.new(view.replyInput).h(34).px(8).rounded(6).border(1).border_color(C.line).bg(C.bg).text_size(12).text_color(C.ink)))
    .child(stop(div().id("standup-send").px(12).h(32).flex().items_center().rounded(8).bg(send ? C.goodBg : C.chip).text_color(send ? C.goodInk : C.dim).font_weight(700).cursor_pointer()
      .when(send, (el) => el.hover((s) => s.opacity(0.85)))
      .on_click((_e, cx) => view.sendStandup(cx))
      .child(send ? `Send to ${idle.length}` : "Sending is off")))
    .when(!!view.note, (el) => el.child(div().text_size(12).text_color(C.bubbleInk).child(view.note)));
}
