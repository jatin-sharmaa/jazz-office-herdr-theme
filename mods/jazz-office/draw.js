// The office's draw functions, split by area into draw/*.js. This file only
// re-exports them, so imports of "./draw.js" keep working.
// First: scales this mod's builders (see scale.js).
import "./scale.js";

export { TITLE, TAGLINE, drawHeader } from "./draw/header.js";
export { drawClaude } from "./draw/strip.js";
export { drawSpaces, drawRoomMenu, drawDesks, drawDiffBar, drawTicketMenu, drawBrandEditor, drawTicketAdd, drawHire, drawAddRepo, drawStandup } from "./draw/popups.js";
export { drawRail, drawPane } from "./draw/rail.js";
export { drawFloor } from "./draw/floor.js";
