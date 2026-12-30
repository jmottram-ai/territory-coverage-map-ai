import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("account panel names the Service Coordinator queue, not the triage queue", () => {
  const src = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
  assert.ok(src.includes("in the Service Coordinator queue"));
  assert.ok(!src.includes("in the triage queue"));
});
