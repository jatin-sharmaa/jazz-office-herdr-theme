import { View, div } from "gpui-kit";
import { K, setScale } from "./core/scale.js";
import { InputState, ScrollHandle } from "gpui-base";
import { agents, spaces, panes, terminals, DEMO_READS, look } from "./core/source.js";
import {
  props, shared, setShared, checking, nextCommand, knownAgents, setWindowTitle, setBadge, setAgentOrder, settings, layoutOptions, theme,
} from "herdr";
import { archiveList, archivedIds } from "./floor/archive.js";
import { officeStatus, applyTheme, C } from "./core/theme.js";
import { assignCasts } from "./floor/identity.js";
import { assignSeats } from "./floor/seats.js";
import { wingTint, REPO_RUG } from "./floor/rooms.js";
import { buildPeople, cwdKey, withShells, parentMap } from "./floor/people.js";
import { spacePlace } from "./floor/repos.js";
import { WING_REPOS_STORE, wingGroups } from "./floor/wings.js";
import { ticketView } from "./integrations/tickets.js";
import { loadJira, initJiraEditor, drawJiraEditor } from "./integrations/jira.js";
import { Clocks, dayKey } from "./floor/punch.js";
import { matches } from "./floor/filter.js";
import { startQuickActions } from "./agents/quick.js";
import { TITLE, TAGLINE, drawHeader } from "./draw/header.js";
import { drawClaude } from "./draw/strip.js";
import { drawHire, drawStandup, drawSpaces, drawDesks, drawRoomMenu, drawDiffBar, drawTicketMenu, drawTicketAdd, drawBrandEditor, drawAddRepo } from "./draw/popups.js";
import { drawRail, drawPane } from "./draw/rail.js";
import { drawFloor } from "./draw/floor.js";
import { brandNow, loadBrand, Brand } from "./office/brand.js";
import { readJson, writeJson, CATALOG_STORE, ARCHIVE_STORE, LOUNGE_STORE, CAST_STORE, SEAT_STORE, SINCE_STORE, PUNCH_STORE } from "./office/store.js";
import { LayoutOptions } from "./office/layout.js";
import { Diff } from "./office/diff.js";
import { cachedCatalog, Hire } from "./office/hire.js";
import { Home } from "./office/home.js";
import { SfOrg } from "./office/sforg.js";
import { drawOrgPicker } from "./draw/sforg.js";
import { Prune } from "./office/prune.js";
import { drawPrune } from "./draw/prune.js";
import { Perms } from "./office/perms.js";
import { ClaudeFeed } from "./office/claude-feed.js";
import { Tickets } from "./office/tickets.js";
import { Repos } from "./office/repos.js";
import { Feeds } from "./office/feeds.js";
import { Drag } from "./office/drag.js";
import { AgentActions } from "./office/agent.js";
import { Helpers } from "./office/helpers.js";
import { Spaces } from "./office/spaces.js";
import { Commands } from "./office/commands.js";
import { mix } from "./office/mix.js";
import { motion } from "./core/motion.js";

