// Builds public/us-map.json (state outlines as SVG paths) from the public-domain US Census
// cartographic boundaries packaged in the `us-atlas` npm module, and verifies that public/projection.js
// agrees with d3-geo so account pins land on the right states.
//   npm run build:map
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { geoAlbersUsa, geoPath } from "d3-geo";
import { feature, mesh } from "topojson-client";
import { project } from "../public/projection.js";
import { ACCOUNTS } from "../src/accounts.js";

const require = createRequire(import.meta.url);
const topo = JSON.parse(readFileSync(require.resolve("us-atlas/states-albers-10m.json"), "utf8"));

const ABBR = {
  Alabama: "AL", Alaska: "AK", Arizona: "AZ", Arkansas: "AR", California: "CA", Colorado: "CO", Connecticut: "CT",
  Delaware: "DE", "District of Columbia": "DC", Florida: "FL", Georgia: "GA", Hawaii: "HI", Idaho: "ID",
  Illinois: "IL", Indiana: "IN", Iowa: "IA", Kansas: "KS", Kentucky: "KY", Louisiana: "LA", Maine: "ME",
  Maryland: "MD", Massachusetts: "MA", Michigan: "MI", Minnesota: "MN", Mississippi: "MS", Missouri: "MO",
  Montana: "MT", Nebraska: "NE", Nevada: "NV", "New Hampshire": "NH", "New Jersey": "NJ", "New Mexico": "NM",
  "New York": "NY", "North Carolina": "NC", "North Dakota": "ND", Ohio: "OH", Oklahoma: "OK", Oregon: "OR",
  Pennsylvania: "PA", "Rhode Island": "RI", "South Carolina": "SC", "South Dakota": "SD", Tennessee: "TN",
  Texas: "TX", Utah: "UT", Vermont: "VT", Virginia: "VA", Washington: "WA", "West Virginia": "WV",
  Wisconsin: "WI", Wyoming: "WY",
};
const SKIP = new Set(["AK", "HI"]); // contiguous US only; pins are all lower-48

// us-atlas states-albers-10m is already projected to 975x610, so geoPath needs no projection.
const path = geoPath().digits(1);
const states = feature(topo, topo.objects.states).features
  .map((f) => ({ abbr: ABBR[f.properties.name], name: f.properties.name, d: path(f) }))
  .filter((s) => s.abbr && !SKIP.has(s.abbr) && s.d);
const borders = path(mesh(topo, topo.objects.states, (a, b) => a !== b));

writeFileSync(
  new URL("../public/us-map.json", import.meta.url),
  JSON.stringify({ viewBox: [0, 0, 975, 610], source: "us-atlas states-albers-10m (US Census cartographic boundaries)", states, borders }),
);

// Verify projection.js == d3.geoAlbersUsa for every account.
const ref = geoAlbersUsa().scale(1300).translate([487.5, 305]);
let worst = 0;
for (const a of ACCOUNTS) {
  const [rx, ry] = ref([a.lng, a.lat]);
  const [x, y] = project(a.lat, a.lng);
  worst = Math.max(worst, Math.hypot(rx - x, ry - y));
}
console.log("states:", states.length, "max projection delta (px):", worst.toFixed(6));
if (worst > 0.01) throw new Error("projection.js disagrees with d3-geo");
