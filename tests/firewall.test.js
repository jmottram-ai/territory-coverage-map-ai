import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { ACCOUNTS } from "../src/accounts.js";
import { SATELLITE_LOCATIONS } from "../public/locations.js";

// This repo is a clean-room personal portfolio project. It must never reference any employer, employer
// product, or employer GitHub account. The terms are assembled from fragments so this file itself stays clean.
const j = (...p) => p.join("");
const FORBIDDEN = [
  new RegExp(j("\\b", "bb", "s\\b"), "i"),
  new RegExp(j("brook", "s"), "i"),
  new RegExp(j("building ", "solutions"), "i"),
  new RegExp(j("jmottram", "-", "bb", "s"), "i"),
  new RegExp(j("skid", "loaders"), "i"),
  new RegExp(j("\\bsa", "ny\\b"), "i"),
  new RegExp(j("state ", "tractor"), "i"),
  new RegExp(j("w\\.?w\\.? ", "williams"), "i"),
  new RegExp(j("central ", "power"), "i"),
  new RegExp(j("kt", "su"), "i"),
  new RegExp(j("sales ", "map ", "tool"), "i"),
  new RegExp(j("jackson", "ville"), "i"),
  new RegExp(j("northeast ", "florida"), "i"),
  new RegExp(j("\\bh", "vac\\b"), "i"),
  new RegExp(j("\\bm", "ep\\b"), "i"),
];

const ROOT = new URL("..", import.meta.url).pathname;
const SKIP_DIRS = new Set(["node_modules", ".git", ".wrangler", "dist"]);
const SKIP_FILES = new Set(["package-lock.json", "tests/firewall.test.js"]);
const TEXT = /\.(js|mjs|json|jsonc|md|html|css|yml|yaml|txt)$|^LICENSE$|^_headers$|^\.gitignore$/;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (!SKIP_DIRS.has(name)) walk(p, out); }
    else if (TEXT.test(name) && !SKIP_FILES.has(relative(ROOT, p))) out.push(p);
  }
  return out;
}

test("firewall: no employer terms anywhere in the repo's text files", () => {
  const files = walk(ROOT);
  assert.ok(files.length >= 15, "expected to scan the whole repo, scanned " + files.length);
  const hits = [];
  for (const f of files) {
    const text = readFileSync(f, "utf8");
    for (const re of FORBIDDEN) if (re.test(text)) hits.push(relative(ROOT, f) + " matches " + re.source);
  }
  assert.deepEqual(hits, []);
});

test("firewall: dataset content is fictional and generic", () => {
  for (const a of ACCOUNTS) {
    const text = [a.name, a.note, a.id].join(" ");
    for (const re of FORBIDDEN) assert.ok(!re.test(text), a.id + " matches " + re.source);
    assert.ok(!/@|https?:\/\//.test(text), a.id + " should not contain contact details or links");
  }
});

test("firewall: no synthetic account uses state FL", () => {
  const florida = ACCOUNTS.filter((a) => a.state === "FL");
  assert.deepEqual(florida.map((a) => a.id), [], "Florida synthetic accounts are not allowed");
});

test("firewall: satellite locations are fictional and generic", () => {
  assert.ok(SATELLITE_LOCATIONS.length > 0);
  for (const s of SATELLITE_LOCATIONS) {
    const text = Object.values(s).join(" ");
    for (const re of FORBIDDEN) assert.ok(!re.test(text), s.id + " matches " + re.source);
    assert.ok(!/@|https?:\/\//.test(text), s.id + " should not contain emails or links");
  }
});

test("firewall: no satellite location is in FL", () => {
  const florida = SATELLITE_LOCATIONS.filter((s) => s.state === "FL" || /, FL \d{5}$/.test(s.address) || /^3[234]/.test(s.zip) || /florida/i.test(s.locationName + s.city));
  assert.deepEqual(florida.map((s) => s.id), [], "Florida satellite locations are not allowed");
});