export default class Office extends View {
  init(initial, cx) {
    const given = initial || props() || {};
    this.role = given.role || "floor";
    this.brand = { title: given.title, tagline: given.tagline };
    this.paneId = given.pane || null;
    this.spaceId = given.space || null;
    this.width = 1200;
    this.height = 460;
    this.selected = null;
    this.loungeW = null;
    this.loungeSeats = new Map();
    // Desk drag: a press on a desk, then a drag once it has moved 6px.
    this.deskPress = null;
    this.deskDrag = null;
    this.dragClick = null;
    // Room drag: press on a room's name strip, drop on another room.
    this.roomPress = null;
    this.roomDrag = null;
    this.scene = null;
    // The card's own keyboard target: Y / N / S / A answer, Esc closes.
    // The floor's scroll area, so a wing badge can bring its wing into view.
    this.floorScroll = this.role === "floor" ? ScrollHandle.new() : null;
    this.scrolledTo = null;
    this.cardFocus = this.role === "floor" && cx && typeof cx.focus_handle === "function" ? cx.focus_handle() : null;
    if (this.role === "floor") startQuickActions(cx);
    this.drag = null;
    this.dragged = false;
    this.replyFor = null;
    this.replyText = "";
    this.note = null;
    this.hovered = false;
    this.notice = 0;
    this.catalog = null;
    this.catalogError = null;
    this.casts = {};
    this.seats = {};
    this.since = {};
    this.dirt = new Map();
    this.heads = new Map();
    // Every folder's checkout and every repo's worktrees (wings.js); shared as office.repos.
    this.repos = { checkouts: {}, trees: {} };
    this.wingReposSaved = "";
    this.readingRepos = false;
    // The desk card's two-step End: the address armed to end, or null.
    this.ending = null;
    // Tickets panel (tickets.js): the hook file read on every tick, floor copy only.
    this.readingTickets = false;
    this.ticketsSaved = "";
    this.commands = new Map();
    this.sniffing = false;
    this.clocks = null;
    this.ticks = 0;
    this.refreshing = false;
    this.title = "";
    this.reading = false;
    this.trust = null;
    this.model = null;

    if (this.role === "floor" || this.role === "standup") {
      const placeholder = this.role === "standup" ? "a job for everyone idle" : "answer in words";
      this.replyInput = InputState.new({ placeholder });
      this.replyInput.on("change", (_e, cx2) => {
        this.replyText = this.replyInput.value();
        cx2.notify();
      });
    }
    if (this.role === "sforg") this.initOrgPicker();
    if (this.role === "prune") this.initPrune(given, cx);
    if (this.role === "hire") {
      // Where the hire sits: a worktree's folder (an alcove's Hire here, or a pick in the dialog).
      this.hireFolder = typeof given.folder === "string" ? given.folder : null;
      this.hireAsk = given.ask === true;
      this.nameInput = InputState.new({ placeholder: "tab name (optional)" });
      this.agentNameInput = InputState.new({ placeholder: "agent name (optional)" });
    }
    // The Tickets panel's popups: one text field, for a new key or a new name.
    if (this.role === "ticketadd" || this.role === "ticketmenu") {
      const t = this.role === "ticketmenu" ? this.ticketOf(given.key) : null;
      this.ticketRenaming = false;
      this.ticketInput = InputState.new({
        placeholder: this.role === "ticketadd" ? "PROJ-123, OPS-45…" : "a short name for this ticket",
        value: t?.label || "",
      });
      this.ticketInput.on("submit", (_e, cx2) => {
        if (this.role === "ticketadd") this.addTicketText(this.ticketInput.value());
        else this.renameTicket(given.key, this.ticketInput.value());
        cx2.notify();
      });
      if (this.role === "ticketadd") this.ticketInput.focus();
    }
    // Office name editor (header title click, or jazz-office.rename).
    if (this.role === "brand") {
      const now = brandNow(given);
      this.brandTitle = InputState.new({ placeholder: TITLE, value: now.title });
      this.brandTagline = InputState.new({ placeholder: TAGLINE, value: now.tagline });
      const save = (_e, cx2) => { this.saveBrand(this.brandTitle.value(), this.brandTagline.value()); cx2.notify(); };
      this.brandTitle.on("submit", save);
      this.brandTagline.on("submit", save);
      this.brandTitle.focus();
    }
    // Jira site editor (jira.js): jazz-office.jira, the Tickets header, or a ticket opened with no site.
    if (this.role === "jira") initJiraEditor(this, given);
    if (this.role === "rail" && !checking()) loadJira();
    if (this.role === "header" && !checking()) {
      setShared("office.brandDefault", { title: given.title || null, tagline: given.tagline || null });
      loadBrand();
    }
    if (this.role === "addrepo") {
      this.repoError = "";
      this.repoBusy = false;
      this.repoInput = InputState.new({ placeholder: "~/code/my-repo" });
      this.repoInput.on("change", (_e, cx2) => { this.repoError = ""; cx2.notify(); });
      this.repoInput.on("submit", (_e, cx2) => this.addRepo(this.repoInput.value(), cx2));
      if (!given.menu) this.repoInput.focus();
    }
    if (this.role === "rail" || this.role === "header") {
      this.filterInput = InputState.new({ placeholder: "filter names, tabs, status…", value: typeof shared("office.filter") === "string" ? shared("office.filter") : "" });
      this.filterInput.on("change", () => {
        setShared("office.filter", this.filterInput.value() || "");
      });
    }
    if (checking()) return;

    // The header's clock, and the strip's turn timer, reset countdowns and
    // "Ns ago", run on their own timers: a quiet floor writes nothing shared,
    // so nothing else repaints them.
    if (this.role === "header") {
      let minute = Math.floor(Date.now() / 60000);
      cx.timer.every(1000, (cx2) => {
        const now = Math.floor(Date.now() / 60000);
        if (now !== minute) { minute = now; cx2.notify(); }
      });
    }
    if (this.role === "claude") {
      let n = 0;
      cx.timer.every(1000, (cx2) => {
        n += 1;
        const d = look("office.claude");
        if ((d && d.turnStart && !d.turnEnd) || n % 10 === 0) cx2.notify();
      });
    }

    // One listener for every jazz-office.<command> (palette, keys.json's
    // layout:jazz-office, toasts): each is delivered to every shown copy that
    // asks, so only the rail asks: it stays on screen in every arrangement,
    // also with the floor collapsed. See command().
    if (this.role === "rail") {
      cx.spawn(async (cx2) => {
        for (;;) {
          let command = "";
          try {
            command = await nextCommand();
          } catch {
            return;
          }
          this.command(command);
          cx2.notify();
        }
      });
      // The terminal side follows the layout option, also when it is changed
      // in Settings > Look (one rail copy at a time does this).
      cx.timer.every(800, () => this.syncTerminalSide());
      // The Salesforce default org of the focused project (the bar's org item).
      cx.timer.every(2000, (cx2) => this.watchSfOrg(cx2));
      // Whether the focused terminal is in a git repo (the Prune button).
      cx.timer.every(2000, (cx2) => this.watchPruneRepo(cx2));
      cx.timer.every(200, (cx2) => this.syncShutterTerminal(cx2));
      return;
    }

    // The diff window's bar watches the checkout and says when what is shown
    // is out of date (git-diff only re-reads when asked, outside the Diff tab).
    if (this.role === "diffbar") {
      cx.timer.every(4000, (cx2) => this.checkDiffStale(cx2));
      return;
    }

    if (this.role === "hire") {
      this.catalog = cachedCatalog();
      if (this.catalog) return;
      cx.spawn(async (cx2) => {
        try {
          this.catalog = await knownAgents();
          setShared("office.catalog", this.catalog);
          writeJson(CATALOG_STORE, this.catalog);
        } catch {
          this.catalogError = "Could not list agents.";
        }
        cx2.notify();
      });
      return;
    }
    if (this.role !== "floor") return;

    const savedWings = readJson(WING_REPOS_STORE);
    if (!shared("office.wingRepos") && savedWings && typeof savedWings === "object") setShared("office.wingRepos", savedWings);
    this.wingReposSaved = JSON.stringify(savedWings || {});

    const savedArchive = readJson(ARCHIVE_STORE);
    if (!Array.isArray(shared("office.archive")) && Array.isArray(savedArchive)) setShared("office.archive", archiveList(savedArchive));
    this.savedArchive = JSON.stringify(archiveList(savedArchive));

    const lounge = readJson(LOUNGE_STORE);
    if (lounge && Number.isFinite(lounge.w)) this.loungeW = lounge.w;
    const castSaved = readJson(CAST_STORE);
    const seatSaved = readJson(SEAT_STORE);
    if (castSaved && typeof castSaved === "object") this.casts = castSaved;
    if (seatSaved && typeof seatSaved === "object") this.seats = seatSaved;
    const sinceSaved = readJson(SINCE_STORE);
    if (sinceSaved && sinceSaved.day === dayKey() && sinceSaved.entries) this.since = sinceSaved.entries;
    this.clocks = new Clocks();
    const punch = readJson(PUNCH_STORE);
    if (punch && punch.day === dayKey() && punch.snapshot) this.clocks.restore(punch.snapshot);
    // A desk to open the card on at start (screenshots).
    if (typeof given.selected === "string") this.selected = given.selected;
    // Demo floor: made-up people, nothing read or sent (see source.js).
    setShared("office.demo", given.demo === true);
    setShared("office.allowSend", given.send === true && given.demo !== true);
    // What happens to a helper started against its parent's permissions:
    // "show" (flag it, the default) or "end" (stop and remove it).
    setShared("office.enforce", given.enforce === "end" ? "end" : "show");
    if (given.demo === true) {
      for (const [address, read] of Object.entries(DEMO_READS.heads)) this.heads.set(address, { gauge: read.gauge, askFp: read.ask ? read.ask.fp : null, ask: read.ask || null });
      for (const [address, label] of Object.entries(DEMO_READS.commands)) this.commands.set(address, label);
      for (const [cwd, counts] of Object.entries(DEMO_READS.dirt)) this.dirt.set(cwdKey(null, cwd), counts);
    }
    cx.timer.every(2000, (cx2) => this.tick(cx2));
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
    cx.spawn(async (cx2) => {
      await this.refreshSlow();
      this.publish();
      cx2.notify();
    });
  }

