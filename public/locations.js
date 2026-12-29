// Customer satellite locations and route ordering.
// Pure ES module shared by the browser UI and Node unit tests.
//
// Satellites live here, linked to their parent by accountId. They are never added to ACCOUNTS, so
// account, prospect, revenue, ticket, CRM and scorecard totals are unaffected. Locations carry no
// revenue or other financial figures. City, ZIP and coordinates are public geography; every site,
// street address and phone number is synthetic.

import { branchForAccount, haversineMiles, routeDistanceMiles } from "./crm.js";
import { fitViewBox } from "./briefing.js";

export const STATE_REGION = {};
for (const [region, list] of Object.entries({
  "Midwest": "IL IN IA KS MI MN MO NE ND OH SD WI",
  "Southeast": "AL FL GA KY MS NC SC TN VA WV",
  "South Central": "AR LA OK TX",
  "Mountain West": "AZ CO ID MT NV NM UT WY",
})) for (const st of list.split(" ")) STATE_REGION[st] = region;

// [city, state, zip, lat, lng, type, street, phone]
const SITES = {
  "heartland-earthworks": [
    ["Ames", "IA", "50010", 42.0379, -93.6003, "Yard", "200 Haul Road Spur", "(515) 555-0111"],
    ["Marshalltown", "IA", "50158", 42.0405, -92.9127, "Shop", "930 Laydown Yard Rd", "(641) 555-0148"],
    ["Ottumwa", "IA", "52501", 41.0309, -92.4098, "Laydown yard", "1660 Service Lot Dr", "(641) 555-0185"],
    ["Council Bluffs", "IA", "51502", 41.2619, -95.8608, "Yard", "2390 Field Yard Way", "(712) 555-0122"],
  ],
  "cornbelt-aggregate": [
    ["Lincoln", "NE", "68588", 40.8206, -96.6928, "Quarry", "3130 Staging Lot Ln", "(402) 555-0159"],
    ["Fremont", "NE", "68026", 41.4333, -96.4981, "Sand & gravel pit", "3860 Depot Spur Rd", "(402) 555-0196"],
    ["Grand Island", "NE", "68803", 40.9286, -98.3873, "Haul terminal", "4590 Crew Yard Dr", "(308) 555-0133"],
  ],
  "hoosier-site-development": [
    ["Lafayette", "IN", "47905", 40.4001, -86.8602, "Yard", "730 Works Yard Ave", "(765) 555-0170"],
    ["Muncie", "IN", "47306", 40.2023, -85.4082, "Shop", "1460 Haul Road Spur", "(765) 555-0107"],
    ["Bloomington", "IN", "47406", 39.1745, -86.5183, "Yard", "2190 Laydown Yard Rd", "(812) 555-0144"],
    ["Terre Haute", "IN", "47807", 39.471, -87.4009, "Laydown yard", "2930 Service Lot Dr", "(812) 555-0181"],
  ],
  "lakeshore-paving": [
    ["Waukesha", "WI", "53188", 43.0128, -88.2705, "Asphalt plant", "3660 Field Yard Way", "(262) 555-0118"],
    ["Madison", "WI", "53715", 43.0653, -89.4, "Yard", "4390 Staging Lot Ln", "(608) 555-0155"],
    ["Sheboygan", "WI", "53081", 43.741, -87.7247, "Shop", "520 Depot Spur Rd", "(920) 555-0192"],
  ],
  "north-star-excavating": [
    ["Saint Cloud", "MN", "56302", 45.5608, -94.1625, "Yard", "1260 Crew Yard Dr", "(320) 555-0129"],
    ["Rochester", "MN", "55905", 44.0225, -92.4668, "Shop", "1990 Works Yard Ave", "(507) 555-0166"],
    ["Mankato", "MN", "56002", 44.1591, -94.0092, "Yard", "2720 Haul Road Spur", "(507) 555-0103"],
    ["Eau Claire", "WI", "54702", 44.8113, -91.4985, "Laydown yard", "3460 Laydown Yard Rd", "(715) 555-0140"],
  ],
  "buckeye-demolition": [
    ["Dayton", "OH", "45422", 39.7581, -84.2001, "Recycling yard", "4190 Service Lot Dr", "(937) 555-0177"],
    ["Mansfield", "OH", "44902", 40.7559, -82.5123, "Shop", "320 Field Yard Way", "(419) 555-0114"],
    ["Zanesville", "OH", "43701", 39.9274, -82.0041, "Yard", "1060 Staging Lot Ln", "(740) 555-0151"],
  ],
  "gateway-rail-aggregate": [
    ["Topeka", "KS", "66621", 39.0333, -95.7015, "Quarry", "1790 Depot Spur Rd", "(785) 555-0188"],
    ["Saint Joseph", "MO", "64501", 39.7688, -94.8385, "Rail transload", "2520 Crew Yard Dr", "(816) 555-0125"],
    ["Sedalia", "MO", "65301", 38.6961, -93.2323, "Quarry", "3250 Works Yard Ave", "(660) 555-0162"],
    ["Lamoni", "IA", "50140", 40.6229, -93.9349, "Rail transload", "3990 Haul Road Spur", "(641) 555-0199"],
  ],
  "blue-ridge-civil": [
    ["Hendersonville", "NC", "28739", 35.3192, -82.5, "Shop", "4720 Laydown Yard Rd", "(828) 555-0136"],
    ["Hickory", "NC", "28602", 35.6884, -81.3612, "Yard", "850 Service Lot Dr", "(828) 555-0173"],
    ["Johnson City", "TN", "37605", 36.3158, -82.3838, "Laydown yard", "1590 Field Yard Way", "(423) 555-0110"],
  ],
  "palmetto-site-works": [
    ["Sumter", "SC", "29150", 33.9137, -80.3542, "Yard", "2320 Staging Lot Ln", "(803) 555-0147"],
    ["Orangeburg", "SC", "29115", 33.5025, -80.8593, "Shop", "3050 Depot Spur Rd", "(803) 555-0184"],
    ["Florence", "SC", "29505", 34.1231, -79.6893, "Yard", "3790 Crew Yard Dr", "(843) 555-0121"],
    ["Augusta", "GA", "30909", 33.4717, -82.0834, "Laydown yard", "4520 Works Yard Ave", "(706) 555-0158"],
  ],
  "lowcountry-marine-dredge": [
    ["Brunswick", "GA", "31524", 31.222, -81.4826, "Marine yard", "650 Haul Road Spur", "(912) 555-0195"],
    ["Beaufort", "SC", "29902", 32.4316, -80.6698, "Barge landing", "1380 Laydown Yard Rd", "(843) 555-0132"],
    ["Statesboro", "GA", "30458", 32.4408, -81.774, "Shop", "2120 Service Lot Dr", "(912) 555-0169"],
  ],
  "gulf-coast-storm-recovery": [
    ["Montgomery", "AL", "36116", 32.3129, -86.2421, "Yard", "2850 Field Yard Way", "(334) 555-0106"],
    ["Gulfport", "MS", "39502", 30.4158, -89.0684, "Staging yard", "3580 Staging Lot Ln", "(228) 555-0143"],
    ["Hattiesburg", "MS", "39401", 31.3146, -89.3065, "Shop", "4320 Depot Spur Rd", "(601) 555-0180"],
    ["Tuscaloosa", "AL", "35403", 33.2045, -87.527, "Staging yard", "450 Crew Yard Dr", "(205) 555-0117"],
  ],
  "bluegrass-quarry-group": [
    ["Frankfort", "KY", "40601", 38.2281, -84.8697, "Quarry", "1180 Works Yard Ave", "(502) 555-0154"],
    ["Richmond", "KY", "40476", 37.7479, -84.2947, "Quarry", "1920 Haul Road Spur", "(859) 555-0191"],
    ["Louisville", "KY", "40205", 38.2222, -85.6885, "Haul terminal", "2650 Laydown Yard Rd", "(502) 555-0128"],
    ["Hamilton", "OH", "45012", 39.441, -84.5757, "Rail transload", "3380 Service Lot Dr", "(513) 555-0165"],
  ],
  "music-row-concrete": [
    ["Murfreesboro", "TN", "37131", 35.8596, -86.421, "Batch plant", "4110 Field Yard Way", "(615) 555-0102"],
    ["Clarksville", "TN", "37044", 36.5314, -87.353, "Yard", "250 Staging Lot Ln", "(931) 555-0139"],
    ["Cookeville", "TN", "38502", 36.1628, -85.5016, "Shop", "980 Depot Spur Rd", "(931) 555-0176"],
    ["Bowling Green", "KY", "42103", 36.9663, -86.3933, "Batch plant", "1710 Crew Yard Dr", "(270) 555-0113"],
  ],
  "chattanooga-ridge-grading": [
    ["Cleveland", "TN", "37320", 35.1727, -84.8619, "Shop", "2450 Works Yard Ave", "(423) 555-0150"],
    ["Dalton", "GA", "30719", 34.7698, -84.9702, "Yard", "3180 Haul Road Spur", "(706) 555-0187"],
    ["Huntsville", "AL", "35804", 34.7284, -86.5853, "Yard", "3910 Laydown Yard Rd", "(256) 555-0124"],
    ["Knoxville", "TN", "37927", 35.9901, -83.9622, "Laydown yard", "4650 Service Lot Dr", "(865) 555-0161"],
  ],
  "red-river-aggregates": [
    ["Monroe", "LA", "71207", 32.5093, -92.1193, "Sand & gravel pit", "780 Field Yard Way", "(318) 555-0198"],
    ["Texarkana", "TX", "75503", 33.4669, -94.0774, "Haul terminal", "1510 Staging Lot Ln", "(903) 555-0135"],
    ["Marshall", "TX", "75670", 32.5338, -94.3619, "Quarry", "2240 Depot Spur Rd", "(903) 555-0172"],
  ],
  "lone-star-pipeline": [
    ["Beaumont", "TX", "77702", 30.0871, -94.1254, "Yard", "2980 Crew Yard Dr", "(409) 555-0109"],
    ["Baytown", "TX", "77520", 29.7461, -94.9653, "Pipe yard", "3710 Works Yard Ave", "(281) 555-0146"],
    ["Victoria", "TX", "77903", 28.8053, -97.0036, "Shop", "4440 Haul Road Spur", "(361) 555-0183"],
    ["Bryan", "TX", "77803", 30.6913, -96.3714, "Pipe yard", "580 Laydown Yard Rd", "(979) 555-0120"],
    ["Lake Charles", "LA", "70602", 30.2642, -93.3265, "Laydown yard", "1310 Service Lot Dr", "(337) 555-0157"],
  ],
  "alamo-city-earthmoving": [
    ["New Braunfels", "TX", "78131", 29.703, -98.1245, "Shop", "2040 Field Yard Way", "(830) 555-0194"],
    ["Kerrville", "TX", "78029", 30.0332, -99.141, "Yard", "2780 Staging Lot Ln", "(830) 555-0131"],
    ["Austin", "TX", "78703", 30.2907, -97.7648, "Laydown yard", "3510 Depot Spur Rd", "(512) 555-0168"],
    ["Corpus Christi", "TX", "78416", 27.7536, -97.4347, "Yard", "4240 Crew Yard Dr", "(361) 555-0105"],
  ],
  "trinity-valley-contractors": [
    ["Denton", "TX", "76204", 33.2074, -97.1163, "Yard", "370 Works Yard Ave", "(940) 555-0142"],
    ["Weatherford", "TX", "76085", 32.7676, -97.7516, "Shop", "1110 Haul Road Spur", "(817) 555-0179"],
    ["Cleburne", "TX", "76031", 32.3485, -97.3311, "Yard", "1840 Laydown Yard Rd", "(817) 555-0116"],
    ["Tyler", "TX", "75711", 32.3513, -95.3011, "Laydown yard", "2570 Service Lot Dr", "(903) 555-0153"],
    ["Ardmore", "OK", "73401", 34.1566, -97.1792, "Yard", "3310 Field Yard Way", "(580) 555-0190"],
  ],
  "sooner-roadbuilders": [
    ["Enid", "OK", "73702", 36.3956, -97.8784, "Yard", "4040 Staging Lot Ln", "(580) 555-0127"],
    ["Woodward", "OK", "73802", 36.544, -99.3003, "Laydown yard", "4770 Depot Spur Rd", "(580) 555-0164"],
    ["Tulsa", "OK", "74120", 36.1442, -95.9734, "Shop", "910 Crew Yard Dr", "(918) 555-0101"],
  ],
  "delta-levee-drainage": [
    ["Pine Bluff", "AR", "71601", 34.209, -91.9859, "Yard", "1640 Works Yard Ave", "(870) 555-0138"],
    ["Jonesboro", "AR", "72403", 35.8305, -90.7039, "Shop", "2370 Haul Road Spur", "(870) 555-0175"],
    ["West Memphis", "AR", "72301", 35.1484, -90.1779, "Laydown yard", "3100 Laydown Yard Rd", "(870) 555-0112"],
  ],
  "front-range-quarry": [
    ["Greeley", "CO", "80639", 40.3993, -104.7017, "Sand & gravel pit", "3840 Service Lot Dr", "(970) 555-0149"],
    ["Golden", "CO", "80401", 39.7305, -105.1915, "Quarry", "4570 Field Yard Way", "(303) 555-0186"],
    ["Limon", "CO", "80828", 39.2713, -103.6856, "Haul terminal", "700 Staging Lot Ln", "(719) 555-0123"],
    ["Castle Rock", "CO", "80104", 39.3722, -104.8561, "Shop", "1440 Depot Spur Rd", "(303) 555-0160"],
  ],
  "wasatch-mountain-excavation": [
    ["Ogden", "UT", "84407", 41.2385, -111.9659, "Yard", "2170 Crew Yard Dr", "(801) 555-0197"],
    ["Provo", "UT", "84606", 40.2347, -111.6447, "Shop", "2900 Works Yard Ave", "(801) 555-0134"],
    ["Tooele", "UT", "84074", 40.5454, -112.3002, "Laydown yard", "3640 Haul Road Spur", "(435) 555-0171"],
  ],
  "snake-river-infrastructure": [
    ["Nampa", "ID", "83651", 43.5834, -116.5848, "Shop", "4370 Laydown Yard Rd", "(208) 555-0108"],
    ["Twin Falls", "ID", "83301", 42.5565, -114.4693, "Yard", "500 Service Lot Dr", "(208) 555-0145"],
    ["Mountain Home", "ID", "83647", 43.1392, -115.6963, "Laydown yard", "1230 Field Yard Way", "(208) 555-0182"],
  ],
  "big-sky-aggregate": [
    ["Bozeman", "MT", "59715", 45.6693, -111.0431, "Sand & gravel pit", "1970 Staging Lot Ln", "(406) 555-0119"],
    ["Miles City", "MT", "59301", 46.4075, -105.8332, "Haul terminal", "2700 Depot Spur Rd", "(406) 555-0156"],
    ["Sheridan", "WY", "82801", 44.7849, -106.9648, "Yard", "3430 Crew Yard Dr", "(307) 555-0193"],
  ],
  "high-desert-utility": [
    ["Santa Fe", "NM", "87502", 35.687, -105.9378, "Yard", "4170 Works Yard Ave", "(505) 555-0130"],
    ["Grants", "NM", "87020", 35.1476, -107.8526, "Laydown yard", "300 Haul Road Spur", "(505) 555-0167"],
    ["Socorro", "NM", "87801", 34.0479, -106.8907, "Shop", "1030 Laydown Yard Rd", "(575) 555-0104"],
  ],
  "cheyenne-wind-civil": [
    ["Laramie", "WY", "82073", 41.3071, -105.6247, "Yard", "1770 Service Lot Dr", "(307) 555-0141"],
    ["Casper", "WY", "82601", 42.8458, -106.3166, "Shop", "2500 Field Yard Way", "(307) 555-0178"],
    ["Scottsbluff", "NE", "69361", 41.872, -103.6619, "Laydown yard", "3230 Staging Lot Ln", "(308) 555-0115"],
  ],
  "buckeye-heavy-civil-prospect": [
    ["Newark", "OH", "43055", 40.0724, -82.4046, "Yard", "3960 Depot Spur Rd", "(740) 555-0152"],
    ["Chillicothe", "OH", "45601", 39.338, -82.9895, "Laydown yard", "4700 Crew Yard Dr", "(740) 555-0189"],
  ],
  "brazos-earthworks-prospect": [
    ["Temple", "TX", "76502", 31.071, -97.3898, "Yard", "830 Works Yard Ave", "(254) 555-0126"],
    ["Corsicana", "TX", "75151", 32.0624, -96.4735, "Shop", "1560 Haul Road Spur", "(903) 555-0163"],
  ],
  "piedmont-quarry-prospect": [
    ["Winston-Salem", "NC", "27127", 36.0425, -80.2609, "Quarry", "2300 Laydown Yard Rd", "(336) 555-0100"],
    ["Burlington", "NC", "27216", 36.0475, -79.4797, "Haul terminal", "3030 Service Lot Dr", "(336) 555-0137"],
    ["Danville", "VA", "24543", 36.5927, -79.411, "Quarry", "3760 Field Yard Way", "(434) 555-0174"],
  ],
  "pikes-peak-grading-prospect": [
    ["Pueblo", "CO", "81002", 38.2544, -104.6091, "Yard", "4500 Staging Lot Ln", "(719) 555-0111"],
    ["Canon City", "CO", "81212", 38.4451, -105.2178, "Shop", "630 Depot Spur Rd", "(719) 555-0148"],
  ],
};

