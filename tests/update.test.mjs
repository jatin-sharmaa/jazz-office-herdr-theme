// The update check (mods/jazz-office/office/update.js): reading the version
// GitHub serves and deciding whether it is newer.
// Run: node --test tests/   (scripts/check.sh runs them too)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { versionIn, newer, updateCommand } from "../mods/jazz-office/core/versions.js";
import { VERSION } from "../mods/jazz-office/version.js";

const MOD = join(dirname(fileURLToPath(import.meta.url)), "..", "mods", "jazz-office");

test("the version file reads back as its own VERSION", () => {
  assert.equal(versionIn(readFileSync(join(MOD, "version.js"), "utf8")), VERSION);
  assert.equal(versionIn("nothing here"), null);
  assert.equal(versionIn('VERSION = "1.2"'), null);
});

test("newer compares number by number", () => {
  assert.equal(newer("0.2.1", "0.2.0"), true);
  assert.equal(newer("0.10.0", "0.9.9"), true);
  assert.equal(newer("1.0.0", "0.99.99"), true);
  assert.equal(newer("0.2.0", "0.2.0"), false);
  assert.equal(newer("0.1.9", "0.2.0"), false);
  assert.equal(newer(null, "0.2.0"), false);
  assert.equal(newer("x.y.z", "0.2.0"), false);
});

test("the update command goes to the install's folder, quoted for the shell", () => {
  assert.equal(updateCommand(null), "git pull && ./install.sh --update");
  const dir = "/tmp/it's here";
  const cmd = updateCommand(dir);
  assert.equal(cmd, "cd '/tmp/it'\\''s here' && git pull && ./install.sh --update");
  // The shell sees the folder as one word.
  const seen = execFileSync("/bin/sh", ["-c", cmd.replace(/ && .*/, "") .replace(/^cd /, "printf %s ")]).toString();
  assert.equal(seen, dir);
});