  async close() {
    if (this.role === "floor") this.persist();
  }

  // on_size_change reports window points; the office draws in the app's
  // zoomed points, so at zoom 1.2 the floor would look 20% bigger than it
  // is (and people placed from its height would float off the lounge).
  resized(size, cx) {
    let zoom = 1;
    try {
      const z = Number(settings()?.zoom);
      if (Number.isFinite(z) && z > 0.3 && z < 4) zoom = z;
    } catch {
      /* no settings: assume 1 */
    }
    const width = Math.round((size?.width || 0) / zoom);
    const height = Math.round((size?.height || 0) / zoom);
    if (!width || !height || (width === this.width && height === this.height)) return;
    this.width = width;
    this.zoom = zoom;
    this.height = height;
    cx.notify();
  }

  // Everyone with a desk: agents and plain terminals.
  everyone() {
    return withShells(agents(), panes(), spaces());
  }

  ensure() {
    const list = this.everyone();
    const addresses = list.map((a) => a.address).filter(Boolean);
    this.casts = assignCasts(addresses, this.casts || {});
    const bySpace = new Map();
    for (const agent of list) {
      if (!agent?.address) continue;
      if (!bySpace.has(agent.space)) bySpace.set(agent.space, []);
      bySpace.get(agent.space).push(agent.address);
    }
    this.seats = assignSeats(bySpace, this.seats || {}).saved;
    const now = Date.now();
    const since = { ...(this.since || {}) };
    for (const agent of list) {
      if (!agent?.address) continue;
      const status = officeStatus(agent.status);
      const prev = since[agent.address];
      if (!prev || prev.status !== status) since[agent.address] = { status, at: now, assumed: !prev };
    }
    this.since = since;
  }

