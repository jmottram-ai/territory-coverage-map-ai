import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { handleRequest } from "../src/api.js";
import { SUITE_APPS, parseFrom, suiteTopHtml } from "../src/suite.js";
import { triageTicketsUrl } from "../public/fleet.js";

const read = (f) => readFileSync(new URL("../public/" + f, import.meta.url), "utf8");
const HTML = read("index.html"), CSS = read("styles.css"), JS = read("suite-bar.js");
const env = { ASSETS: { fetch: async (req) => req.headers.get("if-none-match") ? new Response(null, { status: 304 }) : new Response(HTML, { headers: { "content-type": "text/html", etag: '"x"' } }) } };
const get = async (q, headers) => (await handleRequest(new Request("https://example.test/" + q, { headers }), env)).text();
const banner = (h) => (h.match(/<div class="suite-handoff"[\s\S]*?<\/div>/) || [""])[0];

test("suite bar sits above the header with the three demos in order", () => {
  assert.deepEqual(SUITE_APPS.map((a) => a.label), ["Field Sales", "Service Coordinator", "Inventory"]);
  assert.ok(HTML.includes(suiteTopHtml()));
  assert.ok(HTML.indexOf('id="suiteTop"') < HTML.indexOf("<header"));
  assert.ok(HTML.includes('aria-current="page"'));
  assert.ok(HTML.includes("https://triage.jmottram-ai.com/?from=field-sales"));
  assert.match(HTML, /<script src="\/suite-bar.js" defer><\/script>/);
  const css = CSS.slice(CSS.indexOf("/* suite bar */"));
  assert.doesNotMatch(css, /position:\s*(fixed|sticky)/);
  assert.match(css, /min-height:44px;min-width:44px/);
});

test("only known ?from= values show a banner", async () => {
  for (const bad of ["map", "evil-value", "<b>x</b>", "constructor", "TRIAGE", ""]) {
    assert.equal(parseFrom(bad), null);
    assert.equal(await get("?from=" + encodeURIComponent(bad)), HTML);
  }
  const b = banner(await get("?from=triage", { "if-none-match": '"x"' }));
  assert.match(b, /You came here from <strong>Service Coordinator<\/strong>/);
  assert.match(b, /href="https:\/\/triage\.jmottram-ai\.com\/">← Back to Service Coordinator/);
  assert.match(b, /aria-label="Dismiss this message"/);
  assert.ok(banner(await get("?from=inventory")));
});

test("Field Sales is current on every view", async () => {
  for (const v of ["coverage", "crm", "routes", "followups", "scorecard", "nope"]) {
    for (const extra of ["", "&from=triage"]) {
      const h = await get("?view=" + v + extra);
      assert.deepEqual(h.match(/aria-current="page">[^<]*/g), ['aria-current="page">Field Sales']);
      assert.ok(h.includes("?from=field-sales"));
    }
  }
  assert.equal(parseFrom("field-sales"), null);
  assert.doesNotMatch(JS, /app-tabs|MutationObserver/);
});

test("the way back to Triage keeps a known account", async () => {
  assert.match(banner(await get("?view=crm&account=lone-star-pipeline&from=triage")), /triage\.jmottram-ai\.com\/\?account=lone-star-pipeline"/);
  assert.doesNotMatch(banner(await get("?account=nobody&from=triage")), /nobody/);
  assert.doesNotMatch(banner(await get("?account=lone-star-pipeline&from=inventory")), /account=/);
});

test("links into Triage carry the source and keep the account", () => {
  const a = { id: "lone-star-pipeline", name: "Lone Star", openTickets: 12 };
  for (const f of ["field-sales"]) {
    const u = new URL(triageTicketsUrl(a, f));
    assert.equal(u.searchParams.get("from"), f);
    assert.equal(u.searchParams.get("account"), a.id);
  }
  assert.match(read("app.js"), /triageTicketsUrl\(a, "field-sales"\)/);
  assert.match(read("field-sales-ui.js"), /triageTicketsUrl\(acct, "field-sales"\)/);
  assert.equal(read("field-sales-ui.js").split('triageTicketsUrl(acct, "field-sales")').length, 3);
  assert.equal(new URL(triageTicketsUrl(a, "other")).searchParams.get("from"), null);
});

test("crm.jmottram-ai.com keeps a known ?from=", async () => {
  const loc = async (q) => (await handleRequest(new Request("https://crm.jmottram-ai.com/" + q), env)).headers.get("location");
  assert.equal(await loc("?account=lone-star-pipeline&from=triage"), "https://map.jmottram-ai.com/?view=crm&account=lone-star-pipeline&from=triage");
  assert.equal(await loc("?from=bogus"), "https://map.jmottram-ai.com/?view=crm");
});

test("dismissing removes the banner and ?from= and keeps the rest of the address", () => {
  let click, removed = false, url = "", focused = false;
  const els = {
    suiteTop: { querySelector: () => ({ focus: () => (focused = true) }), addEventListener() {}, getAttribute: () => "map", contains: () => false },
    suiteHandoff: { remove: () => (removed = true) },
    suiteDismiss: { addEventListener: (_e, f) => (click = f) },
  };
  vm.runInNewContext(JS, {
    document: { getElementById: (id) => els[id] || null, querySelector: () => null },
    location: { search: "?account=abc&from=triage", pathname: "/", hash: "" },
    history: { state: null, replaceState: (_s, _t, u) => (url = u) },
    URLSearchParams, URL,
  });
  click();
  assert.deepEqual([removed, url, focused], [true, "/?account=abc", true]);
});
