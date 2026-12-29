// Deterministic synthetic fleet roster, GPS status, and public-record profile.
// Same account in -> same profile out. Nothing here is a real carrier, unit, or GPS feed.
// Shared by the browser drawer and the Node tests.

export const SYNTHETIC_DISCLAIMER =
  "Synthetic demo data. Not a real USDOT, FMCSA, permit, bid, or GPS record.";

export const TRIAGE_ORIGIN = "https://triage.jmottram-ai.com";

const CATEGORIES = [
  { key: "excavators", label: "Excavator", prefix: "EX" },
  { key: "wheelLoaders", label: "Wheel Loader", prefix: "WL" },
  { key: "generators", label: "Generator", prefix: "GN" },
  { key: "skidSteers", label: "Skid Steer", prefix: "SS" },
];

const CATALOG = {
  excavators: [
    { make: "Caterpillar", model: "320 GC" },
    { make: "Caterpillar", model: "336" },
    { make: "Komatsu", model: "PC210LC-11" },
    { make: "Komatsu", model: "PC360LC-11" },
    { make: "Hitachi", model: "ZX210LC-6" },
    { make: "Hitachi", model: "ZX350LC-6" },
    { make: "Volvo", model: "EC220E" },
    { make: "Volvo", model: "EC350E" },
    { make: "John Deere", model: "210G LC" },
    { make: "John Deere", model: "350G LC" },
  ],
  wheelLoaders: [
    { make: "Caterpillar", model: "950 GC" },
    { make: "Caterpillar", model: "966M" },
    { make: "Komatsu", model: "WA320-8" },
    { make: "Komatsu", model: "WA380-8" },
    { make: "Volvo", model: "L90H" },
    { make: "Volvo", model: "L120H" },
    { make: "John Deere", model: "644 P-Tier" },
    { make: "John Deere", model: "724 P-Tier" },
    { make: "Case", model: "821G" },
  ],
  generators: [
    { make: "Caterpillar", model: "XQ350" },
    { make: "Caterpillar", model: "C15" },
    { make: "Cummins", model: "C150D6" },
    { make: "Cummins", model: "C300D6" },
    { make: "Generac", model: "SD150" },
    { make: "Generac", model: "SD300" },
    { make: "Kohler", model: "150REOZJF" },
    { make: "Kohler", model: "300REOZJF" },
  ],
  skidSteers: [
    { make: "Bobcat", model: "S650" },
    { make: "Bobcat", model: "S770" },
    { make: "Caterpillar", model: "262D3" },
    { make: "John Deere", model: "332G" },
    { make: "Kubota", model: "SVL97-2" },
    { make: "Case", model: "SR270B" },
    { make: "Takeuchi", model: "TL12R2" },
  ],
};

const HOURS_RANGE = {
  excavators: [1800, 14200],
  wheelLoaders: [2200, 16800],
  generators: [900, 22400],
  skidSteers: [800, 9200],
};

const JOBSITE_KINDS = [
  "north yard",
  "south staging pad",
  "municipal jobsite",
  "county road crew",
  "plant loop",
  "river crossing",
  "shop apron",
  "east borrow pit",
];

const EXCEPTION_KINDS = [
  { code: "no_power", label: "No Power" },
  { code: "not_installed", label: "Not Installed" },
  { code: "stale", label: "Stale Signal" },
  { code: "shop_bay", label: "Shop Bay — No GPS Fix" },
];

const SAFETY_RATINGS = ["Satisfactory", "Conditional", "Satisfactory", "None on file", "Satisfactory"];

const PERMIT_KINDS = [
  "Oversize/overweight haul permit",
  "Municipal right-of-way occupancy",
  "Stormwater construction permit",
  "Night-work noise variance",
  "Temporary fuel storage permit",
];

const BID_KINDS = [
  "City street reconstruction",
  "County culvert replacement",
  "Water-main loop",
  "Airport apron rehab",
  "Levee maintenance package",
  "School-site grading",
];

