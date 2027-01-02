import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const CSS = readFileSync(new URL("../public/styles.css", import.meta.url), "utf8");

test("phone header switches at 820px, matching Triage and Inventory", () => {
  assert.match(CSS, /@media \(max-width:820px\)\{[\s\S]*?\.brand-lockup\{[\s\S]*?position:fixed;top:0;left:0;right:0;height:60px/);
  assert.match(CSS, /@media \(max-width:820px\)\{body\{padding-top:60px\}/);
  assert.match(CSS, /@media\(max-width:820px\)\{\.suite-bar\{padding:0;min-height:44px/);
  assert.doesNotMatch(CSS, /@media \(max-width:760px\)\{\s*\.topbar\{position:relative/);
});

test("account metrics can shrink so a 320px page does not scroll sideways", () => {
  // The later 320px fix on main keeps three columns from 360px up and switches to two only below 360px.
  assert.match(CSS, /\.pmetrics\{display:grid;grid-template-columns:repeat\(3,(?:minmax\(0,)?1fr\)?/);
  assert.match(CSS, /\.m\{[^}]*min-width:0/);
  assert.match(CSS, /@media \(max-width:359px\)\{\s*#panel \.pmetrics\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(CSS, /\.tab-panel\{min-width:0;max-width:100%\}/);
});

test("KPI rows reserve the loaded height so the map does not jump", () => {
  assert.match(CSS, /\.kpis\{[^}]*min-height:90px/);
  assert.match(CSS, /\.kpis\{grid-template-columns:repeat\(3,1fr\);min-height:192px\}/);
  assert.match(CSS, /\.kpis\{grid-template-columns:repeat\(2,1fr\);min-height:368px\}/);
});