  // During tick() the people are built once and shared by every step
  // (this.tickPeople); anywhere else, including async steps the tick
  // started, they are built fresh.
  peopleNow() {
    if (this.tickPeople) return this.tickPeople;
    this.ensure();
    return buildPeople({
      agents: this.everyone(),
      spaces: spaces(),
      panes: panes(),
      casts: this.casts,
      seats: this.seats,
      since: this.since,
      dirt: this.dirt,
      heads: this.heads,
      commands: this.commands,
      now: Date.now(),
      parents: parentMap(terminals()),
    });
  }

  floorModel() {
    const hidden = archivedIds(shared("office.archive"));
    const all = this.peopleNow().filter((person) => !hidden.has(person.space));
    const query = typeof shared("office.filter") === "string" ? shared("office.filter") : "";
    const status = typeof shared("office.status") === "string" ? shared("office.status") : "";
    const visible = all.filter((person) => matches(person, query, status));
    // The floor shows every wing that is not archived, in Herdr's order: each
    // wing's strip, its repos, their worktrees, and the desks in each (wings.js).
    const shownWings = spaces().filter((s) => !hidden.has(s.id));
    const repoInfo = look("office.repos") && typeof look("office.repos") === "object" ? look("office.repos") : {};
    const fold = new Set(Array.isArray(shared("office.repoFold")) ? shared("office.repoFold") : []);
    const wingFold = new Set(Array.isArray(look("office.wingFold")) ? look("office.wingFold") : []);
    let groups = [];
    // Each wing keeps its colour by its place in Herdr's list, so archiving one
    // does not repaint the others.
    const allSpaces = spaces();
    const lounging = (p) => p.status === "idle" || p.status === "done";
    for (const wing of shownWings) {
      const tint = wingTint(allSpaces.findIndex((s) => s.id === wing.id));
      const mine = visible.filter((p) => p.space === wing.id);
      // A folded wing is only its strip, unless someone in it needs you.
      if (wingFold.has(wing.id) && !mine.some((p) => p.status === "blocked")) {
        const head = wingGroups(wing, mine, repoInfo, look("office.wingRepos"), { folded: fold, filtered: !!query || !!status, tint })[0];
        const summary = { working: 0, idle: 0, blocked: 0 };
        for (const p of mine) summary[p.status === "working" ? "working" : p.status === "blocked" ? "blocked" : "idle"] += 1;
        // Its desks are folded away, but idle and done people still sit in the lounge.
        groups.push({ ...head, folded: true, summary, people: mine.filter(lounging) });
        continue;
      }
      const own = wingGroups(wing, visible.filter((p) => p.space === wing.id), repoInfo, look("office.wingRepos"), {
        folded: fold,
        filtered: !!query || !!status,
        tint,
      });
      // Only the wing's strip: no repos yet, nobody in it.
      if (own.length <= 1) own.push({ id: wing.id, name: "NO REPOS YET", meta: "+ Add repo above to give this wing a room", tint: REPO_RUG, people: [] });
      groups.push(...own);
    }
    // A folded repo wing is one strip: its people are off the floor until it opens.
    const foldedOut = new Set(groups.filter((g) => g.kind === "repo" && g.folded).flatMap((g) => g.people.map((p) => p.address)));
    if (foldedOut.size) {
      for (const g of groups) if (g.kind === "repo" && g.folded) { g.alcoveCount = g.alcoves.length; g.alcoves = []; g.people = g.people.filter(lounging); }
    }
    if (!groups.length) groups.push({ id: "", name: "NO WINGS YET", tint: null, people: [] });
    const onFloor = new Set(groups.flatMap((g) => g.people.map((p) => p.address)));
    const selected = all.find((person) => person.address === this.selected) || null;
    const shift = selected && this.clocks ? this.clocks.desk(selected.address) : null;
    setAgentOrder(visible.map((person) => person.address));
    return {
      all,
      visible: visible.filter((p) => onFloor.has(p.address)),
      groups,
      selected,
      shift,
      allowSend: shared("office.allowSend") === true,
      helpers: this.helperMap(),
      enforce: shared("office.enforce") === "end" ? "end" : "show",
      tickets: layoutOptions().tickets === false ? null : ticketView(this.ticketStore(), all, Date.now()),
    };
  }

