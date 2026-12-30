import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isCrmArrival, pinnedTopInset, arrivalScrollTop, startsBelowFold, watchCrmArrival } from "../public/crm-arrival.js";

const LINK = "?view=crm&account=lone-star-pipeline";
const ID = "lone-star-pipeline";

function fakeWin({ search = LINK, hash = "", nav = "navigate", scrollY = 0, at = 1300 } = {}) {
  const listeners = new Set();
  const w = { scrollY, innerHeight: 844, scrolls: [], location: { search, hash }, panelDocTop: at, barH: 60 };
  const body = { children: [] };
  const h2 = { textContent: "Lone Star", style: {}, setAttribute(k, v) { this[k] = v; }, getBoundingClientRect: () => ({ bottom: w.panelDocTop + 40 - w.scrollY }), focus(o) { this.opts = o; doc.activeElement = h2; } };
  const bar = { getBoundingClientRect: () => ({ height: w.barH }) };
  const panel = { getClientRects: () => [1], querySelector: () => h2, getBoundingClientRect: () => ({ top: w.panelDocTop - w.scrollY }) };
  const doc = { readyState: "complete", body, activeElement: body, getElementById: () => panel, querySelectorAll: () => [bar] };
  Object.assign(w, {
    document: doc, h2, listeners,
    performance: { getEntriesByType: () => [{ type: nav }] },
    requestAnimationFrame: (f) => f(),
    getComputedStyle: () => ({ position: "fixed", top: "0px" }),
    scrollTo: (o) => { w.scrolls.push(o); w.scrollY = o.top; },
    addEventListener: (e, f) => listeners.add(f),
    removeEventListener: (e, f) => listeners.delete(f),
    setTimeout: (f) => { w.expire = f; },
    ResizeObserver: class { constructor(f) { w.resized = f; } observe() {} disconnect() {} },
  });
  return w;
}

test("crm arrival needs both view=crm and the opened account", () => {
  assert.equal(isCrmArrival(LINK, ID), true);
  assert.equal(isCrmArrival(LINK + "&from=triage", ID), true);
  assert.equal(isCrmArrival("?view=crm", ID), false);
  assert.equal(isCrmArrival("?account=" + ID, ID), false);
  assert.equal(isCrmArrival("?view=routes&account=" + ID, ID), false);
  assert.equal(isCrmArrival("?view=crm&account=nope", null), false);
  assert.equal(isCrmArrival("?view=crm", null), false);
});

test("inset counts only bars pinned to the top", () => {
  assert.equal(pinnedTopInset([
    { position: "static", top: NaN, height: 90 },
    { position: "relative", top: 0, height: 240 },
    { position: "fixed", top: 0, height: 60 },
    { position: "fixed", top: 780, height: 64 },
  ], 844), 60);
  assert.equal(pinnedTopInset([{ position: "sticky", top: 10, height: 70 }], 844), 80);
  assert.equal(arrivalScrollTop(1300, 0, 60), 1228);
});

test("arrival jumps instantly, focuses the heading and holds it through late layout", async () => {
  const w = fakeWin();
  await watchCrmArrival(w)(ID);
  assert.deepEqual(w.scrolls, [{ top: 1228, left: 0, behavior: "instant" }]);
  assert.equal(w.document.activeElement, w.h2);
  assert.equal(w.h2.tabindex, "-1");
  assert.deepEqual(w.h2.opts, { preventScroll: true });
  w.panelDocTop = 1400; w.barH = 80; w.resized();
  assert.equal(w.scrollY, 1308);
  [...w.listeners][0]();
  w.panelDocTop = 1500; w.resized();
  assert.equal(w.scrollY, 1308);
  assert.equal(w.listeners.size, 0);
});

test("arrival stands down on Back, early interaction and other links", async () => {
  for (const o of [{ nav: "back_forward" }, { scrollY: 200 }, { search: "?view=crm" }, { search: "?account=" + ID }, { hash: "#brief" }]) {
    const w = fakeWin(o);
    await watchCrmArrival(w)(ID);
    assert.equal(w.scrolls.length, 0, JSON.stringify(o));
    assert.equal(w.listeners.size, 0);
  }
  const w = fakeWin();
  const arrive = watchCrmArrival(w);
  [...w.listeners][0]();
  await arrive(ID);
  assert.equal(w.scrolls.length, 0);
  const u = fakeWin();
  await watchCrmArrival(u)(null);
  assert.equal(u.scrolls.length, 0);
});

test("app.js arms the arrival before loading and fires it once", () => {
  const src = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
  assert.ok(src.indexOf("watchCrmArrival()") < src.indexOf('fetch("/api/accounts")'));
  assert.equal(src.split("arriveAtCrm(").length, 2);
});

test("a record already in view stays put unless late content pushes it below the fold", async () => {
  assert.equal(startsBelowFold(377, 900), false);
  assert.equal(startsBelowFold(1363, 1024), true);
  const w = fakeWin({ at: 340 });
  await watchCrmArrival(w)(ID);
  w.panelDocTop = 420; w.resized();
  assert.equal(w.scrolls.length, 0);
  assert.equal(w.document.activeElement, w.document.body);
  w.panelDocTop = 1000; w.resized();
  assert.equal(w.scrollY, 928);
  assert.equal(w.document.activeElement, w.h2);
});

test("the decision waits for the settled layout", async () => {
  const w = fakeWin({ at: 1300 });
  let release;
  w.document.fonts = { ready: new Promise((r) => { release = r; }) };
  const p = watchCrmArrival(w)(ID);
  await new Promise((r) => setImmediate(r));
  assert.equal(w.scrolls.length, 0);
  w.panelDocTop = 300; release(); await p;
  assert.equal(w.scrolls.length, 0);
});

test("stacked view tabs count toward the inset and full-height panels do not", () => {
  assert.equal(pinnedTopInset([
    { position: "sticky", top: 210, height: 60 },
    { position: "sticky", top: 0, height: 210 },
    { position: "fixed", top: 0, height: 768 },
  ], 768), 270);
});
