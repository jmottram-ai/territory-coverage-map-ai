// Same comparison as territory-mileage.mjs, but every stop must be a different customer.
// Both sides use the same customers: those (accounts and prospects) whose corporate office is in the
// territory. The second side may visit each customer's office or one of its satellites in that territory.
// Run: node scripts/territory-mileage-distinct.mjs
import { ACCOUNTS } from "../src/accounts.js";
import { BRANCH_TERRITORIES, SYNTHETIC_PROSPECTS, enrichAccountCrm } from "../public/crm.js";
import { allLocations, shortestSubsetPath } from "../public/locations.js";

const locs = allLocations([...ACCOUNTS, ...SYNTHETIC_PROSPECTS].map((a) => enrichAccountCrm(a)));
const fmt = (r) => r.stops.map((s) => s.city + (s.kind === "satellite" ? "*" : "")).join(" > ");
const opt = { onePerCustomer: true };
console.log("| Territory | Customers | Candidate locations | Stops | Corporate only (mi) | Any location (mi) | Saved | Method |");
console.log("|---|---|---|---|---|---|---|---|");
const detail = [], alt = [];
for (const t of BRANCH_TERRITORIES) {
  const here = locs.filter((l) => l.branchTerritory === t);
  const corp = here.filter((l) => l.kind === "corporate");
  const ids = new Set(corp.map((l) => l.accountId));
  const pool = here.filter((l) => ids.has(l.accountId));
  const k = Math.min(5, corp.length);
  const a = shortestSubsetPath(corp, k, opt), b = shortestSubsetPath(pool, k, opt);
  const saved = a.miles - b.miles;
  console.log("| " + [t, corp.length, pool.length, k, a.miles, b.miles, saved + " mi (" + Math.round((saved / a.miles) * 100) + "%)", "exact"].join(" | ") + " |");
  detail.push("- " + t + ": " + fmt(a) + "  ||  " + fmt(b));
  if (pool.length < here.length) alt.push("- " + t + ": " + shortestSubsetPath(here, k, opt).miles + " mi");
}
console.log("\n" + detail.join("\n") + "\n\n(* = satellite)");
console.log("\nFor reference only, if satellites of customers based in other territories were also allowed:\n" + alt.join("\n"));
