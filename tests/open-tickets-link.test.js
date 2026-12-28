import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ACCOUNTS } from "../src/accounts.js";
import { openBreakdownLabel, requestedAccountId, splitOpenCount, triageTicketsUrl } from "../public/fleet.js";

const APP = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");

// Mirror of service-ticket-triage-ai src/queue.ts MAP_ACCOUNTS (shared source of truth).
const TRIAGE_REPOSITORY = {
  "heartland-earthworks": 9, "cornbelt-aggregate": 2, "hoosier-site-development": 5, "lakeshore-paving": 1,
  "north-star-excavating": 7, "buckeye-demolition": 3, "gateway-rail-aggregate": 11, "blue-ridge-civil": 4,
  "palmetto-site-works": 8, "lowcountry-marine-dredge": 10, "gulf-coast-storm-recovery": 6, "bluegrass-quarry-group": 2,
  "music-row-concrete": 5, "chattanooga-ridge-grading": 3, "red-river-aggregates": 8, "lone-star-pipeline": 12,
  "alamo-city-earthmoving": 4, "trinity-valley-contractors": 6, "sooner-roadbuilders": 2, "delta-levee-drainage": 4,
  "front-range-quarry": 5, "wasatch-mountain-excavation": 3, "snake-river-infrastructure": 7, "big-sky-aggregate": 3,
  "high-desert-utility": 6, "cheyenne-wind-civil": 1,
};

test("every map account links to Triage and its open count matches the Triage repository", () => {
  assert.equal(ACCOUNTS.length, Object.keys(TRIAGE_REPOSITORY).length);
  for (const account of ACCOUNTS) {
    assert.equal(TRIAGE_REPOSITORY[account.id], account.openTickets, account.id);
    const url = new URL(triageTicketsUrl(account));
    assert.equal(url.origin, "https://triage.jmottram-ai.com");
    assert.equal(url.searchParams.get("account"), account.id);
    assert.equal(Number(url.searchParams.get("openTickets")), account.openTickets);
    const b = splitOpenCount(account.openTickets);
    assert.equal(b.tickets + b.workOrders, account.openTickets);
  }
  assert.equal(openBreakdownLabel(12), "8 tickets · 4 work orders");
  assert.equal(openBreakdownLabel(1), "1 ticket · 0 work orders");
  assert.match(APP, /openBreakdownLabel\(a\.openTickets\)/);
});

test("map opens and focuses the account from ?account=<id> (and legacy #acct=)", () => {
  assert.equal(requestedAccountId("?account=lone-star-pipeline", ""), "lone-star-pipeline");
  assert.equal(requestedAccountId("?account=Lone-Star-Pipeline", ""), "lone-star-pipeline");
  assert.equal(requestedAccountId("", "#acct=blue-ridge-civil"), "blue-ridge-civil");
  assert.equal(requestedAccountId("?account=%3Cscript%3E", ""), null);
  assert.equal(requestedAccountId("", ""), null);
  assert.match(APP, /requestedAccountId\(location\.search, location\.hash\)/);
});
