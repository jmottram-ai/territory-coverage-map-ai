// Scoring & prioritization math. Pure functions, no I/O.
import { ACCOUNTS } from "./accounts.js";
import { fleetSize, walletGap, upsideDollars, targetCapture } from "../public/filters.js";

export const HIGH_RISK_MIN = 50;
export const MEDIUM_RISK_MIN = 30;

/**
 * 0-100 operational risk score. Higher means more likely the account is drifting to a competitor
 * or heading for a breakdown the dealer will not be positioned to serve.
 *   30%  parts capture shortfall      (100 - capture%)
 *   25%  PM compliance shortfall      (100 - PM%)
 *   20%  open service tickets         (12+ tickets = max)
 *   25%  rep-visit staleness          (90+ days = max)
 */
export function riskScore(a) {
  const s =
    0.3 * (100 - a.partsCapturePct) +
    0.25 * (100 - a.pmCompliancePct) +
    0.2 * Math.min(a.openTickets / 12, 1) * 100 +
    0.25 * Math.min(a.daysSinceVisit / 90, 1) * 100;
  return Math.round(s * 10) / 10;
}

export function riskTierFor(score) {
  return score >= HIGH_RISK_MIN ? "high" : score >= MEDIUM_RISK_MIN ? "medium" : "low";
}

const MAX_UPSIDE = Math.max(...ACCOUNTS.map(upsideDollars));

/** 0-100 call priority: half dollars-on-the-table (vs the biggest upside in the dataset), half risk. */
export function priorityScore(a) {
  return Math.round((0.5 * (upsideDollars(a) / MAX_UPSIDE) * 100 + 0.5 * riskScore(a)) * 10) / 10;
}

/** Adds derived fields used by the UI, the API and the advisor. */
export function enrich(a) {
  return {
    ...a,
    fleetSize: fleetSize(a),
    walletGap: walletGap(a),
    targetCapturePct: targetCapture(a),
    upside: upsideDollars(a),
    riskScore: riskScore(a),
    priorityScore: priorityScore(a),
  };
}

export const ENRICHED = ACCOUNTS.map(enrich);
export const BY_ID = new Map(ENRICHED.map((a) => [a.id, a]));

export function rankByPriority(accounts) {
  return [...accounts].sort((x, y) => y.priorityScore - x.priorityScore || x.name.localeCompare(y.name));
}
