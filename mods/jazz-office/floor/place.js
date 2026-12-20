// Where everybody stands. Pixels, from the floor's measured size.
//
// Working agents sit at their home desk. Idle ones go to the coffee or the
// couch, and so do done ones (the shipped board counts them). Blocked ones come to the front
// with a raised hand. Unsure ones stand by the bookshelf. The desk stays put.

import { errands, ROUND_MS } from "./wander.js";
import { fnv } from "../core/text.js";

const GAP = 12;
// Centre-to-centre distance between people on the couch.
const LOUNGE_STEP = 76;
// How far the couch sits above the floor's bottom edge.
export const COUCH_BOTTOM = 12;
const SLOT_W = 196;
// Room above the first desk row for the rug's name, clear of a focus frame.
const RUG_HEAD = 40;
const SLOT_H = 148;

function poseFor(status) {
  if (status === "blocked") return "hand";
  if (status === "idle" || status === "unsure") return "doze";
  return "sit";
}

function placeKind(status) {
  if (status === "blocked") return "front";
  if (status === "idle") return "lounge";
  if (status === "done") return "lounge";
  if (status === "unsure") return "shelf";
  return "desk";
}

export const LOUNGE_MIN = 150;
export const loungeMax = (w) => Math.round(Math.max(LOUNGE_MIN, Math.min(460, w * 0.45)));

// A person token is 108 wide; the body is about 58 wide in its middle and
// the token about 90 tall with its name tag. Spots are the token's top-left.
const PERSON_W = 108;
const PERSON_H = 90;
const SPACING = 76; // centre-to-centre, so bodies and name tags never touch

// Small deterministic RNG, so the same lounge gets the same spots every
// render and nobody jumps.
function rng(seed) {
  let x = (seed >>> 0) || 1;
  return () => {
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    return x / 4294967296;
  };
}

// Random-looking but evenly spaced spots on the lounge floor, above the couch
// and clear of the furniture. Best-candidate sampling: each new spot is the
// candidate farthest from everything placed so far, and it is only kept if
// it is at least SPACING away. Returns them in placement order.
export function scatterSpots(band, top, want = 12) {
  // band.x/band.w: the lounge's horizontal extent. band.y..top: the range of
  // the token's bottom edge, measured up from the floor's bottom.
  const x0 = band.x - 22;
  const x1 = band.x + band.w - PERSON_W + 22;
  const y0 = band.y;
  const y1 = top - PERSON_H;
  if (x1 < x0 || y1 < y0) return [];
  const rand = rng(Math.round(band.w) * 7919 + Math.round(y1 - y0) * 104729 + 17);
  const placed = [];
  for (let n = 0; n < want; n += 1) {
    let best = null;
    for (let c = 0; c < 60; c += 1) {
      const x = x0 + rand() * (x1 - x0);
      const y = y0 + rand() * (y1 - y0);
      const d = placed.reduce((m, p) => Math.min(m, Math.hypot(x - p.x, y - p.y)), Infinity);
      if (!best || d > best.d) best = { x, y, d };
    }
    if (!best || best.d < SPACING) break;
    placed.push(best);
  }
  return placed.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
}

// A repo wing: a header strip, then one alcove per checkout, side by side
// (wrapping when the floor is narrow), each with its own desks. Folded, it is
// only the strip. Desks are also listed on the rug, so seating works as in
// any room.
export const REPO_HEAD = 44;
// The wing's own strip above its repo rooms (wings.js): name, counts, actions.
export const WING_HEAD = 40;
export const REPO_FOLDED_H = 46;
export const ALCOVE_HEAD = 50;
const ALCOVE_PAD = 12;
// An empty worktree is one slim strip under its head: "Empty desk · Hire here".
export const ALCOVE_EMPTY_H = 34;
const ALCOVE_GAP = 10;

