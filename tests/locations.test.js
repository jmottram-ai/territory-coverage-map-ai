import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { geoContains } from "d3-geo";
import { feature } from "topojson-client";
import { ACCOUNTS } from "../src/accounts.js";
import { ENRICHED } from "../src/scoring.js";
import { REGIONS, summarize } from "../public/filters.js";
import { routeRegionFilter, computeManagerScorecard } from "../public/briefing.js";
import {
  BRANCH_TERRITORIES, SYNTHETIC_PROSPECTS, enrichAccountCrm, branchForAccount, haversineMiles, routeDistanceMiles,
  buildGoogleMapsRouteUrl, buildAppleMapsRouteUrl, buildWazeNextStopUrl, buildSeedQuotes, buildSeedActivities,
  computeScorecard, parseCustomerUpload, buildAppUrl,
} from "../public/crm.js";
import {
  SATELLITE_LOCATIONS as SATS, STATE_REGION, satellitesFor, parentIdOf, locationsFor, allLocations, resolveStops,
  locationView, locationAriaLabel, locationCountLabel, shortestOrder, shortestSubsetPath,
} from "../public/locations.js";
import { layoutLocations, locationLayerSvg, focusBarHtml } from "../public/location-map.js";

const suite = [...ENRICHED, ...SYNTHETIC_PROSPECTS].map((a) => enrichAccountCrm(a));
const byId = (id) => suite.find((a) => a.id === id);
const branchOf = (l) => l.branchTerritory;
const regionOf = (l) => l.region;

test("every one of the 30 customers has 2-5 satellites, about 100 in total", () => {
  assert.equal(suite.length, 30);
  for (const a of suite) {
    const n = satellitesFor(a).length;
    assert.ok(n >= 2 && n <= 5, a.id + " has " + n);
  }
  assert.ok(SATS.length >= 90 && SATS.length <= 110, "total " + SATS.length);
  for (const s of SATS) assert.ok(byId(s.accountId), "orphan " + s.id);
});

test("location ids are unique and corporate ids equal account ids", () => {
  const locs = allLocations(suite);
  assert.equal(new Set(locs.map((l) => l.id)).size, suite.length + SATS.length);
  for (const a of suite) assert.equal(locationsFor(a)[0].id, a.id);
  for (const s of SATS) assert.equal(parentIdOf(s.id), s.accountId);
});

test("satellites are assigned to region and territory by their own state", () => {
  for (const a of ACCOUNTS) assert.equal(STATE_REGION[a.state], a.region);
  for (const s of SATS) {
    assert.ok(REGIONS.includes(s.region) && BRANCH_TERRITORIES.includes(s.branchTerritory), s.id);
    assert.equal(s.region, STATE_REGION[s.state]);
    assert.equal(s.branchTerritory, branchForAccount({ state: s.state }));
  }
  const cross = SATS.find((s) => s.accountId === "lone-star-pipeline" && s.state === "LA");
  assert.equal(cross.branchTerritory, "Southeast Gulf");
  assert.equal(cross.region, "South Central");
  assert.ok(SATS.some((s) => s.region !== byId(s.accountId).region));
  const gulf = locationView(suite, { region: "Southeast Gulf", regionOf: branchOf });
  assert.ok(gulf.shown.some((l) => l.id === cross.id));
  assert.ok(!gulf.shown.some((l) => l.id === "lone-star-pipeline"));
});

