// Office colors: Jazz Incorporation palette (themes/jazz.json). Status hues stay on labels and rings. Body colors live in
// identity.js and are chosen to sit apart from these.
//
import { RUGS, REPO_RUG, PLAIN_RUG } from "../floor/rooms.js";

// Ported palette from herdr-office src/theme.mjs (MIT), retuned for a dark GUI
// floor. The status names and hues match that plugin.

// The tuned Jazz palette: what the office looks like with themes/jazz.json.
// Any other theme (graphite, paper, jazz-light, ...) gets a palette derived
// from Herdr's named theme colours instead; see applyTheme().
const JAZZ = {
  bg: "#0a0d0a",
  header: "#22222c",
  floor: "#10160f",
  lounge: "#1a1a24",
  loungeEdge: "#4a4a5e",
  ink: "#d6ecd2",
  soft: "#a8c4a2",
  dim: "#8fa08d",
  faint: "#4a5448",
  line: "#3a3a4a",
  chip: "#2c2c38",
  card: "#18181f",
  card2: "#16161d",
  hover: "#3e3e4e",
  raised: "#36364a",
  accent: "#ff8c1a",
  accentSoft: "#3a2410",
  accentHover: "#4a2e14",
  accentWash: "#ff8c1a12",
  bubble: "#3a2410",
  bubbleEdge: "#b8661a",
  bubbleInk: "#ffd9a8",
  warmInk: "#ffd27a",
  seat: "#2c2c38",
  good: "#5cff8f",
  goodSoft: "#8ee0a8",
  goodBg: "#1c7a3a",
  goodInk: "#e9fff3",
  goodHover: "#1c3a24",
  danger: "#f0a0a0",
  dangerInk: "#ffb4b4",
  dangerEdge: "#f06a6a",
  dangerBg: "#3a1a1a",
  infoBg: "#1c2433",
  hot: "#ef6b43",
  hotBg: "#341a12",
  dirtBg: "#2e2612",
  wash: "#ffffff",
  red: "#ff7060",
  peopleInk: "#ffb066",
  grip: "#2c3548",
  ticketEdge: "#34344a",
  ticketCard: "#22222e",
  hover2: "#30303e",
  hover3: "#2c2c3c",
  hover4: "#2a2a38",
  pillBg: "#241e12",
  bright: "#ffffff",
  idleTile: "#b4bdca",
  dark: true,
  // Art: the same in every theme.
  desk: "#6e5438",
  deskFront: "#4a3824",
  screen: "#050805",
  // Text on a desk monitor: the screen is art and stays dark in every theme.
  screenInk: "#d6ecd2",
  // Transparent, and black shades laid over a rug or a sign.
  clear: "#00000000",
  shade: "#00000026",
  shadeDeep: "#00000030",
};

const JAZZ_STATUS = { working: "#5ce08a", blocked: "#ffc14d", idle: "#8b97aa", done: "#4fd6e8", unsure: "#c48bff", shell: "#9fb4c8" };

// Paint on things in the room (couch, shutter, sign, desk badges, the
// unread note): the same in every theme, like the desks and the people.
export const ART = {
  star: "#dfe8ff",
  claude: "#d97757",
  claudeBadge: "#2a1c16",
  steel: "#3b4452",
  badge: "#1b2029",
  shellEdge: "#6b7a8f",
  shellInk: "#9fb4c8",
  body: "#c8cdd8",
  steam: "#9bb7c9",
  couchBack: "#4a4358",
  couchSeat: "#5c546c",
  cushion: "#6a6280",
  couchArm: "#3e384c",
  paper: "#f4f1ea",
  paperInk: "#2a2418",
  metal: "#59626f",
  metalLight: "#737d8b",
  groove: "#363c46",
  bar: "#2b3038",
  barEdge: "#1c2026",
  lockRing: "#c9a227",
  lock: "#e0b52e",
  keyhole: "#6b5410",
  handle: "#9aa3af",
  handleEdge: "#4a515c",
  string: "#2a2a2a",
  sign: "#7a4d24",
  signEdge: "#4e2f14",
  signRule: "#a0703f",
  signInk: "#f3e6c8",
  signTitle: "#ffd27a",
  signButton: "#ffd27a",
  signButtonHover: "#ffe2a3",
  signButtonInk: "#3a2510",
  lampWorking: "#5ce08a",
  lampBlocked: "#ffc14d",
  lampUnread: "#4fd6e8",
};

