// Tickets: the store, the ticket menu and add popup, Jira, panel toggles.
import { demoOn, look } from "../core/source.js";
import { shared, setShared, checking, readTextFile, appHome, openOverlay, notify, layoutOptions, exec } from "herdr";
import { validStore, emptyStore, TICKET_STORE, ingest, addTickets, changeTicket, ticketKeys } from "../integrations/tickets.js";
import { jiraNow, loadJira, openJiraUrl, openJiraEditor } from "../integrations/jira.js";
import { readJson, writeJson } from "./store.js";
import { setLayoutOption } from "./layout.js";

export class Tickets {
  // ---- Tickets panel ------------------------------------------------------

  ticketStore() {
    return validStore(look("office.tickets")) || emptyStore();
  }

  ticketOf(key) {
    return key ? this.ticketStore().tickets[key] || null : null;
  }

  saveTickets(store) {
    setShared("office.tickets", store);
  }

  // Floor copy: load the kept store once, fold in new hook lines, and keep
  // the store in local storage whenever it changes (popups change it too).
  readTickets(cx) {
    if (this.readingTickets || demoOn() || checking()) return;
    if (!validStore(shared("office.tickets"))) this.saveTickets(validStore(readJson(TICKET_STORE)) || emptyStore());
    this.readingTickets = true;
    cx.spawn(async (cx2) => {
      try {
        const text = await readTextFile(`${appHome()}/data/office-tickets.jsonl`);
        const store = this.ticketStore();
        // Parse the hook file only when it (or what the store has seen) changed.
        const key = `${store.seen || 0}:${text}`;
        if (key !== this.ticketsRead) {
          const next = ingest(store, text);
          if (next !== store) this.saveTickets(next);
          this.ticketsRead = `${(next.seen || 0)}:${text}`;
        }
      } catch {
        // No file yet: nothing mentioned.
      } finally {
        this.readingTickets = false;
      }
      const now = JSON.stringify(this.ticketStore());
      if (now !== this.ticketsSaved) {
        writeJson(TICKET_STORE, JSON.parse(now));
        this.ticketsSaved = now;
      }
      cx2.notify();
    });
  }

  openTicketMenu(key) {
    if (demoOn()) return;
    openOverlay({ mod: "jazz-office", props: { role: "ticketmenu", key }, kind: "popup", width: 280, frame: "none" });
  }

  openTicketAdd() {
    if (demoOn()) return;
    openOverlay({ mod: "jazz-office", props: { role: "ticketadd" }, kind: "popup", width: 280, frame: "none" });
  }

  addTicketText(text) {
    const before = this.ticketStore();
    const next = addTickets(before, text, Date.now());
    if (next === before) {
      notify({ title: "No ticket key found", body: "Type a key like PROJ-123.", level: "warning" });
      return;
    }
    this.saveTickets(next);
    this.closePicker();
  }

  renameTicket(key, name) {
    const label = String(name || "").trim();
    this.saveTickets(changeTicket(this.ticketStore(), key, { label: label || null }));
    this.closePicker();
  }

  setTicket(key, change, close = true) {
    this.saveTickets(changeTicket(this.ticketStore(), key, change));
    if (close) this.closePicker();
  }

  // No site set (jira.js): ask for one, then open the ticket.
  async openJira(key) {
    if (!ticketKeys(key).length) return;
    const j = jiraNow() || (shared("office.jira") === undefined ? await loadJira() : null);
    this.closePicker();
    if (j) openJiraUrl(j.base, key);
    else if (!demoOn()) openJiraEditor(key);
  }

  // Bulk remove: drop every ticket but keep `seen`, so hook lines already read
  // don't bring them back. New mentions still add tickets.
  clearTickets() {
    const store = this.ticketStore();
    this.saveTickets({ seen: store.seen || 0, tickets: {} });
    this.ticketsClearArmed = 0;
  }

  // Tickets on or off is the layout option `tickets` (Settings > Look).
  toggleTickets() {
    setLayoutOption("tickets", layoutOptions().tickets === false);
  }

  toggleParked() {
    setShared("office.ticketsParked", shared("office.ticketsParked") !== true);
  }

  // The DONE list under the open tickets, folded by default.
  toggleDoneList() {
    setShared("office.ticketsDone", shared("office.ticketsDone") !== true);
  }

  // The pull request that marked a ticket done.
  openPr(url) {
    this.closePicker();
    if (demoOn() || typeof url !== "string" || !/^https?:\/\/\S+\/pull\/\d+$/.test(url)) return;
    exec("open", [url]).catch(() => {});
  }
}
