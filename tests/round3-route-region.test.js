import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ACCOUNTS } from "../src/accounts.js";
import { BRANCH_TERRITORIES, SYNTHETIC_PROSPECTS, enrichAccountCrm, parseView } from "../public/crm.js";
import { project } from "../public/projection.js";
import {
  parseRouteRegion,
  routeRegionFilter,
  regionSlug,
  regionZoomViewBox,
  layoutRegionLabels,
  zoomMarkerUnits,
  fitViewBox,
} from "../public/briefing.js";

const HTML = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const APP = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const UI = readFileSync(new URL("../public/field-sales-ui.js", import.meta.url), "utf8");
const suite = [...ACCOUNTS, ...SYNTHETIC_PROSPECTS].map((a) => enrichAccountCrm(a));
const byId = (id) => suite.find((a) => a.id === id);
const branchOf = (a) => a.branchTerritory;

test("route region deep link parses slugs, names, and 'all'", () => {
  assert.equal(parseView("?view=routes&region=south-central"), "routes");
  assert.deepEqual(parseRouteRegion("?view=routes&region=south-central", BRANCH_TERRITORIES), { region: "South Central", invalid: false, raw: "south-central" });
  assert.equal(parseRouteRegion("?view=routes&region=South%20Central", BRANCH_TERRITORIES).region, "South Central");
  assert.equal(parseRouteRegion("?view=routes&region=southeast-gulf", BRANCH_TERRITORIES).region, "Southeast Gulf");
  assert.equal(parseRouteRegion("?view=routes&region=midwest-north", BRANCH_TERRITORIES).region, "Midwest North");
  assert.equal(parseRouteRegion("?view=routes&region=all", BRANCH_TERRITORIES).region, "all");
  assert.equal(parseRouteRegion("?view=routes", BRANCH_TERRITORIES).region, "all");
  for (const b of BRANCH_TERRITORIES) assert.equal(parseRouteRegion("?region=" + regionSlug(b), BRANCH_TERRITORIES).region, b);
});

test("route region deep link falls back to all regions for an invalid id", () => {
  const bad = parseRouteRegion("?view=routes&region=atlantis", BRANCH_TERRITORIES);
  assert.equal(bad.region, "all");
  assert.equal(bad.invalid, true);
  const empty = parseRouteRegion("?view=routes&region=", BRANCH_TERRITORIES);
  assert.equal(empty.region, "all");
  assert.equal(empty.invalid, false);
  // A Coverage region name that is not a branch is not a valid Route Planner id.
  assert.equal(parseRouteRegion("?region=southeast", BRANCH_TERRITORIES).region, "all");
});

test("route region filter lists the branch customers and counts stops outside the region", () => {
  const stops = [byId("lone-star-pipeline"), byId("gateway-rail-aggregate"), byId("alamo-city-earthmoving"), byId("front-range-quarry")];
  const f = routeRegionFilter(suite, stops, "South Central", branchOf);
  assert.equal(f.zoomed, true);
  assert.ok(f.inRegion.length > 0);
  assert.ok(f.inRegion.every((a) => a.branchTerritory === "South Central"));
  assert.equal(f.inRegion.length, suite.filter((a) => a.branchTerritory === "South Central").length);
  assert.deepEqual(f.stopsInside.map((s) => s.id), ["lone-star-pipeline", "alamo-city-earthmoving"]);
  assert.deepEqual(f.stopsOutside.map((s) => s.id), ["gateway-rail-aggregate", "front-range-quarry"]);
  assert.equal(f.outsideCount, 2);
  assert.equal(f.outsideNote, "2 stops outside this region");
});

test("route region filter: singular note, no note when every stop is inside, all regions shows everything", () => {
  const one = routeRegionFilter(suite, [byId("lone-star-pipeline"), byId("music-row-concrete")], "South Central", branchOf);
  assert.equal(one.outsideNote, "1 stop outside this region");
  const none = routeRegionFilter(suite, [byId("lone-star-pipeline")], "South Central", branchOf);
  assert.equal(none.outsideCount, 0);
  assert.equal(none.outsideNote, "");
  const all = routeRegionFilter(suite, [byId("lone-star-pipeline"), byId("music-row-concrete")], "all", branchOf);
  assert.equal(all.zoomed, false);
  assert.equal(all.inRegion.length, suite.length);
  assert.equal(all.outsideCount, 0);
});

