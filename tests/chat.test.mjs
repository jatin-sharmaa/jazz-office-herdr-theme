// The chat reads Claude Code's screen and transcript. These run that reading
// against real screens (tests/fixtures, copied from Claude Code 2.1) so a
// Claude Code update that changes them shows up here, not in the office.
// Run: node --test tests/   (scripts/check.sh runs them too)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  screenFacts, modelRows, modelKeys, screenQuestion, answerKeys, completing, pick,
  userLine, chatItems, parseChatRead, stepLabel, stepDiff, splitImages, imageMarks,
} from "../mods/jazz-office/agents/chat.js";
import { readAsk } from "../mods/jazz-office/agents/ask.js";

const here = dirname(fileURLToPath(import.meta.url));
const screen = (name) => readFileSync(join(here, "fixtures", name), "utf8");

test("footer: mode, effort, idle", () => {
  const f = screenFacts(screen("idle-auto.txt"));
  assert.deepEqual(f.mode, { id: "auto", label: "Auto" });
  assert.equal(f.effort, "medium");
  assert.equal(f.working, null);
  assert.equal(f.picker, false);
});

test("footer: plan mode and the working line", () => {
  const f = screenFacts(screen("working-plan.txt"));
  assert.equal(f.mode.id, "plan");
  assert.equal(f.effort, "high");
  assert.equal(f.working, "Unfurling… 52s · ↓ 4.5k tokens");
});

test("footer: no mode line means Ask first", () => {
  assert.equal(screenFacts("❯ \n").mode.id, "default");
});

