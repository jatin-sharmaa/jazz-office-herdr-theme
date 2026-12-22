// Quick actions on the agent card: pills that type a ready-made prompt into
// that agent and press Enter. Same path and guards as the card's written
// answers (send.js deliver → `hc send`): off unless the floor's `send` prop is
// true, never in demo mode, never into a plain shell, never into an agent that
// is waiting on a dialog (the text would answer it).
//
// Per person: ~/.config/herdr-app/data/jazz-office-actions.json, an array of
// { "label": "...", "prompt": "..." }. Absent or invalid: DEFAULT_ACTIONS.
// The floor copy reads it at start and every 20s (shared office.quickActions).

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { shared, setShared, readTextFile, appHome, hc, checking } from "herdr";
import { C } from "../core/theme.js";
import { demoOn } from "../core/source.js";
import { answerText, deliver } from "./send.js";
import { truncate } from "../core/text.js";

export const DEFAULT_ACTIONS = [
  { label: "Run tests", prompt: "Run the project's tests and tell me what fails, with the likely cause. Don't change code yet." },
  { label: "Review changes", prompt: "Review your uncommitted changes for bugs, leftovers and missing tests. List findings; don't change anything yet." },
  { label: "Commit", prompt: "Commit the current changes with a clear message. Don't push." },
  { label: "Open PR", prompt: "Push this branch and open a pull request with a summary of the changes." },
  { label: "Summarise", prompt: "Summarise in a few lines what you've done so far, what's left and anything you need from me." },
];

const ACTIONS_FILE = () => `${appHome()}/data/jazz-office-actions.json`;
const SENT_MS = 2200;

function clean(list) {
  if (!Array.isArray(list)) return null;
  const out = list
    .filter((a) => a && typeof a.label === "string" && typeof a.prompt === "string" && a.label.trim() && a.prompt.trim())
    .slice(0, 12)
    .map((a) => ({ label: truncate(a.label.trim(), 24), prompt: a.prompt.trim() }));
  return out.length ? out : null;
}

async function loadActions() {
  let list = null;
  try {
    const text = await readTextFile(ACTIONS_FILE());
    if (text) list = clean(JSON.parse(text));
  } catch {}
  const now = shared("office.quickActions");
  if (JSON.stringify(now ?? null) !== JSON.stringify(list)) setShared("office.quickActions", list);
}

// Floor copy, from init.
export function startQuickActions(cx) {
  if (checking() || !cx) return;
  cx.spawn(async () => { await loadActions(); });
  cx.timer.every(20000, (cx2) => cx2.spawn(async () => { await loadActions(); }));
}

export function quickActions() {
  return clean(shared("office.quickActions")) || DEFAULT_ACTIONS;
}

// Why the row can't send to this person now, or null when it can.
function blockedWhy(person, model) {
  if (demoOn()) return "Demo mode: nothing is sent.";
  if (!model.allowSend) return "Sending is off (the floor's \"send\" prop is false).";
  if (person.status === "blocked") return "They're waiting on a question: answer it first.";
  if (!person.address) return "No terminal to type into.";
  return null;
}

function sendQuick(view, person, action, model, cx) {
  if (!cx || blockedWhy(person, model)) return;
  if (shared("office.allowSend") !== true || demoOn()) return;
  const text = answerText(action.prompt);
  if (!text) return;
  const address = person.address;
  view.quickSent = { address, label: action.label, state: "sending" };
  view.note = null;
  cx.notify();
  cx.spawn(async (cx2) => {
    let ok = false;
    let waiting = false;
    try {
      const result = await deliver((args) => hc(args), address, text, shared("office.allowSend") === true);
      ok = result.ok;
      waiting = !!result.waiting;
    } catch {}
    view.quickSent = { address, label: action.label, state: ok ? "sent" : "failed" };
    if (!ok) view.note = waiting ? `${person.name} is waiting on a question: answer it first` : `could not send "${action.label}" to ${person.name}`;
    cx2.notify();
    cx2.timer.after(SENT_MS, (cx3) => {
      if (view.quickSent && view.quickSent.address === address && view.quickSent.label === action.label) view.quickSent = null;
      cx3.notify();
    });
  });
}

function quickPill(id, label, color, enabled, tip, action) {
  let el = div().id(id).px(6).h(20).flex().items_center().rounded(4).bg(C.pillBg).border(1).border_color(color)
    .text_size(10).font_weight(700).text_color(color)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .tooltip(tip);
  if (enabled) {
    el = el.cursor_pointer().hover((st) => st.bg(`${C.wash}18`))
      .on_click((_e, cx) => { cx.stop_propagation(); action(cx); });
  } else {
    el = el.opacity(0.5);
  }
  return el.child(label);
}

// The card's "Quick actions" block. Agents only: plain shells get nothing.
export function quickBlock(person, model, view, id) {
  if (!person || person.status === "shell") return null;
  const why = blockedWhy(person, model);
  const sent = view.quickSent && view.quickSent.address === person.address ? view.quickSent : null;
  const pills = quickActions().map((action, i) => {
    const mine = sent && sent.label === action.label ? sent.state : null;
    const label = mine === "sending" ? "Sending…" : mine === "sent" ? "Sent ✓" : mine === "failed" ? "Failed" : action.label;
    const color = why ? C.dim : mine === "sent" ? C.goodSoft : mine === "failed" ? C.danger : C.bubbleInk;
    const tip = why || truncate(action.prompt, 140);
    return quickPill(`quick-${i}-${id}`, label, color, !why && !mine, tip, (cx) => sendQuick(view, person, action, model, cx));
  });
  return v_flex().gap(4).mt(4).pt(6).border_t(1).border_color(C.line)
    .child(div().text_size(10).font_weight(700).text_color(why ? C.dim : C.bubbleInk).child("quick actions"))
    .child(h_flex().gap(6).flex_wrap().children(pills))
    .when(!!why, (el) => el.child(div().text_size(9).text_color(C.dim).child(why)));
}
