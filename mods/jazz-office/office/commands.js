// jazz-office.<command>, from the palette, keys.json or a toast's action.
import { spaces, demoOn } from "../core/source.js";
import { setShared, focused, shared } from "herdr";
import { openJiraEditor } from "../integrations/jira.js";
import { chatWanted } from "./chat.js";
import { openUpdate } from "./update.js";

export class Commands {
  // jazz-office.<command>, from the palette, keys.json or a toast's action.
  command(command) {
    const active = spaces().find((s) => s.active) || null;
    if (command === "floor") this.toggleFloor();
    else if (command === "terminalSide") this.chooseTerminalSide(this.terminalSideNow() === "right" ? "bottom" : "right");
    else if (command === "tickets") this.toggleTickets();
    else if (command === "lounge") this.toggleLounge();
    else if (command === "shutter") this.toggleShutter();
    else if (command === "ticketsClear") this.clearTickets();
    else if (command === "hire") this.openHire(active?.id || null, null, true);
    else if (command === "standup") this.openStandup();
    else if (command === "diffFocused") this.diffFocused();
    else if (command === "chat") { if (chatWanted()) this.chatShowTerminal(); else this.chatShowChat(); }
    // Fake office (source.js demo data) for screenshots: nothing real shows.
    else if (command === "demo") setShared("office.demo", !demoOn());
    else if (command === "rename") this.openBrandEditor();
    else if (command === "jira") openJiraEditor();
    else if (command === "setup") this.showSetup();
    // The update toast and the header chip; updateCheck (palette) reads GitHub now.
    else if (command === "update") openUpdate(false);
    else if (command === "updateCheck") openUpdate(true);
    else if (command === "card") {
      let address = null;
      try { address = focused()?.terminal || null; } catch { address = null; }
      if (address) setShared("office.cardFor", { address, at: Date.now() });
    }
    else if (command === "homeNext") this.homeNext();
    else if (command === "homeYes") this.homeYes();
    else if (command === "org") this.openOrgPicker();
    else if (command === "orgOpen") this.openDefaultOrg();
    else if (command === "prune" && this.pruneRepo) this.openPrune(this.pruneRepo.root, this.pruneRepo.machine);
    else if (command === "diffLast") {
      const d = shared("office.diffLast");
      if (d && d.path) this.openDiff(d.machine ?? null, d.path, d.branch || null);
    }
  }
}
