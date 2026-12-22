import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ACCOUNTS } from "../src/accounts.js";
import { ENRICHED, BY_ID, riskScore, riskTierFor, priorityScore, rankByPriority } from "../src/scoring.js";
import { buildBrief, haversineMiles, money } from "../src/brief.js";
import { walletGap, upsideDollars, targetCapture, filterAccounts, summarize, equipmentMatches } from "../public/filters.js";
import { project, VIEWBOX } from "../public/projection.js";

const sample = { partsWallet: 1000000, partsCapturePct: 40, openTickets: 6, pmCompliancePct: 60, daysSinceVisit: 45, equipment: { excavators: 4, wheelLoaders: 2, generators: 2, skidSteers: 2 } };

test("wallet gap and upside math is exact", () => {
  assert.equal(walletGap(sample), 600000);
  assert.equal(targetCapture(sample), 60);
  assert.equal(upsideDollars(sample), 200000);
  assert.equal(targetCapture({ ...sample, partsCapturePct: 70 }), 85, "target is capped at 85%");
  assert.equal(upsideDollars({ ...sample, partsCapturePct: 70 }), 150000);
  assert.equal(upsideDollars({ ...sample, partsCapturePct: 90 }), 0, "accounts already above 85% have no upside");
});

test("risk score weights: capture 30%, PM 25%, tickets 20%, staleness 25%", () => {
  // 0.30*60 + 0.25*40 + 0.20*50 + 0.25*50 = 18 + 10 + 10 + 12.5
  assert.equal(riskScore(sample), 50.5);
  assert.equal(riskScore({ ...sample, partsCapturePct: 100, pmCompliancePct: 100, openTickets: 0, daysSinceVisit: 0 }), 0);
  assert.equal(riskScore({ ...sample, partsCapturePct: 0, pmCompliancePct: 0, openTickets: 99, daysSinceVisit: 999 }), 100, "caps at 100");
  assert.equal(riskTierFor(50), "high");
  assert.equal(riskTierFor(49.9), "medium");
  assert.equal(riskTierFor(30), "medium");
  assert.equal(riskTierFor(29.9), "low");
});

test("priority rises with both upside and risk", () => {
  const base = ENRICHED[0];
  const worse = { ...base, partsCapturePct: Math.max(0, base.partsCapturePct - 10), openTickets: base.openTickets + 2 };
  assert.ok(priorityScore(worse) > priorityScore(base));
  const ranked = rankByPriority(ENRICHED);
  for (let i = 1; i < ranked.length; i++) assert.ok(ranked[i - 1].priorityScore >= ranked[i].priorityScore);
  for (const a of ENRICHED) assert.ok(a.priorityScore >= 0 && a.priorityScore <= 100, a.id);
});

test("filters: region, risk, equipment focus, search combine with AND", () => {
  assert.equal(filterAccounts(ENRICHED, {}).length, ENRICHED.length);
  const mw = filterAccounts(ENRICHED, { region: "Midwest" });
  assert.ok(mw.length > 0 && mw.every((a) => a.region === "Midwest"));
  const high = filterAccounts(ENRICHED, { region: "Midwest", risk: "high" });
  assert.ok(high.every((a) => a.region === "Midwest" && a.riskTier === "high"));
  const gen = filterAccounts(ENRICHED, { equipment: "generators" });
  assert.ok(gen.length > 0 && gen.length < ENRICHED.length);
  assert.ok(gen.every((a) => equipmentMatches(a, "generators")));
  assert.deepEqual(filterAccounts(ENRICHED, { search: "HOUSTON" }).map((a) => a.id), ["lone-star-pipeline"]);
  assert.equal(filterAccounts(ENRICHED, { search: "zzzz-nothing" }).length, 0);
});

test("KPI summary matches a manual calculation and updates with filters", () => {
  const all = summarize(ENRICHED);
  assert.equal(all.accountsShown, ENRICHED.length);
  assert.equal(all.totalWalletGap, ENRICHED.reduce((s, a) => s + Math.round((a.partsWallet * (100 - a.partsCapturePct)) / 100), 0));
  assert.equal(all.openTickets, ACCOUNTS.reduce((s, a) => s + a.openTickets, 0));
  assert.equal(all.highRiskAccounts, ACCOUNTS.filter((a) => a.riskTier === "high").length);
  const mw = summarize(filterAccounts(ENRICHED, { region: "Mountain West" }));
  assert.ok(mw.accountsShown < all.accountsShown);
  assert.equal(summarize([]).avgPmCompliance, 0);
});