const slug = (s) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export const SATELLITE_LOCATIONS = Object.entries(SITES).flatMap(([accountId, rows]) =>
  rows.map(([city, state, zip, lat, lng, type, street, phone]) => ({
    id: accountId + "--" + slug(city + " " + type),
    accountId,
    kind: "satellite",
    locationName: city + " " + type.toLowerCase(),
    type,
    city,
    state,
    zip,
    lat,
    lng,
    address: street + ", " + city + ", " + state + " " + zip,
    phone,
    // Assigned from the site's own state, never inherited from the parent.
    region: STATE_REGION[state],
    branchTerritory: branchForAccount({ state, region: STATE_REGION[state] }),
  })),
);

const BY_ACCOUNT = new Map();
for (const s of SATELLITE_LOCATIONS) {
  if (!BY_ACCOUNT.has(s.accountId)) BY_ACCOUNT.set(s.accountId, []);
  BY_ACCOUNT.get(s.accountId).push(s);
}
const BY_ID = new Map(SATELLITE_LOCATIONS.map((s) => [s.id, s]));

/** Satellites for one account. Visitor uploads never have any. */
export function satellitesFor(account) {
  if (!account || account.isUploaded) return [];
  return BY_ACCOUNT.get(account.id) || [];
}

/** Parent account id for any location id (corporate ids equal the account id). */
export function parentIdOf(locationId) {
  return BY_ID.get(locationId)?.accountId || locationId;
}

