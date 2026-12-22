// Local storage keys and JSON helpers shared by the Office's methods.

export const PUNCH_STORE = "office.punch.v1";
export const SINCE_STORE = "office.since.v1";
export const CAST_STORE = "office.cast.v1";
export const SEAT_STORE = "office.seats.v1";
export const CATALOG_STORE = "office.catalog.v1";
export const LOUNGE_STORE = "office.lounge.v1";
export const GRANT_STORE = "office.grants.v1";
export const HOME_STORE = "office.homeTold.v1";
// The open split, so Collapse can put it back. The collapsed height itself
// is a layout click (Herdr keeps those), not this file. The rail copy writes
// it: local storage is per mod props, and the button lives on the rail.
export const FLOOR_STORE = "office.floor.v1";
export const ARCHIVE_STORE = "office.archive.v1";
// Per-terminal Claude cost baselines for the header's TODAY figure.
export const COST_STORE = "office.cost.v1";

export function readJson(key) {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function writeJson(key, value) {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* the day book is a convenience, not a record */
  }
}