const COMPLIANCE_NOTES = [
  "Annual inspection window is current on the simulated carrier file.",
  "One roadside inspection in the last 24 months; no out-of-service orders on the demo record.",
  "IFTA and IRP credentials shown as current for this synthetic profile.",
  "Drug-and-alcohol clearinghouse status listed as enrolled on the demo file.",
  "No open federal enforcement cases on this simulated public record.",
];

const CURRENT_YEAR = 2026;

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
const between = (rand, min, max) => min + Math.floor(rand() * (max - min + 1));

function accountCode(account) {
  const letters = String(account.id || "acct")
    .split("-")
    .map((p) => p[0] || "")
    .join("")
    .toUpperCase();
  return (letters + "XX").slice(0, 3);
}

function offsetCoord(base, rand, spread) {
  return Math.round((base + (rand() - 0.5) * spread) * 10000) / 10000;
}

function gpsFor(account, unitId, rand) {
  const live = hash32(account.id + ":" + unitId + ":gps") % 100 < 80;
  const jobsite = pick(rand, JOBSITE_KINDS) + " · " + account.city + ", " + account.state;
  const lat = offsetCoord(account.lat, rand, 0.18);
  const lng = offsetCoord(account.lng, rand, 0.22);
  if (live) {
    const minutesAgo = between(rand, 1, 18);
    return {
      status: "live",
      live: true,
      label: "Live · " + minutesAgo + "m ago",
      minutesAgo,
      lat,
      lng,
      jobsite,
      preview: lat.toFixed(4) + ", " + lng.toFixed(4) + " · " + jobsite,
    };
  }
  const kind = EXCEPTION_KINDS[hash32(account.id + ":" + unitId + ":ex") % EXCEPTION_KINDS.length];
  if (kind.code === "stale") {
    const daysAgo = between(rand, 2, 19);
    return {
      status: "exception",
      live: false,
      exception: kind.code,
      label: "Stale Signal — last report " + daysAgo + " days ago",
      daysAgo,
      lat,
      lng,
      jobsite,
      preview: "Last known · " + lat.toFixed(4) + ", " + lng.toFixed(4) + " · " + jobsite,
    };
  }
  return {
    status: "exception",
    live: false,
    exception: kind.code,
    label: kind.label,
    lat: null,
    lng: null,
    jobsite: null,
    preview: "Location unavailable",
  };
}

function unitFor(account, category, index, seq, rand) {
  const spec = pick(rand, CATALOG[category.key]);
  const year = between(rand, 2012, 2025);
  const [hMin, hMax] = HOURS_RANGE[category.key];
  const unitId = accountCode(account) + "-" + category.prefix + "-" + String(index + 1).padStart(2, "0");
  return {
    unitId,
    category: category.key,
    categoryLabel: category.label,
    make: spec.make,
    model: spec.model,
    year,
    ageYears: CURRENT_YEAR - year,
    hours: between(rand, hMin, hMax),
    gps: gpsFor(account, unitId + ":" + seq, rand),
  };
}

/** Exact URL the Open Tickets control opens for an account. */
export function triageTicketsUrl(account, from) {
  return (
    TRIAGE_ORIGIN +
    "/?account=" +
    encodeURIComponent(account.id) +
    "&accountName=" +
    encodeURIComponent(account.name) +
    "&openTickets=" +
    account.openTickets +
    (from === "field-sales" ? "&from=" + from : "")
  );
}

/**
 * Shared split of an account's open count into triage tickets still open and work orders
 * already opened. Must match service-ticket-triage-ai src/queue.ts splitOpenCount.
 */
export function splitOpenCount(openCount) {
  const n = Math.max(0, Math.floor(Number(openCount) || 0));
  if (n <= 1) return { open: n, tickets: n, workOrders: 0 };
  const workOrders = Math.max(1, Math.round(n / 3));
  return { open: n, tickets: n - workOrders, workOrders };
}