  tick(cx) {
    this.tickPeople = null;
    this.tickPeople = this.peopleNow();
    try {
      this.tickSteps(cx);
    } finally {
      this.tickPeople = null;
    }
  }

  tickSteps(cx) {
    if (this.clocks) {
      this.clocks.observe(this.tickPeople.map((person) => ({
        id: person.id,
        status: person.clockStatus,
        since: person.since,
      })));
    }
    this.ticks += 1;
    this.sweepArchive();
    this.nameHires();
    this.nameSpaces();
    if (this.ticks % 15 === 0) this.persist();
    this.publish();
    this.readBlocked(cx);
    this.watchHelpers(cx);
    this.applyHelperDefault(cx);
    this.watchHome();
    this.autoPromote();
    this.watchClaude(cx);
    if (this.ticks % 2 === 0) this.readCommands(cx);
    this.readTickets(cx);
    this.watchFinished();
    // Again at once when a space opens, closes or moves folder (a new worktree).
    const ps = panes();
    const where = spaces().map((sp) => `${sp.id}=${sp.machine || ""}:${spacePlace(sp, ps) || ""}`).join("|")
      + "#" + ps.map((p) => p.cwd || "").join("|") + "#" + JSON.stringify(shared("office.wingRepos") || {});
    const wingNow = JSON.stringify(shared("office.wingRepos") || {});
    if (wingNow !== this.wingReposSaved) { this.wingReposSaved = wingNow; writeJson(WING_REPOS_STORE, shared("office.wingRepos") || {}); }
    if (this.ticks % 15 === 1 || where !== this.repoWhere) this.readRepos(cx);
    if (!this.readingRepos || where === this.repoWhere) this.repoWhere = where;
    if (this.ticks % 15 === 2) this.readCostToday();
    if (this.ticks % 15 === 0) {
      cx.spawn(async (cx2) => {
        await this.refreshSlow();
        this.publish();
        cx2.notify();
      });
    }
    // Redraw only when what the floor shows changed, or every 10 s for the
    // lounge's errands and the durations (Animations: Full redraws every tick).
    // Everything that reads in the background notifies on its own as well.
    const sig = motion() !== "full" ? this.floorSignature() : null;
    if (sig === null || sig !== this.floorSig || this.ticks - (this.floorSigTick || 0) >= 5) {
      this.floorSig = sig;
      this.floorSigTick = this.ticks;
      cx.notify();
    }
  }

