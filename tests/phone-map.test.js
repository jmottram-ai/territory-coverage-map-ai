import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ENRICHED } from "../src/scoring.js";
import { REGIONS } from "../public/filters.js";
import { BRANCH_TERRITORIES, SYNTHETIC_PROSPECTS, enrichAccountCrm, haversineMiles, routeDistanceMiles } from "../public/crm.js";
import { locationView, locationsFor, allLocations, nearestMarker, nearestOtherOffices, isTap, shortestSubsetPath, TAP_RADIUS_PX } from "../public/locations.js";
import { layoutLocations, phoneBar } from "../public/location-map.js";

const read = (f) => readFileSync(new URL("../public/" + f, import.meta.url), "utf8");
const suite = [...ENRICHED, ...SYNTHETIC_PROSPECTS].map((a) => enrichAccountCrm(a));
const branchOf = (l) => l.branchTerritory;

test("phone bar shows the customer, satellite count, View briefing and Clear", () => {
  const v = locationView(suite, { focusId: "lone-star-pipeline" });
  const b = phoneBar(v, { activeId: "lone-star-pipeline", allowRoute: false, ytdLine: "$120,000 YTD · +4% vs last year" });
  assert.match(b.html, /<b>Lone Star Pipeline Services<\/b><span>5 satellite locations<\/span>/);
  assert.match(b.html, /\$120,000 YTD · \+4% vs last year/);
  assert.match(b.html, /data-pb="brief"[^>]*>View briefing</);
  assert.match(b.html, /data-pb="clear"[^>]*>Clear</);
  assert.doesNotMatch(b.html, /\+ Route/);
  assert.equal(b.text, "Lone Star Pipeline Services. 5 satellite locations. $120,000 YTD · +4% vs last year");
  assert.deepEqual(phoneBar(locationView(suite)), { text: "", html: "" });
});

test("phone bar switches to the tapped satellite and shows its route state", () => {
  const v = locationView(suite, { region: "South Central", focusId: "lone-star-pipeline", regionOf: branchOf });
  const id = "lone-star-pipeline--beaumont-yard";
  const opts = { activeId: id, region: "South Central", regionOf: branchOf };
  const b = phoneBar(v, opts);
  assert.match(b.html, /<b>Beaumont yard<\/b><span>Yard · Lone Star Pipeline Services/);
  assert.match(b.html, new RegExp('data-pb="route" data-id="' + id + '" aria-pressed="false"[^>]*>\\+ Route<'));
  assert.match(b.text, /1 satellite location outside South Central \(Southeast Gulf\)/);
  const on = phoneBar(v, { ...opts, routeIds: ["heartland-earthworks", id] });
  assert.match(on.html, /aria-pressed="true"[^>]*>✓ Stop 2</);
  assert.match(on.text, /On route, stop 2/);
});

