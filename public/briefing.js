// Customer briefing card, region zoom, and manager scorecard helpers.
// Pure ES module shared by the browser UI and Node unit tests.
// 100% synthetic demo data. Talking points are simple rule-based prompts, not a scoring model.

import { splitOpenCount } from "./fleet.js";
import { branchForAccount, BRANCH_TERRITORIES, haversineMiles } from "./crm.js";
import { REGIONS } from "./filters.js";

export const DEMO_TODAY_ISO = "2026-12-28";
const DAY_MS = 86400000;

export function daysBetween(fromIso, toIso = DEMO_TODAY_ISO) {
  const a = Date.parse(String(fromIso) + "T12:00:00Z");
  const b = Date.parse(String(toIso) + "T12:00:00Z");
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / DAY_MS);
}

function fnv(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// --- Seeded Triage queue mirror (statuses only) ---
// Mirrors service-ticket-triage-ai src/queue.ts so the briefing shows the same ticket and
// work order statuses the rep sees in Triage. Counts always follow splitOpenCount.

export const WO_STATUSES = [
  "Waiting for Parts",
  "Waiting for Tech",
  "Waiting for Approval",
  "Tech Assigned",
  "Tech Working on It",
];

const TICKET_TEMPLATES = [
  { key: "excavator-hydraulic-down", prefix: "EX", title: (u) => "Excavator " + u + ": hydraulic leak, machine down" },
  { key: "skid-steer-hose-quote", prefix: "SS", title: (u) => "Skid steer " + u + ": hydraulic hose quote" },
  { key: "loader-final-drive-warranty", prefix: "WL", title: (u) => "Wheel loader " + u + ": final drive warranty inquiry" },
  { key: "generator-alternator", prefix: "GEN", title: (u) => "Standby generator " + u + ": not charging" },
  { key: "ctl-pm-request", prefix: "CTL", title: (u) => "Compact track loader " + u + ": PM service request" },
  { key: "dozer-overheat", prefix: "DZ", title: (u) => "Dozer " + u + ": overheating, still running" },
];

function seededWoStatus(stageIndex, hash, index) {
  const alt = Math.floor((hash + index) / 4) % 2 === 1;
  if (stageIndex <= 1) return "Waiting for Approval";
  if (stageIndex === 2) return alt ? "Waiting for Parts" : "Waiting for Tech";
  return alt ? "Tech Working on It" : "Tech Assigned";
}

function generatedTickets(accountId, count) {
  const hash = fnv(accountId);
  const rest = TICKET_TEMPLATES.slice(1);
  const start = hash % rest.length;
  const out = [];
  for (let i = 0; i < count; i++) {
    const t = i === 0 ? TICKET_TEMPLATES[0] : rest[(start + i - 1) % rest.length];
    const unit = t.prefix + "-" + (100 + ((hash + i * 37) % 800));
    out.push({ id: accountId + "-" + t.key + "-" + unit.toLowerCase(), title: t.title(unit), unit });
  }
  return out;
}

/** Open triage tickets and open work orders for an account, matching the Triage seeded queue. */
export function serviceQueueFor(account) {
  if (!account || account.isProspect || account.isUploaded) {
    return { open: 0, tickets: [], workOrders: [], woStatusCounts: {} };
  }
  const openCount = Math.max(0, Math.floor(Number(account.openTickets) || 0));
  const split = splitOpenCount(openCount);
  const hash = fnv(String(account.id));
  const generated = generatedTickets(String(account.id), Math.max(1, openCount + 1));
  const tickets = [];
  for (let i = 0; i < split.tickets; i++) {
    tickets.push({ ...generated[i], status: i % 2 === 0 ? "New" : "Triaged" });
  }
  const workOrders = [];
  for (let j = 0; j < split.workOrders; j++) {
    const t = generated[split.tickets + j];
    const stageIndex = (hash + j) % 4;
    workOrders.push({ ...t, status: seededWoStatus(stageIndex, hash, j) });
  }
  const woStatusCounts = {};
  for (const wo of workOrders) woStatusCounts[wo.status] = (woStatusCounts[wo.status] || 0) + 1;
  return { open: tickets.length + workOrders.length, tickets, workOrders, woStatusCounts };
}

// --- Customer snapshot ---

/** Synthetic prior-year YTD, derived deterministically from the account id and its 90-day trend. */
export function priorYearYtd(account) {
  const ytd = Number(account?.ytdRevenue) || 0;
  if (!ytd) return null;
  const drift = ((fnv(String(account.id) + ":py") % 17) - 8) / 100; // -8% .. +8%
  const trend = Math.max(-25, Math.min(25, Number(account.trendPct) || 0)) / 100;
  const growth = Math.max(-0.3, Math.min(0.35, trend * 0.6 + drift));
  return Math.max(1000, Math.round(ytd / (1 + growth)));
}

/** Date label for location and account YTD figures. Uses the demo calendar date. */
export function ytdAsOfLabel(iso = DEMO_TODAY_ISO) {
  const d = new Date(String(iso) + "T12:00:00Z");
  if (Number.isNaN(d.getTime())) return "YTD as of " + iso;
  return "YTD as of " + d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function allocateWholeDollars(total, ids, salt) {
  const n = ids.length;
  if (!n) return [];
  const amount = Math.max(0, Math.round(Number(total) || 0));
  if (!amount) return ids.map(() => 0);
  const weights = ids.map((id) => {
    const corporate = !String(id).includes("--");
    const span = corporate ? 11 : 15;
    const base = corporate ? 34 : 11;
    return base + (fnv(String(id) + salt) % span);
  });
  const weightSum = weights.reduce((s, w) => s + w, 0);
  const raw = weights.map((w) => (amount * w) / weightSum);
  const parts = raw.map((x) => Math.floor(x));
  let remain = amount - parts.reduce((s, x) => s + x, 0);
  const order = raw
    .map((x, i) => ({ i, frac: x - parts[i], id: ids[i] }))
    .sort((a, b) => b.frac - a.frac || String(a.id).localeCompare(String(b.id)));
  for (let k = 0; k < remain; k++) parts[order[k].i] += 1;
  if (amount >= n) {
    for (let i = 0; i < n; i++) {
      if (parts[i] > 0) continue;
      let donor = 0;
      for (let j = 1; j < n; j++) if (parts[j] > parts[donor]) donor = j;
      if (parts[donor] > 1) {
        parts[donor] -= 1;
        parts[i] += 1;
      }
    }
  }
  return parts;
}

/**
 * Split an account's YTD and prior-year YTD across its corporate office and satellites.
 * Deterministic by location id, whole dollars, and exact totals for both years.
 */
export function splitLocationFigures(account, locationIds) {
  const ids = [...(locationIds || [])];
  const ytd = Math.max(0, Math.round(Number(account?.ytdRevenue) || 0));
  const prior = priorYearYtd(account);
  const ytdParts = allocateWholeDollars(ytd, ids, ":loc-ytd");
  let priorParts = ids.map(() => null);
  if (prior != null) {
    priorParts = allocateWholeDollars(prior, ids, ":loc-ytd");
    if (ids.length && ytd > 0 && prior > 0) {
      // Give each location a steady variation around its account's change, within -25% to +35%.
      const accountRatio = ytd / prior;
      const raw = ids.map((id, i) => {
        const offset = ((fnv(String(id) + ":loc-trend") % 25) - 12) / 100;
        const ratio = Math.min(1.35, Math.max(0.75, accountRatio + offset));
        return ytdParts[i] / ratio;
      });
      const lower = ytdParts.map((v) => Math.max(1, Math.ceil(v / 1.35)));
      const upper = ytdParts.map((v) => Math.floor(v / 0.75));
      const feasible =
        ytdParts.every((v) => v > 0) &&
        lower.reduce((a, b) => a + b, 0) <= prior &&
        upper.reduce((a, b) => a + b, 0) >= prior;

      if (feasible) {
        // Find a common scale that keeps every location within its bounds and preserves the total.
        const sumAt = (scale) => raw.reduce((sum, v, i) => sum + Math.min(upper[i], Math.max(lower[i], v * scale)), 0);
        let lo = 0, hi = 1;
        while (sumAt(hi) < prior) hi *= 2;
        for (let k = 0; k < 80; k++) {
          const mid = (lo + hi) / 2;
          if (sumAt(mid) < prior) lo = mid;
          else hi = mid;
        }
        const scaled = raw.map((v, i) => Math.min(upper[i], Math.max(lower[i], v * hi)));
        priorParts = scaled.map((v, i) => Math.min(upper[i], Math.max(lower[i], Math.floor(v))));
        let remain = prior - priorParts.reduce((a, b) => a + b, 0);
        const order = scaled
          .map((v, i) => ({ i, frac: v - Math.floor(v), id: ids[i] }))
          .sort((a, b) => b.frac - a.frac || String(a.id).localeCompare(String(b.id)));
        while (remain > 0) {
          let changed = false;
          for (const { i } of order) {
            if (remain === 0) break;
            if (priorParts[i] < upper[i]) {
              priorParts[i]++;
              remain--;
              changed = true;
            }
          }
          if (!changed) break;
        }
        while (remain < 0) {
          let changed = false;
          for (const { i } of [...order].reverse()) {
            if (remain === 0) break;
            if (priorParts[i] > lower[i]) {
              priorParts[i]--;
              remain++;
              changed = true;
            }
          }
          if (!changed) break;
        }
      } else {
        priorParts = allocateWholeDollars(prior, ids, ":loc-py");
      }
    }
  }
  return ids.map((id, i) => {
    const locYtd = ytdParts[i];
    const locPrior = priorParts[i];
    return {
      id,
      ytdRevenue: locYtd,
      priorYearYtd: locPrior,
      vsPriorPct: locPrior ? Math.round(((locYtd - locPrior) / locPrior) * 100) : null,
      sharePct: ytd ? Math.round((locYtd / ytd) * 1000) / 10 : null,
    };
  });
}

export function locationFiguresFor(account, locationId, locationIds) {
  const rows = splitLocationFigures(account, locationIds);
  return rows.find((r) => r.id === locationId) || rows[0] || null;
}

export function buildCustomerSnapshot(account, { quotes = [], activities = [], routeIds = [] } = {}) {
  const acctQuotes = quotes.filter((q) => q.accountId === account.id);
  const openQuotes = acctQuotes
    .filter((q) => q.status === "open")
    .map((q) => ({ ...q, ageDays: Math.max(0, daysBetween(q.createdAt) ?? 0) }))
    .sort((a, b) => b.ageDays - a.ageDays);
  const acts = activities
    .filter((x) => x.accountId === account.id)
    .slice()
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const latest = acts[0] || null;
  const lastVisit = latest
    ? { date: latest.date, type: latest.visitType, note: latest.notes, daysAgo: daysBetween(latest.date) }
    : account.lastVisitDate
      ? { date: account.lastVisitDate, type: "Last recorded visit", note: account.note || "", daysAgo: account.daysSinceVisit ?? daysBetween(account.lastVisitDate) }
      : null;
  const followUps = activities
    .filter((x) => x.accountId === account.id && x.followUpDate)
    .map((x) => {
      const delta = daysBetween(x.followUpDate); // positive = date is in the past
      return { ...x, overdueDays: delta > 0 ? delta : 0, dueInDays: delta <= 0 ? -delta : 0, overdue: delta > 0 };
    })
    .sort((a, b) => String(a.followUpDate).localeCompare(String(b.followUpDate)));
  const service = serviceQueueFor(account);
  const prior = priorYearYtd(account);
  const ytd = Number(account.ytdRevenue) || 0;
  const vsPriorPct = prior ? Math.round(((ytd - prior) / prior) * 100) : null;
  return {
    account,
    ytdRevenue: ytd,
    priorYearYtd: prior,
    vsPriorPct,
    lastVisit,
    service,
    openQuotes,
    openQuoteValue: openQuotes.reduce((s, q) => s + (Number(q.amount) || 0), 0),
    followUps,
    routeIndex: routeIds.indexOf(account.id),
    hasTriage: !account.isProspect && !account.isUploaded,
  };
}

/** Rule-based conversation prompts. Plain rules, no scoring. */
export function buildTalkingPoints(snapshot) {
  const pts = [];
  const a = snapshot.account;
  if (a.isProspect || a.crmStatus === "new") {
    pts.push("New prospect: introduce the branch parts desk and ask about their current parts supplier.");
  }
  for (const q of snapshot.openQuotes) {
    if (q.ageDays >= 7) pts.push("Quote " + q.id + " is " + q.ageDays + " days old, ask for a decision.");
    else pts.push("Quote " + q.id + " was sent " + q.ageDays + " day" + (q.ageDays === 1 ? "" : "s") + " ago, confirm they received it.");
  }
  const waiting = snapshot.service.woStatusCounts["Waiting for Parts"] || 0;
  if (waiting > 0) pts.push(waiting + " WO" + (waiting > 1 ? "s" : "") + " Waiting for Parts, give an update.");
  const approval = snapshot.service.woStatusCounts["Waiting for Approval"] || 0;
  if (approval > 0) pts.push(approval + " WO" + (approval > 1 ? "s" : "") + " Waiting for Approval, ask if the estimate is approved.");
  const newTickets = snapshot.service.tickets.filter((t) => t.status === "New").length;
  if (newTickets >= 3) pts.push(newTickets + " new service tickets not yet triaged, ask which machine is most urgent.");
  for (const f of snapshot.followUps) {
    if (f.overdue) pts.push("Follow-up from " + f.date + " is " + f.overdueDays + " day" + (f.overdueDays === 1 ? "" : "s") + " overdue, close the loop.");
    else if (f.dueInDays <= 7) pts.push("Follow-up due " + (f.dueInDays === 0 ? "today" : "in " + f.dueInDays + " day" + (f.dueInDays === 1 ? "" : "s")) + " (" + f.followUpDate + ").");
  }
  if (snapshot.lastVisit && snapshot.lastVisit.daysAgo != null && snapshot.lastVisit.daysAgo > 45 && !a.isProspect) {
    pts.push("Last visit was " + snapshot.lastVisit.daysAgo + " days ago, ask what has changed since then.");
  }
  if (snapshot.vsPriorPct != null && snapshot.vsPriorPct <= -10) {
    pts.push("YTD revenue is down " + Math.abs(snapshot.vsPriorPct) + "% versus last year, ask where the parts spend is going.");
  }
  if (pts.length === 0) pts.push("No open items flagged. Ask about upcoming projects and PM schedules.");
  return pts.slice(0, 5);
}

// --- Map zoom ---

/**
 * Fit an SVG viewBox around projected points (fitBounds with padding), keeping the map aspect ratio.
 * Returns null when there is nothing to fit.
 */
export function fitViewBox(points, { pad = 40, aspect = 975 / 610, minSpan = 120, full = { x: 0, y: 0, w: 975, h: 610 } } = {}) {
  const pts = (points || []).filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (pts.length === 0) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of pts) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  let w = Math.max(minSpan, maxX - minX + pad * 2);
  let h = Math.max(minSpan / aspect, maxY - minY + pad * 2);
  if (w / h < aspect) w = h * aspect;
  else h = w / aspect;
  // Never zoom out past the full map.
  if (w >= full.w) return { ...full };
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

export function viewBoxString(vb) {
  const f = (n) => (Math.round(n * 10) / 10).toString();
  return [vb.x, vb.y, vb.w, vb.h].map(f).join(" ");
}

// --- Near me (simulated location) ---

/** Simulated rep locations: branch home cities. No device GPS is requested. */
export const SIMULATED_LOCATIONS = [
  { id: "houston", label: "Houston, TX (South Central)", lat: 29.7604, lng: -95.3698 },
  { id: "kansas-city", label: "Kansas City, MO (Midwest Central)", lat: 39.0997, lng: -94.5786 },
  { id: "minneapolis", label: "Minneapolis, MN (Midwest North)", lat: 44.9778, lng: -93.265 },
  { id: "nashville", label: "Nashville, TN (Southeast Piedmont)", lat: 36.1627, lng: -86.7816 },
  { id: "mobile", label: "Mobile, AL (Southeast Gulf)", lat: 30.6954, lng: -88.0399 },
  { id: "denver", label: "Denver, CO (Mountain West)", lat: 39.7392, lng: -104.9903 },
];

export function nearestAccounts(accounts, origin, limit = 5) {
  if (!origin) return [];
  return accounts
    .filter((a) => Number.isFinite(a.lat) && Number.isFinite(a.lng))
    .map((a) => ({ account: a, miles: haversineMiles(origin.lat, origin.lng, a.lat, a.lng) }))
    .sort((x, y) => x.miles - y.miles || x.account.name.localeCompare(y.account.name))
    .slice(0, limit);
}

// --- Manager scorecard ---

/** Synthetic field reps, one per branch. Fictional names. */
export const BRANCH_REPS = {
  "Midwest North": "Erin Halvorsen",
  "Midwest Central": "Marcus Ellery",
  "Southeast Piedmont": "Dana Whitfield",
  "Southeast Gulf": "Luis Ortega",
  "South Central": "Priya Raman",
  "Mountain West": "Cole Brennan",
};

export function computeManagerScorecard(accounts, quotes, activities, { weeks = 4 } = {}) {
  const visible = accounts.filter((a) => !a.hiddenProspect);
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const branchOf = (accountId) => {
    const a = byId.get(accountId);
    return a ? branchForAccount(a) : null;
  };
  const cleanQuotes = quotes.filter((q) => byId.has(q.accountId));
  const sum = (list, f) => list.reduce((s, x) => s + (Number(f(x)) || 0), 0);

  const branches = BRANCH_TERRITORIES.map((branch) => {
    const accts = visible.filter((a) => branchForAccount(a) === branch);
    const bq = cleanQuotes.filter((q) => branchOf(q.accountId) === branch);
    const won = bq.filter((q) => q.status === "won");
    const lost = bq.filter((q) => q.status === "lost");
    const open = bq.filter((q) => q.status === "open");
    const acts = activities.filter((x) => branchOf(x.accountId) === branch);
    const fus = acts.filter((x) => x.followUpDate);
    const onTime = fus.filter((x) => (daysBetween(x.followUpDate) ?? 0) <= 0);
    const ytd = sum(accts, (a) => a.ytdRevenue);
    // Synthetic annual target: last-year-equivalent YTD plus an 8% growth goal.
    const prior = sum(accts, (a) => priorYearYtd(a) || 0);
    const target = Math.round(prior * 1.08);
    const decided = won.length + lost.length;
    return {
      branch,
      rep: BRANCH_REPS[branch] || "Unassigned",
      accounts: accts.length,
      ytdRevenue: ytd,
      target,
      attainmentPct: target > 0 ? Math.round((ytd / target) * 100) : 0,
      pipelineValue: sum(open, (q) => q.amount),
      pipelineCount: open.length,
      wonValue: sum(won, (q) => q.amount),
      winRatePct: decided > 0 ? Math.round((won.length / decided) * 100) : null,
      visits: acts.length,
      visitsPerWeek: Math.round((acts.length / weeks) * 10) / 10,
      followUps: fus.length,
      followUpCompliancePct: fus.length > 0 ? Math.round((onTime.length / fus.length) * 100) : null,
      openService: sum(accts.filter((a) => !a.isProspect), (a) => a.openTickets),
    };
  });

  const allWon = cleanQuotes.filter((q) => q.status === "won");
  const allLost = cleanQuotes.filter((q) => q.status === "lost");
  const allOpen = cleanQuotes.filter((q) => q.status === "open");
  const allFu = activities.filter((x) => x.followUpDate);
  const fuOnTime = allFu.filter((x) => (daysBetween(x.followUpDate) ?? 0) <= 0);
  const decided = allWon.length + allLost.length;
  const team = {
    ytdRevenue: sum(branches, (b) => b.ytdRevenue),
    target: sum(branches, (b) => b.target),
    pipelineValue: sum(allOpen, (q) => q.amount),
    pipelineCount: allOpen.length,
    winRatePct: decided > 0 ? Math.round((allWon.length / decided) * 100) : 0,
    visits: activities.length,
    visitsPerWeek: Math.round((activities.length / weeks) * 10) / 10,
    followUps: allFu.length,
    followUpsOverdue: allFu.length - fuOnTime.length,
    followUpCompliancePct: allFu.length > 0 ? Math.round((fuOnTime.length / allFu.length) * 100) : 0,
  };
  team.attainmentPct = team.target > 0 ? Math.round((team.ytdRevenue / team.target) * 100) : 0;

  const leaderboard = branches
    .map((b) => ({ ...b }))
    .sort((a, b) => b.attainmentPct - a.attainmentPct || b.ytdRevenue - a.ytdRevenue)
    .map((b, i) => ({ rank: i + 1, ...b }));

  return { team, branches, leaderboard, weeks };
}

// --- Shared region zoom (Coverage tab + Route Planner) ---
// One implementation of the Coverage tab's region zoom: fit the viewBox to the region's
// customers, equal-size markers, and collision-avoiding labels (city labels on phones).

/** Coverage-tab regions, in selector order. Route Planner passes the 6 branch territories instead. */
export const COVERAGE_REGIONS = REGIONS;

export function shortCustomerName(name) {
  const s = String(name ?? "");
  return s.length > 26 ? s.slice(0, 25) + "…" : s;
}

/** Region selected: fit the viewBox tightly around every customer location in that region. */
export function regionZoomViewBox(accounts, projectFn) {
  const pts = (accounts || []).filter((a) => Number.isFinite(a.lat) && Number.isFinite(a.lng)).map((a) => projectFn(a.lat, a.lng));
  return pts.length > 0 ? fitViewBox(pts, { pad: 70, minSpan: 170 }) : null;
}

/** SVG units that render as roughly px screen pixels at the current zoom. */
export function zoomMarkerUnits(vb, clientWidth, px = 8) {
  const cw = clientWidth || 975;
  return (px * (vb ? vb.w : 975)) / cw;
}

/**
 * Place a label for every customer in list around its marker without covering other
 * markers or earlier labels. Phones (map narrower than 560px) use "City, ST" labels.
 * Returns [{ account, text, x, y, anchor, fontSize }].
 */
export function layoutRegionLabels(list, { vb, project: projectFn, markerUnits, clientWidth, obstacles = [], extraCandidates = false }) {
  if (!vb) return [];
  const markerBoxes = list.map((a) => {
    const [mx, my] = projectFn(a.lat, a.lng);
    const m = markerUnits(vb) * 1.3;
    return [mx - m, my - m, mx + m, my + m];
  });
  const placed = [...markerBoxes, ...obstacles];
  const fs = markerUnits(vb, 12.5);
  const phone = (clientWidth || 975) < 560;
  return [...list]
    .sort((a, b) => (a.lat - b.lat ? b.lat - a.lat : 0))
    .map((a) => {
      const [x, y] = projectFn(a.lat, a.lng);
      const text = phone ? a.city + ", " + a.state : shortCustomerName(a.name);
      const w = text.length * fs * 0.56;
      const rr = markerUnits(vb);
      // Try right, left, above, below; pick the first that does not overlap an earlier label.
      const cands = [
        { x: x + rr + 4, y: y + fs * 0.35, anchor: "start", box: [x + rr + 4, y - fs * 0.6, x + rr + 4 + w, y + fs * 0.6] },
        { x: x - rr - 4, y: y + fs * 0.35, anchor: "end", box: [x - rr - 4 - w, y - fs * 0.6, x - rr - 4, y + fs * 0.6] },
        { x, y: y - rr - 6, anchor: "middle", box: [x - w / 2, y - rr - 6 - fs, x + w / 2, y - rr - 4] },
        { x, y: y + rr + fs + 2, anchor: "middle", box: [x - w / 2, y + rr + 2, x + w / 2, y + rr + fs + 4] },
      ];
      const hit = (bx) => placed.some((p) => !(bx[2] < p[0] || bx[0] > p[2] || bx[3] < p[1] || bx[1] > p[3]));
      const inside = (bx) => bx[0] >= vb.x + 4 && bx[2] <= vb.x + vb.w - 4;
      let c = cands.find((c) => inside(c.box) && !hit(c.box));
      if (!c && extraCandidates) {
        // Crowded clusters (e.g. a zoomed-out phone map): try diagonal and pushed-out spots before accepting an overlap.
        const extra = [];
        for (const k of [1, 2, 3]) {
          const dx = rr + 4 + k * fs * 0.9;
          const dy = rr + fs * (0.9 + k * 1.1);
          extra.push(
            { x: x + dx, y: y - dy + fs * 0.35, anchor: "start", box: [x + dx, y - dy - fs * 0.25, x + dx + w, y - dy + fs * 0.95] },
            { x: x - dx, y: y - dy + fs * 0.35, anchor: "end", box: [x - dx - w, y - dy - fs * 0.25, x - dx, y - dy + fs * 0.95] },
            { x: x + dx, y: y + dy + fs * 0.35, anchor: "start", box: [x + dx, y + dy - fs * 0.25, x + dx + w, y + dy + fs * 0.95] },
            { x: x - dx, y: y + dy + fs * 0.35, anchor: "end", box: [x - dx - w, y + dy - fs * 0.25, x - dx, y + dy + fs * 0.95] },
            { x, y: y - rr - 6 - k * fs * 1.2, anchor: "middle", box: [x - w / 2, y - rr - 6 - k * fs * 1.2 - fs, x + w / 2, y - rr - 4 - k * fs * 1.2] },
            { x, y: y + rr + fs + 2 + k * fs * 1.2, anchor: "middle", box: [x - w / 2, y + rr + 2 + k * fs * 1.2, x + w / 2, y + rr + fs + 4 + k * fs * 1.2] },
          );
        }
        c = extra.find((c) => inside(c.box) && !hit(c.box));
      }
      if (!c) c = cands.find((c) => inside(c.box)) || cands[0];
      placed.push(c.box);
      return { account: a, text, x: c.x, y: c.y, anchor: c.anchor, fontSize: fs };
    });
}

export function regionSlug(name) {
  return String(name ?? "")
    .trim()
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Parse ?region= for the Route Planner deep link. Accepts the slug ("south-central"),
 * the region name ("South Central"), or "all". Missing, empty, or unknown values fall back
 * to "all" (show all regions); invalid is true only for an unknown non-empty value.
 */
export function parseRouteRegion(search = "", regions = COVERAGE_REGIONS) {
  const params = new URLSearchParams(String(search || "").replace(/^\?/, ""));
  if (!params.has("region")) return { region: "all", invalid: false, raw: null };
  const raw = (params.get("region") || "").trim();
  if (!raw || raw.toLowerCase() === "all" || raw.toLowerCase() === "all-regions") return { region: "all", invalid: false, raw };
  const slug = regionSlug(raw);
  const match = regions.find((r) => regionSlug(r) === slug);
  return match ? { region: match, invalid: false, raw } : { region: "all", invalid: true, raw };
}

/**
 * Route Planner region filter. regionOf(account) maps an account to its Coverage region.
 * Returns the region's customers, the route stops inside it, and the route stops outside it
 * (kept visible and numbered on the map, counted for the "N stops outside this region" note).
 */
export function routeRegionFilter(accounts, stops, region, regionOf) {
  const zoomed = Boolean(region) && region !== "all";
  const inRegion = zoomed ? accounts.filter((a) => regionOf(a) === region) : [...accounts];
  const ids = new Set(inRegion.map((a) => a.id));
  const stopsInside = zoomed ? stops.filter((s) => ids.has(s.id)) : [...stops];
  const stopsOutside = zoomed ? stops.filter((s) => !ids.has(s.id)) : [];
  const n = stopsOutside.length;
  return {
    zoomed,
    inRegion,
    stopsInside,
    stopsOutside,
    outsideCount: n,
    outsideNote: n > 0 ? n + " stop" + (n === 1 ? "" : "s") + " outside this region" : "",
  };
}
