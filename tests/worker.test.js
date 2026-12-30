import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { handleRequest, handleAnalyze } from "../src/api.js";
import { mergeLiveBrief, extractJson, buildProviderRequest, buildLivePrompt } from "../src/live.js";
import { buildBrief } from "../src/brief.js";
import { ENRICHED } from "../src/scoring.js";

const ORIGIN = "https://example.test";
const get = (path, env) => handleRequest(new Request(ORIGIN + path), env);
const post = (path, body, fetchImpl, raw) =>
  handleRequest(new Request(ORIGIN + path, { method: "POST", headers: { origin: "https://map.jmottram-ai.com" }, body: raw ?? JSON.stringify(body) }), {}, fetchImpl);

test("worker entry delegates to the router and falls through to static assets", async () => {
  const env = { ASSETS: { fetch: async (req) => new Response("asset:" + new URL(req.url).pathname) } };
  const res = await worker.fetch(new Request(ORIGIN + "/"), env);
  assert.equal(await res.text(), "asset:/");
  const api = await worker.fetch(new Request(ORIGIN + "/api/health"), env);
  assert.equal(api.status, 200);
});

test("GET /api/health", async () => {
  const res = await get("/api/health");
  assert.equal(res.status, 200);
  const j = await res.json();
  assert.equal(j.ok, true);
  assert.equal(j.defaultMode, "demo");
});

test("GET /api/accounts returns enriched accounts, KPI summary and facets", async () => {
  const res = await get("/api/accounts");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /application\/json/);
  const j = await res.json();
  assert.equal(j.count, j.accounts.length);
  assert.equal(j.total, ENRICHED.length);
  assert.equal(j.summary.accountsShown, j.count);
  const a = j.accounts[0];
  for (const k of ["walletGap", "upside", "riskScore", "priorityScore", "fleetSize", "lat", "lng", "riskTier"]) assert.ok(k in a, k);
  assert.deepEqual(j.facets.regions.length, 4);
});

test("GET /api/accounts applies filters and validates them", async () => {
  const j = await (await get("/api/accounts?region=Southeast&risk=high")).json();
  assert.ok(j.count > 0 && j.accounts.every((a) => a.region === "Southeast" && a.riskTier === "high"));
  assert.equal((await get("/api/accounts?region=Atlantis")).status, 400);
  assert.equal((await get("/api/accounts?risk=extreme")).status, 400);
  assert.equal((await get("/api/accounts?equipment=blimps")).status, 400);
  assert.equal((await post("/api/accounts", {})).status, 405);
});

test("POST /api/analyze in Demo Mode (default) returns the full structured brief", async () => {
  const res = await post("/api/analyze", {});
  assert.equal(res.status, 200);
  const j = await res.json();
  assert.equal(j.meta.mode, "demo");
  assert.equal(j.meta.accountsAnalyzed, ENRICHED.length);
  const b = j.brief;
  assert.equal(b.topPriorities.length, 3);
  assert.ok(b.recoveryPlays.length >= 1 && b.weeklyPlan.length >= 2 && b.executiveCallouts.length >= 1);
  assert.match(b.summary, /Parts Opportunity/);
});

test("analyze honours the filtered slice and selected account", async () => {
  const ids = ENRICHED.filter((a) => a.region === "Mountain West").map((a) => a.id);
  const j = await (await post("/api/analyze", { accountIds: ids, selectedId: ids[0], focus: "Email me at boss@example.com" })).json();
  assert.equal(j.meta.accountsAnalyzed, ids.length);
  assert.ok(j.brief.topPriorities.every((p) => p.region === "Mountain West"));
  assert.equal(j.brief.accountFocus.id, ids[0]);
  assert.ok(!JSON.stringify(j).includes("boss@example.com"), "PII in the focus text must not be echoed");
});

