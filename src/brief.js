// Demo Mode engine: a deterministic Territory Prioritization & Weekly Call-Plan brief.
// Same input -> same output. No network, no model, $0.
import { rankByPriority } from "./scoring.js";
import { summarize } from "../public/filters.js";

export const money = (n) => "$" + Math.round(n).toLocaleString("en-US");
const plural = (n, one, many = one + "s") => (n === 1 ? one : many);
const names = (list, max = 3) => list.slice(0, max).map((a) => a.name).join(", ");

export function haversineMiles(a, b) {
  const R = 3958.8, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Risk signals that tripped a threshold, in plain language. */
export function signalsFor(a) {
  const s = [];
  if (a.partsCapturePct < 50) s.push(`Parts capture only ${a.partsCapturePct}% (${money(a.walletGap)} Parts Opportunity)`);
  else if (a.partsCapturePct < 60) s.push(`Parts capture ${a.partsCapturePct}% (${money(a.walletGap)} Parts Opportunity)`);
  if (a.pmCompliancePct < 65) s.push(`PM compliance ${a.pmCompliancePct}%`);
  if (a.openTickets >= 6) s.push(`${a.openTickets} open service tickets`);
  if (a.daysSinceVisit >= 45) s.push(`${a.daysSinceVisit} days since last rep visit`);
  if (!s.length) s.push("No risk thresholds tripped");
  return s;
}

const HOOKS = {
  excavators: "Lead with undercarriage and hydraulic wear kits.",
  wheelLoaders: "Lead with tires, bucket edges and major-component planning.",
  generators: "Lead with generator filter, cooling and load-test kits.",
  skidSteers: "Lead with tracks, tires and attachment wear parts.",
};
function equipmentHook(a) {
  const entries = Object.entries(a.equipment).sort((x, y) => y[1] - x[1]);
  const [key, count] = entries[0];
  return count / a.fleetSize >= 0.35 ? " " + HOOKS[key] : "";
}

/** One concrete next move per account, chosen by the most severe signal, tailored to its dominant equipment. */
export function playFor(a) {
  let move;
  if (a.openTickets >= 8) move = "Clear the ticket backlog first with a service manager on site, then reset the parts conversation.";
  else if (a.partsCapturePct < 45) move = "Walk the yard with the buyer and propose a stocking agreement on the top 10 wear and filter parts.";
  else if (a.pmCompliancePct < 65) move = "Bundle PM kits to the service schedule and book technician PM days for the next four weeks.";
  else if (a.daysSinceVisit >= 45) move = "Re-establish cadence: on-site visit with a parts and service lead, then a standing monthly check-in.";
  else if (a.partsCapturePct < 60) move = "Offer a fleet-wide filter and fluids program to pull everyday parts spend back to the counter.";
  else return "Protect the relationship: confirm service response times and ask for a referral or case study.";
  return move + equipmentHook(a);
}

function topPriorities(ranked, n = 3) {
  return ranked.slice(0, n).map((a, i) => ({
    rank: i + 1,
    id: a.id, name: a.name, city: a.city, state: a.state, region: a.region,
    riskTier: a.riskTier, riskScore: a.riskScore, priorityScore: a.priorityScore,
    upside: a.upside, walletGap: a.walletGap,
    signals: signalsFor(a),
    rationale: `${money(a.upside)} recoverable if capture moves from ${a.partsCapturePct}% to ${a.targetCapturePct}%. ${a.note}`,
    nextStep: playFor(a),
  }));
}

function recoveryPlays(slice) {
  const plays = [];
  const low = slice.filter((a) => a.partsCapturePct < 60);
  if (low.length) {
    const value = low.reduce((s, a) => s + a.upside, 0);
    const r = rankByPriority(low);
    plays.push({
      title: "Annual Parts Spend Recovery",
      metric: `${money(value)} upside across ${low.length} ${plural(low.length, "account")}`,
      detail: `${low.length} ${plural(low.length, "account")} capture under 60% of their annual parts spend. Moving each up 20 points is worth ${money(value)} a year. Lead with ${names(r)}: propose stocking agreements on wear parts and a fleet-wide filter and fluids program.`,
      accounts: r.map((a) => a.id),
      value,
    });
  }
  const pm = slice.filter((a) => a.pmCompliancePct < 70);
  if (pm.length) {
    const avg = Math.round(pm.reduce((s, a) => s + a.pmCompliancePct, 0) / pm.length);
    const r = rankByPriority(pm);
    plays.push({
      title: "PM-to-Parts Bundles",
      metric: `${pm.length} ${plural(pm.length, "account")} below 70% PM compliance (avg ${avg}%)`,
      detail: `Skipped PMs become breakdowns and competitor parts runs. Offer pre-built PM kits tied to service intervals and hold technician PM days at ${names(r)}. Each completed PM also pulls filters and fluids through the counter.`,
      accounts: r.map((a) => a.id),
      value: null,
    });
  }
  const tix = slice.filter((a) => a.openTickets >= 6);
  if (tix.length) {
    const total = tix.reduce((s, a) => s + a.openTickets, 0);
    const r = rankByPriority(tix);
    plays.push({
      title: "Ticket Burn-Down Huddles",
      metric: `${total} open tickets at ${tix.length} ${plural(tix.length, "account")}`,
      detail: `Run a weekly parts-and-service huddle for ${names(r)}: confirm which tickets are waiting on parts, expedite the oldest, and give each customer one named contact.`,
      accounts: r.map((a) => a.id),
      value: null,
    });
  }
  const stale = slice.filter((a) => a.daysSinceVisit >= 45);
  if (stale.length) {
    const r = [...stale].sort((x, y) => y.daysSinceVisit - x.daysSinceVisit);
    plays.push({
      title: "Restore Visit Cadence",
      metric: `${stale.length} ${plural(stale.length, "account")} unseen for 45+ days`,
      detail: `Longest gaps: ${r.slice(0, 3).map((a) => `${a.name} (${a.daysSinceVisit}d)`).join(", ")}. Put each on a 30-day visit cycle and pair the next visit with a stocking drop or a PM kit delivery.`,
      accounts: r.map((a) => a.id),
      value: null,
    });
  }
  const strong = slice.filter((a) => a.riskTier === "low" && a.partsCapturePct >= 75);
  if (strong.length && plays.length < 4) {
    plays.push({
      title: "Defend & Replicate",
      metric: `${strong.length} healthy ${plural(strong.length, "account")}`,
      detail: `${names(rankByPriority(strong))} run strong capture and PM discipline. Keep response times tight, ask for referrals, and use their program as the template for weaker accounts.`,
      accounts: strong.map((a) => a.id),
      value: null,
    });
  }
  return plays.slice(0, 4);
}

function weeklyPlan(ranked) {
  const picks = ranked.slice(0, 8);
  if (!picks.length) return [];
  // Group by region (best-priority region first), then order stops nearest-neighbour inside each region.
  const regions = [];
  for (const a of picks) if (!regions.includes(a.region)) regions.push(a.region);
  const ordered = [];
  for (const region of regions) {
    const pool = picks.filter((a) => a.region === region);
    let cur = pool.shift();
    ordered.push(cur);
    while (pool.length) {
      pool.sort((x, y) => haversineMiles(cur, x) - haversineMiles(cur, y));
      cur = pool.shift();
      ordered.push(cur);
    }
  }
  const days = ["Monday", "Tuesday", "Wednesday", "Thursday"];
  const perDay = Math.ceil(ordered.length / days.length);
  const plan = [];
  for (let d = 0; d < days.length; d++) {
    const stops = ordered.slice(d * perDay, d * perDay + perDay);
    if (!stops.length) break;
    let miles = 0;
    for (let i = 1; i < stops.length; i++) miles += haversineMiles(stops[i - 1], stops[i]) * 1.25;
    const dayRegions = [...new Set(stops.map((s) => s.region))];
    plan.push({
      day: days[d],
      focus: dayRegions.join(" → ") + " swing",
      driveMiles: Math.round(miles / 5) * 5,
      stops: stops.map((s) => ({ id: s.id, name: s.name, city: s.city, state: s.state, upside: s.upside, action: playFor(s) })),
      actions: [
        ...stops.map((s) => `${s.name}: ${playFor(s)}`),
        "Log the commitments made and send a written follow-up the same day.",
      ],
    });
  }
  const total = picks.reduce((s, a) => s + a.upside, 0);
  plan.push({
    day: "Friday",
    focus: "Follow-ups, quotes out, ticket review",
    driveMiles: 0,
    stops: [],
    actions: [
      "Send every quote and stocking proposal promised this week.",
      "Review open tickets for this week's stops with the service manager.",
      `Update the pipeline: this call plan targets ${money(total)} of recoverable parts upside.`,
    ],
  });
  return plan;
}

function callouts(slice, ranked) {
  const out = [];
  const totalUp = slice.reduce((s, a) => s + a.upside, 0);
  if (slice.length >= 5 && totalUp > 0) {
    const top3 = ranked.slice(0, 3).reduce((s, a) => s + a.upside, 0);
    const share = Math.round((top3 / totalUp) * 100);
    if (share >= 40) out.push(`Concentration: the top 3 accounts hold ${share}% (${money(top3)}) of the recoverable upside in this view. Losing focus on them costs more than the rest of the territory combined.`);
  }
  const neglected = slice.filter((a) => a.riskTier === "high" && a.daysSinceVisit >= 60);
  if (neglected.length) out.push(`Neglected and at risk: ${neglected.map((a) => `${a.name} (${a.daysSinceVisit}d)`).join(", ")} - high risk with no visit in 60+ days.`);
  const churn = slice.filter((a) => a.openTickets >= 7 && a.partsCapturePct < 50);
  if (churn.length) out.push(`Churn watch: ${names(churn, 4)} ${churn.length === 1 ? "combines" : "combine"} 7+ open tickets with sub-50% parts capture. Unresolved service pain is pushing parts spend to competitors.`);
  const byRegion = {};
  for (const a of slice) (byRegion[a.region] ||= []).push(a);
  const regionRows = Object.entries(byRegion).map(([r, list]) => ({ r, avg: list.reduce((s, a) => s + a.pmCompliancePct, 0) / list.length, n: list.length }));
  if (regionRows.length > 1) {
    regionRows.sort((x, y) => x.avg - y.avg);
    const w = regionRows[0];
    if (w.avg < 70 && w.n >= 2) out.push(`Weakest region on PM discipline: ${w.r} averages ${Math.round(w.avg)}% PM compliance across ${w.n} ${plural(w.n, "account")}.`);
  }
  if (!out.length) out.push("No executive risk callouts: this slice is healthy. Use the time to defend top accounts and replicate what is working.");
  return out;
}

function accountFocus(a, slice) {
  const peers = slice.filter((x) => x.region === a.region && x.id !== a.id);
  const avgCapture = peers.length ? Math.round(peers.reduce((s, x) => s + x.partsCapturePct, 0) / peers.length) : null;
  return {
    id: a.id, name: a.name, city: a.city, state: a.state, region: a.region, riskTier: a.riskTier,
    upside: a.upside, walletGap: a.walletGap, signals: signalsFor(a), nextStep: playFor(a),
    versusRegion: avgCapture === null ? null : `Parts capture ${a.partsCapturePct}% vs ${avgCapture}% average for other ${a.region} accounts in view.`,
    note: a.note,
  };
}

/** @param {object[]} slice enriched accounts @param {{selected?: object}} opts */
export function buildBrief(slice, opts = {}) {
  const ranked = rankByPriority(slice);
  const k = summarize(slice);
  return {
    title: "Territory Prioritization & Weekly Call-Plan Brief",
    summary: `${k.accountsShown} ${plural(k.accountsShown, "account")} in scope · ${money(k.totalWalletGap)} Parts Opportunity · ${money(k.totalUpside)} recoverable upside · ${k.highRiskAccounts} high-risk · ${k.openTickets} open tickets · ${k.avgPmCompliance}% avg PM compliance`,
    kpis: k,
    topPriorities: topPriorities(ranked),
    recoveryPlays: recoveryPlays(slice),
    weeklyPlan: weeklyPlan(ranked),
    executiveCallouts: callouts(slice, ranked),
    ...(opts.selected ? { accountFocus: accountFocus(opts.selected, slice) } : {}),
  };
}
