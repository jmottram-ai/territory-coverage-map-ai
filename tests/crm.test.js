import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ACCOUNTS } from "../src/accounts.js";
import { ENRICHED } from "../src/scoring.js";
import { triageTicketsUrl } from "../public/fleet.js";
import {
  VIEWS,
  LOST_REASONS,
  parseView,
  buildAppUrl,
  canLogQuote,
  canLogFieldActivity,
  canCloseQuote,
  enrichAccountCrm,
  SYNTHETIC_PROSPECTS,
  buildSeedQuotes,
  buildSeedActivities,
  addQuote,
  setQuoteStatus,
  addActivity,
  buildNavigateDirectUrl,
  buildGoogleMapsRouteUrl,
  buildAppleMapsRouteUrl,
  buildWazeNextStopUrl,
  computeScorecard,
  parseCustomerUpload,
} from "../public/crm.js";

const HTML = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");

test("view routing parses ?view= values and builds clean URLs with ?account=", () => {
  assert.equal(parseView(""), "coverage");
  assert.equal(parseView("?view=crm"), "crm");
  assert.equal(parseView("?view=routes"), "routes");
  assert.equal(parseView("?view=scorecard"), "scorecard");
  assert.equal(parseView("?view=CRM&account=lone-star-pipeline"), "crm");
  assert.equal(parseView("?view=unknown"), "coverage");

  assert.equal(buildAppUrl({ view: "coverage" }), "/");
  assert.equal(buildAppUrl({ view: "crm" }), "/?view=crm");
  assert.equal(buildAppUrl({ view: "crm", accountId: "lone-star-pipeline" }), "/?view=crm&account=lone-star-pipeline");
  assert.equal(buildAppUrl({ view: "routes", accountId: "heartland-earthworks" }), "/?view=routes&account=heartland-earthworks");
  assert.deepEqual(VIEWS, ["coverage", "crm", "routes", "followups", "scorecard"]);
});

test("role switcher enforces Inside Sales (quotes only) vs Field Sales Rep permissions", () => {
  assert.equal(canLogQuote("inside"), true);
  assert.equal(canLogQuote("field"), true);
  assert.equal(canLogFieldActivity("inside"), false);
  assert.equal(canLogFieldActivity("field"), true);
  assert.equal(canCloseQuote("inside"), false);
  assert.equal(canCloseQuote("field"), true);

  const enriched = ENRICHED.map((a) => enrichAccountCrm(a));
  const quotes = buildSeedQuotes(enriched);
  const openQ = quotes.find((q) => q.status === "open");
  assert.ok(openQ);

  assert.throws(() => setQuoteStatus(quotes, openQ.id, "won", null, "inside"), /Field Sales Rep/);
  assert.throws(
    () => addActivity([], { accountId: openQ.accountId, visitType: "On-site Visit", notes: "Test", role: "inside" }),
    /Field Sales Rep/,
  );
});

test("route export URLs generate valid Google Maps, Apple Maps, and Waze links", () => {
  const stops = ENRICHED.slice(0, 3).map((a) => enrichAccountCrm(a));

  const gUrl = new URL(buildGoogleMapsRouteUrl(stops));
  assert.equal(gUrl.origin, "https://www.google.com");
  assert.equal(gUrl.pathname, "/maps/dir/");
  assert.equal(gUrl.searchParams.get("origin"), stops[0].address);
  assert.equal(gUrl.searchParams.get("destination"), stops[2].address);
  assert.equal(gUrl.searchParams.get("waypoints"), stops[1].address);

  const aUrl = buildAppleMapsRouteUrl(stops);
  assert.ok(aUrl.startsWith("https://maps.apple.com/?saddr="));
  assert.ok(aUrl.includes("+to:"));
  assert.ok(aUrl.includes("&dirflg=d"));

  const wUrl = new URL(buildWazeNextStopUrl(stops));
  assert.equal(wUrl.origin, "https://waze.com");
  assert.equal(wUrl.pathname, "/ul");
  assert.equal(wUrl.searchParams.get("navigate"), "yes");
  assert.equal(wUrl.searchParams.get("ll"), stops[0].lat.toFixed(5) + "," + stops[0].lng.toFixed(5));

  const direct = new URL(buildNavigateDirectUrl(stops[0]));
  assert.equal(direct.searchParams.get("destination"), stops[0].address);
  assert.equal(buildGoogleMapsRouteUrl([]), null);
  assert.equal(buildAppleMapsRouteUrl([]), null);
  assert.equal(buildWazeNextStopUrl([]), null);
});

