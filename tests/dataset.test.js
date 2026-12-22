import { test } from "node:test";
import assert from "node:assert/strict";
import { ACCOUNTS } from "../src/accounts.js";
import { riskScore, riskTierFor } from "../src/scoring.js";
import { REGIONS, RISK_TIERS, fleetSize } from "../public/filters.js";

test("dataset has 24-28 accounts spread across the 4 regions", () => {
  assert.ok(ACCOUNTS.length >= 24 && ACCOUNTS.length <= 28, "count " + ACCOUNTS.length);
  for (const region of REGIONS) {
    const n = ACCOUNTS.filter((a) => a.region === region).length;
    assert.ok(n >= 4, region + " has only " + n);
  }
  assert.deepEqual([...new Set(ACCOUNTS.map((a) => a.region))].sort(), [...REGIONS].sort());
});

test("every account matches the schema and sane bounds", () => {
  const ids = new Set();
  for (const a of ACCOUNTS) {
    assert.match(a.id, /^[a-z0-9-]+$/);
    assert.ok(!ids.has(a.id), "duplicate id " + a.id);
    ids.add(a.id);
    for (const k of ["name", "city", "note"]) assert.ok(typeof a[k] === "string" && a[k].length > 3, a.id + "." + k);
    assert.match(a.state, /^[A-Z]{2}$/);
    // contiguous US bounding box
    assert.ok(a.lat > 24.5 && a.lat < 49.5, a.id + " lat");
    assert.ok(a.lng > -125 && a.lng < -66.5, a.id + " lng");
    assert.ok(a.partsWallet >= 100000 && a.partsWallet <= 5000000, a.id + " wallet");
    assert.ok(Number.isInteger(a.partsCapturePct) && a.partsCapturePct >= 0 && a.partsCapturePct <= 100);
    assert.ok(Number.isInteger(a.pmCompliancePct) && a.pmCompliancePct >= 0 && a.pmCompliancePct <= 100);
    assert.ok(Number.isInteger(a.openTickets) && a.openTickets >= 0 && a.openTickets <= 60);
    assert.ok(Number.isInteger(a.daysSinceVisit) && a.daysSinceVisit >= 0 && a.daysSinceVisit <= 365);
    assert.ok(RISK_TIERS.includes(a.riskTier), a.id + " tier");
    for (const k of ["excavators", "wheelLoaders", "generators", "skidSteers"]) {
      assert.ok(Number.isInteger(a.equipment[k]) && a.equipment[k] >= 0, a.id + "." + k);
    }
    assert.equal(a.fleetSize, fleetSize(a), a.id + " fleetSize must equal the equipment sum");
    assert.ok(a.fleetSize >= 5, a.id + " fleet");
  }
});

test("stored risk tiers agree with the documented risk score thresholds", () => {
  for (const a of ACCOUNTS) assert.equal(a.riskTier, riskTierFor(riskScore(a)), a.id);
  const counts = Object.fromEntries(RISK_TIERS.map((t) => [t, ACCOUNTS.filter((a) => a.riskTier === t).length]));
  for (const t of RISK_TIERS) assert.ok(counts[t] >= 4, "need a healthy mix of tiers, got " + JSON.stringify(counts));
});
