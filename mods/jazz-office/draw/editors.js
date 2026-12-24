// Small editors: the office name, a new ticket, + Add repo.
import { div } from "gpui-kit";
import { h_flex, v_flex, Input } from "gpui-base";
import { shared, props } from "herdr";
import { spaces } from "../core/source.js";
import { C } from "../core/theme.js";
import { truncate } from "../core/text.js";
import { otherWingRepos } from "../floor/wings.js";
import { stop, homeTilde, wideKey } from "./ui.js";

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
      .child(item("add-repo-pick", () => { view.askPickRepo(p.space); view.closePicker(); })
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
