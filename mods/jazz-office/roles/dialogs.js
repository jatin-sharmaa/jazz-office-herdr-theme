// The popup copies: Hire, the ticket popups, the office name and Jira site
// editors, + Add repo, and the diff window's bar.
import { InputState } from "gpui-base";
import { setShared, knownAgents } from "herdr";
import { initJiraEditor } from "../integrations/jira.js";
import { brandNow } from "../office/brand.js";
import { cachedCatalog } from "../office/hire.js";
import { writeJson, CATALOG_STORE } from "../office/store.js";
import { TITLE, TAGLINE } from "../draw/header.js";
import { setupReply } from "./floor.js";

// Standup: the job line (setupReply) and the box for answering one agent on
// the board. Enter sends.
export function setupStandup(view) {
  setupReply(view);
  view.standupReplyInput = InputState.new({ placeholder: "write to this agent" });
  view.standupReplyInput.on("submit", (_e, cx2) => view.replyStandup(cx2));
}

export function startStandup(view, given, cx) {
  // Redrawn every 2s while open, so answers fill in.
  cx.timer.every(2000, (cx2) => cx2.notify());
}

export function setupHire(view, given) {
  // Where the hire sits: a worktree's folder (an alcove's Hire here, or a pick in the dialog).
  view.hireFolder = typeof given.folder === "string" ? given.folder : null;
  view.hireAsk = given.ask === true;
  view.nameInput = InputState.new({ placeholder: "tab name (optional)" });
  view.agentNameInput = InputState.new({ placeholder: "agent name (optional)" });
}

export function startHire(view, given, cx) {
  view.catalog = cachedCatalog();
  if (view.catalog) return;
  cx.spawn(async (cx2) => {
    try {
      view.catalog = await knownAgents();
      setShared("office.catalog", view.catalog);
      writeJson(CATALOG_STORE, view.catalog);
    } catch {
      view.catalogError = "Could not list agents.";
    }
    cx2.notify();
  });
}

// The Tickets panel's popups: one text field, for a new key or a new name.
export function setupTicketField(view, given) {
  const adding = view.role === "ticketadd";
  const t = adding ? null : view.ticketOf(given.key);
  view.ticketRenaming = false;
  view.ticketInput = InputState.new({
    placeholder: adding ? "PROJ-123, OPS-45…" : "a short name for this ticket",
    value: t?.label || "",
  });
  view.ticketInput.on("submit", (_e, cx2) => {
    if (adding) view.addTicketText(view.ticketInput.value());
    else view.renameTicket(given.key, view.ticketInput.value());
    cx2.notify();
  });
  if (adding) view.ticketInput.focus();
}

// Office name editor (header title click, or jazz-office.rename).
export function setupBrand(view, given) {
  const now = brandNow(given);
  view.brandTitle = InputState.new({ placeholder: TITLE, value: now.title });
  view.brandTagline = InputState.new({ placeholder: TAGLINE, value: now.tagline });
  const save = (_e, cx2) => { view.saveBrand(view.brandTitle.value(), view.brandTagline.value()); cx2.notify(); };
  view.brandTitle.on("submit", save);
  view.brandTagline.on("submit", save);
  view.brandTitle.focus();
}

// Jira site editor (jira.js): jazz-office.jira, the Tickets header, or a ticket opened with no site.
export function setupJira(view, given) {
  initJiraEditor(view, given);
}

export function setupAddRepo(view, given) {
  view.repoError = "";
  view.repoBusy = false;
  view.repoInput = InputState.new({ placeholder: "~/code/my-repo" });
  view.repoInput.on("change", (_e, cx2) => { view.repoError = ""; cx2.notify(); });
  view.repoInput.on("submit", (_e, cx2) => view.addRepo(view.repoInput.value(), cx2));
  if (!given.menu) view.repoInput.focus();
}

// The diff window's bar watches the checkout and says when what is shown
// is out of date (git-diff only re-reads when asked, outside the Diff tab).
export function startDiffBar(view, given, cx) {
  cx.timer.every(4000, (cx2) => view.checkDiffStale(cx2));
}
