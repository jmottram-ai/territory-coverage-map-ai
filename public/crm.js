// Deterministic Field Sales CRM, Route Planner & Scorecard engine.
// Pure ES module shared by the browser UI and Node unit tests.
// 100% synthetic demo data; zero employer or proprietary pricing/margin formulas.

export const VIEWS = ["coverage", "crm", "routes", "followups", "scorecard"];

export const ROLES = {
  field: {
    id: "field",
    label: "Field Sales Rep",
    shortLabel: "Field Rep",
    description: "Log field visits, schedule follow-ups, manage routes, and close quotes as Won or Lost.",
  },
  inside: {
    id: "inside",
    label: "Inside Sales — Quotes Only",
    shortLabel: "Inside Sales",
    description: "Log quotes by customer. Field visits, follow-ups, and Won/Lost closeout require Field Sales Rep mode.",
  },
};

export const LOST_REASONS = [
  "Price / Budget",
  "Lead Time / Availability",
  "Competitor Relationship",
  "Project Delayed / Cancelled",
  "Spec / Coverage Fit",
];

export const VISIT_TYPES = [
  "On-site Visit",
  "Phone Check-In",
  "Quote Follow-Up",
  "Parts Delivery",
  "PM Review",
];

export const BRANCH_TERRITORIES = [
  "Midwest North",
  "Midwest Central",
  "Southeast Piedmont",
  "Southeast Gulf",
  "South Central",
  "Mountain West",
];

const STATE_BRANCH = {
  IA: "Midwest North", NE: "Midwest North", MN: "Midwest North", WI: "Midwest North", SD: "Midwest North", ND: "Midwest North",
  IN: "Midwest Central", OH: "Midwest Central", IL: "Midwest Central", MO: "Midwest Central", KS: "Midwest Central", MI: "Midwest Central",
  NC: "Southeast Piedmont", SC: "Southeast Piedmont", VA: "Southeast Piedmont", TN: "Southeast Piedmont", KY: "Southeast Piedmont", GA: "Southeast Piedmont", WV: "Southeast Piedmont",
  AL: "Southeast Gulf", MS: "Southeast Gulf", LA: "Southeast Gulf",
  TX: "South Central", OK: "South Central", AR: "South Central",
  CO: "Mountain West", UT: "Mountain West", ID: "Mountain West", MT: "Mountain West", WY: "Mountain West", AZ: "Mountain West", NV: "Mountain West", NM: "Mountain West",
};

const FIRST_NAMES = [
  "Dale", "Brenda", "Marcus", "Tanya", "Trevor", "Lydia", "Caleb", "Nadia",
  "Grant", "Rachel", "Owen", "Hannah", "Derek", "Valerie", "Shane", "Keisha",
];
const LAST_NAMES = [
  "Hensley", "Kowalski", "Delgado", "Pritchett", "Sorensen", "Caldwell", "Mendoza", "Bramwell",
  "Whitaker", "Okafor", "Lindholm", "Galloway", "Bauer", "Vargas", "McAllister", "Kessler",
];
const TITLES = [
  "Fleet Manager", "Parts & Shop Superintendent", "Equipment Director", "VP of Operations", "Maintenance Manager",
];

// Plausible synthetic contact details that match each demo city: a real ZIP for the
// metro and a real area code for that metro. Phone lines stay in the reserved 555-01xx range.
export const CITY_LOCALITY = {
  "Des Moines|IA": { zip: "50309", area: "515" },
  "Omaha|NE": { zip: "68102", area: "402" },
  "Indianapolis|IN": { zip: "46204", area: "317" },
  "Milwaukee|WI": { zip: "53202", area: "414" },
  "Minneapolis|MN": { zip: "55401", area: "612" },
  "Columbus|OH": { zip: "43215", area: "614" },
  "Kansas City|MO": { zip: "64106", area: "816" },
  "Asheville|NC": { zip: "28801", area: "828" },
  "Columbia|SC": { zip: "29201", area: "803" },
  "Savannah|GA": { zip: "31401", area: "912" },
  "Mobile|AL": { zip: "36602", area: "251" },
  "Lexington|KY": { zip: "40507", area: "859" },
  "Nashville|TN": { zip: "37203", area: "615" },
  "Chattanooga|TN": { zip: "37402", area: "423" },
  "Shreveport|LA": { zip: "71101", area: "318" },
  "Houston|TX": { zip: "77002", area: "713" },
  "San Antonio|TX": { zip: "78205", area: "210" },
  "Fort Worth|TX": { zip: "76102", area: "817" },
  "Oklahoma City|OK": { zip: "73102", area: "405" },
  "Little Rock|AR": { zip: "72201", area: "501" },
  "Denver|CO": { zip: "80202", area: "303" },
  "Salt Lake City|UT": { zip: "84101", area: "801" },
  "Boise|ID": { zip: "83702", area: "208" },
  "Billings|MT": { zip: "59101", area: "406" },
  "Albuquerque|NM": { zip: "87102", area: "505" },
  "Cheyenne|WY": { zip: "82001", area: "307" },
  "Waco|TX": { zip: "76701", area: "254" },
  "Greensboro|NC": { zip: "27401", area: "336" },
  "Colorado Springs|CO": { zip: "80903", area: "719" },
};