function repoRug(group, x, y, w) {
  const rug = {
    kind: "repo", last: true, bottomRow: false, id: group.id, key: group.key, name: group.name, root: group.root,
    space: group.space, machine: group.machine ?? null, people: (group.people || []).length,
    tint: group.tint, folded: !!group.folded, summary: group.summary, count: group.alcoveCount ?? (group.alcoves || []).length,
    x, y, w, h: REPO_FOLDED_H, desks: [], alcoves: [], seat: null,
  };
  const alcoves = group.alcoves || [];
  if (rug.folded || !alcoves.length) return rug;
  const innerW = w - ALCOVE_PAD * 2;
  const minW = SLOT_W + 24;
  const per = Math.max(1, Math.min(alcoves.length, Math.floor((innerW + ALCOVE_GAP) / (minW + ALCOVE_GAP))));
  const aw = Math.floor((innerW - ALCOVE_GAP * (per - 1)) / per);
  const slotCols = Math.max(1, Math.floor((aw - 16) / SLOT_W));
  let ay = y + REPO_HEAD;
  for (let i = 0; i < alcoves.length; i += per) {
    const row = alcoves.slice(i, i + per);
    const rows = Math.max(...row.map((a) => (a.people.length ? Math.ceil(a.people.length / slotCols) : 0)));
    const ah = ALCOVE_HEAD + (rows ? rows * SLOT_H + 4 : ALCOVE_EMPTY_H);
    row.forEach((a, c) => {
      const ax = x + ALCOVE_PAD + c * (aw + ALCOVE_GAP);
      const desks = a.people.map((person, n) => ({
        address: person.address,
        x: ax + 8 + (n % slotCols) * SLOT_W,
        y: ay + ALCOVE_HEAD + Math.floor(n / slotCols) * SLOT_H,
        w: SLOT_W,
        h: SLOT_H,
      }));
      rug.desks.push(...desks);
      rug.alcoves.push({ id: a.id, space: a.space, machine: a.machine ?? null, top: a.top, info: a.info, empty: !a.people.length, x: ax, y: ay, w: aw, h: ah, desks });
    });
    ay += ah + ALCOVE_GAP;
  }
  rug.h = ay - ALCOVE_GAP + ALCOVE_PAD - y;
  return rug;
}