/** The corporate office keeps the account id, so saved routes and ?account= links still resolve. */
export function corporateLocation(account) {
  return { ...account, accountId: account.id, kind: "corporate", locationName: "Corporate office", type: "Corporate office", parentName: account.name };
}

/** A satellite shaped for the route planner. Deliberately carries no revenue or ticket fields. */
export function satelliteStop(site, parent) {
  return {
    ...site,
    name: parent.name + " · " + site.locationName,
    parentName: parent.name,
    contactPhone: site.phone,
    isProspect: Boolean(parent.isProspect),
    crmStatus: parent.crmStatus,
  };
}

export function locationsFor(account) {
  return [corporateLocation(account), ...satellitesFor(account).map((s) => satelliteStop(s, account))];
}

export function allLocations(accounts) {
  return accounts.flatMap(locationsFor);
}

export function resolveStops(routeIds, accounts) {
  const byId = new Map(allLocations(accounts).map((l) => [l.id, l]));
  return routeIds.map((id) => byId.get(id)).filter(Boolean);
}

export function locationAriaLabel(loc) {
  return loc.kind === "satellite"
    ? loc.parentName + ", " + loc.locationName + ", satellite location"
    : loc.parentName + ", " + loc.city + ", " + loc.state + ", corporate office";
}

const plural = (n, one, many = one + "s") => n + " " + (n === 1 ? one : many);

