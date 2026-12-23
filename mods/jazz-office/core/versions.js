// Reading and comparing Jazz Office versions (office/update.js); no Herdr
// imports, so tests/ can load it.

// The version in a copy of version.js, or null.
export function versionIn(text) {
  const m = /VERSION\s*=\s*"(\d+)\.(\d+)\.(\d+)"/.exec(String(text || ""));
  return m ? `${m[1]}.${m[2]}.${m[3]}` : null;
}

// Whether version a is newer than b ("x.y.z", compared number by number).
export function newer(a, b) {
  const pa = String(a || "").split(".").map(Number), pb = String(b || "").split(".").map(Number);
  for (let i = 0; i < 3; i += 1) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    if (x !== y) return x > y;
  }
  return false;
}

// The command that updates this install, run in the person's own terminal.
export function updateCommand(source) {
  const steps = "git pull && ./install.sh --update";
  if (!source) return steps;
  return `cd '${String(source).replace(/'/g, `'\\''`)}' && ${steps}`;
}
