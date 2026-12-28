import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ACCOUNTS } from "../src/accounts.js";
import { VIEWS, parseView, buildAppUrl, SYNTHETIC_PROSPECTS, enrichAccountCrm, buildSeedQuotes, buildSeedActivities } from "../public/crm.js";
import { project } from "../public/projection.js";
import {
  serviceQueueFor,
  buildCustomerSnapshot,
  buildTalkingPoints,
  fitViewBox,
  computeManagerScorecard,
  nearestAccounts,
  SIMULATED_LOCATIONS,
  priorYearYtd,
} from "../public/briefing.js";

const HTML = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const suite = [...ACCOUNTS, ...SYNTHETIC_PROSPECTS].map((a) => enrichAccountCrm(a));
const quotes = buildSeedQuotes(suite);
const activities = buildSeedActivities(suite);
const loneStar = suite.find((a) => a.id === "lone-star-pipeline");

test("five views: followups is routable and existing ?view= deep links still work", () => {
  assert.deepEqual(VIEWS, ["coverage", "crm", "routes", "followups", "scorecard"]);
  assert.equal(parseView("?view=followups"), "followups");
  assert.equal(parseView("?view=crm&account=lone-star-pipeline"), "crm");
  assert.equal(parseView("?view=routes"), "routes");
  assert.equal(parseView("?view=scorecard"), "scorecard");
  assert.equal(buildAppUrl({ view: "followups" }), "/?view=followups");
  assert.equal(buildAppUrl({ view: "crm", accountId: "lone-star-pipeline" }), "/?view=crm&account=lone-star-pipeline");
});

test("navigation is a labeled tab bar with icons for all five views, outside the header", () => {
  for (const v of VIEWS) assert.match(HTML, new RegExp('id="tab-' + v + '"'));
  assert.equal((HTML.match(/class="tab-ico"/g) || []).length, 5);
  assert.ok(HTML.indexOf("</header>") < HTML.indexOf('id="app-tabs"'), "tab bar should sit outside the header");
  assert.match(HTML, /id="view-followups"/);
  assert.match(HTML, /id="briefing"/);
  assert.match(HTML, /aria-modal="false"/);
});

test("Lone Star service queue mirrors Triage: 12 open = 8 tickets + 4 work orders with approved WO statuses", () => {
  const q = serviceQueueFor(loneStar);
  assert.equal(q.open, 12);
  assert.equal(q.tickets.length, 8);
  assert.equal(q.workOrders.length, 4);
  assert.deepEqual(q.workOrders.map((w) => w.status), ["Waiting for Approval", "Waiting for Parts", "Tech Working on It", "Waiting for Approval"]);
  const approved = new Set(["Waiting for Parts", "Waiting for Tech", "Waiting for Approval", "Tech Assigned", "Tech Working on It"]);
  for (const a of ACCOUNTS) {
    const s = serviceQueueFor(a);
    assert.equal(s.open, a.openTickets, a.id);
    for (const w of s.workOrders) assert.ok(approved.has(w.status), a.id + " " + w.status);
    for (const t of s.tickets) assert.ok(["New", "Triaged"].includes(t.status));
  }
  const prospect = suite.find((a) => a.isProspect);
  assert.equal(serviceQueueFor(prospect).open, 0);
});

test("customer snapshot has YTD vs last year, last visit note, quotes with ages, follow-ups", () => {
  const snap = buildCustomerSnapshot(loneStar, { quotes, activities, routeIds: [] });
  assert.equal(snap.ytdRevenue, loneStar.ytdRevenue);
  assert.ok(snap.priorYearYtd > 0);
  assert.equal(snap.priorYearYtd, priorYearYtd(loneStar));
  assert.equal(snap.lastVisit.date, "2026-12-22");
  assert.match(snap.lastVisit.note, /Q-2601/);
  assert.equal(snap.openQuotes.length, 1);
  assert.equal(snap.openQuotes[0].id, "Q-2601");
  assert.equal(snap.openQuotes[0].ageDays, 6);
  assert.equal(snap.followUps.length, 1);
  assert.equal(snap.followUps[0].followUpDate, "2026-12-30");
  const pts = buildTalkingPoints(snap);
  assert.ok(pts.some((p) => /1 WO Waiting for Parts, give an update/.test(p)), pts.join(" | "));
  assert.ok(pts.some((p) => /2 WOs Waiting for Approval/.test(p)), pts.join(" | "));
  assert.ok(pts.some((p) => /Quote Q-2601 was sent 6 days ago/.test(p)), pts.join(" | "));
  assert.ok(pts.length <= 5);
});

test("talking points flag quotes older than a week as needing a decision", () => {
  const palmetto = suite.find((a) => a.id === "palmetto-site-works");
  const snap = buildCustomerSnapshot(palmetto, { quotes, activities });
  const pts = buildTalkingPoints(snap);
  assert.ok(pts.some((p) => /Quote Q-2603 is 10 days old, ask for a decision/.test(p)), pts.join(" | "));
});

test("fitViewBox zooms tighter than the full map and contains every point with padding", () => {
  const sc = ACCOUNTS.filter((a) => a.region === "South Central");
  assert.equal(sc.length, 6);
  const pts = sc.map((a) => project(a.lat, a.lng));
  const vb = fitViewBox(pts, { pad: 70 });
  assert.ok(vb.w < 975 * 0.7, "expected a tighter zoom, got width " + vb.w);
  assert.ok(Math.abs(vb.w / vb.h - 975 / 610) < 0.01);
  for (const [x, y] of pts) {
    assert.ok(x >= vb.x && x <= vb.x + vb.w && y >= vb.y && y <= vb.y + vb.h);
  }
  for (const region of ["Midwest", "Southeast", "Mountain West"]) {
    const r = fitViewBox(ACCOUNTS.filter((a) => a.region === region).map((a) => project(a.lat, a.lng)), { pad: 70 });
    assert.ok(r.w < 975, region + " should zoom in");
  }
  assert.equal(fitViewBox([]), null);
});

test("manager scorecard derives branch KPIs, targets, and a ranked leaderboard", () => {
  const m = computeManagerScorecard(suite, quotes, activities, { weeks: 4 });
  assert.equal(m.branches.length, 6);
  assert.equal(m.leaderboard.length, 6);
  for (let i = 1; i < m.leaderboard.length; i++) assert.ok(m.leaderboard[i - 1].attainmentPct >= m.leaderboard[i].attainmentPct);
  const branchYtd = m.branches.reduce((s, b) => s + b.ytdRevenue, 0);
  assert.equal(branchYtd, m.team.ytdRevenue);
  assert.equal(m.team.pipelineCount, quotes.filter((q) => q.status === "open").length);
  assert.equal(m.team.visits, activities.length);
  assert.ok(m.team.target > 0 && m.team.attainmentPct > 0);
  assert.equal(m.branches.reduce((s, b) => s + b.accounts, 0), 30);
});

test("near me uses a simulated location and orders accounts by distance", () => {
  const houston = SIMULATED_LOCATIONS.find((l) => l.id === "houston");
  const near = nearestAccounts(suite, houston, 5);
  assert.equal(near.length, 5);
  assert.equal(near[0].account.id, "lone-star-pipeline");
  assert.equal(near[0].miles, 0);
  for (let i = 1; i < near.length; i++) assert.ok(near[i].miles >= near[i - 1].miles);
});