export function openBreakdownLabel(openCount) {
  const b = splitOpenCount(openCount);
  return (
    b.tickets + " ticket" + (b.tickets === 1 ? "" : "s") +
    " · " +
    b.workOrders + " work order" + (b.workOrders === 1 ? "" : "s")
  );
}

/** Account id requested by ?account=<id> (or legacy #acct=<id>), sanitized to a slug. */
export function requestedAccountId(search, hash) {
  const q = new URLSearchParams(String(search || "").replace(/^\?/, ""));
  const h = new URLSearchParams(String(hash || "").replace(/^#/, ""));
  const raw = String(q.get("account") || h.get("acct") || "").trim().toLowerCase();
  return /^[a-z0-9][a-z0-9_-]{0,63}$/.test(raw) ? raw : null;
}

/** Simulated public-record block for the Fleet & Public Account Profile drawer. */
export function buildPublicProfile(account) {
  const rand = rng(hash32(account.id + ":public"));
  const usdot = String(2000000 + (hash32(account.id + ":usdot") % 7000000));
  const permits = [];
  const bids = [];
  const permitCount = 2 + (hash32(account.id + ":permits") % 2);
  const bidCount = 1 + (hash32(account.id + ":bids") % 3);
  const usedPermits = new Set();
  const usedBids = new Set();
  while (permits.length < permitCount) {
    const kind = pick(rand, PERMIT_KINDS);
    if (usedPermits.has(kind)) continue;
    usedPermits.add(kind);
    permits.push({
      name: kind,
      agency: account.city + " / " + account.state,
      status: rand() > 0.25 ? "On file" : "Renewal window",
      year: between(rand, 2024, 2026),
    });
  }
  while (bids.length < bidCount) {
    const kind = pick(rand, BID_KINDS);
    if (usedBids.has(kind)) continue;
    usedBids.add(kind);
    bids.push({
      name: kind + " · " + account.city,
      agency: account.city + " public works",
      status: rand() > 0.4 ? "Awarded" : "Submitted",
      year: between(rand, 2024, 2026),
    });
  }
  return {
    synthetic: true,
    disclaimer: SYNTHETIC_DISCLAIMER,
    usdot,
    fmcsaProfileId: "FMCSA-DEMO-" + usdot,
    safetyRating: pick(rand, SAFETY_RATINGS),
    permits,
    bids,
    complianceNotes: [pick(rand, COMPLIANCE_NOTES), pick(rand, COMPLIANCE_NOTES)].filter(
      (n, i, arr) => arr.indexOf(n) === i,
    ),
  };
}

/** Deterministic equipment roster matching fleetSize and category counts. */
export function buildFleetRoster(account) {
  const rand = rng(hash32(account.id + ":roster"));
  const units = [];
  let seq = 0;
  for (const category of CATEGORIES) {
    const count = Number(account.equipment?.[category.key] || 0);
    for (let i = 0; i < count; i++) {
      units.push(unitFor(account, category, i, seq, rand));
      seq += 1;
    }
  }
  return units;
}

/** Full drawer payload for one account. */
export function buildFleetProfile(account) {
  const roster = buildFleetRoster(account);
  const liveCount = roster.filter((u) => u.gps.live).length;
  return {
    accountId: account.id,
    accountName: account.name,
    city: account.city,
    state: account.state,
    fleetSize: account.fleetSize,
    equipment: { ...account.equipment },
    roster,
    liveCount,
    exceptionCount: roster.length - liveCount,
    publicRecord: buildPublicProfile(account),
    disclaimer: SYNTHETIC_DISCLAIMER,
  };
}

/** Live vs exception share across a list of accounts (used by tests and the drawer summary). */
export function gpsDistribution(accounts) {
  let live = 0, exception = 0;
  for (const account of accounts) {
    for (const unit of buildFleetRoster(account)) {
      if (unit.gps.live) live += 1;
      else exception += 1;
    }
  }
  const total = live + exception;
  return { live, exception, total, liveShare: total ? live / total : 0, exceptionShare: total ? exception / total : 0 };
}
