// The Jira site, per person: where a ticket key (PROJ-545) opens.
//
// Kept in data/jazz-office-jira.json as { "site": "https://acme.atlassian.net" }
// (never in the mod, which is shared) and in shared "office.jira" as
// { site, base } (base = the browse prefix, "https://host/browse/"), or null
// when nothing is set. The rail copy loads it; the "jira" popup edits it.
import { div } from "gpui-kit";
import { h_flex, v_flex, Input, InputState } from "gpui-base";
import { shared, setShared, readTextFile, writeTextFile, appHome, exec, notify, openOverlay } from "herdr";
import { C } from "../core/theme.js";

export const JIRA_FILE = () => `${appHome()}/data/jazz-office-jira.json`;
export const JIRA_HINT = "Your team's name (acme), acme.atlassian.net, or a full URL like https://jira.acme.com.";

// "acme" | "acme.atlassian.net" | "https://jira.acme.com/..." → { site, base },
// "" → null (no site), anything else → { error }.
export function normaliseJira(text) {
  let s = String(text || "").trim();
  if (!s) return null;
  if (/\s/.test(s)) return { error: "A site address has no spaces." };
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
    if (/^[a-z0-9][a-z0-9-]*$/i.test(s)) s = `${s}.atlassian.net`;
    s = `https://${s}`;
  }
  const m = /^(https?):\/\/([^/?#\s]+)([^?#\s]*)/i.exec(s);
  if (!m) return { error: "That doesn't look like a web address." };
  const host = m[2].toLowerCase();
  if (!/^[a-z0-9.-]+(:\d+)?$/.test(host) || (!host.includes(".") && !host.startsWith("localhost"))) {
    return { error: `"${m[2]}" isn't a host name.` };
  }
  // Cloud sites have no path of their own; a self-hosted Jira may live under
  // one (https://host/jira). Cut at whatever a copied page link adds.
  let path = host.endsWith(".atlassian.net") ? "" : m[3];
  path = path.replace(/\/(browse|secure|projects|issues|jira\/software)(\/.*)?$/i, "").replace(/\/+$/, "");
  const site = `${m[1].toLowerCase()}://${host}${path}`;
  return { site, base: `${site}/browse/` };
}

export function jiraNow() {
  const j = shared("office.jira");
  return j && typeof j.base === "string" ? j : null;
}

export async function loadJira() {
  try {
    const t = await readTextFile(JIRA_FILE());
    const j = normaliseJira(t ? JSON.parse(t)?.site : "");
    setShared("office.jira", j && !j.error ? j : null);
  } catch { setShared("office.jira", null); }
  return jiraNow();
}

export function openJiraUrl(base, key) {
  exec("open", [`${base}${key}`]).catch(() => {});
}

// The popup. `key`: a ticket to open once a site is saved (it was clicked
// while none was set).
export function openJiraEditor(key = null) {
  openOverlay({ mod: "jazz-office", props: { role: "jira", key }, kind: "popup", width: 340, frame: "none" });
}

// In the popup copy's init.
export function initJiraEditor(view, given) {
  view.jiraError = "";
  view.jiraKey = given.key || null;
  view.jiraInput = InputState.new({ placeholder: "acme.atlassian.net", value: jiraNow()?.site || "" });
  view.jiraInput.on("change", (_e, cx) => { view.jiraError = ""; cx.notify(); });
  view.jiraInput.on("submit", (_e, cx) => { saveJira(view, cx); });
  view.jiraInput.focus();
  // The rail may not have loaded it yet (or the file changed by hand).
  if (jiraNow() == null) loadJira().then((j) => { if (j && !view.jiraInput.value()) view.jiraInput.set_value(j.site); });
}

export async function saveJira(view, cx) {
  const j = normaliseJira(view.jiraInput.value());
  if (j && j.error) { view.jiraError = j.error; cx?.notify(); return; }
  let before = null;
  try { before = await readTextFile(JIRA_FILE()); } catch {}
  try {
    await writeTextFile(JIRA_FILE(), `${JSON.stringify({ site: j ? j.site : null }, null, 2)}\n`, before);
    setShared("office.jira", j);
    if (j && view.jiraKey) openJiraUrl(j.base, view.jiraKey);
    view.closePicker();
  } catch (e) {
    notify({ title: "Couldn't save the Jira site", body: String(e?.message || e), level: "warning" });
  }
}

function key(id, label, color, action) {
  return div().id(id).px(6).h(20).flex().items_center().rounded(4).bg(C.pillBg).border(1).border_color(color)
    .text_size(10).font_weight(700).text_color(color).cursor_pointer()
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => { cx.stop_propagation(); action(cx); })
    .child(label);
}

export function drawJiraEditor(view) {
  const preview = normaliseJira(view.jiraInput.value());
  const note = view.jiraError
    ? div().text_size(10).text_color(C.danger).child(view.jiraError)
    : div().text_size(10).text_color(C.dim).child(preview && !preview.error ? `Tickets open at ${preview.base}KEY-1` : JIRA_HINT);
  return v_flex().id("office-jira").w_full().p(12).gap(10).rounded(10).bg(C.card).border(1).border_color(C.line)
    .child(div().text_size(12).font_weight(700).text_color(C.ink).child("Jira site"))
    .when(!!view.jiraKey, (el) => el.child(div().text_size(10).text_color(C.soft).child(`Set it to open ${view.jiraKey}.`)))
    .child(Input.new(view.jiraInput).h(28).px(8).rounded(6).border(1).border_color(view.jiraError ? C.danger : C.line).bg(C.bg).text_size(12).text_color(C.ink))
    .child(note)
    .child(div().text_size(10).text_color(C.faint).child("Saved for you only. Empty clears it."))
    .child(h_flex().gap(6)
      .child(key("jira-save", "Save", C.good, (cx) => saveJira(view, cx)))
      .child(div().flex_1())
      .child(key("jira-cancel", "Cancel", C.soft, () => view.closePicker())));
}
