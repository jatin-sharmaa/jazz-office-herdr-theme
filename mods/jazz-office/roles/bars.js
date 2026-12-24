// The bars around the floor: the header, the agent strip and the bottom bar
// (rail). The rail also handles every jazz-office.<command>.
import { InputState, ScrollHandle } from "gpui-base";
import { shared, setShared, nextCommand, notify } from "herdr";
import { look } from "../core/source.js";
import { loadJira } from "../integrations/jira.js";
import { loadBrand } from "../office/brand.js";
import { startUpdates } from "../office/update.js";

// The header's clock runs on its own timer: a quiet floor writes nothing
// shared, so nothing else repaints it.
export function startHeader(view, given, cx) {
  setShared("office.brandDefault", { title: given.title || null, tagline: given.tagline || null });
  loadBrand();
  let minute = Math.floor(Date.now() / 60000);
  cx.timer.every(1000, (cx2) => {
    const now = Math.floor(Date.now() / 60000);
    if (now !== minute) { minute = now; cx2.notify(); }
  });
}

// The strip's turn timer, reset countdowns and "Ns ago": every second during
// a turn, every ten otherwise.
export function startClaude(view, given, cx) {
  let n = 0;
  cx.timer.every(1000, (cx2) => {
    n += 1;
    const d = look("office.claude");
    if ((d && d.turnStart && !d.turnEnd) || n % 10 === 0) cx2.notify();
  });
}

export function setupRail(view) {
  view.filterInput = InputState.new({ placeholder: "filter names, tabs, status…", value: typeof shared("office.filter") === "string" ? shared("office.filter") : "" });
  view.filterInput.on("change", () => {
    setShared("office.filter", view.filterInput.value() || "");
  });
}

export function startRail(view, given, cx) {
  loadJira();
  // One listener for every jazz-office.<command> (palette, keys.json's
  // layout:jazz-office, toasts): each is delivered to every shown copy that
  // asks, so only the rail asks: it stays on screen in every arrangement,
  // also with the floor collapsed. See command().
  cx.spawn(async (cx2) => {
    for (;;) {
      let command = "";
      try {
        command = await nextCommand();
      } catch {
        return;
      }
      // One command that throws must not end the loop: every later palette
      // command, key and toast action goes through here.
      try {
        view.command(command);
      } catch (e) {
        console.error(`jazz-office: ${command} failed`, e);
        notify({ title: "That office command failed", body: String(e?.message || e).slice(0, 200), level: "warning" });
      }
      cx2.notify();
    }
  });
  // The terminal side follows the layout option, also when it is changed
  // in Settings > Look (one rail copy at a time does this).
  cx.timer.every(800, () => view.syncTerminalSide());
  // The Salesforce default org of the focused project (the bar's org item).
  cx.timer.every(2000, (cx2) => view.watchSfOrg(cx2));
  // Whether the focused terminal is in a git repo (the Prune button).
  cx.timer.every(2000, (cx2) => view.watchPruneRepo(cx2));
  cx.timer.every(200, (cx2) => view.syncShutterTerminal(cx2));
  // Chat or terminal in the work area (office/chat.js).
  cx.timer.every(300, () => view.syncChatView());
  // + Add repo's folder picker (office/repos.js): popups ask, the rail opens it.
  view.startedAt = Date.now();
  cx.timer.every(300, () => view.watchPickRepo());
  // A newer Jazz Office on GitHub (office/update.js): the header shows it.
  startUpdates(cx);
}

// The chat: its box and its scroll position, then a read every second.
export function setupChat(view) {
  view.chatInput = InputState.new({ placeholder: "Message it…  (/ for commands, @ for files)" });
  view.chatInput.on("change", (_e, cx2) => view.chatTyped(cx2));
  view.chatInput.on("submit", (_e, cx2) => view.chatSubmit(cx2));
  view.chatScroll = ScrollHandle.new();
}

export function startChat(view, given, cx) {
  cx.timer.every(1000, (cx2) => view.watchChat(cx2));
  view.watchChat(cx);
}
