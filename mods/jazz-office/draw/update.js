// The Update chip in the header and the popup it opens (office/update.js).
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { shared } from "herdr";
import { C } from "../core/theme.js";
import { VERSION } from "../version.js";
import { stop, wideKey } from "./ui.js";
import { updateNow, updateCommand, hideUpdate, openUpdate, openReleaseNotes, updateWithAgent } from "../office/update.js";

// The header's chip: "Update 0.2.1" and a ✕ that hides it until the next one.
export function updateChip(compact) {
  const u = updateNow();
  if (!u || u.hidden) return null;
  return stop(h_flex().id("update-chip").h(compact ? 28 : 26).pl(10).pr(4).gap(4).items_center().flex_shrink_0().rounded(14).cursor_pointer()
    .bg(C.accentSoft).border(1).border_color(C.accent)
    .hover((s) => s.bg(C.accentHover))
    .tooltip(`Jazz Office ${u.latest} is available (you have ${VERSION}): click for how to update`)
    .on_click((_e, cx) => { cx.stop_propagation(); openUpdate(false); })
    .child(div().text_size(11).font_weight(700).text_color(C.bubbleInk).whitespace_nowrap().child(`Update ${u.latest}`))
    .child(stop(div().id("update-chip-hide").size(18).flex().items_center().justify_center().rounded(9)
      .text_size(10).text_color(C.soft).hover((s) => s.bg(C.hover).text_color(C.ink))
      .tooltip("Hide until the next version")
      .on_click((_e, cx) => { cx.stop_propagation(); hideUpdate(); })
      .child("✕"))));
}

export function drawUpdate(view) {
  const u = updateNow();
  const told = shared("office.update");
  const box = v_flex().id("office-update").w_full().p(14).gap(10).rounded(10).bg(C.card).border(1).border_color(C.line);
  const close = wideKey("update-close", "Close", C.soft, () => view.closePicker());
  if (!u) {
    const line = view.updateChecking ? "Checking GitHub…"
      : told && told.checked ? `Jazz Office is up to date (${VERSION}).`
      : `You have Jazz Office ${VERSION}. GitHub couldn't be reached: try again later.`;
    return box
      .child(div().text_size(13).font_weight(700).text_color(C.ink).child("Jazz Office updates"))
      .child(div().text_size(12).text_color(C.soft).child(line))
      .child(h_flex().gap(6).child(div().flex_1()).child(close));
  }
  const command = updateCommand(u.source);
  return box
    .child(div().text_size(13).font_weight(700).text_color(C.ink).child(`Jazz Office ${u.latest} is available`))
    .child(div().text_size(12).text_color(C.soft).child(`You have ${VERSION}. To update, run this in a terminal:`))
    .child(div().id("update-command").w_full().px(10).py(8).rounded(6).bg(C.bg).border(1).border_color(C.line)
      .font_family("Geist Mono").text_size(11).text_color(C.ink).child(command))
    .child(div().text_size(10).text_color(C.dim).child(u.source
      ? "It asks before each optional extra and backs up every file it replaces. Herdr reloads the office by itself."
      : "Run it in your copy of the jazz-office-herdr repo. It asks before each optional extra and backs up what it replaces."))
    .child(h_flex().gap(6)
      .when(!!u.source, (el) => el.child(wideKey("update-agent", "Update with Claude", C.good, (cx) => {
        if (updateWithAgent(u.latest)) view.closePicker();
        else { view.updateAgentError = "Claude Code isn't installed here: run the command yourself."; cx.notify(); }
      })))
      .child(wideKey("update-copy", view.updateCopied ? "Copied" : "Copy", C.good, (cx) => {
        if (typeof cx.write_to_clipboard === "function") { cx.write_to_clipboard(command); view.updateCopied = true; cx.notify(); }
      }))
      .child(wideKey("update-notes", "What's new", C.soft, () => openReleaseNotes()))
      .child(div().flex_1())
      .child(wideKey("update-hide", "Hide until the next version", C.soft, () => { hideUpdate(); view.closePicker(); }))
      .child(close))
    .when(!!view.updateAgentError, (el) => el.child(div().text_size(11).text_color(C.danger).child(view.updateAgentError)))
    .when(!!u.source, (el) => el.child(div().text_size(10).text_color(C.dim).child("Update with Claude starts a Claude agent in that folder, in this wing. It asks you which extras to install before it runs anything.")))
    .child(div().text_size(10).text_color(C.dim).child("Turn these checks off in Settings > Look: Update check."));
}