  // What the floor draws, minus the clock: people (without statusMs, which
  // grows every tick) and the shared state the floor model reads.
  floorSignature() {
    try {
      const people = this.peopleNow().map(({ statusMs, ...rest }) => rest);
      return JSON.stringify([
        people,
        shared("office.archive"), shared("office.filter"), shared("office.status"),
        shared("office.repoFold"), shared("office.wingRepos"), shared("office.shutter"),
        look("office.repos"), look("office.wingFold"), look("office.claude"),
        spaces(), layoutOptions(), this.ticketsSaved, this.selected, this.drill,
      ]);
    } catch {
      return null;
    }
  }

  publish() {
    const people = this.peopleNow();
    const meta = {};
    for (const person of people) {
      meta[person.address] = {
        files: person.dirt ? person.dirt.files : null,
        conflicts: person.dirt ? person.dirt.conflicts : null,
        used: person.head ? person.head.used : null,
        model: person.model || null,
        branch: person.branch || null,
        dir: person.dir || "",
      };
    }
    // setShared repaints every copy of every mod, so only on a change.
    this.share("office.meta", meta);
    this.share("office.cast", { ...this.casts });
    const blocked = people.filter((person) => person.status === "blocked").length;
    const name = brandNow({}).title;
    const title = blocked ? `${name} · ${blocked} need you` : `${name} · ${people.length} desks`;
    if (title !== this.title) {
      this.title = title;
      setWindowTitle(title);
      setBadge(blocked ? String(blocked) : null);
    }
  }

  share(key, value) {
    const text = JSON.stringify(value);
    if (!this.sharedText) this.sharedText = {};
    if (this.sharedText[key] === text) return;
    this.sharedText[key] = text;
    setShared(key, value);
  }

  persist() {
    if (checking()) return;
    writeJson(CAST_STORE, this.casts || {});
    writeJson(SEAT_STORE, this.seats || {});
    writeJson(SINCE_STORE, { day: dayKey(), entries: this.since || {} });
    if (this.clocks) writeJson(PUNCH_STORE, { day: dayKey(), snapshot: this.clocks.snapshot() });
  }

  render() {
    // The office's palette follows Herdr's theme (themes/jazz.json keeps the
    // tuned Jazz look; any other theme is derived from its named colours).
    try { applyTheme(theme()); } catch { /* keep the last palette */ }
    // Padding under the panes, as wide as the gaps beside them.
    if (this.role === "foot") return div().size_full().bg(C.bg);
    // Only the floor shrinks to fit; every other view is drawn at K.
    if (this.role !== "floor") setScale(K);
    if (this.role === "header") return drawHeader(this);
    if (this.role === "claude") return drawClaude(this);
    if (this.role === "rail") return drawRail(this);
    if (this.role === "pane") return drawPane(this);
    if (this.role === "hire") return drawHire(this);
    if (this.role === "standup") return drawStandup(this);
    if (this.role === "spaces") return drawSpaces(this);
    if (this.role === "sforg") return drawOrgPicker(this);
    if (this.role === "prune") return drawPrune(this);
    if (this.role === "desks") return drawDesks(this);
    if (this.role === "roommenu") return drawRoomMenu(this);
    if (this.role === "diffbar") return drawDiffBar(this);
    if (this.role === "ticketmenu") return drawTicketMenu(this);
    if (this.role === "ticketadd") return drawTicketAdd(this);
    if (this.role === "brand") return drawBrandEditor(this);
    if (this.role === "jira") return drawJiraEditor(this);
    if (this.role === "addrepo") return drawAddRepo(this);
    // jazz-office.card (from the rail copy): open the card for an agent.
    const want = shared("office.cardFor");
    if (want && want.at && want.at !== this.cardSeen) {
      this.cardSeen = want.at;
      if (Date.now() - want.at < 5000 && want.address) {
        // A helper without a desk opens drilled in from its parent's card.
        const own = this.peopleNow().some((p) => p.address === want.address);
        if (!own && want.parent) { this.selected = want.parent; this.drill = want.address; }
        else { this.selected = want.address; this.drill = null; }
      }
    }
    this.model = this.floorModel();
    return drawFloor(this.model, this);
  }
}

// The Office's methods live in office/*.js, one file per area.
mix(Office, Commands, Feeds, Tickets, Brand, LayoutOptions, Repos, Diff, Drag, Helpers, ClaudeFeed, Hire, Spaces, AgentActions, Perms, Home, SfOrg, Prune);