// Fallback when a visitor upload names a city that is not in the demo set.
const STATE_LOCALITY = {
  IA: { zip: "50301", area: "515" }, NE: { zip: "68101", area: "402" }, IN: { zip: "46201", area: "317" },
  WI: { zip: "53201", area: "414" }, MN: { zip: "55401", area: "612" }, OH: { zip: "43201", area: "614" },
  MO: { zip: "64101", area: "816" }, NC: { zip: "27601", area: "919" }, SC: { zip: "29201", area: "803" },
  GA: { zip: "30301", area: "404" }, AL: { zip: "35201", area: "205" }, KY: { zip: "40501", area: "859" },
  TN: { zip: "37201", area: "615" }, LA: { zip: "70112", area: "504" }, TX: { zip: "75201", area: "214" },
  OK: { zip: "73101", area: "405" }, AR: { zip: "72201", area: "501" }, CO: { zip: "80201", area: "303" },
  UT: { zip: "84101", area: "801" }, ID: { zip: "83701", area: "208" }, MT: { zip: "59101", area: "406" },
  NM: { zip: "87101", area: "505" }, WY: { zip: "82001", area: "307" },
};

export function localityFor(city, state) {
  const key = String(city || "").trim() + "|" + String(state || "").trim().toUpperCase();
  return CITY_LOCALITY[key] || STATE_LOCALITY[String(state || "").trim().toUpperCase()] || { zip: "80202", area: "303" };
}

const STREETS = [
  "Industrial Pkwy", "Commerce Loop", "Quarry Rd", "Freight Way", "Maple Ridge Blvd", "Haulage Ave", "Equipment Dr", "Service Rd",
];

// Reference demo date: Dec 28, 2026
const DEMO_TODAY_ISO = "2026-12-28";
const DEMO_TODAY_MS = Date.parse(DEMO_TODAY_ISO + "T12:00:00Z");
const MONTH_LABELS = ["Oct", "Nov", "Dec"];

