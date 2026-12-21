// How much the office moves: the "animations" layout option (Settings › Look).
//
// Every `.loop()` runs natively at about 30 fps for as long as it is on
// screen, and Herdr repaints the whole window for it: one bobbing person or
// wisp of steam keeps the office drawing 30 times a second, which is what
// drains a laptop battery. A `.frames()` animation costs about as much
// whatever its step (measured: 1 s and 3 s steps cost the same).
//
//   full   everything moves, as designed.
//   calm   (default) no loops, except a person who needs you, for their
//          first 20 s of waiting (desk.js WAVE_MS); a frame animation shows one still frame, picked from the
//          clock each time the floor redraws (every few seconds).
//   off    nothing moves; each animation shows its first (or rest) frame.
//
// Walks and the shutter's roll are transitions: they run only while
// something changes, so every level keeps them.

import { layoutOptions } from "herdr";

export const CALM_MS = 1000;

export function motion() {
  let v;
  try { v = layoutOptions().animations; } catch { v = null; }
  return v === "full" || v === "off" ? v : "calm";
}

function still(el, prop, value) {
  if (prop === "width") return el.w(value);
  if (prop === "height") return el.h(value);
  if (prop === "opacity") return el.opacity(value);
  if (prop === "left") return el.left(value);
  return el.top(value);
}

// Use with `.map(...)` in place of `.loop(prop, policy)`: the loop when the
// level allows it, else the property held at `rest` (default `policy.from`).
// `urgent`: also runs in calm (someone who needs you).
export function pulse(prop, policy, { rest, urgent = false } = {}) {
  return (el) => {
    const level = motion();
    if (level === "full" || (urgent && level === "calm")) return el.loop(prop, policy);
    return still(el, prop, rest ?? policy.from);
  };
}

// Use with `.map(...)` in place of `.frames(list, ms)`: as given in full, a
// still frame from the clock in calm, the first frame (or `rest`) in off.
export function ticks(list, ms, { rest } = {}) {
  return (el) => {
    const level = motion();
    if (level === "full") return el.frames(list, ms);
    if (level === "calm") return el.child(list[Math.floor(Date.now() / Math.max(ms, CALM_MS)) % list.length]);
    return el.child(rest ?? list[0]);
  };
}