test("analyze error handling", async () => {
  const code = async (res) => (await res.json()).error.code;
  let res = await post("/api/analyze", null, undefined, "{not json");
  assert.equal(res.status, 400); assert.equal(await code(res), "invalid_json");
  res = await post("/api/analyze", [1, 2]);
  assert.equal(await code(res), "invalid_json");
  res = await post("/api/analyze", { mode: "turbo" });
  assert.equal(await code(res), "invalid_mode");
  res = await post("/api/analyze", { accountIds: [] });
  assert.equal(await code(res), "empty_slice");
  res = await post("/api/analyze", { accountIds: ["nope"] });
  assert.equal(res.status, 404); assert.equal(await code(res), "unknown_account");
  res = await post("/api/analyze", { accountIds: "all" });
  assert.equal(await code(res), "invalid_account_ids");
  res = await post("/api/analyze", { selectedId: "nope" });
  assert.equal(res.status, 404);
  res = await post("/api/analyze", { focus: "x".repeat(501) });
  assert.equal(res.status, 413);
  res = await post("/api/analyze", { focus: "y".repeat(30000) });
  assert.equal(res.status, 413);
  res = await handleRequest(new Request(ORIGIN + "/api/analyze"), {});
  assert.equal(res.status, 405);
  res = await get("/api/nope");
  assert.equal(res.status, 404);
});

test("live mode validates provider and key before any network call", async () => {
  let called = 0;
  const f = async () => { called++; return new Response("{}"); };
  const code = async (res) => (await res.json()).error.code;
  assert.equal(await code(await post("/api/analyze", { mode: "live" }, f)), "invalid_provider");
  const missing = await post("/api/analyze", { mode: "live", provider: "openai" }, f);
  assert.equal(missing.status, 401);
  assert.equal(await code(missing), "missing_api_key");
  assert.equal(await code(await post("/api/analyze", { mode: "live", provider: "openai", apiKey: "has space in it" }, f)), "invalid_api_key_format");
  assert.equal(called, 0);
});

const llmJson = (ids) => ({
  headline: "Focus on Houston first.",
  priorityNotes: [{ id: ids[0], rationale: "LLM rationale for the top account.", nextStep: "LLM next step." }, { id: "made-up-id", rationale: "ignored", nextStep: "ignored" }],
  recoveryPlays: [{ title: "Model play", detail: "Model detail" }, { title: "", detail: "dropped" }],
  weeklyPlan: [{ day: "monday", focus: "Model focus", actions: ["Do the thing"] }],
  callouts: ["Model callout"],
});

test("BYOK OpenAI: scrubs PII, uses the key once, merges narrative but keeps deterministic numbers", async () => {
  const base = buildBrief(ENRICHED);
  const seen = [];
  const f = async (url, init) => {
    seen.push({ url, init });
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(llmJson(base.topPriorities.map((p) => p.id))) } }] }), { status: 200 });
  };
  const res = await post("/api/analyze", { mode: "live", provider: "openai", apiKey: "sk-test-1234567890abcdef", focus: "Call me on 515-555-0100 re: Houston" }, f);
  assert.equal(res.status, 200);
  const j = await res.json();
  assert.equal(seen.length, 1);
  assert.equal(seen[0].url, "https://api.openai.com/v1/chat/completions");
  assert.equal(seen[0].init.headers.authorization, "Bearer sk-test-1234567890abcdef");
  assert.ok(!seen[0].init.body.includes("515-555-0100"), "phone number must be scrubbed before the model call");
  assert.ok(seen[0].init.body.includes("[REDACTED_PHONE]"));
  assert.equal(j.meta.mode, "live");
  assert.equal(j.meta.piiRedactions, 1);
  assert.equal(j.brief.headline, "Focus on Houston first.");
  assert.equal(j.brief.topPriorities[0].rationale, "LLM rationale for the top account.");
  assert.equal(j.brief.topPriorities[0].upside, base.topPriorities[0].upside, "dollar figures stay deterministic");
  assert.equal(j.brief.recoveryPlays.length, 1);
  assert.equal(j.brief.weeklyPlan[0].focus, "Model focus");
  assert.deepEqual(j.brief.executiveCallouts, ["Model callout"]);
  assert.ok(!JSON.stringify(j).includes("sk-test-1234567890abcdef"), "the key is never echoed");
});