function hash32(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const pick = (rand, list) => list[Math.floor(rand() * list.length) % list.length];

export function isoDaysAgo(days) {
  const d = new Date(DEMO_TODAY_MS - Math.max(0, Number(days) || 0) * 86400000);
  return d.toISOString().slice(0, 10);
}

export function isoDaysFromNow(days) {
  const d = new Date(DEMO_TODAY_MS + Math.max(0, Number(days) || 0) * 86400000);
  return d.toISOString().slice(0, 10);
}

export function parseView(search = "") {
  const params = new URLSearchParams(search || "");
  const raw = (params.get("view") || "").trim().toLowerCase();
  return VIEWS.includes(raw) ? raw : "coverage";
}

export function buildAppUrl({ view = "coverage", accountId = null } = {}) {
  const params = new URLSearchParams();
  if (view && view !== "coverage" && VIEWS.includes(view)) params.set("view", view);
  if (accountId) params.set("account", accountId);
  const qs = params.toString();
  return qs ? "/?" + qs : "/";
}

export function canLogQuote(role) {
  return role === "field" || role === "inside";
}

export function canLogFieldActivity(role) {
  return role === "field";
}

export function canCloseQuote(role) {
  return role === "field";
}


// Header / scorecard coverage line, derived from the dataset so it cannot drift from the filters.
export function suiteCoverageLabel(accounts, prospects) {
  const acctN = accounts.length;
  const prospectN = prospects.length;
  const branches = new Set([...accounts, ...prospects].map((a) => branchForAccount(a)));
  const prospectWord = prospectN === 1 ? "new prospect" : "new prospects";
  const branchWord = branches.size === 1 ? "branch" : "branches";
  return acctN + " accounts + " + prospectN + " " + prospectWord + " · " + branches.size + " " + branchWord;
}

// Drop QA leftovers that were saved in a visitor's browser during preview review.
export function isPreviewTestQuote(quote) {
  const id = String(quote?.id || "");
  const desc = String(quote?.description || "");
  return id === "Q-2612-600" || /preview\s*test/i.test(desc);
}

export function branchForAccount(account) {
  if (account.branchTerritory) return account.branchTerritory;
  if (account.state && STATE_BRANCH[account.state]) return STATE_BRANCH[account.state];
  if (account.region === "Midwest") return "Midwest Central";
  if (account.region === "Southeast") return "Southeast Piedmont";
  if (account.region === "South Central") return "South Central";
  return "Mountain West";
}

export function deriveCrmStatus(account) {
  if (account.isProspect || account.crmStatus === "new") return "new";
  if (account.crmStatus === "active" || account.crmStatus === "slow") return account.crmStatus;
  // Active: recently visited and healthy capture; Slow: overdue visit or low capture
  if (account.daysSinceVisit <= 32 && account.partsCapturePct >= 52) return "active";
  return "slow";
}

export function enrichAccountCrm(account) {
  const rand = rng(hash32(String(account.id) + ":crm"));
  const crmStatus = deriveCrmStatus(account);
  const branchTerritory = branchForAccount(account);
  const contactName = account.contactName || (pick(rand, FIRST_NAMES) + " " + pick(rand, LAST_NAMES));
  const contactTitle = account.contactTitle || pick(rand, TITLES);
  const locality = localityFor(account.city, account.state);
  const line = String(100 + (hash32(account.id + ":phone") % 100)).padStart(3, "0");
  const contactPhone = account.contactPhone || ("(" + locality.area + ") 555-0" + line);
  const streetNum = 110 + (hash32(account.id + ":addr") % 8800);
  const address = account.address || (streetNum + " " + pick(rand, STREETS) + ", " + account.city + ", " + account.state + " " + locality.zip);

  const isProspect = Boolean(account.isProspect);
  const baseAnnual = isProspect
    ? 0
    : Math.round(((account.partsWallet || 500000) * (account.partsCapturePct || 50)) / 100);
  // YTD revenue (through late Dec)
  const ytdRevenue = typeof account.ytdRevenue === "number" ? account.ytdRevenue : Math.round(baseAnnual * 0.96);

  let last90DaysByMonth = account.last90DaysByMonth;
  if (!Array.isArray(last90DaysByMonth) || last90DaysByMonth.length !== 3) {
    if (isProspect) {
      last90DaysByMonth = MONTH_LABELS.map((month) => ({ month, amount: 0 }));
    } else {
      const monthlyBase = Math.max(4000, Math.round(ytdRevenue / 12));
      const slope = crmStatus === "active" ? 0.08 + rand() * 0.1 : -(0.07 + rand() * 0.14);
      const oct = Math.round(monthlyBase * (0.94 + rand() * 0.12));
      const nov = Math.round(oct * (1 + slope * 0.5 + (rand() - 0.5) * 0.04));
      const dec = Math.round(oct * (1 + slope));
      last90DaysByMonth = [
        { month: "Oct", amount: Math.max(1000, oct) },
        { month: "Nov", amount: Math.max(1000, nov) },
        { month: "Dec", amount: Math.max(1000, dec) },
      ];
    }
  }

  const firstM = last90DaysByMonth[0]?.amount || 0;
  const lastM = last90DaysByMonth[2]?.amount || 0;
  const trendPct = firstM > 0 ? Math.round(((lastM - firstM) / firstM) * 100) : 0;
  const trend = isProspect ? "new" : trendPct >= 4 ? "up" : trendPct <= -4 ? "down" : "flat";

  return {
    ...account,
    isProspect,
    crmStatus,
    branchTerritory,
    contactName,
    contactTitle,
    contactPhone,
    address,
    ytdRevenue,
    last90DaysByMonth,
    trend,
    trendPct,
    lastVisitDate: account.lastVisitDate || (isProspect ? null : isoDaysAgo(account.daysSinceVisit || 30)),
  };
}

// 4 synthetic "New" prospects (no Triage openTickets or links; non-FL states; 100% fictional).
export const SYNTHETIC_PROSPECTS = [
  {
    id: "buckeye-heavy-civil-prospect",
    name: "Buckeye Heavy Civil",
    city: "Columbus",
    state: "OH",
    region: "Midwest",
    branchTerritory: "Midwest Central",
    lat: 39.9612,
    lng: -82.9988,
    fleetSize: 16,
    openTickets: 0,
    partsWallet: 620000,
    walletGap: 620000,
    partsCapturePct: 0,
    daysSinceVisit: 0,
    isProspect: true,
    crmStatus: "new",
    contactName: "Mitchell Vance",
    contactTitle: "Equipment Superintendent",
    contactPhone: "(614) 555-0142",
    address: "4120 Alum Creek Industrial Rd, Columbus, OH 43207",
    note: "New prospect: expanding interstate grading crew; no parts orders on file yet.",
  },
  {
    id: "brazos-earthworks-prospect",
    name: "Brazos Basin Earthworks",
    city: "Waco",
    state: "TX",
    region: "South Central",
    branchTerritory: "South Central",
    lat: 31.5493,
    lng: -97.1467,
    fleetSize: 14,
    openTickets: 0,
    partsWallet: 540000,
    walletGap: 540000,
    partsCapturePct: 0,
    daysSinceVisit: 0,
    isProspect: true,
    crmStatus: "new",
    contactName: "Carmen Morales",
    contactTitle: "Operations Manager",
    contactPhone: "(254) 555-0188",
    address: "1850 Loop 340 Service Way, Waco, TX 76706",
    note: "New prospect: municipal water-line contractor opening a regional yard.",
  },
  {
    id: "piedmont-quarry-prospect",
    name: "Piedmont Ridge Quarry",
    city: "Greensboro",
    state: "NC",
    region: "Southeast",
    branchTerritory: "Southeast Piedmont",
    lat: 36.0726,
    lng: -79.792,
    fleetSize: 19,
    openTickets: 0,
    partsWallet: 710000,
    walletGap: 710000,
    partsCapturePct: 0,
    daysSinceVisit: 0,
    isProspect: true,
    crmStatus: "new",
    contactName: "Garrett Boone",
    contactTitle: "Plant & Fleet Manager",
    contactPhone: "(336) 555-0164",
    address: "2940 Quarry Ridge Rd, Greensboro, NC 27409",
    note: "New prospect: wheel-loader fleet looking for faster undercarriage and filter support.",
  },
  {
    id: "pikes-peak-grading-prospect",
    name: "Pikes Peak Civil & Grading",
    city: "Colorado Springs",
    state: "CO",
    region: "Mountain West",
    branchTerritory: "Mountain West",
    lat: 38.8339,
    lng: -104.8214,
    fleetSize: 12,
    openTickets: 0,
    partsWallet: 480000,
    walletGap: 480000,
    partsCapturePct: 0,
    daysSinceVisit: 0,
    isProspect: true,
    crmStatus: "new",
    contactName: "Lauren Holloway",
    contactTitle: "Fleet Coordinator",
    contactPhone: "(719) 555-0129",
    address: "5510 Marksheffel Commerce Dr, Colorado Springs, CO 80915",
    note: "New prospect: commercial site-prep crew added 6 excavators this fall.",
  },
];

export function buildSeedQuotes(accounts) {
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const pickId = (id, fallbackIdx) => (byId.has(id) ? id : accounts[fallbackIdx % accounts.length]?.id);
  const nameOf = (id) => byId.get(id)?.name || id;
  const seeds = [
    { id: "Q-2601", accountId: pickId("lone-star-pipeline", 0), description: "Undercarriage & hydraulic hose PM bundle (4 excavators)", amount: 68500, status: "open", lostReason: null, createdBy: "inside", createdAt: "2026-12-22" },
    { id: "Q-2602", accountId: pickId("heartland-earthworks", 1), description: "Q1 filter & ground-engaging tools stocking package", amount: 54000, status: "open", lostReason: null, createdBy: "inside", createdAt: "2026-12-19" },
    { id: "Q-2603", accountId: pickId("palmetto-site-works", 2), description: "Scheduled 1,000-hr PM kit contract (8 units)", amount: 41200, status: "open", lostReason: null, createdBy: "field", createdAt: "2026-12-18" },
    { id: "Q-2604", accountId: pickId("front-range-quarry", 3), description: "Wheel loader bucket teeth & cutting edges", amount: 32800, status: "open", lostReason: null, createdBy: "inside", createdAt: "2026-12-20" },
    { id: "Q-2605", accountId: pickId("cornbelt-aggregate", 4), description: "Annual loader PM filter & fluid replenishment", amount: 47500, status: "won", lostReason: null, createdBy: "inside", createdAt: "2026-12-06", closedAt: "2026-12-12" },
    { id: "Q-2606", accountId: pickId("hoosier-site-development", 5), description: "Excavator final-drive exchange & seal kit", amount: 38900, status: "won", lostReason: null, createdBy: "field", createdAt: "2026-12-04", closedAt: "2026-12-11" },
    { id: "Q-2607", accountId: pickId("bluegrass-quarry-group", 6), description: "Standby generator load-bank & service kit", amount: 24600, status: "won", lostReason: null, createdBy: "inside", createdAt: "2026-12-09", closedAt: "2026-12-16" },
    { id: "Q-2608", accountId: pickId("red-river-aggregates", 7), description: "Bulk hydraulic oil & filter pallet", amount: 29400, status: "lost", lostReason: "Price / Budget", createdBy: "inside", createdAt: "2026-12-03", closedAt: "2026-12-14" },
    { id: "Q-2609", accountId: pickId("lowcountry-marine-dredge", 8), description: "Emergency cylinder rebuild & wear-plate kit", amount: 52000, status: "lost", lostReason: "Lead Time / Availability", createdBy: "inside", createdAt: "2026-12-05", closedAt: "2026-12-15" },
    { id: "Q-2610", accountId: pickId("snake-river-infrastructure", 9), description: "Winter cold-start & battery fleet refresh", amount: 19800, status: "lost", lostReason: "Competitor Relationship", createdBy: "field", createdAt: "2026-12-08", closedAt: "2026-12-17" },
    { id: "Q-2611", accountId: pickId("buckeye-heavy-civil-prospect", 10), description: "Introductory 500-hr PM kit trial quote", amount: 18500, status: "open", lostReason: null, createdBy: "inside", createdAt: "2026-12-23" },
  ];
  return seeds.map((q) => ({ ...q, accountName: nameOf(q.accountId) }));
}

export function buildSeedActivities(accounts) {
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const pickId = (id, idx) => (byId.has(id) ? id : accounts[idx % accounts.length]?.id);
  const nameOf = (id) => byId.get(id)?.name || id;
  const rows = [
    { id: "ACT-101", accountId: pickId("cornbelt-aggregate", 0), visitType: "On-site Visit", notes: "Reviewed Q1 PM kit schedule with shop foreman; confirmed filter delivery cadence.", date: "2026-12-14", followUpDate: "2027-01-08", role: "field" },
    { id: "ACT-102", accountId: pickId("lone-star-pipeline", 1), visitType: "Quote Follow-Up", notes: "Walked yard with maintenance lead on Q-2601 undercarriage package; requested lead-time confirmation.", date: "2026-12-22", followUpDate: "2026-12-30", role: "field" },
    { id: "ACT-103", accountId: pickId("heartland-earthworks", 2), visitType: "Phone Check-In", notes: "Discussed highway bid ramp-up and open PM backlog; set on-site visit for early January.", date: "2026-12-19", followUpDate: "2027-01-05", role: "field" },
    { id: "ACT-104", accountId: pickId("front-range-quarry", 3), visitType: "Parts Delivery", notes: "Dropped off emergency hydraulic couplers and checked loader wear edges.", date: "2026-12-17", followUpDate: "2027-01-06", role: "field" },
    { id: "ACT-105", accountId: pickId("palmetto-site-works", 4), visitType: "PM Review", notes: "Audited overdue 1,000-hr intervals on 8 excavators; aligned on quote Q-2603.", date: "2026-12-18", followUpDate: "2027-01-04", role: "field" },
    { id: "ACT-106", accountId: pickId("hoosier-site-development", 5), visitType: "On-site Visit", notes: "Closed Q-2606 final-drive exchange and toured north staging yard.", date: "2026-12-11", followUpDate: null, role: "field" },
    { id: "ACT-107", accountId: pickId("bluegrass-quarry-group", 6), visitType: "On-site Visit", notes: "Confirmed generator service kit delivery and signed off on Q-2607.", date: "2026-12-16", followUpDate: null, role: "field" },
    { id: "ACT-108", accountId: pickId("buckeye-heavy-civil-prospect", 7), visitType: "Phone Check-In", notes: "Introduced branch parts desk and sent trial PM kit quote Q-2611.", date: "2026-12-23", followUpDate: "2027-01-07", role: "field" },
  ];
  return rows.map((r) => ({ ...r, accountName: nameOf(r.accountId) }));
}

export function addQuote(quotes, { accountId, accountName, description, amount, createdBy = "inside", createdAt = DEMO_TODAY_ISO }) {
  const cleanAmount = Number(amount);
  if (!accountId || !description || !Number.isFinite(cleanAmount) || cleanAmount <= 0) {
    throw new Error("Quote requires an account, description, and positive amount.");
  }
  const nextNum = 2601 + quotes.length;
  const quote = {
    id: "Q-" + nextNum + "-" + (Date.now() % 1000),
    accountId,
    accountName: accountName || accountId,
    description: String(description).trim(),
    amount: Math.round(cleanAmount),
    status: "open",
    lostReason: null,
    createdBy,
    createdAt,
  };
  return [quote, ...quotes];
}

export function setQuoteStatus(quotes, quoteId, status, lostReason = null, role = "field") {
  if (!canCloseQuote(role)) {
    throw new Error("Only Field Sales Rep mode can close quotes as Won or Lost.");
  }
  if (status !== "won" && status !== "lost" && status !== "open") {
    throw new Error("Invalid quote status: " + status);
  }
  if (status === "lost" && !lostReason) {
    throw new Error("Select a Lost Reason when marking a quote Lost.");
  }
  return quotes.map((q) => {
    if (q.id !== quoteId) return q;
    return {
      ...q,
      status,
      lostReason: status === "lost" ? lostReason : null,
      closedAt: status === "open" ? null : DEMO_TODAY_ISO,
    };
  });
}

export function addActivity(activities, { accountId, accountName, visitType, notes, followUpDate = null, date = DEMO_TODAY_ISO, role = "field" }) {
  if (!canLogFieldActivity(role)) {
    throw new Error("Only Field Sales Rep mode can log field visits and follow-ups.");
  }
  if (!accountId || !visitType || !String(notes || "").trim()) {
    throw new Error("Activity requires an account, visit type, and notes.");
  }
  const item = {
    id: "ACT-" + (101 + activities.length) + "-" + (Date.now() % 1000),
    accountId,
    accountName: accountName || accountId,
    visitType,
    notes: String(notes).trim(),
    date,
    followUpDate: followUpDate ? String(followUpDate).trim() : null,
    role,
  };
  return [item, ...activities];
}

// --- Route Planner & Map Export Helpers ---

export function haversineMiles(lat1, lng1, lat2, lng2) {
  const R = 3958.8;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export function routeDistanceMiles(stops) {
  let total = 0;
  for (let i = 1; i < stops.length; i++) {
    total += haversineMiles(stops[i - 1].lat, stops[i - 1].lng, stops[i].lat, stops[i].lng);
  }
  return total;
}

function destParam(stop) {
  if (stop.address) return stop.address;
  return stop.lat.toFixed(5) + "," + stop.lng.toFixed(5);
}

export function buildNavigateDirectUrl(account) {
  const params = new URLSearchParams({
    api: "1",
    destination: destParam(account),
  });
  return "https://www.google.com/maps/dir/?" + params.toString();
}

export function buildGoogleMapsRouteUrl(stops) {
  if (!Array.isArray(stops) || stops.length === 0) return null;
  if (stops.length === 1) return buildNavigateDirectUrl(stops[0]);
  const params = new URLSearchParams({
    api: "1",
    origin: destParam(stops[0]),
    destination: destParam(stops[stops.length - 1]),
  });
  if (stops.length > 2) {
    params.set("waypoints", stops.slice(1, -1).map(destParam).join("|"));
  }
  return "https://www.google.com/maps/dir/?" + params.toString();
}

export function buildAppleMapsRouteUrl(stops) {
  if (!Array.isArray(stops) || stops.length === 0) return null;
  if (stops.length === 1) {
    return "https://maps.apple.com/?daddr=" + encodeURIComponent(destParam(stops[0])) + "&dirflg=d";
  }
  const saddr = encodeURIComponent(destParam(stops[0]));
  const daddr = stops.slice(1).map((s) => encodeURIComponent(destParam(s))).join("+to:");
  return "https://maps.apple.com/?saddr=" + saddr + "&daddr=" + daddr + "&dirflg=d";
}

export function buildWazeNextStopUrl(stops) {
  if (!Array.isArray(stops) || stops.length === 0) return null;
  const next = stops[0];
  return "https://waze.com/ul?ll=" + next.lat.toFixed(5) + "%2C" + next.lng.toFixed(5) + "&navigate=yes";
}

// --- Scorecard Aggregation ---

export function computeScorecard(accounts, quotes, activities, { visitTarget = 20 } = {}) {
  const visibleAccounts = accounts.filter((a) => !a.hiddenProspect);
  const baseYtd = visibleAccounts.reduce((s, a) => s + (Number(a.ytdRevenue) || 0), 0);
  // Add newly closed won quotes logged during session (beyond initial seeded closedAt <= 2026-12-16)
  const wonQuotes = quotes.filter((q) => q.status === "won");
  const lostQuotes = quotes.filter((q) => q.status === "lost");
  const openQuotes = quotes.filter((q) => q.status === "open");

  const sessionWonDelta = wonQuotes
    .filter((q) => q.closedAt === DEMO_TODAY_ISO)
    .reduce((s, q) => s + (Number(q.amount) || 0), 0);
  const ytdRevenue = baseYtd + sessionWonDelta;

  const monthlyTotals = MONTH_LABELS.map((month, idx) => {
    const base = visibleAccounts.reduce((s, a) => s + (Number(a.last90DaysByMonth?.[idx]?.amount) || 0), 0);
    return { month, amount: idx === 2 ? base + sessionWonDelta : base };
  });
  const firstM = monthlyTotals[0].amount;
  const lastM = monthlyTotals[2].amount;
  const revenueTrendPct = firstM > 0 ? Math.round(((lastM - firstM) / firstM) * 100) : 0;

  const quotesDeliveredCount = quotes.length;
  const quotesDeliveredValue = quotes.reduce((s, q) => s + (Number(q.amount) || 0), 0);
  const activePipelineCount = openQuotes.length;
  const activePipelineValue = openQuotes.reduce((s, q) => s + (Number(q.amount) || 0), 0);
  const wonCount = wonQuotes.length;
  const wonValue = wonQuotes.reduce((s, q) => s + (Number(q.amount) || 0), 0);
  const lostCount = lostQuotes.length;
  const lostValue = lostQuotes.reduce((s, q) => s + (Number(q.amount) || 0), 0);
  const decided = wonCount + lostCount;
  const winRatePct = decided > 0 ? Math.round((wonCount / decided) * 100) : 0;

  const reasonCounts = new Map();
  for (const r of LOST_REASONS) reasonCounts.set(r, { reason: r, count: 0, value: 0 });
  for (const q of lostQuotes) {
    const key = q.lostReason || "Other";
    const entry = reasonCounts.get(key) || { reason: key, count: 0, value: 0 };
    entry.count += 1;
    entry.value += Number(q.amount) || 0;
    reasonCounts.set(key, entry);
  }
  const lostReasonMix = [...reasonCounts.values()]
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count || b.value - a.value)
    .map((r) => ({ ...r, sharePct: lostCount > 0 ? Math.round((r.count / lostCount) * 100) : 0 }));

  const visitsLogged = activities.length;
  const visitsProgressPct = Math.min(100, Math.round((visitsLogged / Math.max(1, visitTarget)) * 100));
  const scheduledFollowUps = activities
    .filter((a) => Boolean(a.followUpDate))
    .sort((a, b) => String(a.followUpDate).localeCompare(String(b.followUpDate)));

  const statusCounts = {
    active: visibleAccounts.filter((a) => a.crmStatus === "active").length,
    slow: visibleAccounts.filter((a) => a.crmStatus === "slow").length,
    new: visibleAccounts.filter((a) => a.crmStatus === "new").length,
  };

  return {
    ytdRevenue,
    monthlyTotals,
    revenueTrendPct,
    statusCounts,
    quotesDeliveredCount,
    quotesDeliveredValue,
    activePipelineCount,
    activePipelineValue,
    wonCount,
    wonValue,
    lostCount,
    lostValue,
    winRatePct,
    lostReasonMix,
    visitsLogged,
    visitTarget,
    visitsProgressPct,
    scheduledFollowUps,
  };
}

// --- CSV / JSON Customer Upload Parser ---

function parseCsvLine(line) {
  const out = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { cur += '"'; i += 1; }
      else inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

const REGION_CENTROIDS = {
  Midwest: [41.5, -89.5],
  Southeast: [35.2, -82.5],
  "South Central": [32.2, -97.1],
  "Mountain West": [39.7, -105.0],
};

export function parseCustomerUpload(text, filename = "upload.csv") {
  const trimmed = String(text || "").trim();
  if (!trimmed) throw new Error("Upload file is empty.");
  let rows = [];
  if (filename.toLowerCase().endsWith(".json") || trimmed.startsWith("[") || trimmed.startsWith("{")) {
    const parsed = JSON.parse(trimmed);
    rows = Array.isArray(parsed) ? parsed : Array.isArray(parsed.accounts) ? parsed.accounts : [parsed];
  } else {
    const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) throw new Error("CSV must include a header row and at least one customer row.");
    const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ""));
    for (let i = 1; i < lines.length; i++) {
      const vals = parseCsvLine(lines[i]);
      const obj = {};
      headers.forEach((h, idx) => { obj[h] = vals[idx] ?? ""; });
      rows.push(obj);
    }
  }

  const imported = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] || {};
    const name = String(r.name || r.company || r.account || "").trim();
    if (!name) continue;
    const city = String(r.city || "Denver").trim();
    const state = String(r.state || "CO").trim().toUpperCase().slice(0, 2);
    const region = String(r.region || "Mountain West").trim();
    const centroid = REGION_CENTROIDS[region] || REGION_CENTROIDS["Mountain West"];
    const lat = Number.isFinite(Number(r.lat)) && Number(r.lat) !== 0 ? Number(r.lat) : centroid[0] + ((i % 5) - 2) * 0.45;
    const lng = Number.isFinite(Number(r.lng)) && Number(r.lng) !== 0 ? Number(r.lng) : centroid[1] + ((i % 4) - 1.5) * 0.55;
    const statusRaw = String(r.status || r.crmStatus || r.crmstatus || "new").trim().toLowerCase();
    const crmStatus = ["active", "slow", "new"].includes(statusRaw) ? statusRaw : "new";
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || ("custom-" + i);
    const ytd = Number(r.ytdRevenue ?? r.ytdrevenue ?? r.ytd ?? r.revenue ?? 0);
    imported.push(
      enrichAccountCrm({
        id: "upload-" + slug + "-" + (i + 1),
        name,
        city,
        state,
        region,
        branchTerritory: r.branchTerritory || r.branchterritory || r.branch || undefined,
        lat,
        lng,
        fleetSize: Math.max(1, Number(r.fleetSize ?? r.fleetsize ?? r.fleet ?? 10) || 10),
        openTickets: 0,
        partsWallet: ytd > 0 ? Math.round(ytd * 1.5) : 350000,
        walletGap: ytd > 0 ? Math.round(ytd * 0.5) : 350000,
        partsCapturePct: crmStatus === "new" ? 0 : 60,
        daysSinceVisit: crmStatus === "new" ? 0 : 21,
        isProspect: crmStatus === "new",
        isUploaded: true,
        crmStatus,
        contactName: r.contactName || r.contactname || r.contact || undefined,
        contactTitle: r.contactTitle || r.contacttitle || r.title || undefined,
        contactPhone: r.contactPhone || r.contactphone || r.phone || undefined,
        address: r.address || undefined,
        ytdRevenue: Number.isFinite(ytd) ? Math.round(ytd) : 0,
        note: r.note || r.notes || "Imported from visitor test list.",
      }),
    );
  }
  if (imported.length === 0) throw new Error("No valid customer rows found (need at least a 'name' column).");
  return imported;
}
