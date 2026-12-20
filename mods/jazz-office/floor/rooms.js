// Which space a desk belongs to, said in paint.
//
// Ported from herdr-office src/rooms.mjs (MIT). One space is not a room: it
// gets the plain rug. Two or more get muted tints in floor order, same
// luminance, none of them a status color. Past six, a shade is reused.

// Jazz Incorporation palette: club tones (felt, burgundy, brass, teal, plum,
// olive), dark and muted so status colors stay the loudest thing on the floor.
export const RUGS = [
  { fill: "#1a2418", edge: "#34482f" },
  { fill: "#2a1a1e", edge: "#5a3440" },
  { fill: "#2a2216", edge: "#5c4a2c" },
  { fill: "#16262a", edge: "#2e5258" },
  { fill: "#241a2a", edge: "#4c3658" },
  { fill: "#22241a", edge: "#4a5034" },
];

export const PLAIN_RUG = { fill: "#1a2418", edge: "#34482f" };

// Every repo room in a wing wears the same neutral rug; the wing's frame
// carries the wing's own colour (RUGS, in Herdr's wing order).
export const REPO_RUG = { fill: "#17171e", edge: "#33333f" };
export const wingTint = (index) => RUGS[((index % RUGS.length) + RUGS.length) % RUGS.length];

export function assignRooms(spaces = []) {
  const ids = [];
  const names = new Map();
  for (const space of spaces) {
    const id = space?.id || "";
    if (!id) continue;
    if (!names.has(id)) names.set(id, space.name || id);
    if (!ids.includes(id)) ids.push(id);
  }
  const rooms = new Map();
  if (ids.length < 2) return rooms;
  ids.forEach((id, i) => {
    const tint = RUGS[i % RUGS.length];
    rooms.set(id, { index: i, name: names.get(id), fill: tint.fill, edge: tint.edge });
  });
  return rooms;
}

export function roomTint(rooms, spaceId) {
  return (rooms instanceof Map && rooms.get(spaceId)) || null;
}