test("phone bars sit in flow under each map with a polite live region and 44px buttons", () => {
  const html = read("index.html"), css = read("styles.css");
  for (const [k, wrap] of [["coverage", "map-wrap"], ["routes", "route-map-wrap"]]) {
    const w = html.indexOf('id="' + wrap + '"'), bar = html.indexOf('id="' + k + '-phone-bar"');
    assert.ok(w > 0 && bar > html.indexOf("</div>", html.indexOf("</svg>", w)), k + " bar is outside and after the map");
    assert.match(html, new RegExp('id="' + k + '-phone-live" role="status" aria-live="polite"'));
  }
  assert.match(css, /\.pb-btn\{[^}]*min-height:44px/);
  assert.doesNotMatch(css.match(/\.phone-bar\{[^}]*\}/)[0], /position/);
  assert.match(read("app.js"), /if \(isPhone\(\)\) \{[^\n]*revealMapAndBar[^\n]*\n\s*else suite\?\.openBriefing\(locId, \{ fromMap: true \}\)/);
  assert.match(read("field-sales-ui.js"), /function tapRouteLocation\(id\) \{\n    if \(crm\.briefingId\) closeBriefing\(\);/);
  assert.doesNotMatch(read("field-sales-ui.js"), /if \(!isPhone\(\)\) return openBriefing\(id\)/);
});

test("customer zoom keeps at least three other offices in frame for every customer", () => {
  for (const [set, regionOf] of [[ENRICHED, (l) => l.region], [suite, branchOf]]) for (const a of set) for (const cw of [326, 900]) {
    const v = locationView(set, { focusId: a.id, regionOf });
    const L = layoutLocations(v, cw);
    const others = L.markers.filter((m) => m.dim && !m.sat);
    assert.ok(others.length >= 3, a.id + " has " + others.length);
    assert.equal(L.markers.filter((m) => !m.dim).length, locationsFor(a).length);
    L.markers.forEach((m, i) => L.markers.slice(i + 1).forEach((n) => assert.ok(Math.hypot(m.x - n.x, m.y - n.y) >= L.spacing * 0.98)));
  }
  const v = locationView(ENRICHED, { focusId: "big-sky-aggregate" });
  const hq = v.shown.find((l) => l.id === "big-sky-aggregate");
  const far = Math.max(...nearestOtherOffices(hq, v.shown).map((o) => haversineMiles(hq.lat, hq.lng, o.lat, o.lng)));
  assert.equal(v.shown.filter((o) => o.kind === "corporate" && o !== hq && haversineMiles(hq.lat, hq.lng, o.lat, o.lng) <= far).length, 3);
});

test("region zoom is unchanged when a customer is also selected", () => {
  for (const [set, regions, regionOf] of [[ENRICHED, REGIONS, (l) => l.region], [suite, BRANCH_TERRITORIES, branchOf]]) for (const region of regions) {
    const only = locationView(set, { region, regionOf });
    const both = locationView(set, { region, regionOf, focusId: only.shown[0].accountId });
    assert.deepEqual(layoutLocations(both, 326).vb, layoutLocations(only, 326).vb);
  }
});

test("nearest marker: closest wins, radius edges, ties and misses", () => {
  const pts = [{ id: "a", x: 100, y: 100 }, { id: "b", x: 122, y: 100 }];
  assert.equal(TAP_RADIUS_PX, 22);
  assert.equal(nearestMarker(pts, 110, 100).id, "a");
  assert.equal(nearestMarker(pts, 112, 100).id, "b");
  assert.equal(nearestMarker(pts, 111, 100).id, "b", "tie goes to the marker on top");
  assert.equal(nearestMarker(pts, 78.1, 100).id, "a");
  assert.equal(nearestMarker(pts, 78, 100).id, "a");
  assert.equal(nearestMarker(pts, 77.9, 100), null);
  assert.equal(nearestMarker(pts, 84, 84), null, "diagonal distance, not a square");
  assert.equal(nearestMarker([], 0, 0), null);
});

test("drags and cancelled touches are not taps", () => {
  const s = { x: 50, y: 50 };
  assert.ok(isTap(s, { x: 54, y: 55 }));
  assert.ok(!isTap(s, { x: 50, y: 90 }));
  assert.ok(!isTap({ ...s, cancelled: true }, s));
});

test("one-stop-per-customer search matches brute force", () => {
  const pts = allLocations(suite).filter((l) => l.branchTerritory === "Midwest North").filter((_, i) => i % 2 === 0);
  let best = Infinity;
  for (const a of pts) for (const b of pts) for (const c of pts)
    if (new Set([a.accountId, b.accountId, c.accountId]).size === 3) best = Math.min(best, routeDistanceMiles([a, b, c]));
  assert.equal(shortestSubsetPath(pts, 3, { onePerCustomer: true }).miles, best);
  assert.equal(shortestSubsetPath(locationsFor(suite[0]), 2, { onePerCustomer: true }), null);
});