test("shared region zoom matches the Coverage tab fit and labels every customer (city labels on phones)", () => {
  const list = ACCOUNTS.filter((a) => a.region === "South Central");
  const vb = regionZoomViewBox(list, project);
  assert.deepEqual(vb, fitViewBox(list.map((a) => project(a.lat, a.lng)), { pad: 70, minSpan: 170 }));
  for (const a of list) {
    const [x, y] = project(a.lat, a.lng);
    assert.ok(x >= vb.x && x <= vb.x + vb.w && y >= vb.y && y <= vb.y + vb.h, a.id + " inside viewBox");
  }
  const mu = (v, px) => zoomMarkerUnits(v, 900, px);
  const desktop = layoutRegionLabels(list, { vb, project, markerUnits: mu, clientWidth: 900 });
  assert.equal(desktop.length, list.length);
  assert.deepEqual(new Set(desktop.map((l) => l.account.id)), new Set(list.map((a) => a.id)));
  const phone = layoutRegionLabels(list, { vb, project, markerUnits: (v, px) => zoomMarkerUnits(v, 350, px), clientWidth: 350 });
  assert.equal(phone.length, list.length);
  for (const l of phone) assert.equal(l.text, l.account.city + ", " + l.account.state);
  assert.equal(regionZoomViewBox([], project), null);
});

test("Route Planner has the region selector, zoom bar, and outside-region note; Coverage reuses the shared helpers", () => {
  assert.match(HTML, /id="route-region"/);
  assert.match(HTML, /<option value="all">All regions<\/option>/);
  assert.match(HTML, /id="route-zoom-bar"/);
  assert.match(HTML, /id="route-outside-note"/);
  assert.match(UI, /Show all regions/);
  assert.match(UI, /regionZoomViewBox\(filter\.inRegion, project\)/);
  assert.match(UI, /layoutRegionLabels\(filter\.inRegion/);
  assert.match(APP, /regionZoomViewBox\(list, project\)/);
  assert.match(APP, /layoutRegionLabels\(list/);
  assert.doesNotMatch(APP, /cands\.find/, "Coverage label placement should not be duplicated in app.js");
});

const UI_SRC = readFileSync(new URL("../public/field-sales-ui.js", import.meta.url), "utf8");

test("outside-region note renders once, as the amber chip next to the region selector", () => {
  assert.equal((HTML.match(/id="route-outside-note"/g) || []).length, 1);
  assert.doesNotMatch(UI_SRC, /route-outside-inline/);
  const bar = UI_SRC.slice(UI_SRC.indexOf("function renderRouteRegionControls"), UI_SRC.indexOf("function setRouteRegion"));
  assert.doesNotMatch(bar.slice(bar.indexOf('bar.innerHTML')), /outsideNote/);
});

test("briefing header has a compact route toggle that shares the lower button's handler", () => {
  assert.match(HTML, /id="briefing-route-toggle"/);
  const head = HTML.slice(HTML.indexOf('class="briefing-head-btns"'), HTML.indexOf('id="briefing-close"'));
  assert.ok(head.includes('id="briefing-route-toggle"'), "toggle sits in the header button group before Close");
  assert.match(UI_SRC, /headToggle\.textContent = onRoute \? "✓ On route" : "\+ Route"/);
  assert.match(UI_SRC, /headToggle\.setAttribute\("aria-label"/);
  assert.match(UI_SRC, /\$\("brief-toggle-route"\)\?\.addEventListener\("click", onToggleRoute\)/);
  assert.match(UI_SRC, /headToggle\.onclick = onToggleRoute/);
  assert.match(UI_SRC, /id="brief-toggle-route"/, "lower route button is kept");
});