test("quote Won/Lost and scorecard aggregation update live metrics accurately", () => {
  const accounts = [...ENRICHED.map((a) => enrichAccountCrm(a)), ...SYNTHETIC_PROSPECTS.map((p) => enrichAccountCrm(p))];
  let quotes = buildSeedQuotes(accounts);
  let activities = buildSeedActivities(accounts);

  const before = computeScorecard(accounts, quotes, activities, { visitTarget: 20 });
  assert.ok(before.ytdRevenue > 0);
  assert.equal(before.monthlyTotals.length, 3);
  assert.equal(before.quotesDeliveredCount, quotes.length);

  // Inside Sales logs a new quote
  quotes = addQuote(quotes, {
    accountId: "lone-star-pipeline",
    accountName: "Lone Star Pipeline Services",
    description: "Hydraulic pump & seal kit",
    amount: 45000,
    createdBy: "inside",
  });
  const newId = quotes[0].id;
  const afterAdd = computeScorecard(accounts, quotes, activities, { visitTarget: 20 });
  assert.equal(afterAdd.quotesDeliveredCount, before.quotesDeliveredCount + 1);
  assert.equal(afterAdd.activePipelineCount, before.activePipelineCount + 1);
  assert.equal(afterAdd.activePipelineValue, before.activePipelineValue + 45000);

  // Field Sales Rep marks it Won
  quotes = setQuoteStatus(quotes, newId, "won", null, "field");
  const afterWon = computeScorecard(accounts, quotes, activities, { visitTarget: 20 });
  assert.equal(afterWon.wonCount, before.wonCount + 1);
  assert.equal(afterWon.ytdRevenue, before.ytdRevenue + 45000);
  assert.equal(afterWon.monthlyTotals[2].amount, before.monthlyTotals[2].amount + 45000);

  // Log another quote and mark Lost with Lost Reason
  quotes = addQuote(quotes, {
    accountId: "heartland-earthworks",
    accountName: "Heartland Earthworks",
    description: "Track chain assembly",
    amount: 30000,
    createdBy: "inside",
  });
  const lostId = quotes[0].id;
  assert.throws(() => setQuoteStatus(quotes, lostId, "lost", "", "field"), /Lost Reason/);
  quotes = setQuoteStatus(quotes, lostId, "lost", LOST_REASONS[0], "field");
  const afterLost = computeScorecard(accounts, quotes, activities, { visitTarget: 20 });
  assert.equal(afterLost.lostCount, before.lostCount + 1);
  const priceReason = afterLost.lostReasonMix.find((r) => r.reason === LOST_REASONS[0]);
  assert.ok(priceReason && priceReason.count >= 2);

  // Field Sales Rep logs an activity with follow-up
  activities = addActivity(activities, {
    accountId: "lone-star-pipeline",
    accountName: "Lone Star Pipeline Services",
    visitType: "On-site Visit",
    notes: "Reviewed hydraulic pump delivery schedule.",
    followUpDate: "2027-01-09",
    role: "field",
  });
  const afterAct = computeScorecard(accounts, quotes, activities, { visitTarget: 20 });
  assert.equal(afterAct.visitsLogged, before.visitsLogged + 1);
  assert.equal(afterAct.scheduledFollowUps.length, before.scheduledFollowUps.length + 1);
});

test("single source of truth keeps all 26 Triage open counts intact and prospects clean", () => {
  const enriched = ACCOUNTS.map((a) => enrichAccountCrm(a));
  assert.equal(enriched.length, 26);
  const loneStar = enriched.find((a) => a.id === "lone-star-pipeline");
  assert.ok(loneStar);
  assert.equal(loneStar.openTickets, 12);
  const tUrl = new URL(triageTicketsUrl(loneStar));
  assert.equal(tUrl.origin, "https://triage.jmottram-ai.com");
  assert.equal(tUrl.searchParams.get("account"), "lone-star-pipeline");
  assert.equal(tUrl.searchParams.get("openTickets"), "12");

  for (const p of SYNTHETIC_PROSPECTS) {
    assert.equal(p.isProspect, true);
    assert.equal(p.openTickets, 0);
    assert.notEqual(p.state, "FL");
  }
});

test("CSV and JSON customer uploads parse cleanly into CRM accounts", () => {
  const csv = "name,city,state,region,status,ytdRevenue\nPrairie Ridge Paving,Wichita,KS,Midwest,new,0\n";
  const fromCsv = parseCustomerUpload(csv, "test.csv");
  assert.equal(fromCsv.length, 1);
  assert.equal(fromCsv[0].name, "Prairie Ridge Paving");
  assert.equal(fromCsv[0].crmStatus, "new");
  assert.equal(fromCsv[0].isUploaded, true);

  const json = JSON.stringify([{ name: "Canyon Rim Aggregates", city: "Flagstaff", state: "AZ", region: "Mountain West", status: "active", ytdRevenue: 410000 }]);
  const fromJson = parseCustomerUpload(json, "test.json");
  assert.equal(fromJson.length, 1);
  assert.equal(fromJson[0].crmStatus, "active");
  assert.equal(fromJson[0].ytdRevenue, 410000);
});

test("HTML shell exposes Field Sales branding, 5 tabs, role switcher, and keeps beacon & CSP safety", () => {
  assert.match(HTML, /Field Sales: Territory Map &amp; CRM/);
  assert.match(HTML, /id="tab-coverage"/);
  assert.match(HTML, /id="tab-crm"/);
  assert.match(HTML, /id="tab-routes"/);
  assert.match(HTML, /id="tab-scorecard"/);
  assert.match(HTML, /id="role-switcher"/);
  assert.match(HTML, /id="reset-demo-data"/);
  assert.match(HTML, /53a13737f1c449678388060961bcebe1/);
  assert.ok(HTML.includes("https://jmottram-ai.com"));
});