test("BYOK Anthropic request shape and JSON-in-prose parsing", async () => {
  let seen;
  const f = async (url, init) => {
    seen = { url, init };
    const text = "Here you go:\n" + JSON.stringify({ headline: "Anthropic headline", callouts: ["A"] }) + "\nThanks!";
    return new Response(JSON.stringify({ content: [{ type: "text", text }] }), { status: 200 });
  };
  const res = await post("/api/analyze", { mode: "live", provider: "anthropic", apiKey: "sk-ant-abcdefghijklmnop", model: "claude-test" }, f);
  const j = await res.json();
  assert.equal(res.status, 200);
  assert.equal(seen.url, "https://api.anthropic.com/v1/messages");
  assert.equal(seen.init.headers["x-api-key"], "sk-ant-abcdefghijklmnop");
  assert.equal(JSON.parse(seen.init.body).model, "claude-test");
  assert.equal(j.brief.headline, "Anthropic headline");
  assert.equal(j.brief.topPriorities.length, 3, "unchanged sections fall back to the deterministic brief");
});

test("BYOK upstream failures map to clean errors without leaking the key or provider body", async () => {
  const run = async (status, body = "boom sk-secretsecretsecret") => {
    const res = await post("/api/analyze", { mode: "live", provider: "openai", apiKey: "sk-secretsecretsecret" }, async () => new Response(body, { status }));
    return { status: res.status, text: await res.text() };
  };
  const bad = await run(401);
  assert.equal(bad.status, 401); assert.match(bad.text, /invalid_api_key/);
  assert.equal((await run(429)).status, 429);
  const srv = await run(500);
  assert.equal(srv.status, 502);
  assert.ok(!srv.text.includes("secretsecret"));
  const notJson = await post("/api/analyze", { mode: "live", provider: "openai", apiKey: "sk-secretsecretsecret" },
    async () => new Response(JSON.stringify({ choices: [{ message: { content: "no json here" } }] }), { status: 200 }));
  assert.equal(notJson.status, 502);
  const net = await post("/api/analyze", { mode: "live", provider: "openai", apiKey: "sk-secretsecretsecret" }, async () => { throw new Error("sk-secretsecretsecret ECONNRESET"); });
  assert.equal(net.status, 502);
  assert.ok(!(await net.text()).includes("secretsecret"));
});

test("live helpers: extractJson, mergeLiveBrief robustness, prompt contains only scrubbed data", () => {
  assert.deepEqual(extractJson('xx {"a":1} yy'), { a: 1 });
  assert.throws(() => extractJson("nothing"), /did not return JSON/);
  const base = buildBrief(ENRICHED);
  assert.deepEqual(mergeLiveBrief(base, null), base);
  assert.deepEqual(mergeLiveBrief(base, { headline: 5, priorityNotes: "x", weeklyPlan: [{ day: "Sunday" }] }), base);
  const { prompt, redactionCount } = buildLivePrompt(ENRICHED, base, "reach me at a@b.co");
  assert.equal(redactionCount, 1);
  assert.ok(!prompt.includes("a@b.co"));
  assert.match(prompt, /Annual Parts Spend/);
  assert.equal(buildProviderRequest("openai", "k", "m", "p").url, "https://api.openai.com/v1/chat/completions");
});

test("handleAnalyze is directly callable and sets security headers", async () => {
  const res = await handleAnalyze(new Request(ORIGIN + "/api/analyze", { method: "POST", headers: { origin: "https://map.jmottram-ai.com" }, body: "{}" }));
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.equal(res.headers.get("cache-control"), "no-store");
});

test("HTTP requests redirect to HTTPS with 301 except localhost", async () => {
  const res = await handleRequest(new Request("http://map.jmottram-ai.com/"));
  assert.equal(res.status, 301);
  assert.equal(res.headers.get("location"), "https://map.jmottram-ai.com/");
  const local = await handleRequest(new Request("http://localhost:8787/api/health"));
  assert.equal(local.status, 200);
});

test("GET /sitemap.xml and /robots.txt return 200 with HSTS", async () => {
  const sm = await get("/sitemap.xml");
  assert.equal(sm.status, 200);
  assert.match(sm.headers.get("content-type"), /application\/xml/);
  assert.match(sm.headers.get("strict-transport-security"), /max-age=31536000/);
  assert.match(await sm.text(), /https:\/\/map\.jmottram-ai\.com\//);

  const rb = await get("/robots.txt");
  assert.equal(rb.status, 200);
  assert.match(rb.headers.get("content-type"), /text\/plain/);
  assert.match(await rb.text(), /Sitemap: https:\/\/map\.jmottram-ai\.com\/sitemap\.xml/);
});