test("model picker: rows, current, cursor, unsupported", () => {
  const raw = screen("model-picker.txt");
  assert.equal(screenFacts(raw).picker, true);
  const rows = modelRows(raw);
  // Only the menu's rows, not a numbered list in the conversation above it.
  assert.deepEqual(rows.map((r) => r.n), [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(rows.find((r) => r.current).label, "Opus 5.5");
  assert.equal(rows.find((r) => r.cursor).n, 2);
  assert.equal(rows[2].label, "Sonnet 5.5");
  assert.deepEqual(rows.filter((r) => r.off).map((r) => r.n), [6, 7]);
});

test("model picker: keys walk the cursor, then s (this session only)", () => {
  const rows = modelRows(screen("model-picker.txt"));
  assert.deepEqual(modelKeys(rows, 4), ["down", "down", "s"]);
  assert.deepEqual(modelKeys(rows, 1), ["up", "s"]);
  assert.deepEqual(modelKeys(rows, 2), ["s"]);
  assert.equal(modelKeys(rows, 6), null, "an unsupported model is never picked");
  assert.equal(modelKeys(rows, 9), null);
  // Never Enter: that would make it the default model.
  for (const n of [1, 3, 4, 5]) assert.ok(!modelKeys(rows, n).includes("enter"));
});

test("model switch prompt is not taken for the picker", () => {
  const raw = screen("model-switch.txt");
  assert.match(raw, /Switch model\?/);
  assert.equal(screenFacts(raw).picker, false);
});

test("approval: question, answers and always", () => {
  const ask = readAsk(screen("approval.txt"));
  assert.equal(ask.ask, "Do you want to proceed?");
  assert.equal(ask.choice.shape, "menu");
  assert.deepEqual(ask.choice.approve, ["1"]);
  assert.deepEqual(ask.choice.deny, ["esc"]);
  assert.deepEqual(ask.choice.always.keys, ["2"]);
  assert.match(ask.choice.always.label, /^Yes, and always allow/);
  assert.ok(ask.fp);
});

test("question: pick one", () => {
  const q = screenQuestion(screen("question-one.txt"));
  assert.equal(q.review, false);
  assert.equal(q.question, "Which size?");
  assert.equal(q.multi, false);
  assert.deepEqual(q.tabs, [{ done: false, label: "Size" }]);
  assert.deepEqual(q.options.map((o) => [o.n, o.label, o.description]), [[1, "Small", "A smaller size"], [2, "Large", "A larger size"]]);
  assert.deepEqual(answerKeys(q, [2]), ["2"]);
  assert.equal(answerKeys(q, []), null);
  assert.equal(answerKeys(q, [1, 2]), null);
  assert.equal(answerKeys(q, [3]), null, "Type something is not an option");
});

test("question: pick any, more to come (Next)", () => {
  const q = screenQuestion(screen("question-tabs-any.txt"));
  assert.equal(q.multi, true);
  assert.deepEqual(q.tabs.map((t) => t.label), ["Pets", "City"]);
  assert.equal(q.cursorRow, 0);
  assert.equal(q.submitRow, 4);
  assert.deepEqual(answerKeys(q, [2, 3]), ["2", "3", "down", "down", "down", "down", "enter"]);
  assert.deepEqual(answerKeys(q, []), ["down", "down", "down", "down", "enter"]);
});

test("question: pick any, ticks already on the screen", () => {
  const q = screenQuestion(screen("question-tabs-last.txt"));
  assert.deepEqual(q.tabs.map((t) => t.done), [true, false]);
  assert.deepEqual(q.options.filter((o) => o.checked).map((o) => o.n), [1, 3]);
  // Only the ticks that change are pressed.
  assert.deepEqual(answerKeys(q, [1, 2]), ["2", "3", "down", "down", "down", "down", "enter"]);
  assert.deepEqual(answerKeys(q, [1, 3]), ["down", "down", "down", "down", "enter"]);
});

test("question: the review screen", () => {
  const q = screenQuestion(screen("question-review.txt"));
  assert.equal(q.review, true);
  assert.deepEqual(q.summary, [{ question: "Which colour?", answer: "Green" }, { question: "Which toppings?", answer: "Cheese, Basil" }]);
  assert.equal(answerKeys(q, []), null);
});

test("question: other screens are not questions", () => {
  for (const name of ["idle-auto.txt", "working-plan.txt", "approval.txt", "model-picker.txt"]) {
    assert.equal(screenQuestion(screen(name)), null, name);
  }
});

test("the box: completion", () => {
  assert.deepEqual(completing("/com"), { kind: "command", query: "com" });
  assert.deepEqual(completing("look at @src/ma"), { kind: "file", query: "src/ma", start: 8 });
  assert.equal(completing("plain text"), null);
  assert.equal(completing("mail me@x"), null);
  const files = ["README.md", "src/math.js", "src/app/main.js"];
  assert.deepEqual(pick(files, "ma", (f) => f), ["src/math.js", "src/app/main.js"]);
});

test("your messages: what shows and what doesn't", () => {
  assert.deepEqual(userLine("hello"), { kind: "user", from: null, text: "hello" });
  assert.equal(userLine("<system-reminder>x</system-reminder>"), null);
  assert.equal(userLine("<command-name>/clear</command-name><command-args></command-args>").kind, "cmd");
  assert.equal(userLine('<hc from="t5">hi there</hc>').from, "t5");
});

test("images pasted in the chat: sent as paths, shown as a count", () => {
  const sent = ["look at this", imageMarks(["/h/data/chat-images/paste-1.png", "/h/data/chat-images/paste-2.png"])].join("\n\n");
  assert.deepEqual(splitImages(sent), { text: "look at this", images: 2 });
  assert.deepEqual(userLine(sent), { kind: "user", from: null, text: "look at this", images: 2 });
  assert.deepEqual(userLine(imageMarks(["/a/b.png"])), { kind: "user", from: null, text: "", images: 1 });
  assert.deepEqual(splitImages("a [image: not a picture] b"), { text: "a [image: not a picture] b", images: 0 });
});

test("steps: labels and coloured edits", () => {
  assert.equal(stepLabel({ name: "Bash", input: { command: "cd /x && npm test" } }).what, "npm test");
  const d = stepDiff({ name: "Edit", input: { old_string: "a\nb\nc\nd", new_string: "a\nb\nX\nd" } });
  assert.deepEqual(d.lines.map((l) => l.sign + l.text), [" a", " b", "-c", "+X", " d"]);
  assert.equal(d.added, 1);
  assert.equal(d.removed, 1);
  assert.equal(stepDiff({ name: "Write", input: { content: "1\n2" } }).added, 2);
  assert.equal(stepDiff({ name: "Bash", input: { command: "ls" } }), null);
});

// The transcript reader (Perl) and the chat's grouping, on a small made-up
// transcript in Claude Code's format.
test("transcript: messages, images, steps and results", () => {
  const dir = mkdtempSync(join(tmpdir(), "chat-test-"));
  const file = join(dir, "s.jsonl");
  const line = (o) => JSON.stringify({ parentUuid: null, isSidechain: false, ...o });
  writeFileSync(file, [
    line({ type: "user", timestamp: "2026-12-23T09:00:00Z", message: { role: "user", content: [{ type: "text", text: "fix the header [Image #1]" }, { type: "image", source: {} }] } }),
    line({ type: "assistant", message: { role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text: "On it." }, { type: "tool_use", id: "e1", name: "Edit", input: { file_path: "/r/a.js", old_string: "x", new_string: "y" } }] } }),
    line({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: "e1", content: "ok" }] } }),
    line({ type: "assistant", message: { role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text: "Done: **bold** and `code`." }] } }),
  ].join("\n") + "\n");
  const out = execFileSync("perl", [join(here, "../mods/jazz-office/agents/chat-read.pl"), "read", dir, "t1", dir, "0", "", file]).toString();
  const r = parseChatRead(out);
  const items = chatItems(r.events || r);
  assert.deepEqual(items.map((i) => i.kind), ["user", "text", "steps", "text"]);
  assert.equal(items[0].text, "fix the header [Image #1]");
  assert.equal(items[0].images, 1, "the image goes with its message");
  assert.equal(items[2].steps[0].name, "Edit");
  assert.equal(items[2].steps[0].done, true);
  assert.equal(items[3].text, "Done: **bold** and `code`.", "Markdown is kept for the chat to draw");
});
