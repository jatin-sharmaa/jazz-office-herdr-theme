// The setup checklist card, bottom right of the floor (top right covered the
// first wing's buttons): what is still missing for
// the parts of the office that are switched on (integrations/setup.js). Each
// item has its fix where the office can do it, and Hide. Nothing is drawn
// once every item is done or hidden.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { C } from "../core/theme.js";
import { openJiraEditor } from "../integrations/jira.js";
import { stop, wideKey } from "./ui.js";

function item(view, gap) {
  const fix = gap.fix === "jira"
    ? wideKey(`setup-fix-${gap.key}`, "Set site", C.good, () => openJiraEditor())
    : gap.fix === "copy"
      ? wideKey(`setup-fix-${gap.key}`, view.setupCopied === gap.key ? "Copied" : `Copy "${gap.text}"`, C.good, (cx) => {
        if (typeof cx.write_to_clipboard !== "function") return;
        cx.write_to_clipboard(gap.text);
        view.setupCopied = gap.key;
        cx.notify();
        setTimeout(() => { if (view.setupCopied === gap.key) view.setupCopied = null; }, 2000);
      })
      : null;
  return v_flex().gap(4).py(6).border_t(1).border_color(C.line)
    .child(div().text_size(12).font_weight(600).text_color(C.ink).child(gap.title))
    .child(div().text_size(11).text_color(C.soft).child(gap.body))
    .child(h_flex().gap(6).mt(2)
      .when(!!fix, (el) => el.child(fix))
      .child(wideKey(`setup-hide-${gap.key}`, "Hide", C.dim, () => view.hideSetup([gap.key]))));
}

export function drawSetupCard(view) {
  const items = view.setupItems();
  if (!items.length) return null;
  // Never taller than most of the floor: the items scroll.
  const tall = Math.max(160, Math.round(((view.height || 600) / (view.scaleNow || 1)) * 0.7));
  return stop(v_flex().id("setup-card").absolute().bottom(12).right(12).w(300).max_h(tall).p(12).gap(2)
    .rounded(10).bg(C.card).border(1).border_color(C.line).shadow_md()
    .on_click((_e, cx) => cx.stop_propagation())
    .child(h_flex().items_center().pb(4)
      .child(div().flex_1().text_size(13).font_weight(700).text_color(C.ink).child("Finish setting up"))
      .child(wideKey("setup-hide-all", "Hide all", C.dim, () => view.hideSetup(items.map((g) => g.key)))))
    .child(v_flex().id("setup-items").flex_1().min_h(0).overflow_y_scrollbar().children(items.map((g) => item(view, g))))
    .child(div().pt(6).text_size(10).text_color(C.dim).child("Bring it back: \"Show the setup checklist\" in the command palette.")));
}