export function locationCountLabel(locs) {
  const sat = locs.filter((l) => l.kind === "satellite").length;
  return plural(locs.length, "location") + " (" + plural(locs.length - sat, "corporate office") + ", " + plural(sat, "satellite") + ")";
}

/**
 * Which locations a map shows.
 * accounts: accounts eligible for the map (already filtered for everything except region).
 * regionOf: (loc) => loc.region | loc.branchTerritory.
 */
export function locationView(accounts, { region = "all", focusId = null, regionOf = (l) => l.region } = {}) {
  const zoomed = Boolean(region) && region !== "all";
  const focus = focusId ? accounts.find((a) => a.id === focusId) || null : null;
  const inRegion = (l) => !zoomed || regionOf(l) === region;
  const regionLocs = zoomed ? allLocations(accounts).filter(inRegion) : [];
  const focusSats = focus ? satellitesFor(focus).map((s) => satelliteStop(s, focus)) : [];
  const outside = focusSats.filter((s) => !inRegion(s));
  const shown = zoomed ? regionLocs : [...accounts.map(corporateLocation), ...focusSats];
  const focusCorp = focus ? corporateLocation(focus) : null;
  const corpOutside = Boolean(focusCorp) && !inRegion(focusCorp);
  let outsideNote = "";
  if (outside.length) outsideNote = plural(outside.length, "satellite location") + " outside " + region;
  return {
    zoomed,
    focus,
    shown,
    satellites: shown.filter((l) => l.kind === "satellite"),
    focusSatelliteCount: focusSats.length,
    outsideCount: outside.length,
    outside,
    corpOutside,
    outsideNote,
    isDimmed: (l) => Boolean(focus) && l.accountId !== focus.id,
  };
}

