import { test } from "node:test";
import assert from "node:assert/strict";
import { handleRequest } from "../src/api.js";

const env = { ASSETS: { fetch: async () => new Response("asset") } };

test("crm.jmottram-ai.com 301s to the CRM view on map.jmottram-ai.com", async () => {
  const res = await handleRequest(new Request("https://crm.jmottram-ai.com/"), env);
  assert.equal(res.status, 301);
  assert.equal(res.headers.get("location"), "https://map.jmottram-ai.com/?view=crm");
});

test("crm.jmottram-ai.com preserves ?account=", async () => {
  const res = await handleRequest(new Request("https://crm.jmottram-ai.com/?account=lone-star-pipeline"), env);
  assert.equal(res.status, 301);
  assert.equal(res.headers.get("location"), "https://map.jmottram-ai.com/?view=crm&account=lone-star-pipeline");
});

test("map.jmottram-ai.com itself is not redirected by the crm rule", async () => {
  const res = await handleRequest(new Request("https://map.jmottram-ai.com/"), env);
  assert.notEqual(res.status, 301);
});
