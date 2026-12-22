// Archived spaces. Archiving puts a space's tabs away (tab.settle) and the
// office stops drawing it; its terminals keep running, so restoring it brings
// everything back as it was. After ARCHIVE_DAYS the floor closes it for good.
//
// The list is shared state ("office.archive": [{ id, name, at }]) so the
// picker popup and the floor agree; the floor keeps it in local storage.
// These helpers are pure: the caller passes the list, spaces and the time.

export const ARCHIVE_DAYS = 30;
const DAY_MS = 86400000;

export function archiveList(value) {
  return Array.isArray(value) ? value.filter((e) => e && typeof e.id === "string" && Number.isFinite(e.at)) : [];
}

export function archivedIds(list) {
  return new Set(archiveList(list).map((e) => e.id));
}

export function withArchived(list, space, now) {
  const rest = archiveList(list).filter((e) => e.id !== space.id);
  return [...rest, { id: space.id, name: space.name || "", at: now }];
}

export function without(list, id) {
  return archiveList(list).filter((e) => e.id !== id);
}

// Whole days until it is deleted, never below 0.
export function daysLeft(entry, now) {
  return Math.max(0, Math.ceil((entry.at + ARCHIVE_DAYS * DAY_MS - now) / DAY_MS));
}

// How long to wait before trying an expired close again.
export const RETRY_MS = 60000;

// What the floor should do this tick:
// - wake: an agent there needs you, so it comes back. This wins over expiry.
// - expire: past the limit, all its tabs still put away: close it now. The
//   entry stays (marked `closing`) until the space is really gone, so a close
//   that fails is tried again after RETRY_MS.
// - deleted: a space we were closing is gone, so it is safe to say so.
// - keep: the list that remains. Spaces gone for other reasons drop out, and
//   so does an expired entry whose space has a tab showing again: that is not
//   the space that was archived any more, so it is never closed.
export function sweep(list, spaces, agents, now) {
  const live = new Map((spaces || []).map((s) => [s.id, s]));
  const asking = new Set((agents || []).filter((a) => a.status === "blocked").map((a) => a.space));
  const expire = [];
  const wake = [];
  const deleted = [];
  const keep = [];
  for (const entry of archiveList(list)) {
    const space = live.get(entry.id);
    if (!space) {
      if (entry.closing) deleted.push(entry);
      continue;
    }
    if (asking.has(entry.id)) wake.push(entry);
    else if (now < entry.at + ARCHIVE_DAYS * DAY_MS) keep.push(entry);
    else if (!(space.tabs || []).every((t) => t.settled)) continue;
    else if (entry.closing && now - entry.closing < RETRY_MS) keep.push(entry);
    else {
      const closing = { ...entry, closing: now };
      expire.push(closing);
      keep.push(closing);
    }
  }
  return { expire, wake, deleted, keep };
}