// --- Layout ---

/** The n corporate offices of other customers closest to the given office. */
export function nearestOtherOffices(office, offices, n = 3) {
  return offices
    .filter((o) => o.accountId !== office.accountId && o.kind !== "satellite")
    .map((o) => ({ o, d: haversineMiles(office.lat, office.lng, o.lat, o.lng) }))
    .sort((a, b) => a.d - b.d || a.o.id.localeCompare(b.o.id))
    .slice(0, n)
    .map((x) => x.o);
}

export const TAP_RADIUS_PX = 22;

/**
 * Nearest marker to a tap, in screen pixels. points are in paint order; on an exact tie the
 * marker painted on top wins. Returns null when nothing is within radius.
 */
export function nearestMarker(points, x, y, radius = TAP_RADIUS_PX) {
  let best = null, bestD = Infinity;
  for (const p of points) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d <= radius && d <= bestD) { best = p; bestD = d; }
  }
  return best;
}

/** A press that travelled more than slop pixels is a drag or scroll, not a tap. */
export function isTap(start, end, slop = 10) {
  return !start || (!start.cancelled && Math.hypot(end.x - start.x, end.y - start.y) <= slop);
}

/** Tighter fit than the corporate-only zoom; phones get a taller frame so dense clusters have room. */
export function locationViewBox(locs, projectFn, clientWidth) {
  const pts = locs.map((l) => projectFn(l.lat, l.lng));
  if (!pts.length) return null;
  const phone = (clientWidth || 975) < 560;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const spanX = Math.max(...xs) - Math.min(...xs), spanY = Math.max(...ys) - Math.min(...ys);
  const aspect = phone ? Math.max(0.85, Math.min(1.25, (spanX + 30) / (spanY + 30))) : 975 / 610;
  const pad = Math.max(10, Math.max(spanX, spanY) * 0.09);
  return fitViewBox(pts, { pad, aspect, minSpan: 90, full: { x: 0, y: 0, w: 4000, h: 4000 / aspect } });
}

