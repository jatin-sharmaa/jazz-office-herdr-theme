// A random name for a space nobody named (Herdr then calls it after its
// folder, e.g. "~"): two jazz-flavoured words, not already a space's name.

const FIRST = ["Blue", "Velvet", "Smoky", "Midnight", "Golden", "Swing", "Brass", "Cool", "Late", "Bebop",
  "Mellow", "Silver", "Crimson", "Lazy", "Electric", "Quiet", "Hot", "Moonlit", "Amber", "Rhythm"];
const SECOND = ["Note", "Room", "Lounge", "Groove", "Riff", "Session", "Quartet", "Horn", "Keys", "Alley",
  "Cellar", "Club", "Stage", "Tempo", "Ballad", "Bridge", "Cadence", "Encore", "Vamp", "Chorus"];

const pick = (list, rand) => list[Math.floor(rand() * list.length) % list.length];

export function randomSpaceName(taken = [], rand = Math.random) {
  const used = new Set(taken.map((n) => String(n || "").toLowerCase()));
  for (let i = 0; i < 50; i += 1) {
    const name = `${pick(FIRST, rand)} ${pick(SECOND, rand)}`;
    if (!used.has(name.toLowerCase())) return name;
  }
  let n = 2;
  while (used.has(`blue note ${n}`)) n += 1;
  return `Blue Note ${n}`;
}

// Spaces that need a name: never named, or named blank.
export function unnamedSpaces(list) {
  return (Array.isArray(list) ? list : []).filter((s) => s && (!s.named || !String(s.name || "").trim()));
}
