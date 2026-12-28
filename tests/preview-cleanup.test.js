import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ACCOUNTS } from "../src/accounts.js";
import {
  SYNTHETIC_PROSPECTS,
  enrichAccountCrm,
  suiteCoverageLabel,
  isPreviewTestQuote,
  buildSeedQuotes,
  BRANCH_TERRITORIES,
  branchForAccount,
} from "../public/crm.js";

const HTML = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const README = readFileSync(new URL("../README.md", import.meta.url), "utf8");

// Real ZIP prefixes (first three digits) and area codes used by each demo metro.
const METRO = {
  "Des Moines|IA": { zips: ["500", "501", "502", "503"], areas: ["515"] },
  "Omaha|NE": { zips: ["680", "681"], areas: ["402", "531"] },
  "Indianapolis|IN": { zips: ["460", "461", "462"], areas: ["317", "463"] },
  "Milwaukee|WI": { zips: ["530", "531", "532"], areas: ["414"] },
  "Minneapolis|MN": { zips: ["553", "554", "555"], areas: ["612", "763", "952"] },
  "Columbus|OH": { zips: ["430", "431", "432"], areas: ["614", "380"] },
  "Kansas City|MO": { zips: ["640", "641"], areas: ["816"] },
  "Asheville|NC": { zips: ["287", "288"], areas: ["828"] },
  "Columbia|SC": { zips: ["290", "291", "292"], areas: ["803", "839"] },
  "Savannah|GA": { zips: ["313", "314"], areas: ["912"] },
  "Mobile|AL": { zips: ["365", "366"], areas: ["251"] },
  "Lexington|KY": { zips: ["405"], areas: ["859"] },
  "Nashville|TN": { zips: ["370", "371", "372"], areas: ["615", "629"] },
  "Chattanooga|TN": { zips: ["373", "374"], areas: ["423"] },
  "Shreveport|LA": { zips: ["710", "711"], areas: ["318"] },
  "Houston|TX": { zips: ["770", "772", "773", "774", "775"], areas: ["713", "281", "832", "346"] },
  "San Antonio|TX": { zips: ["780", "781", "782"], areas: ["210", "726"] },
  "Fort Worth|TX": { zips: ["760", "761", "762"], areas: ["817", "682"] },
  "Oklahoma City|OK": { zips: ["730", "731"], areas: ["405", "572"] },
  "Little Rock|AR": { zips: ["720", "721", "722"], areas: ["501"] },
  "Denver|CO": { zips: ["800", "801", "802"], areas: ["303", "720"] },
  "Salt Lake City|UT": { zips: ["840", "841"], areas: ["801", "385"] },
  "Boise|ID": { zips: ["836", "837"], areas: ["208", "986"] },
  "Billings|MT": { zips: ["591"], areas: ["406"] },
  "Albuquerque|NM": { zips: ["870", "871"], areas: ["505"] },
  "Cheyenne|WY": { zips: ["820"], areas: ["307"] },
  "Waco|TX": { zips: ["766", "767"], areas: ["254"] },
  "Greensboro|NC": { zips: ["272", "273", "274"], areas: ["336"] },
  "Colorado Springs|CO": { zips: ["808", "809"], areas: ["719"] },
};

const suite = [...ACCOUNTS, ...SYNTHETIC_PROSPECTS].map((a) => enrichAccountCrm(a));

test("all 30 suite records have a ZIP and area code that match their city and state", () => {
  assert.equal(suite.length, 30);
  for (const a of suite) {
    const metro = METRO[a.city + "|" + a.state];
    assert.ok(metro, "no metro expectation for " + a.id + " " + a.city + ", " + a.state);
    const zip = String(a.address || "").match(/\b(\d{5})\b$/);
    assert.ok(zip, a.id + " address missing ZIP: " + a.address);
    assert.ok(String(a.address).includes(", " + a.city + ", " + a.state + " "), a.id + " address city/state mismatch: " + a.address);
    assert.ok(metro.zips.includes(zip[1].slice(0, 3)), a.id + " ZIP " + zip[1] + " does not match " + a.city + ", " + a.state);
    const phone = String(a.contactPhone || "").match(/^\((\d{3})\) 555-01\d{2}$/);
    assert.ok(phone, a.id + " phone not (AAA) 555-01xx: " + a.contactPhone);
    assert.ok(metro.areas.includes(phone[1]), a.id + " area code " + phone[1] + " does not match " + a.city + ", " + a.state);
  }
});

test("suite coverage label is derived from the data and matches header, scorecard copy, README, and OG", () => {
  const label = suiteCoverageLabel(ACCOUNTS, SYNTHETIC_PROSPECTS);
  const branches = new Set(suite.map((a) => branchForAccount(a)));
  assert.equal(ACCOUNTS.length, 26);
  assert.equal(SYNTHETIC_PROSPECTS.length, 4);
  assert.equal(branches.size, 6);
  assert.deepEqual([...branches].sort(), [...BRANCH_TERRITORIES].sort());
  assert.equal(label, "26 accounts + 4 new prospects · 6 branches");
  assert.match(HTML, new RegExp('id="suite-count">' + label.replace(/[+·]/g, "\\$&") + "<"));
  assert.doesNotMatch(HTML, /26 accounts · 4 regions/);
  assert.ok(README.includes(label), "README missing derived label");
  const og = HTML.match(/property="og:description" content="([^"]+)"/)[1];
  assert.ok(og.includes("territory coverage map") && og.length <= 155, og);
  assert.match(HTML, /<title>Field Sales App for Equipment Dealers \| Jason Mottram<\/title>/);
  assert.match(HTML, /property="og:title" content="Field Sales App for Equipment Dealers \| Jason Mottram"/);
});

test("seed quotes contain no test or preview leftovers", () => {
  const quotes = buildSeedQuotes(suite);
  assert.ok(quotes.length >= 8);
  for (const q of quotes) {
    assert.equal(isPreviewTestQuote(q), false, q.id);
    assert.doesNotMatch(q.description, /\btest\b/i, q.id + " " + q.description);
    assert.doesNotMatch(q.id, /600$/);
  }
  assert.equal(isPreviewTestQuote({ id: "Q-2612-600", description: "Preview test excavator seal & filter kit" }), true);
  assert.equal(isPreviewTestQuote({ id: "Q-2601", description: "Undercarriage & hydraulic hose PM bundle (4 excavators)" }), false);
});