/**
 * Nudge overlapping markers apart on screen. True coordinates (tx, ty) are kept for mileage and
 * leader lines; only the drawn position moves. Deterministic.
 */
export function spreadMarkers(items, minDist, vb, margin) {
  const pts = items.map((it) => ({ ...it, tx: it.x, ty: it.y }));
  const clamp = (p) => {
    p.x = Math.min(vb.x + vb.w - margin, Math.max(vb.x + margin, p.x));
    p.y = Math.min(vb.y + vb.h - margin, Math.max(vb.y + margin, p.y));
  };
  pts.forEach(clamp);
  for (let iter = 0; iter < 400; iter++) {
    let moved = false;
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
      const a = pts[i], b = pts[j];
      let dx = b.x - a.x, dy = b.y - a.y;
      let d = Math.hypot(dx, dy);
      if (d >= minDist) continue;
      if (d < 1e-6) { const ang = (i * 7 + j * 3) * 2.39996; dx = Math.cos(ang); dy = Math.sin(ang); d = 1; }
      const push = (minDist * 1.01 - Math.min(d, minDist) + (Math.hypot(b.x - a.x, b.y - a.y) < 1e-6 ? 1 : 0)) / 2;
      const ux = dx / d, uy = dy / d;
      a.x -= ux * push; a.y -= uy * push; b.x += ux * push; b.y += uy * push;
      clamp(a); clamp(b);
      moved = true;
    }
    if (!moved) break;
  }
  return pts;
}

