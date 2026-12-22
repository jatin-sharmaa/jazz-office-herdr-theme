// Prune branches: the rail button and the dialog (office/prune.js).
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { C } from "../core/theme.js";
import { truncate } from "../core/text.js";
import { stop, homeTilde } from "./ui.js";

export function pruneButton(view, words = true) {
  const repo = view.pruneRepo;
  return stop(h_flex().id("prune-btn").px(8).h(24).gap(5).items_center().rounded(6)
    .bg(C.chip).text_size(12).font_weight(600).text_color(repo ? C.ink : C.faint)
    .when(!!repo, (el) => el.cursor_pointer().hover((s) => s.bg(C.hover)).on_click(() => view.openPrune(repo.root, repo.machine)))
    .tooltip(repo
      ? `Delete local branches whose remote branch is gone, in ${homeTilde(repo.root)}. Shows the list first.`
      : "Prune branches: the focused terminal isn't in a git repository")
    .child(svg("mods/jazz-office/assets/ui/branch.svg").size(12).text_color(repo ? C.soft : C.faint))
    .when(words, (el) => el.child("Prune")));
}

const button = (id, label, bg, fg, action) => stop(div().id(id).px(12).h(26).flex().items_center().rounded(6)
  .bg(bg).text_size(12).font_weight(700).text_color(fg)
  .when(!!action, (el) => el.cursor_pointer().hover((s) => s.opacity(0.85)).on_click((_e, cx) => action(cx)))
  .child(label));

const note = (text, color) => div().text_size(11).text_color(color || C.soft).child(text);

const HELP = "Only branches with an upstream are checked: ones made with --no-track (or never pushed) never show as gone.";

export function drawPrune(view) {
  const p = view.pr || { phase: "loading", list: [], picked: new Set(), results: [] };
  const where = homeTilde(p.root || p.folder || "");
  const box = v_flex().id("prune-dialog").size_full().p(14).gap(10).rounded(10).bg(C.card).border(1).border_color(C.line)
    .child(h_flex().gap(8).items_center()
      .child(svg("mods/jazz-office/assets/ui/branch.svg").size(14).text_color(C.soft))
      .child(div().text_size(14).font_weight(700).text_color(C.ink).child("Prune branches"))
      .child(div().flex_1().min_w(0).overflow_hidden().whitespace_nowrap().text_ellipsis().text_size(11).text_color(C.dim).child(where)));
  const close = (label = "Close") => h_flex().gap(8).child(div().flex_1()).child(button("prune-close", label, C.chip, C.ink, () => view.pruneClose()));

  if (p.phase === "loading") {
    return box.child(note("Running git fetch -p and checking branches…")).child(div().flex_1()).child(close("Cancel"));
  }
  if (p.phase === "error") {
    return box.child(note("Stopped. Nothing was deleted.", C.danger))
      .child(div().id("prune-error").flex_1().overflow_y_scroll().p(8).rounded(6).bg(C.bg).font_family("Geist Mono").text_size(11).text_color(C.dangerInk).child(p.error || "Unknown error"))
      .child(close());
  }
  const skipped = p.list.filter((b) => b.skip);
  const skippedList = () => v_flex().gap(2)
    .child(div().text_size(10).font_weight(700).text_color(C.dim).child("KEPT"))
    .children(skipped.map((b, i) => h_flex().id(`prune-skip-${i}`).gap(8).items_center()
      .child(div().text_size(12).text_color(C.dim).child(truncate(b.name, 40)))
      .child(div().text_size(10).text_color(C.dim).child(b.skip))));
  if (p.phase === "empty") {
    return box.child(div().text_size(13).text_color(C.ink).child("No branches to prune"))
      .when(skipped.length > 0, (el) => el.child(skippedList()))
      .child(note(HELP, C.dim))
      .child(div().flex_1())
      .child(close());
  }
  if (p.phase === "done") {
    const done = p.results.filter((r) => r.ok);
    const kept = p.results.filter((r) => !r.ok);
    return box
      .child(note(done.length ? `Deleted ${done.length} branch${done.length === 1 ? "" : "es"}. To bring one back: git branch <name> <sha>` : "Nothing was deleted."))
      .child(v_flex().id("prune-results").flex_1().gap(3).overflow_y_scroll().p(8).rounded(6).bg(C.bg)
        .children(p.results.map((r, i) => h_flex().id(`prune-res-${i}`).gap(8).items_center()
          .child(div().w(14).text_size(12).text_color(r.ok ? C.good : C.danger).child(r.ok ? "✓" : "–"))
          .child(div().font_family("Geist Mono").text_size(11).text_color(r.ok ? C.ink : C.dim)
            .child(r.ok ? `git branch ${r.name} ${r.sha}` : `${r.name}: ${r.message}`)))))
      .when(kept.length > 0 && done.length > 0, (el) => el.child(note(`${kept.length} kept (see above).`, C.dim)))
      .child(close());
  }
  // list / deleting
  const can = p.list.filter((b) => !b.skip);
  const n = can.filter((b) => p.picked.has(b.name)).length;
  const busy = p.phase === "deleting";
  return box
    .child(div().p(8).rounded(6).bg(C.dangerBg).text_size(11).text_color(C.dangerInk)
      .child("Gone doesn't mean merged: the remote branch was deleted, maybe without merging (a closed PR). Unmerged work on these branches is lost locally once deleted."))
    .child(v_flex().id("prune-list").flex_1().gap(2).overflow_y_scroll()
      .children(can.map((b, i) => {
        const on = p.picked.has(b.name);
        return stop(h_flex().id(`prune-row-${i}`).h(30).px(6).gap(8).items_center().rounded(6)
          .when(!busy, (el) => el.cursor_pointer().hover((s) => s.bg(C.hover)).on_click((_e, cx) => view.prunePick(b.name, cx)))
          .child(div().size(14).flex().items_center().justify_center().rounded(3).border(1).border_color(on ? C.accent : C.line)
            .when(on, (el) => el.bg(C.accent)).text_size(10).font_weight(800).text_color(C.card).child(on ? "✓" : ""))
          .child(div().text_size(12).font_weight(600).text_color(C.ink).child(truncate(b.name, 34)))
          .child(div().font_family("Geist Mono").text_size(10).text_color(C.dim).child(b.short || ""))
          .child(div().flex_1().min_w(0).overflow_hidden().whitespace_nowrap().text_ellipsis().text_size(11).text_color(C.soft).child(b.subject || "")));
      }))
      .when(skipped.length > 0, (el) => el.child(div().h(6)).child(skippedList())))
    .child(note(HELP, C.dim))
    .child(h_flex().gap(8).items_center()
      .child(div().flex_1().text_size(11).text_color(C.soft).child(busy ? "Deleting…" : `${n} of ${can.length} selected`))
      .child(button("prune-cancel", "Cancel", C.chip, C.ink, busy ? null : () => view.pruneClose()))
      .child(button("prune-delete", n === can.length ? "Delete all" : `Delete ${n}`, n && !busy ? C.dangerEdge : C.chip, n && !busy ? C.card : C.faint,
        n && !busy ? (cx) => view.pruneConfirm(cx) : null)));
}
