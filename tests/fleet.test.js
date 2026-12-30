import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ACCOUNTS } from "../src/accounts.js";
import { ENRICHED } from "../src/scoring.js";
import { buildLivePrompt } from "../src/live.js";
import { buildBrief } from "../src/brief.js";
import {
  buildFleetProfile,
  buildFleetRoster,
  buildPublicProfile,
  gpsDistribution,
  triageTicketsUrl,
  SYNTHETIC_DISCLAIMER,
} from "../public/fleet.js";

const APP = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const HTML = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const README = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const BRIEF = readFileSync(new URL("../src/brief.js", import.meta.url), "utf8");
const LIVE = readFileSync(new URL("../src/live.js", import.meta.url), "utf8");

test("Annual Parts Spend is the user-facing label across the map UI and docs", () => {
  assert.match(APP, /Annual Parts Spend/);
  assert.doesNotMatch(APP, /Annual parts wallet/i);
  assert.doesNotMatch(APP, /Annual Parts Wallet/);
  assert.match(BRIEF, /Annual Parts Spend Recovery/);
  assert.match(BRIEF, /annual parts spend/);
  assert.doesNotMatch(BRIEF, /parts wallet/i);
  assert.match(LIVE, /Annual Parts Spend/);
  assert.match(README, /Annual Parts Spend/);
  assert.doesNotMatch(README, /parts wallet/i);
  assert.match(HTML, /Fleet &amp; Public Account Profile/);
  assert.match(HTML, /id="fleet-drawer"/);
  assert.match(HTML, /id="fleet-close"/);
});

test("fleet roster is deterministic and matches fleetSize plus equipment category counts", () => {
  for (const account of ENRICHED) {
    const first = buildFleetRoster(account);
    const second = buildFleetRoster(account);
    assert.deepEqual(first, second, account.id + " roster must be deterministic");
    assert.equal(first.length, account.fleetSize, account.id + " roster length");
    for (const key of ["excavators", "wheelLoaders", "generators", "skidSteers"]) {
      assert.equal(first.filter((u) => u.category === key).length, account.equipment[key], account.id + " " + key);
    }
    const ids = new Set(first.map((u) => u.unitId));
    assert.equal(ids.size, first.length, account.id + " unit ids must be unique");
    for (const unit of first) {
      assert.ok(unit.make && unit.model && unit.unitId);
      assert.ok(unit.year >= 2012 && unit.year <= 2025);
      assert.equal(unit.ageYears, 2026 - unit.year);
      assert.ok(unit.hours > 0);
    }
    assert.deepEqual(buildFleetProfile(account), buildFleetProfile(account));
  }
});

test("GPS status is about 80% live and 20% field exceptions across the territory", () => {
  const dist = gpsDistribution(ENRICHED);
  assert.ok(dist.total >= 400, "expected a large synthetic fleet, got " + dist.total);
  assert.ok(dist.liveShare >= 0.75 && dist.liveShare <= 0.85, "live share " + dist.liveShare);
  assert.ok(dist.exceptionShare >= 0.15 && dist.exceptionShare <= 0.25, "exception share " + dist.exceptionShare);
  const labels = new Set();
  for (const account of ENRICHED) {
    for (const unit of buildFleetRoster(account)) {
      labels.add(unit.gps.live ? "live" : unit.gps.exception);
      if (unit.gps.live) {
        assert.match(unit.gps.label, /^Live · \d+m ago$/);
        assert.ok(Number.isFinite(unit.gps.lat) && Number.isFinite(unit.gps.lng));
        assert.match(unit.gps.jobsite, new RegExp(account.city + ", " + account.state));
        assert.ok(Math.abs(unit.gps.lat - account.lat) < 0.2);
        assert.ok(Math.abs(unit.gps.lng - account.lng) < 0.25);
      } else {
        assert.equal(unit.gps.status, "exception");
        assert.match(unit.gps.label, /No Power|Not Installed|Stale Signal|Shop Bay/);
      }
    }
  }
  for (const code of ["live", "no_power", "not_installed", "stale", "shop_bay"]) {
    assert.ok(labels.has(code), "missing GPS state " + code);
  }
});

test("public-record profile is synthetic, complete, and firewall-safe", () => {
  const j = (...p) => p.join("");
  const forbidden = [
    new RegExp(j("jackson", "ville"), "i"),
    new RegExp(j("northeast ", "florida"), "i"),
    new RegExp(j("\\bh", "vac\\b"), "i"),
    new RegExp(j("\\bm", "ep\\b"), "i"),
    new RegExp(j("building ", "solutions"), "i"),
  ];
  for (const account of ACCOUNTS) {
    const profile = buildPublicProfile(account);
    assert.equal(profile.synthetic, true);
    assert.equal(profile.disclaimer, SYNTHETIC_DISCLAIMER);
    assert.match(profile.usdot, /^\d{7}$/);
    assert.match(profile.fmcsaProfileId, /^FMCSA-DEMO-\d{7}$/);
    assert.ok(profile.safetyRating);
    assert.ok(profile.permits.length >= 2);
    assert.ok(profile.bids.length >= 1);
    assert.ok(profile.complianceNotes.length >= 1);
    const text = JSON.stringify(profile) + JSON.stringify(buildFleetProfile(account));
    assert.match(text, /Synthetic demo data/);
    for (const re of forbidden) assert.ok(!re.test(text), account.id + " profile matches " + re);
  }
});

test("Open Tickets deep-link uses the exact triage URL format", () => {
  for (const account of ACCOUNTS) {
    const url = triageTicketsUrl(account);
    const expected =
      "https://triage.jmottram-ai.com/?account=" +
      encodeURIComponent(account.id) +
      "&accountName=" +
      encodeURIComponent(account.name) +
      "&openTickets=" +
      account.openTickets;
    assert.equal(url, expected);
  }
  assert.match(APP, /triageTicketsUrl/);
  assert.match(APP, /target="_blank"/);
  assert.match(APP, /rel="noopener noreferrer"/);
  assert.match(README, /triage\.jmottram-ai\.com/);
  assert.match(README, /Fleet & Public Account Profile/);
});

test("Live AI prompt stays aligned with Annual Parts Spend and fleet profile context", () => {
  const brief = buildBrief(ENRICHED);
  const { prompt } = buildLivePrompt(ENRICHED, brief, "");
  assert.match(prompt, /Annual Parts Spend/);
  assert.match(prompt, /Fleet & Public Account Profile/);
  assert.match(LIVE, /Annual Parts Spend/);
  assert.match(LIVE, /Fleet & Public Account Profile/);
  assert.ok(prompt.includes('"partsWallet"'), "internal partsWallet field stays in the payload");
  assert.ok(prompt.includes('"annualPartsSpend"'));
});

test("UI shell keeps the home link, analytics beacon, and CSP-safe markup", () => {
  assert.match(HTML, /<a class=\"badge-home site-emblem-link\" href=\"https:\/\/jmottram-ai\.com\" title=\"Back to jmottram-ai\.com home\">/);
  assert.match(HTML, /53a13737f1c449678388060961bcebe1/);
  assert.doesNotMatch(HTML, /\son[a-z]+=/i);
  assert.doesNotMatch(APP, /onclick=/i);
  const headers = readFileSync(new URL("../public/_headers", import.meta.url), "utf8");
  assert.match(headers, /Content-Security-Policy/);
  assert.match(headers, /script-src 'self' https:\/\/static\.cloudflareinsights\.com/);
});