// Live palette: mutated in place by applyTheme(), so every `C.x` read at
// draw time follows the theme.
export const C = { ...JAZZ };

export const STATUS = {
  working: { label: "WORKING", fg: JAZZ_STATUS.working },
  blocked: { label: "NEEDS YOU", fg: JAZZ_STATUS.blocked },
  idle: { label: "IDLE", fg: JAZZ_STATUS.idle },
  done: { label: "DONE", fg: JAZZ_STATUS.done },
  unsure: { label: "UNSURE", fg: JAZZ_STATUS.unsure },
  shell: { label: "SHELL", fg: JAZZ_STATUS.shell },
};

// ---- colour arithmetic on #rrggbb

const rgb = (hex) => {
  const h = String(hex || "").replace("#", "");
  if (!/^[0-9a-fA-F]{6}/.test(h)) return null;
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};
const hex = (c) => `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;
// t = 0: a; t = 1: b.
export function mix(a, b, t) {
  const x = rgb(a);
  const y = rgb(b);
  if (!x) return b;
  if (!y) return a;
  return hex(x.map((v, i) => v + (y[i] - v) * t));
}
export function luminance(c) {
  const x = rgb(c);
  if (!x) return 0;
  const [r, g, b] = x.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// Wing tints for light themes: pale club tones, same order as RUGS.
const LIGHT_RUGS = [
  { fill: "#e6efe0", edge: "#a9c39e" },
  { fill: "#f3e3e5", edge: "#cfa0aa" },
  { fill: "#f3ead9", edge: "#cdb488" },
  { fill: "#dfeff1", edge: "#94c3c9" },
  { fill: "#ece2f1", edge: "#b9a1c9" },
  { fill: "#eceedd", edge: "#b6bc8e" },
];
const DARK_RUGS = RUGS.map((r) => ({ ...r }));
const DARK_REPO = { ...REPO_RUG };
const DARK_PLAIN = { ...PLAIN_RUG };

// Text colours must read on every surface they sit on: at least 4.5:1, the
// WCAG level for small text. Moves c towards fg until it does.
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
function legible(c, fg, backs, min = 4.5) {
  let out = c;
  for (let t = 0.05; t <= 1 && backs.some((b) => contrast(out, b) < min); t += 0.05) out = mix(c, fg, t);
  return out;
}

let applied = "";

// Point the palette at the current theme. Cheap when nothing changed; call
// at the top of every render.
export function applyTheme(t) {
  if (!t || typeof t !== "object") return;
  const key = [t.canvas, t.chrome, t.accent, t.foreground, t.working, t.blocked].join("|");
  if (key === applied) return;
  applied = key;
  const jazz = String(t.accent).toLowerCase() === JAZZ.accent && String(t.chrome).toLowerCase() === JAZZ.header;
  const canvas = t.canvas || t.background || JAZZ.bg;
  const dark = luminance(canvas) < 0.35;
  if (jazz) {
    Object.assign(C, JAZZ);
    for (const [k, v] of Object.entries(JAZZ_STATUS)) STATUS[k].fg = v;
  } else {
    const fg = t.foreground || (dark ? "#e8e8e8" : "#1a1a1a");
    const accent = t.accent || JAZZ.accent;
    const good = (dark ? t.ansi10 : t.ansi2) || t.working || "#3cb371";
    const red = (dark ? t.ansi9 : t.ansi1) || "#d04040";
    // Where small text sits: the canvas, bars, cards and chips.
    const surfaces = [canvas, t.chrome, t.surface, t.raised, t.background].filter(Boolean);
    Object.assign(C, {
      bg: canvas,
      header: t.chrome || canvas,
      floor: t.background || canvas,
      lounge: t.surface || canvas,
      loungeEdge: t.border || mix(canvas, fg, 0.3),
      ink: fg,
      soft: legible(t.muted || mix(fg, canvas, 0.25), fg, surfaces),
      dim: legible(t.dim || mix(fg, canvas, 0.45), fg, surfaces),
      // Drag handles and rules: no body text, but still visible (3:1).
      faint: legible(mix(t.dim || fg, canvas, 0.5), fg, surfaces, 3),
      line: mix(t.border || fg, canvas, 0.3),
      chip: t.raised || mix(canvas, fg, 0.12),
      card: t.surface || canvas,
      card2: mix(t.surface || canvas, canvas, 0.5),
      hover: t.hover || mix(canvas, fg, 0.18),
      raised: mix(t.raised || canvas, t.hover || fg, 0.5),
      accent,
      accentSoft: mix(accent, canvas, dark ? 0.8 : 0.85),
      accentHover: mix(accent, canvas, dark ? 0.7 : 0.75),
      accentWash: `${accent.slice(0, 7)}12`,
      bubble: mix(accent, canvas, dark ? 0.8 : 0.85),
      bubbleEdge: mix(accent, canvas, 0.3),
      bubbleInk: mix(accent, fg, dark ? 0.6 : 0.35),
      warmInk: mix(t.blocked || accent, fg, dark ? 0.35 : 0.3),
      seat: t.raised || mix(canvas, fg, 0.12),
      good,
      goodSoft: mix(good, fg, 0.35),
      goodBg: dark ? mix(t.ansi2 || good, canvas, 0.5) : (t.ansi2 || good),
      goodInk: dark ? "#e9fff3" : "#ffffff",
      goodHover: mix(good, canvas, 0.8),
      danger: mix(red, fg, dark ? 0.45 : 0.2),
      dangerInk: mix(red, fg, dark ? 0.55 : 0.3),
      dangerEdge: red,
      dangerBg: mix(red, canvas, 0.82),
      infoBg: mix(t.done || "#4fd6e8", canvas, 0.85),
      hot: red,
      hotBg: mix(red, canvas, 0.85),
      dirtBg: mix(t.blocked || accent, canvas, 0.85),
      wash: fg,
      red,
      peopleInk: mix(accent, fg, dark ? 0.45 : 0.2),
      grip: mix(t.border || fg, canvas, 0.35),
      ticketEdge: mix(t.border || fg, canvas, 0.25),
      ticketCard: t.raised || mix(canvas, fg, 0.08),
      hover2: t.hover || mix(canvas, fg, 0.15),
      hover3: t.hover || mix(canvas, fg, 0.15),
      hover4: t.hover || mix(canvas, fg, 0.13),
      pillBg: mix(accent, canvas, dark ? 0.85 : 0.88),
      bright: dark ? "#ffffff" : fg,
      idleTile: t.idle || mix(fg, canvas, 0.3),
      dark,
      desk: JAZZ.desk,
      deskFront: JAZZ.deskFront,
      screen: JAZZ.screen,
      screenInk: JAZZ.screenInk,
      clear: JAZZ.clear,
      shade: JAZZ.shade,
      shadeDeep: JAZZ.shadeDeep,
    });
    STATUS.working.fg = t.working || JAZZ_STATUS.working;
    STATUS.blocked.fg = t.blocked || JAZZ_STATUS.blocked;
    STATUS.idle.fg = t.idle || JAZZ_STATUS.idle;
    STATUS.done.fg = t.done || JAZZ_STATUS.done;
    STATUS.unsure.fg = (dark ? t.ansi13 : t.ansi5) || JAZZ_STATUS.unsure;
    STATUS.shell.fg = mix(STATUS.idle.fg, fg, 0.25);
    // Status colours are also small text (NEEDS YOU, waits, card labels):
    // readable on the surfaces and on the Needs you panel's tint. A light
    // theme's amber gets darker, a dark theme's is usually fine as it is.
    for (const k of Object.keys(STATUS)) STATUS[k].fg = legible(STATUS[k].fg, fg, [...surfaces, C.dirtBg]);
  }
  // Wing and repo rugs: tuned dark tints, or pale ones on a light theme.
  const rugs = dark ? DARK_RUGS : LIGHT_RUGS;
  RUGS.forEach((r, i) => Object.assign(r, rugs[i % rugs.length]));
  Object.assign(REPO_RUG, dark ? DARK_REPO : { fill: mix(canvas, "#ffffff", 0.6), edge: mix(canvas, C.ink, 0.22) });
  Object.assign(PLAIN_RUG, dark ? DARK_PLAIN : LIGHT_RUGS[0]);
}

export const statusOf = (name) => STATUS[name] || STATUS.unsure;

// Punch-clock bucket. The ported clock still says "unknown" for the shelf.
export function clockStatus(status) {
  if (status === "unsure") return "unknown";
  if (status === "shell") return "idle";
  if (status === "working" || status === "blocked" || status === "idle" || status === "done" || status === "unknown") {
    return status;
  }
  return "unknown";
}

export function officeStatus(status) {
  if (status === "working" || status === "blocked" || status === "idle" || status === "done" || status === "shell") return status;
  return "unsure";
}
