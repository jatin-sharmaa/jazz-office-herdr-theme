// The default org in the bottom bar (VS Code's status bar item: a plug and
// the org's alias, with an Open Default Org button), and the picker.
import { look } from "../core/source.js";
import { div, svg } from "gpui-kit";
import { h_flex, v_flex, Input } from "gpui-base";
import { shared } from "herdr";
import { C } from "../core/theme.js";
import { truncate } from "../core/text.js";
import { stop, homeTilde } from "./ui.js";
import { SF_STATE, SF_ORGS } from "../office/sforg.js";

export function sfStatus(view) {
  const s = look(SF_STATE);
  if (!s) return null;
  const name = s.target ? (s.alias || s.username) : "No Default Org Set";
  const tip = s.target
    ? `Default org: ${s.alias ? `${s.alias} (${s.username})` : s.username}\nProject: ${s.name} · ${s.scope === "global" ? "global setting" : "set in this project"}\nClick to change it`
    : `No default org for ${s.name}. Click to set one.`;
  return h_flex().gap(2).items_center()
    .when(!!s.target, (el) => el.child(stop(div().id("sf-open").size(22).flex().items_center().justify_center().rounded(4).cursor_pointer()
      .hover((x) => x.bg(C.hover))
      .tooltip("Open Default Org")
      .on_click(() => view.openDefaultOrg())
      .child(svg("mods/jazz-office/assets/ui/browser.svg").size(13).text_color(C.soft)))))
    .child(stop(h_flex().id("sf-org").h(22).px(6).gap(5).items_center().rounded(4).cursor_pointer()
      .hover((x) => x.bg(C.hover))
      .tooltip(tip)
      .on_click(() => view.openOrgPicker())
      .child(svg("mods/jazz-office/assets/ui/plug.svg").size(13).text_color(s.target ? C.soft : C.dim))
      .child(div().text_size(11).text_color(s.target ? C.ink : C.dim).child(truncate(name, 28)))));
}

export function drawOrgPicker(view) {
  const s = look(SF_STATE) || {};
  const items = view.sfItems();
  const sel = Math.min(view.sfSel || 0, Math.max(0, items.length - 1));
  const prompt = view.sfPrompt();
  const cached = look(SF_ORGS);
  const textStep = view.sfStep && ["custom", "alias", "days"].includes(view.sfStep.stage);
  const firstOrg = items.findIndex((it) => it.id.startsWith("org:"));
  return v_flex().id("sf-picker").w_full().p(6).gap(4).rounded(8).bg(C.card).border(1).border_color(C.line)
    .on_key_down((e, cx) => {
      if (e.key === "down") { cx.stop_propagation(); view.sfMove(1, cx); }
      else if (e.key === "up") { cx.stop_propagation(); view.sfMove(-1, cx); }
    })
    .child(Input.new(view.sfInput).id("sf-input").h(28).px(8).rounded(4).border(1).border_color(C.accent).bg(C.bg).text_size(12).text_color(C.ink))
    .when(!!prompt, (el) => el.child(div().px(4).text_size(11).text_color(C.soft).child(prompt)))
    .when(!!view.sfError, (el) => el.child(div().px(4).text_size(11).text_color(C.danger).child(view.sfError)))
    .when(!!view.sfBusyText, (el) => el.child(div().px(4).text_size(11).text_color(C.soft).child(view.sfBusyText)))
    .when(!textStep, (el) => el.child(v_flex().id("sf-list").flex_1().overflow_y_scroll()
      .children(items.map((it, i) => {
        const on = i === sel;
        return v_flex()
          .when(!view.sfStep && i === firstOrg, (x) => x.child(div().mx(4).my(3).h(1).bg(C.line)))
          .child(stop(h_flex().id(`sf-item-${i}`).h(26).px(6).gap(8).items_center().rounded(4).cursor_pointer()
            .when(on, (x) => x.bg(C.accentSoft))
            .hover((x) => x.bg(on ? C.accentSoft : C.hover))
            .on_click((_e, cx) => it.act(cx))
            .child(div().w(14).text_size(12).text_color(C.soft).child(it.icon === "org" ? "" : it.icon === "-" ? "−" : it.icon || ""))
            .child(div().text_size(12).text_color(it.dim ? C.dim : on ? C.bubbleInk : C.ink).child(truncate(it.label, 60)))
            .when(!!it.detail, (x) => x.child(div().text_size(11).text_color(C.dim).child(truncate(it.detail, 40))))
            .child(div().flex_1())
            .when(!!it.current, (x) => x.child(div().text_size(10).font_weight(700).text_color(C.good).child("DEFAULT")))));
      }))
      .when(!view.sfStep && !(cached && cached.orgs), (x) => x.child(div().px(10).py(6).text_size(11).text_color(C.dim)
        .child(view.sfLoading ? "Loading orgs… (sf org list)" : "No orgs found.")))
      .when(!view.sfStep && !!(cached && cached.orgs) && view.sfLoading, (x) => x.child(div().px(10).pt(4).text_size(10).text_color(C.faint).child("Refreshing…")))))
    .child(div().px(4).text_size(10).text_color(C.faint).child(`${s.name || "project"} · ${homeTilde(s.root) || ""}`));
}