/** Place labels in priority order and drop any that would collide. */
export function placeLabels(markers, { vb, fontSize, gap }) {
  const placed = markers.filter((m) => !m.dim).map((m) => [m.x - m.r - gap / 2, m.y - m.r - gap / 2, m.x + m.r + gap / 2, m.y + m.r + gap / 2]);
  const out = [];
  const order = markers.filter((m) => m.label).sort((a, b) => (a.priority ?? 9) - (b.priority ?? 9));
  for (const m of order) {
    const w = m.label.length * fontSize * 0.6, h = fontSize * 1.15, o = m.r + gap;
    const cx = Math.min(vb.x + vb.w - gap - w / 2, Math.max(vb.x + gap + w / 2, m.x));
    const cands = [
      [m.x + o, m.y + fontSize * 0.35, "start", m.x + o, m.y - h / 2],
      [m.x - o, m.y + fontSize * 0.35, "end", m.x - o - w, m.y - h / 2],
      [cx, m.y - o - fontSize * 0.25, "middle", cx - w / 2, m.y - o - h],
      [cx, m.y + o + fontSize * 0.9, "middle", cx - w / 2, m.y + o],
    ];
    for (const [x, y, anchor, bx, by] of cands) {
      const box = [bx, by, bx + w, by + h];
      if (box[0] < vb.x + gap || box[2] > vb.x + vb.w - gap || box[1] < vb.y + gap || box[3] > vb.y + vb.h - gap) continue;
      if (placed.some((p) => !(box[2] < p[0] || box[0] > p[2] || box[3] < p[1] || box[1] > p[3]))) continue;
      placed.push(box);
      out.push({ id: m.id, text: m.label, x, y, anchor, fontSize, priority: m.priority });
      break;
    }
  }
  return out;
}

// --- Route ordering ---
// The planner measures an open path: Stop #1 is the start and the last stop is the end, with no
// return leg. Reordering keeps Stop #1 fixed and leaves the end free.

export const EXACT_LIMIT = 11;
const dist = (a, b) => haversineMiles(a.lat, a.lng, b.lat, b.lng);
const matrix = (pts) => pts.map((a) => pts.map((b) => dist(a, b)));
const cost = (D, order) => order.reduce((s, v, i) => (i ? s + D[order[i - 1]][v] : 0), 0);

