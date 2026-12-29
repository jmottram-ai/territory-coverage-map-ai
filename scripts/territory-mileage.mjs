// Compares, per branch territory, the shortest open route choosing among corporate offices only
// with the shortest choosing among all locations (corporate + satellite), same stop count.
// Run: node scripts/territory-mileage.mjs
import { ACCOUNTS } from "../src/accounts.js";
import { BRANCH_TERRITORIES, SYNTHETIC_PROSPECTS, enrichAccountCrm } from "../public/crm.js";
import { allLocations, shortestSubsetPath } from "../public/locations.js";

const locs = allLocations([...ACCOUNTS, ...SYNTHETIC_PROSPECTS].map((a) => enrichAccountCrm(a)));
const fmt = (r) => r.stops.map((s) => s.city + (s.kind === "satellite" ? "*" : "")).join(" > ");
console.log("| Territory | Corporate | Satellites | Stops | Corporate only (mi) | All locations (mi) | Saved | Method |");
console.log("|---|---|---|---|---|---|---|---|");
const detail = [];
for (const t of BRANCH_TERRITORIES) {
  const here = locs.filter((l) => l.branchTerritory === t);
  const corp = here.filter((l) => l.kind === "corporate");
  const k = Math.min(5, corp.length);
  const a = shortestSubsetPath(corp, k), b = shortestSubsetPath(here, k);
  const saved = a.miles - b.miles;
  console.log("| " + [t, corp.length, here.length - corp.length, k, a.miles, b.miles, saved + " mi (" + Math.round((saved / a.miles) * 100) + "%)", a.method + " / " + b.method].join(" | ") + " |");
  detail.push(t + ": " + fmt(a) + "  ||  " + fmt(b));
}
console.log("\n" + detail.join("\n") + "\n(* = satellite)");
