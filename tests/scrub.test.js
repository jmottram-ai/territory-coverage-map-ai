import { test } from "node:test";
import assert from "node:assert/strict";
import { scrubPii, totalRedactions } from "../src/scrub.js";

test("redacts emails and phone numbers", () => {
  const { text, redactions } = scrubPii("Call Dana at (515) 555-0142 or 515.555.0199, email dana.smith@example.com");
  assert.ok(!/555/.test(text) && !/@/.test(text), text);
  assert.equal(redactions.phone, 2);
  assert.equal(redactions.email, 1);
  assert.match(text, /\[REDACTED_PHONE\]/);
});

test("redacts SSNs, card numbers and street addresses", () => {
  const { text, redactions } = scrubPii("SSN 123-45-6789, card 4111 1111 1111 1111, ship to 4821 North Maple Street.");
  assert.ok(!text.includes("123-45-6789") && !text.includes("4111") && !text.includes("Maple"), text);
  assert.equal(redactions.ssn, 1);
  assert.equal(redactions.card, 1);
  assert.equal(redactions.address, 1);
});

test("redacts API keys and bearer tokens pasted by mistake", () => {
  const { text, redactions } = scrubPii("my key is sk-abcdefghijklmnopqrstuvwxyz123456 and Bearer abcdefghijklmnopqrstuvwxyz0123456789");
  assert.ok(!text.includes("abcdefghijklmnop"), text);
  assert.equal(redactions.secret, 2);
});

test("leaves ordinary operational text alone", () => {
  const input = "Which accounts have under 50% parts capture and 7 open tickets in the Southeast?";
  const { text, redactions } = scrubPii(input);
  assert.equal(text, input);
  assert.equal(totalRedactions(redactions), 0);
  assert.equal(scrubPii(undefined).text, "");
});