test("brief: top 3 are the highest-priority accounts with exact dollar upside", () => {
  const brief = buildBrief(ENRICHED);
  const ranked = rankByPriority(ENRICHED);
  assert.deepEqual(brief.topPriorities.map((p) => p.id), ranked.slice(0, 3).map((a) => a.id));
  for (const p of brief.topPriorities) {
    const a = BY_ID.get(p.id);
    assert.equal(p.upside, a.upside);
    assert.ok(p.rationale.includes(money(a.upside)));
    assert.ok(p.signals.length >= 1 && p.nextStep.length > 20);
  }
  assert.ok(brief.recoveryPlays.length >= 2);
  assert.ok(brief.executiveCallouts.length >= 1);
});

test("brief: weekly plan covers Mon-Thu stops plus a Friday follow-up and never repeats an account", () => {
  const plan = buildBrief(ENRICHED).weeklyPlan;
  assert.equal(plan[plan.length - 1].day, "Friday");
  const stops = plan.flatMap((d) => d.stops.map((s) => s.id));
  assert.equal(new Set(stops).size, stops.length);
  assert.equal(stops.length, 8);
  assert.ok(haversineMiles(BY_ID.get("lone-star-pipeline"), BY_ID.get("alamo-city-earthmoving")) < 250);
});

test("brief works for tiny slices and a selected account", () => {
  const one = buildBrief([BY_ID.get("cheyenne-wind-civil")], { selected: BY_ID.get("cheyenne-wind-civil") });
  assert.equal(one.topPriorities.length, 1);
  assert.equal(one.kpis.accountsShown, 1);
  assert.equal(one.accountFocus.id, "cheyenne-wind-civil");
  assert.ok(one.executiveCallouts.length >= 1);
  const again = buildBrief([BY_ID.get("cheyenne-wind-civil")], { selected: BY_ID.get("cheyenne-wind-civil") });
  assert.deepEqual(one, again, "Demo Mode must be deterministic");
});

// ---- map geometry: every pin must land inside its own state's outline ----
const MAP = JSON.parse(readFileSync(new URL("../public/us-map.json", import.meta.url), "utf8"));

function rings(d) {
  const out = [];
  let cur = null;
  for (const [, cmd, rest] of d.matchAll(/([MLZ])([^MLZ]*)/g)) {
    if (cmd === "M") { cur = []; out.push(cur); }
    if (cmd === "Z") continue;
    const [x, y] = rest.split(",").map(Number);
    cur.push([x, y]);
  }
  return out;
}
function inside(pt, rs) {
  let c = false; // even-odd across all rings
  for (const ring of rs) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
    }
  }
  return c;
}

test("map geometry: 48 states + DC, viewBox matches the projection", () => {
  assert.equal(MAP.states.length, 49);
  assert.deepEqual(MAP.viewBox, [0, 0, VIEWBOX.width, VIEWBOX.height]);
  assert.ok(!MAP.states.some((s) => s.abbr === "AK" || s.abbr === "HI"));
});

test("every account pin projects inside its own state (accurate lat/lng placement)", () => {
  const byAbbr = new Map(MAP.states.map((s) => [s.abbr, rings(s.d)]));
  for (const a of ACCOUNTS) {
    const [x, y] = project(a.lat, a.lng);
    assert.ok(x > 0 && x < VIEWBOX.width && y > 0 && y < VIEWBOX.height, a.id + " off the map");
    assert.ok(byAbbr.has(a.state), "no outline for " + a.state);
    assert.ok(inside([x, y], byAbbr.get(a.state)), a.id + " (" + a.city + ", " + a.state + ") projects outside " + a.state);
  }
});

test("projection sanity: Seattle is top-left of Miami, Houston south of Denver", () => {
  const sea = project(47.6, -122.3), mia = project(25.76, -80.19), hou = project(29.76, -95.37), den = project(39.74, -104.99);
  assert.ok(sea[0] < mia[0] && sea[1] < mia[1]);
  assert.ok(hou[1] > den[1]);
});