test("placement: on land in the stated state, near HQ, consistent address and phone", () => {
  const topo = createRequire(import.meta.url)("us-atlas/states-10m.json");
  const feats = feature(topo, topo.objects.states).features;
  const names = Object.fromEntries(JSON.parse(readFileSync(new URL("../public/us-map.json", import.meta.url), "utf8")).states.map((s) => [s.abbr, s.name]));
  const ZIP = { VA: "22-24", WV: "24-26", NC: "27-28", SC: "29", GA: "30-31", AL: "35-36", TN: "37-38", MS: "38-39", KY: "40-42", OH: "43-45", IN: "46-47", MI: "48-49", IA: "50-52", WI: "53-54", MN: "55-56", SD: "57", ND: "58", MT: "59", IL: "60-62", MO: "63-65", KS: "66-67", NE: "68-69", LA: "70-71", AR: "71-72", OK: "73-74", TX: "75-79", CO: "80-81", WY: "82-83", ID: "83", UT: "84", AZ: "85-86", NM: "87-88", NV: "89" };
  const AREA = { VA: "276 434 540 703 757 804", NC: "252 336 704 828 910 919", SC: "803 843 864", GA: "229 404 478 706 770 912", AL: "205 251 256 334", TN: "423 615 731 865 901 931", MS: "228 601 662", KY: "270 502 606 859", OH: "216 234 330 419 440 513 614 740 937", IN: "219 260 317 574 765 812", IA: "319 515 563 641 712", WI: "262 414 608 715 920", MN: "218 320 507 612 651 763 952", MT: "406", MO: "314 417 573 636 660 816", KS: "316 620 785 913", NE: "308 402 531", LA: "225 318 337 504 985", AR: "479 501 870", OK: "405 539 580 918", TX: "210 214 254 281 325 361 409 432 512 713 806 817 830 903 915 936 940 956 972 979", CO: "303 719 720 970", WY: "307", ID: "208", UT: "385 435 801", NM: "505 575" };
  const seen = new Set(suite.map((a) => a.lat + "," + a.lng));
  for (const s of SATS) {
    const f = feats.find((x) => x.properties.name === names[s.state]);
    assert.ok(geoContains(f, [s.lng, s.lat]), s.id + " not on land in " + s.state);
    const p = byId(s.accountId), d = haversineMiles(p.lat, p.lng, s.lat, s.lng);
    assert.ok(d >= 8 && d <= 200, s.id + " is " + d + " mi from HQ");
    assert.ok(s.address.endsWith(", " + s.city + ", " + s.state + " " + s.zip), s.id);
    const [lo, hi = lo] = ZIP[s.state].split("-").map(Number), pre = Number(s.zip.slice(0, 2));
    assert.ok(pre >= lo && pre <= hi, s.id + " zip " + s.zip);
    const m = s.phone.match(/^\((\d{3})\) 555-01\d{2}$/);
    assert.ok(m && AREA[s.state].split(" ").includes(m[1]), s.id + " phone " + s.phone);
    assert.ok(!seen.has(s.lat + "," + s.lng), s.id + " stacked");
    seen.add(s.lat + "," + s.lng);
  }
});

test("totals are unchanged and satellites carry no financials", () => {
  assert.equal(ACCOUNTS.length, 26);
  assert.equal(SYNTHETIC_PROSPECTS.length, 4);
  assert.deepEqual(summarize(ENRICHED), { accountsShown: 26, totalWalletGap: 12480400, totalUpside: 4920300, highRiskAccounts: 9, openTickets: 137, avgPmCompliance: 72.3 });
  const q = buildSeedQuotes(suite), acts = buildSeedActivities(suite);
  const before = JSON.stringify([suite, computeScorecard(suite, q, acts), computeManagerScorecard(suite, q, acts)]);
  assert.equal(computeScorecard(suite, q, acts).ytdRevenue, 14937216);
  const locs = allLocations(suite);
  resolveStops(locs.map((l) => l.id), suite);
  locationView(suite, { region: "Midwest", focusId: suite[0].id });
  assert.equal(JSON.stringify([suite, computeScorecard(suite, q, acts), computeManagerScorecard(suite, q, acts)]), before);
  for (const l of [...SATS, ...locs.filter((x) => x.kind === "satellite")])
    for (const k of Object.keys(l)) assert.ok(!/revenue|wallet|upside|ticket|capture|score|fleet/i.test(k), k);
  const ui = readFileSync(new URL("../public/field-sales-ui.js", import.meta.url), "utf8");
  assert.match(ui, /return \[\.\.\.enrichedBase, \.\.\.enrichedProspects, \.\.\.crm\.uploadedAccounts\]/);
});

test("map views: default, customer, region, and both", () => {
  assert.equal(locationView(suite).satellites.length, 0);
  const v = locationView(suite, { focusId: "lone-star-pipeline" });
  assert.equal(v.satellites.length, 5);
  assert.ok(v.shown.every((l) => v.isDimmed(l) === (l.accountId !== "lone-star-pipeline")));
  const both = locationView(suite, { region: "South Central", focusId: "lone-star-pipeline", regionOf: branchOf });
  assert.equal(both.outsideCount, 1);
  assert.equal(both.outsideNote, "1 satellite location outside South Central");
  assert.match(focusBarHtml(both, "South Central", branchOf), /1 satellite location outside South Central/);
  const only = locationView(suite, { region: "South Central", regionOf: branchOf });
  assert.deepEqual(layoutLocations(both, 330).vb, layoutLocations(only, 330).vb);
  assert.equal(locationCountLabel(only.shown), "29 locations (6 corporate offices, 23 satellites)");
  const guest = locationView(suite, { region: "Southeast Gulf", focusId: "lone-star-pipeline", regionOf: branchOf });
  assert.ok(guest.corpOutside && guest.outsideCount === 4);
});

