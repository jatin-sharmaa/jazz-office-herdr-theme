// The floor copy: the office itself. It runs tick() every two seconds, keeps
// casts, seats and punch clocks in local storage, and warms the Hire list.
import { ScrollHandle, InputState } from "gpui-base";
import { shared, setShared, knownAgents } from "herdr";
import { DEMO_READS } from "../core/source.js";
import { archiveList } from "../floor/archive.js";
import { cwdKey } from "../floor/people.js";
import { WING_REPOS_STORE } from "../floor/wings.js";
import { Clocks, dayKey } from "../floor/punch.js";
import { startQuickActions } from "../agents/quick.js";
import { loadSetupHidden } from "../office/setup.js";
import { readJson, writeJson, CATALOG_STORE, ARCHIVE_STORE, LOUNGE_STORE, CAST_STORE, SEAT_STORE, SINCE_STORE, PUNCH_STORE } from "../office/store.js";

// The card's reply box; Standup uses the same field for its job.
export function setupReply(view) {
  const placeholder = view.role === "standup" ? "a job for everyone picked" : "answer in words";
  view.replyInput = InputState.new({ placeholder });
  view.replyInput.on("change", (_e, cx2) => {
    view.replyText = view.replyInput.value();
    cx2.notify();
  });
}

export function setupFloor(view, given, cx) {
  // The floor's scroll area, so a wing badge can bring its wing into view.
  view.floorScroll = ScrollHandle.new();
  // The card's own keyboard target: Y / N / S / A answer, Esc closes.
  view.cardFocus = cx && typeof cx.focus_handle === "function" ? cx.focus_handle() : null;
  startQuickActions(cx);
  setupReply(view);
}

export function startFloor(view, given, cx) {
  const savedWings = readJson(WING_REPOS_STORE);
  if (!shared("office.wingRepos") && savedWings && typeof savedWings === "object") setShared("office.wingRepos", savedWings);
  view.wingReposSaved = JSON.stringify(savedWings || {});

  const savedArchive = readJson(ARCHIVE_STORE);
  if (!Array.isArray(shared("office.archive")) && Array.isArray(savedArchive)) setShared("office.archive", archiveList(savedArchive));
  view.savedArchive = JSON.stringify(archiveList(savedArchive));

  const lounge = readJson(LOUNGE_STORE);
  if (lounge && Number.isFinite(lounge.w)) view.loungeW = lounge.w;
  const castSaved = readJson(CAST_STORE);
  const seatSaved = readJson(SEAT_STORE);
  if (castSaved && typeof castSaved === "object") view.casts = castSaved;
  if (seatSaved && typeof seatSaved === "object") view.seats = seatSaved;
  const sinceSaved = readJson(SINCE_STORE);
  if (sinceSaved && sinceSaved.day === dayKey() && sinceSaved.entries) view.since = sinceSaved.entries;
  view.clocks = new Clocks();
  const punch = readJson(PUNCH_STORE);
  if (punch && punch.day === dayKey() && punch.snapshot) view.clocks.restore(punch.snapshot);
  // A desk to open the card on at start (screenshots).
  if (typeof given.selected === "string") view.selected = given.selected;
  // Demo floor: made-up people, nothing read or sent (see source.js).
  setShared("office.demo", given.demo === true);
  setShared("office.allowSend", given.send === true && given.demo !== true);
  // What happens to a helper started against its parent's permissions:
  // "show" (flag it, the default) or "end" (stop and remove it).
  setShared("office.enforce", given.enforce === "end" ? "end" : "show");
  if (given.demo === true) {
    for (const [address, read] of Object.entries(DEMO_READS.heads)) view.heads.set(address, { gauge: read.gauge, askFp: read.ask ? read.ask.fp : null, ask: read.ask || null });
    for (const [address, label] of Object.entries(DEMO_READS.commands)) view.commands.set(address, label);
    for (const [cwd, counts] of Object.entries(DEMO_READS.dirt)) view.dirt.set(cwdKey(null, cwd), counts);
  }
  cx.timer.every(2000, (cx2) => view.tick(cx2));
  // Warm the Hire list now, and again every ten minutes for new installs.
  const warm = (c) => c.spawn(async () => {
    try {
      const list = await knownAgents();
      if (Array.isArray(list)) {
        setShared("office.catalog", list);
        writeJson(CATALOG_STORE, list);
      }
    } catch {
      /* the dialog looks it up itself if there is no copy */
    }
  });
  if (!Array.isArray(shared("office.catalog"))) {
    const saved = readJson(CATALOG_STORE);
    if (Array.isArray(saved)) setShared("office.catalog", saved);
  }
  warm(cx);
  cx.timer.every(600000, (cx2) => warm(cx2));
  // The setup checklist: what is missing, read now and every minute.
  const setup = (c) => c.spawn(async (cx2) => { await view.checkSetup(); cx2.notify(); });
  loadSetupHidden();
  setup(cx);
  cx.timer.every(60000, (cx2) => setup(cx2));
  cx.spawn(async (cx2) => {
    await view.refreshSlow();
    view.publish();
    cx2.notify();
  });
}
