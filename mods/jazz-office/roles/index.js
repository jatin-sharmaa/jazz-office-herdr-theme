// Every role the Office view plays (props.role in layouts/jazz-office.json and
// in the popups the office opens). Each copy of the view has one role:
//   setup(view, given, cx): fields and inputs; runs under herdr-app check too.
//   start(view, given, cx): timers and reads; skipped under herdr-app check.
//   draw(view): what it shows. The floor has no draw here: render() builds
//   its model (and an unknown role is drawn as the floor).
import { drawHeader } from "../draw/header.js";
import { drawClaude } from "../draw/strip.js";
import { drawRail, drawPane } from "../draw/rail.js";
import { drawSpaces, drawDesks, drawRoomMenu, drawTicketMenu } from "../draw/menus.js";
import { drawHire } from "../draw/hire.js";
import { drawStandup } from "../draw/standup.js";
import { drawTicketAdd, drawBrandEditor, drawAddRepo } from "../draw/editors.js";
import { drawDiffBar } from "../draw/diffbar.js";
import { drawOrgPicker } from "../draw/sforg.js";
import { drawPrune } from "../draw/prune.js";
import { drawChat } from "../draw/chat.js";
import { drawUpdate } from "../draw/update.js";
import { startUpdatePopup } from "../office/update.js";
import { drawJiraEditor } from "../integrations/jira.js";
import { setupFloor, startFloor } from "./floor.js";
import { startHeader, startClaude, setupRail, startRail, setupChat, startChat } from "./bars.js";
import { setupStandup, startStandup, setupHire, startHire, setupTicketField, setupBrand, setupJira, setupAddRepo, startDiffBar } from "./dialogs.js";

export const ROLES = {
  floor: { setup: setupFloor, start: startFloor },
  header: { start: startHeader, draw: drawHeader },
  claude: { start: startClaude, draw: drawClaude },
  rail: { setup: setupRail, start: startRail, draw: drawRail },
  pane: { draw: drawPane },
  chat: { setup: setupChat, start: startChat, draw: drawChat },
  hire: { setup: setupHire, start: startHire, draw: drawHire },
  standup: { setup: setupStandup, start: startStandup, draw: drawStandup },
  spaces: { draw: drawSpaces },
  sforg: { setup: (view) => view.initOrgPicker(), draw: drawOrgPicker },
  prune: { setup: (view, given, cx) => view.initPrune(given, cx), draw: drawPrune },
  desks: { draw: drawDesks },
  roommenu: { draw: drawRoomMenu },
  diffbar: { start: startDiffBar, draw: drawDiffBar },
  ticketmenu: { setup: setupTicketField, draw: drawTicketMenu },
  ticketadd: { setup: setupTicketField, draw: drawTicketAdd },
  brand: { setup: setupBrand, draw: drawBrandEditor },
  jira: { setup: setupJira, draw: drawJiraEditor },
  addrepo: { setup: setupAddRepo, draw: drawAddRepo },
  update: { start: startUpdatePopup, draw: drawUpdate },
};