test("markers are spaced apart, keyboard reachable and named in every region", () => {
  const cases = [...REGIONS.map((r) => locationView(ENRICHED, { region: r, regionOf })), ...BRANCH_TERRITORIES.map((r) => locationView(suite, { region: r, regionOf: branchOf }))];
  for (const v of cases) for (const cw of [326, 900]) {
    const L = layoutLocations(v, cw);
    assert.equal(L.markers.length, v.shown.length);
    L.markers.forEach((a, i) => L.markers.slice(i + 1).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= L.spacing * 0.98)));
    assert.equal((locationLayerSvg(v, L).match(/tabindex="0" role="button"/g) || []).length, v.shown.length);
  }
  const site = locationsFor(byId("lone-star-pipeline")).find((l) => l.city === "Beaumont");
  assert.equal(locationAriaLabel(site), "Lone Star Pipeline Services, Beaumont yard, satellite location");
});

test("routes saved before satellites existed and ?account= links still work", () => {
  const saved = JSON.parse('{"routeIds":["lone-star-pipeline","gateway-rail-aggregate","brazos-earthworks-prospect"]}');
  const stops = resolveStops(saved.routeIds, suite);
  assert.deepEqual(stops.map((s) => s.address), saved.routeIds.map((id) => byId(id).address));
  assert.equal(routeDistanceMiles(stops), routeDistanceMiles(saved.routeIds.map(byId)));
  assert.equal(buildAppUrl({ view: "routes", accountId: parentIdOf("lone-star-pipeline") }), "/?view=routes&account=lone-star-pipeline");
});

test("uploaded customers have no satellites but can be stops", () => {
  const up = parseCustomerUpload("name,city,state,region\nLone Star Pipeline,Houston,TX,South Central");
  assert.deepEqual(satellitesFor(up[0]), []);
  assert.equal(resolveStops([up[0].id], [...suite, ...up]).length, 1);
});

test("several stops for one customer export each site's own address", () => {
  const locs = locationsFor(byId("lone-star-pipeline"));
  const ids = [locs[1].id, locs[0].id, locs[5].id];
  const stops = resolveStops(ids, suite);
  assert.deepEqual(stops.map((s) => s.id), ids);
  assert.equal(new Set(stops.map((s) => s.address)).size, 3);
  assert.equal(routeDistanceMiles(stops), haversineMiles(stops[0].lat, stops[0].lng, stops[1].lat, stops[1].lng) + haversineMiles(stops[1].lat, stops[1].lng, stops[2].lat, stops[2].lng));
  const g = new URL(buildGoogleMapsRouteUrl(stops)).searchParams;
  assert.deepEqual([g.get("origin"), g.get("waypoints"), g.get("destination")], stops.map((s) => s.address));
  assert.equal(buildAppleMapsRouteUrl(stops), "https://maps.apple.com/?saddr=" + encodeURIComponent(stops[0].address) + "&daddr=" + stops.slice(1).map((s) => encodeURIComponent(s.address)).join("+to:") + "&dirflg=d");
  assert.ok(buildWazeNextStopUrl(stops).includes("ll=" + stops[0].lat.toFixed(5) + "%2C" + stops[0].lng.toFixed(5)));
  assert.deepEqual(resolveStops(ids.filter((id) => id !== ids[0]), suite).map((s) => s.id), ids.slice(1));
  const f = routeRegionFilter(allLocations(suite), stops, "South Central", branchOf);
  assert.equal(f.outsideCount, 1);
});

test("Shortest order keeps the start, is optimal for small routes, and never lengthens", () => {
  const pts = allLocations(suite).filter((l) => l.branchTerritory === "South Central").slice(0, 6);
  const perms = (a) => (a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])));
  const best = Math.min(...perms(pts.slice(1)).map((p) => routeDistanceMiles([pts[0], ...p])));
  const input = [...pts];
  const r = shortestOrder(input);
  assert.deepEqual(input, pts, "input is not mutated");
  assert.equal(r.method, "exact");
  assert.equal(r.after, best);
  assert.equal(r.stops[0], pts[0]);
  assert.equal(shortestOrder(r.stops).changed, false);
  const many = allLocations(suite).slice(0, 16);
  const h = shortestOrder(many);
  assert.equal(h.method, "heuristic");
  assert.ok(h.after <= h.before && h.stops[0] === many[0] && new Set(h.stops).size === 16);
  assert.equal(shortestOrder(pts.slice(0, 2)).changed, false);
  assert.equal(shortestSubsetPath(pts, 4).miles, Math.min(...perms(pts).map((p) => routeDistanceMiles(p.slice(0, 4)))));
  const ui = readFileSync(new URL("../public/field-sales-ui.js", import.meta.url), "utf8");
  assert.equal((ui.match(/shortestOrder\(stops\)/g) || []).length, 1);
  assert.match(ui, /\$\("route-shortest"\)\?\.addEventListener\("click", \(\) => \{\s*const res = shortestOrder\(stops\)/);
});
