import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ACCOUNTS } from "../src/accounts.js";
import { ENRICHED } from "../src/scoring.js";
import { SYNTHETIC_PROSPECTS, enrichAccountCrm, buildSeedQuotes, buildSeedActivities, computeScorecard } from "../public/crm.js";
import { computeManagerScorecard, priorYearYtd, splitLocationFigures, locationFiguresFor, ytdAsOfLabel, DEMO_TODAY_ISO } from "../public/briefing.js";
import { locationsFor, allLocations } from "../public/locations.js";
import { phoneBar } from "../public/location-map.js";
import { locationView } from "../public/locations.js";

const suite = [...ENRICHED, ...SYNTHETIC_PROSPECTS].map((a) => enrichAccountCrm(a));
const active = ACCOUNTS.map((a) => enrichAccountCrm(a));
const HTML = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const UI = readFileSync(new URL("../public/field-sales-ui.js", import.meta.url), "utf8");
const APP = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const README = readFileSync(new URL("../README.md", import.meta.url), "utf8");

test("location figures sum exactly to each active account YTD and prior-year YTD", () => {
  assert.equal(active.length, 26);
  for (const acct of active) {
    const ids = locationsFor(acct).map((l) => l.id);
    const rows = splitLocationFigures(acct, ids);
    const again = splitLocationFigures(acct, ids);
    assert.deepEqual(rows, again, acct.id + " is deterministic");
    assert.equal(rows.reduce((s, r) => s + r.ytdRevenue, 0), acct.ytdRevenue, acct.id + " YTD");
    assert.equal(rows.reduce((s, r) => s + r.priorYearYtd, 0), priorYearYtd(acct), acct.id + " prior");
    for (const r of rows) {
      assert.equal(r.ytdRevenue, Math.round(r.ytdRevenue));
      assert.ok(r.ytdRevenue > 0, acct.id + " " + r.id);
      assert.ok(r.priorYearYtd > 0, acct.id + " prior " + r.id);
      const change = (r.ytdRevenue - r.priorYearYtd) / r.priorYearYtd;
      assert.ok(change >= -0.25 - 1e-12 && change <= 0.35 + 1e-12, acct.id + " " + r.id + " change " + change);
      assert.ok(r.vsPriorPct >= -25 && r.vsPriorPct <= 35, acct.id + " " + r.id + " displayed change");
    }
    const trends = new Set(rows.map((r) => r.vsPriorPct));
    assert.ok(trends.size >= 1);
  }
});

test("same inputs give the same location figures, and a different location id changes the split", () => {
  const acct = active.find((a) => a.id === "lone-star-pipeline");
  const ids = locationsFor(acct).map((l) => l.id);
  assert.deepEqual(splitLocationFigures(acct, ids), splitLocationFigures({ ...acct }, [...ids]));
  const hq = locationFiguresFor(acct, acct.id, ids);
  const sat = locationFiguresFor(acct, ids[1], ids);
  assert.notEqual(hq.ytdRevenue, sat.ytdRevenue);
  assert.equal(hq.ytdRevenue + ids.slice(1).reduce((s, id) => s + locationFiguresFor(acct, id, ids).ytdRevenue, 0), acct.ytdRevenue);
});

test("account, branch and scorecard totals stay unchanged after the location split", () => {
  const q = buildSeedQuotes(suite), acts = buildSeedActivities(suite);
  assert.equal(computeScorecard(suite, q, acts).ytdRevenue, 14937216);
  const before = JSON.stringify([suite.map((a) => a.ytdRevenue), computeScorecard(suite, q, acts), computeManagerScorecard(suite, q, acts)]);
  for (const acct of suite) splitLocationFigures(acct, locationsFor(acct).map((l) => l.id));
  assert.equal(JSON.stringify([suite.map((a) => a.ytdRevenue), computeScorecard(suite, q, acts), computeManagerScorecard(suite, q, acts)]), before);
  assert.equal(computeManagerScorecard(suite, q, acts).team.ytdRevenue, suite.filter((a) => !a.hiddenProspect).reduce((s, a) => s + a.ytdRevenue, 0));
  const allRows = active.flatMap((acct) => splitLocationFigures(acct, locationsFor(acct).map((l) => l.id)));
  assert.equal(allRows.reduce((sum, r) => sum + r.ytdRevenue, 0), 14937216);
  assert.equal(allRows.reduce((sum, r) => sum + r.priorYearYtd, 0), active.reduce((sum, a) => sum + priorYearYtd(a), 0));
});

test("prospects with no revenue and the YTD date label", () => {
  const prospect = suite.find((a) => a.isProspect);
  const rows = splitLocationFigures(prospect, locationsFor(prospect).map((l) => l.id));
  assert.ok(rows.every((r) => r.ytdRevenue === 0 && r.priorYearYtd == null && r.vsPriorPct == null && r.sharePct == null));
  assert.equal(DEMO_TODAY_ISO, "2026-12-28");
  assert.equal(ytdAsOfLabel(), "YTD as of Dec 28, 2026");
  const v = locationView(suite, { focusId: prospect.id });
  const bar = phoneBar(v, { activeId: prospect.id, allowRoute: false, ytdLine: "No revenue yet" });
  assert.match(bar.html, /No revenue yet/);
  assert.doesNotMatch(bar.html, /%/);
});

test("map briefings keep the location switch; follow-ups stay whole-account; uploaded accounts have no switch", () => {
  assert.match(UI, /This location/);
  assert.match(UI, /Whole account/);
  assert.match(UI, /crm\.briefingFromMap = Boolean\(fromMap\)/);
  assert.match(UI, /crm\.briefingScope = canSwitch && satellite \? "location" : "account"/);
  assert.match(UI, /data-brief-scope="location"/);
  assert.match(UI, /Whole account/);
  assert.match(UI, /openBriefing\(b\.dataset\.brief\)/);
  assert.match(APP, /fromMap: true/);
  assert.match(UI, /acct\.isUploaded/);
  assert.match(HTML, /id="briefing-title"/);
  assert.match(README, /Location YTD figures are synthetic and add up to the account total/);
  assert.doesNotMatch(README, /largest remainder|hash|weight/i);
});

test("route planner selector still lists every location and Coverage phone bar has no route button", () => {
  assert.equal(allLocations(suite).length, 132);
  assert.match(UI, /Add a location stop/);
  assert.match(APP, /allowRoute: false/);
  assert.match(UI, /allowRoute: true/);
  assert.match(readFileSync(new URL("../public/index.html", import.meta.url), "utf8"), /add stops from this map, the selector, or Accounts &amp; Activity/);
});

test("prospect briefings show the no-revenue message once per revenue card", () => {
  assert.doesNotMatch(UI, /<div class="sub">No revenue yet<\/div>/);
  assert.match(UI, /Whole account YTD.*No revenue yet/);
});