export function layoutFloor({ width, height, groups, loungeW: wanted, loungeSeats = null, wander = null, tickets = false, snug = false, lounge: loungeMode = "compact", reserve = 0 }) {
  const w = Math.max(720, Math.round(width || 1200));
  const h = Math.max(320, Math.round(height || 460));
  // The person can drag the lounge wider or narrower (see draw.js); otherwise
  // about a sixth of the floor.
  // The left column: a compact lounge on top, the Tickets panel (tickets.js)
  // under it. Wide enough for ticket cards while the panel is open.
  const dragged = Number.isFinite(wanted)
    ? Math.round(Math.min(loungeMax(w), Math.max(LOUNGE_MIN, wanted)))
    : Math.round(Math.min(230, Math.max(176, w * 0.17)));
  // Lounge hidden (layout option): idle agents doze at their own desks, and
  // with Tickets off too the left column goes away entirely.
  const loungeOff = loungeMode === "hidden";
  const columnOff = loungeOff && tickets !== true;
  const loungeW = columnOff ? 0 : tickets === true ? Math.max(dragged, 240) : dragged;
  const frontH = 132;
  const workX = columnOff ? GAP : GAP + loungeW + GAP;
  // Snug: the terminal sits right beside the floor, with its own padding,
  // so the floor keeps no margin on its right (draw.js uses 12 + rightPad).
  // `reserve`: room kept free on the right (the drawer card).
  const rightPad = (snug ? -GAP : 0) + Math.max(0, reserve);
  const workW = Math.max(280, w - workX - GAP - rightPad);
  const list = Array.isArray(groups) && groups.length ? groups : [{ id: "", name: "office", tint: null, people: [] }];

  // Each wing's rooms sit in a grid under its strip: up to three columns,
  // each at least CELL_MIN wide. A repo spans one column per checkout (so a
  // repo's worktrees stay side by side), and every row is stretched to the
  // floor's full width, shared out by span.
  const CELL_MIN = 440;
  const rugGap = 10;
  const cols = Math.max(1, Math.min(3, Math.floor((workW + rugGap) / (CELL_MIN + rugGap))));
  const spanOf = (group) => {
    if (group.kind !== "repo" || group.folded) return 1;
    const n = group.alcoveCount ?? (group.alcoves || []).length;
    return Math.max(1, Math.min(cols, n));
  };

  const plainRug = (group, rugX, y, rugW) => {
    const slotCols = Math.max(1, Math.floor((rugW - 28) / SLOT_W));
    const rows = Math.max(1, Math.ceil(Math.max(1, group.people.length) / slotCols));
    const desks = group.people.map((person, i) => ({
      address: person.address,
      x: rugX + 18 + (i % slotCols) * SLOT_W,
      y: y + RUG_HEAD + Math.floor(i / slotCols) * SLOT_H,
      w: SLOT_W,
      h: SLOT_H,
    }));
    const seatI = group.people.length;
    const seat = {
      space: group.id,
      spaceName: group.name,
      x: rugX + 18 + (seatI % slotCols) * SLOT_W,
      y: y + RUG_HEAD + Math.floor(seatI / slotCols) * SLOT_H,
      w: SLOT_W,
      h: SLOT_H,
    };
    return { last: false, bottomRow: false, id: group.id, name: group.name, meta: group.meta || "", tint: group.tint,
      x: rugX, y, w: rugW, h: RUG_HEAD + rows * SLOT_H + 8, desks, seat };
  };

  const rugs = [];
  let y = GAP;
  let lastRowY = GAP;
  let lastRowH = 0;
  // Each wing is framed: its strip and its rooms, the rooms inset by WING_PAD.
  const WING_PAD = 10;
  let wing = null;
  const inset = () => (wing ? WING_PAD : 0);
  // Lay one packed row out across the full width.
  const placeRow = (row) => {
    if (!row.length) return;
    const total = row.reduce((s, g) => s + spanOf(g), 0);
    const pad = inset();
    const free = workW - pad * 2 - rugGap * (row.length - 1);
    let x = workX + pad;
    let rowH = 0;
    row.forEach((group, i) => {
      const last = i === row.length - 1;
      const w = last ? workX + workW - pad - x : Math.floor((free * spanOf(group)) / total);
      const rug = group.kind === "repo" ? repoRug(group, x, y, w) : plainRug(group, x, y, w);
      rug.last = last;
      rug.inset = pad;
      rugs.push(rug);
      rowH = Math.max(rowH, rug.h);
      x += w + rugGap;
    });
    lastRowY = y;
    lastRowH = rowH;
    y += rowH + rugGap;
  };
  let row = [];
  let used = 0;
  const flush = () => { placeRow(row); row = []; used = 0; };
  // Close the open wing's frame below its last row.
  const closeWing = () => {
    flush();
    if (!wing) return;
    const bottom = y - rugGap + WING_PAD;
    wing.frameH = bottom - wing.y;
    lastRowY = wing.y;
    lastRowH = wing.frameH;
    y = bottom + rugGap;
    wing = null;
  };
  list.forEach((group) => {
    // The wing's strip spans the row, above its rooms.
    if (group.kind === "wing") {
      closeWing();
      wing = { kind: "wing", last: true, bottomRow: false, id: group.id, space: group.space, name: group.name,
        repoCount: group.repoCount, treeCount: group.treeCount, peopleCount: group.peopleCount,
        folded: !!group.folded, summary: group.summary || null, tint: group.tint || null,
        x: workX, y, w: workW, h: WING_HEAD, desks: [], seat: null };
      rugs.push(wing);
      lastRowY = y;
      lastRowH = WING_HEAD;
      y += WING_HEAD + rugGap;
      return;
    }
    const span = spanOf(group);
    if (used + span > cols) flush();
    row.push(group);
    used += span;
  });
  closeWing();
  y = lastRowY;
  const rowH = lastRowH;
  const rugsBottom = y + rowH;
  // The last row stretches to the floor's bottom edge, but a folded wing
  // stays one strip high.
  for (const rug of rugs) if (rug.y === y && !(rug.kind === "wing" && rug.folded)) rug.bottomRow = true;
  // Rooms in a row share its height, so the grid's cells line up.
  const rowTall = new Map();
  for (const rug of rugs) rowTall.set(rug.y, Math.max(rowTall.get(rug.y) || 0, rug.h));
  for (const rug of rugs) rug.h = rowTall.get(rug.y);
  // The floor fills its pane when everything fits; otherwise it is as tall as
  // the content and scrolls.
  // Always anchored to the bottom now: the world is at least as tall as the
  // pane (min_h_full in draw.js) and at least as tall as its content, so the
  // bottom edge is always real. Room for raised hands is only kept when
  // someone actually has one up.
  const fits = true;
  // The lounge needs room for coffee, shelf and couch; the work area for its
  // desks, plus the front row only while someone needs you.
  const anyBlocked = (list || []).some((g) => (g.people || []).some((p) => p.status === "blocked"));
  // Only as tall as what is on it, so a short floor pane does not scroll the
  // bottom-anchored couch out of view. The lounge needs its top furniture
  // (coffee and shelf, about 150), the couch and its margin, and a band of
  // floor spots when there are more loungers than couch and coffee seats.
  const loungers = (list || []).flatMap((g) => g.people || []).filter((p) => p.status === "idle" || p.status === "done").length;
  const couchSeats = Math.max(1, Math.floor((loungeW - 32) / LOUNGE_STEP));
  const overflow = Math.max(0, loungers - couchSeats - 1);
  const perRowGuess = Math.max(1, Math.floor((loungeW + 44 - PERSON_W) / SPACING) + 1);
  // The coffee machine and shelf at the top, then at least one row of open
  // floor (more for overflow), then the couch at the bottom.
  // Only the furniture and the couch are a must: the open floor between them
  // uses whatever height is left, so a short floor pane does not scroll the
  // couch out of view.
  // The lounge is only as tall as its furniture and couch; the Tickets panel
  // (or its tab) takes the rest of the column below it.
  const LOUNGE_H = loungeOff ? 0 : 150 + 64 + COUCH_BOTTOM + 30;
  const belowLounge = loungeOff ? GAP : GAP + LOUNGE_H + GAP;
  const ticketsMin = tickets === true ? 180 : tickets === "tab" && !loungeOff ? 28 : 0;
  const contentH = Math.max(belowLounge + ticketsMin + GAP, rugsBottom + (anyBlocked ? frontH : 0) + GAP);
  const lounge = { x: GAP, y: GAP, w: loungeW, h: LOUNGE_H };
  // Everything in the lounge is measured up from the world's bottom edge
  // (draw.js sets the world exactly worldH tall), so it is lifted by the
  // distance from the lounge's bottom down to the world's.
  const worldH = Math.max(contentH, h);
  const lift = loungeOff ? 0 : Math.max(0, worldH - (GAP + LOUNGE_H) - COUCH_BOTTOM);
  const couchBottom = COUCH_BOTTOM + lift;
  // The whole lounge is laid out up from the floor's bottom edge: the couch,
  // then the open floor, then the coffee machine and the bookshelf. One frame
  // for everything, so a walk from the couch to the shelf can be animated:
  // the measured pane height can overstate what is drawn, so nothing in the
  // lounge depends on it. `bottom` is the distance from the floor's bottom.
  const couch = { x: lounge.x + 12, y: lounge.y + 150, w: lounge.w - 24, h: 68, bottom: couchBottom };
  const coffee = { x: lounge.x + 14, y: lounge.y + 32, w: 58, h: 70 };
  const shelf = { x: lounge.x + lounge.w - 74, y: lounge.y + 36, w: 58, h: 96 };
  const board = { x: w - GAP - rightPad - 108, y: contentH - frontH + 18, w: 96, h: 86 };

  // The couch first, side by side, then the coffee machine, then scattered
// spots on the open floor (scatterSpots). Couch seats are
  // measured from the bottom when the floor fits its pane (the couch is pinned
  // there), and are LOUNGE_STEP apart so two people never overlap.
  const idleSpots = [];
  // Seats keep clear of the couch's arms (18 wide each end).
  const couchN = Math.max(1, Math.floor((couch.w - 40) / LOUNGE_STEP));
  const couchCenters = [];
  for (let i = 0; i < couchN; i += 1) {
    const center = Math.round(couch.x + couch.w / 2 + (i - (couchN - 1) / 2) * LOUNGE_STEP);
    couchCenters.push(center);
    idleSpots.push({ x: center - 54, y: couch.y - 8, kind: "couch", bottom: couchBottom + 2 });
  }
  // The open floor above the couch: scattered spots, spaced so nobody
  // overlaps, tall enough for everyone who will not fit on the couch or at
  // the coffee machine, and always at least one row so there is room to walk.
  const loungersN = list.flatMap((g) => g.people).filter((p) => p.status === "idle" || p.status === "done").length;
  const extra = Math.max(0, loungersN - couchN - 1);
  const perRow = Math.max(1, Math.floor((lounge.w + 44 - PERSON_W) / SPACING) + 1);
  const base = couchBottom + couch.h - 4;
  // Over the whole open floor between the couch and the furniture at the
  // top, not just a strip above the couch, so people do not cluster low.
  const underFurniture = Math.round(worldH - (lounge.y + 150));
  const bandTop = Math.max(base, underFurniture);
  const floorSpots = scatterSpots({ x: lounge.x, y: base + 20, w: lounge.w }, bandTop, Math.max(4, extra + 2));
  // The coffee machine and the shelf stay at the top of the lounge. People
  // in the lounge are placed up from the bottom (so the measured height never
  // pushes them off the floor), so a spot by the top furniture is converted
  // with the world's height: the pane's, or the content's if taller.
  // Spots near the top furniture are converted from the top, but never lower
  // than one person's height above the couch sitters (on a short lounge they
  // would land on their heads); then they stand in front of the furniture.
  const aboveCouch = couchBottom + 2 + 62;
  const fromTop = (y) => Math.max(aboveCouch, bandTop - 40, Math.round(worldH - y - PERSON_H));
  // Beside the coffee table, not on it: the table spans the machine plus a
  // few px either side, and a body is ~58 wide in the middle of its 108 box.
  idleSpots.push({ x: coffee.x + coffee.w - 14, bottom: fromTop(coffee.y + 28), kind: "coffee" });
  for (const spot of floorSpots) idleSpots.push({ x: spot.x, bottom: spot.y, kind: "floor" });
  // A row of standing room along the top, between the coffee table and the
  // shelf: used once the couch and the floor are full, which on a short
  // lounge (no floor at all) is soon. Only past these does anyone share.
  {
    const rowBottom = fromTop(coffee.y + 28);
    // One step past the coffee seat (coffee.x + coffee.w - 14), so the two
    // never touch.
    const fromX = coffee.x + coffee.w - 14 + SPACING;
    const toX = shelf.x - PERSON_W + 30;
    for (let x = fromX; x <= toX; x += SPACING) idleSpots.push({ x: Math.round(x), bottom: rowBottom, kind: "floor" });
  }
  // Where errands go: beside the coffee machine, in front of the shelf.
  const stands = {
    coffee: { x: coffee.x + coffee.w + 58, bottom: fromTop(coffee.y + 28) },
    shelf: { x: Math.max(lounge.x - 10, shelf.x - 62), bottom: fromTop(shelf.y + 40) },
  };

  const people = list.flatMap((group) => group.people);
  // Done means "finished while you weren't looking". They are off the clock
  // like idle people, so they go to the lounge too; the label still says DONE.
  const idle = people.filter((p) => p.status === "idle" || p.status === "done");
  const blocked = people.filter((p) => p.status === "blocked");
  const unsure = people.filter((p) => p.status === "unsure");

  const spots = {};
  for (const rug of rugs) {
    for (const desk of rug.desks) {
      const person = people.find((p) => p.address === desk.address);
      if (person && (person.status === "working" || person.status === "shell")) {
        // Behind the desk: deskArt is drawn over them, covering the lower half.
        spots[desk.address] = { x: desk.x - 23, y: desk.y - 12, pose: "sit", where: "desk" };
      }
    }
  }
  // Sticky seats: whoever is already sitting keeps their spot when someone
  // else gets up, and a newcomer takes the lowest free one. `loungeSeats` is
  // the caller's map (address -> seat number), updated in place.
  const seatOf = loungeSeats instanceof Map ? loungeSeats : new Map();
  const here = new Set(idle.map((p) => p.address));
  for (const address of [...seatOf.keys()]) if (!here.has(address)) seatOf.delete(address);
  const taken = new Set(seatOf.values());
  for (const person of idle) {
    if (seatOf.has(person.address)) continue;
    let n = 0;
    while (taken.has(n)) n += 1;
    seatOf.set(person.address, n);
    taken.add(n);
  }
  // Errands (wander.js): now and then someone gets up for a book, a coffee
  // or a chat. `wander` is { now, asleep(address) }; without it everyone
  // stays at their own seat. Nappers stay put.
  const homeOf = (person) => {
    const i = seatOf.get(person.address);
    return { spot: idleSpots[i % idleSpots.length], lap: Math.floor(i / idleSpots.length), i };
  };
  const awake = wander ? idle.filter((p) => !wander.asleep?.(p.address)).map((p) => p.address) : [];
  const runs = wander ? errands(awake, awake, wander.now) : new Map();
  // Coming back from an errand, people often sit somewhere new rather than
  // right back where they were: a free couch seat or floor spot, chosen once
  // per round and kept (it becomes their seat), so nobody bounces back.
  if (!seatOf.moved) seatOf.moved = new Map();
  const roundOf = (address) => Math.floor(((wander ? wander.now : 0) + (fnv(`${address}|offset`) % ROUND_MS)) / ROUND_MS);
  for (const person of idle) {
    const run = runs.get(person.address);
    if (!run || run.away) continue;
    const n = roundOf(person.address);
    if (seatOf.moved.get(person.address) === n) continue;
    seatOf.moved.set(person.address, n);
    // One time in three.
    if (fnv(`${person.address}|resit|${n}`) % 3 !== 0) continue;
    const held = new Set([...seatOf.values()]);
    const free = idleSpots.map((_, i) => i).filter((i) => !held.has(i) && idleSpots[i].kind !== "coffee");
    if (free.length) seatOf.set(person.address, free[fnv(`${person.address}|where|${n}`) % free.length]);
  }
  // Where everyone ends up this moment. Errand stands and seats are placed
  // first, visits last: a visitor takes a spot beside the person they visit
  // only if nobody is already there (either side), else they stay put.
  const minX = lounge.x - 22;
  const maxX = lounge.x + lounge.w - PERSON_W + 22;
  const placed = [];
  const clash = (sp) => placed.some((o) => Math.abs(o.x - sp.x) < 64 && Math.abs((o.bottom ?? 0) - (sp.bottom ?? 0)) < 60);
  const where = new Map();
  // Seated people first, then errands to the furniture, then visits.
  const rank = (p) => { const r = runs.get(p.address); return !r || !r.away ? 0 : r.kind === "visit" ? 2 : 1; };
  const ordered = [...idle].sort((a, b) => rank(a) - rank(b));
  for (const person of ordered) {
    const home = homeOf(person);
    const run = runs.get(person.address) || null;
    let spot = home.spot;
    let away = !!(run && run.away);
    if (away && run.kind === "visit" && run.with) {
      const target = idle.find((p) => p.address === run.with);
      const there = target ? (where.get(target.address) || homeOf(target).spot) : null;
      const sides = there ? [58, -58].map((d) => ({ x: Math.min(maxX, Math.max(minX, there.x + d)), bottom: there.bottom, kind: "visit" })) : [];
      const free = sides.find((sp) => !clash(sp));
      if (free) spot = free;
      else away = false;
    } else if (away) {
      const stand = { ...stands[run.kind], kind: run.kind };
      if (!clash(stand)) spot = stand;
      else away = false;
    }
    where.set(person.address, spot);
    placed.push(spot);
    // More loungers than spots (a small lounge): the extras stand a row up
    // and half a step over, like a crowd, instead of exactly on someone.
    const lapX = home.lap ? Math.min(maxX, Math.max(minX, spot.x + (home.lap % 2 ? 34 : -34))) : spot.x;
    spots[person.address] = {
      x: lapX,
      y: (spot.y ?? 0) + home.lap * 62,
      bottom: spot.bottom == null ? null : spot.bottom + home.lap * 62,
      pose: person.status === "done" ? "sit" : "doze",
      where: "lounge",
      seat: away ? "errand" : home.spot.kind,
      // Seat number: neighbours on the couch are i and i+1 (draw.js small talk).
      chat: home.i,
      errand: away ? run : run && !run.away ? run : null,
      // Who they are talking with right now on a visit, either way round.
      talkWith: away && run.kind === "visit" ? run.with : null,
    };
  }
  // A host knows they are being visited only if the visit actually happened.
  for (const person of idle) {
    const s2 = spots[person.address];
    if (s2.talkWith && spots[s2.talkWith]) spots[s2.talkWith] = { ...spots[s2.talkWith], talkWith: person.address };
  }
  unsure.forEach((person, i) => {
    spots[person.address] = {
      x: Math.max(GAP, shelf.x - 36),
      y: shelf.y + 8 + (i % 3) * 28,
      pose: "doze",
      where: "shelf",
    };
  });
  // Blocked people stand at the front of the room, just below the desks, so a
  // raised hand is never pushed off the bottom of a short window, and over
  // their own space's rug (spread across it), never on the line between two.
  const frontY = rugsBottom + 16;
  const byRug = new Map();
  for (const person of blocked) {
    // In a repo room, over the person's own worktree's alcove.
    const rug = rugs.flatMap((r) => r.alcoves || []).find((a) => a.desks.some((d) => d.address === person.address))
      || rugs.find((r) => r.desks.some((d) => d.address === person.address))
      || rugs.find((r) => r.id === person.space && r.kind !== "wing")
      || rugs.find((r) => r.kind !== "wing")
      || rugs[0];
    if (!byRug.has(rug)) byRug.set(rug, []);
    byRug.get(rug).push(person);
  }
  for (const [rug, crowd] of byRug) {
    const left = rug.x + 10;
    const right = Math.max(left, rug.x + rug.w - PERSON_W - 10);
    crowd.forEach((person, i) => {
      const x = crowd.length === 1 ? (left + right) / 2 : left + ((right - left) * i) / (crowd.length - 1);
      spots[person.address] = { x: Math.round(x), y: frontY, pose: "hand", where: "front" };
    });
  }
  // No lounge: idle, done and unsure people doze at their own desks.
  if (loungeOff) {
    for (const person of [...idle, ...unsure]) {
      const desk = rugs.flatMap((rug) => rug.desks).find((d) => d.address === person.address);
      if (desk) spots[person.address] = { x: desk.x - 23, y: desk.y - 12, pose: "doze", where: "desk" };
    }
  }
  for (const person of people) {
    if (spots[person.address]) continue;
    const desk = rugs.flatMap((rug) => rug.desks).find((d) => d.address === person.address);
    spots[person.address] = desk
      ? { x: desk.x + 26, y: desk.y + 18, pose: poseFor(person.status), where: placeKind(person.status) }
      : { x: workX + 20, y: frontY, pose: poseFor(person.status), where: "front" };
  }

  return {
    w,
    h,
    contentH,
    lounge,
    coffee,
    stands,
    worldH,
    lift,
    couchSeats: couchCenters,
    shelf,
    couch,
    board,
    rugs,
    spots,
    fits,
    frontY,
    rightPad,
    ticketsPanel: tickets === true ? { x: GAP, y: belowLounge, w: loungeW } : null,
    ticketsTab: tickets === "tab" && !loungeOff ? { x: GAP, y: belowLounge, w: loungeW, h: 28 } : null,
    loungeHidden: loungeOff,
  };
}