function heldKarp(D) {
  const n = D.length - 1, full = 1 << n;
  const dp = new Float64Array(full * n).fill(Infinity), par = new Int8Array(full * n).fill(-1);
  for (let i = 0; i < n; i++) dp[(1 << i) * n + i] = D[0][i + 1];
  for (let mask = 1; mask < full; mask++) for (let i = 0; i < n; i++) {
    const c = dp[mask * n + i];
    if (c === Infinity) continue;
    for (let j = 0; j < n; j++) {
      if (mask & (1 << j)) continue;
      const k = (mask | (1 << j)) * n + j, v = c + D[i + 1][j + 1];
      if (v < dp[k]) { dp[k] = v; par[k] = i; }
    }
  }
  let mask = full - 1, end = 0;
  for (let i = 1; i < n; i++) if (dp[mask * n + i] < dp[mask * n + end]) end = i;
  const path = [];
  while (end >= 0) { path.push(end + 1); const p = par[mask * n + end]; mask ^= 1 << end; end = p; }
  return [0, ...path.reverse()];
}

function twoOpt(D, start) {
  const o = [...start];
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 1; i < o.length - 1; i++) for (let j = i + 1; j < o.length; j++) {
      const before = D[o[i - 1]][o[i]] + (j + 1 < o.length ? D[o[j]][o[j + 1]] : 0);
      const after = D[o[i - 1]][o[j]] + (j + 1 < o.length ? D[o[i]][o[j + 1]] : 0);
      if (after < before) { o.splice(i, j - i + 1, ...o.slice(i, j + 1).reverse()); improved = true; }
    }
  }
  return o;
}

function nearestNeighbor(D) {
  const o = [0], left = new Set(D.map((_, i) => i).slice(1));
  while (left.size) {
    let best = -1;
    for (const j of left) if (best < 0 || D[o[o.length - 1]][j] < D[o[o.length - 1]][best]) best = j;
    o.push(best); left.delete(best);
  }
  return o;
}

/** Returns { stops, before, after, saved, changed, method }. Never longer than the input. */
export function shortestOrder(stops) {
  const before = routeDistanceMiles(stops);
  const method = stops.length <= EXACT_LIMIT ? "exact" : "heuristic";
  const same = { stops: [...stops], before, after: before, saved: 0, changed: false, method };
  if (stops.length < 3) return same;
  const D = matrix(stops);
  let order;
  if (method === "exact") order = heldKarp(D);
  else {
    const a = twoOpt(D, nearestNeighbor(D)), b = twoOpt(D, stops.map((_, i) => i));
    order = cost(D, a) <= cost(D, b) ? a : b;
  }
  const next = order.map((i) => stops[i]);
  const after = routeDistanceMiles(next);
  return after < before ? { stops: next, before, after, saved: before - after, changed: true, method } : same;
}

/**
 * Exact shortest open path that visits any k of the given points (branch and bound over
 * simple paths). Used for the territory comparison, not in the UI.
 */
export function shortestSubsetPath(points, k, { onePerCustomer = false } = {}) {
  const D = matrix(points), n = points.length;
  let best = Infinity, bestPath = [];
  if (k <= 0 || n < k) return null;
  const nbrs = D.map((row) => row.map((d, j) => j).sort((a, b) => row[a] - row[b]));
  const used = new Array(n).fill(false), path = [];
  const group = points.map((p, i) => (onePerCustomer ? points.findIndex((q) => q.accountId === p.accountId) : i));
  if (new Set(group).size < k) return null;
  const walk = (cur, c) => {
    if (path.length === k) { if (c < best) { best = c; bestPath = [...path]; } return; }
    for (const j of nbrs[cur]) {
      const nc = c + D[cur][j];
      if (nc >= best) break;
      if (used[group[j]]) continue;
      used[group[j]] = true; path.push(j); walk(j, nc); path.pop(); used[group[j]] = false;
    }
  };
  for (let i = 0; i < n; i++) { used[group[i]] = true; path.push(i); walk(i, 0); path.pop(); used[group[i]] = false; }
  return { miles: best, stops: bestPath.map((i) => points[i]), method: "exact" };
}
