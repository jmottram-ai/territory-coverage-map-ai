// Pure, DOM-free helpers shared by the browser UI and the Worker (and the tests).
// Keep this file dependency-free so it runs everywhere unchanged.

export const REGIONS = ["Midwest", "Southeast", "South Central", "Mountain West"];
export const RISK_TIERS = ["high", "medium", "low"];
export const EQUIPMENT = [
  { key: "excavators", label: "Excavators" },
  { key: "wheelLoaders", label: "Wheel Loaders" },
  { key: "generators", label: "Generators" },
  { key: "skidSteers", label: "Skid Steers" },
];
/** An account counts toward an equipment category when it makes up at least this share of its fleet. */
export const EQUIPMENT_SHARE_THRESHOLD = 0.25;

export function fleetSize(a) {
  const e = a.equipment;
  return e.excavators + e.wheelLoaders + e.generators + e.skidSteers;
}

/** Dollars of annual parts wallet the dealer is NOT capturing today. */
export function walletGap(a) {
  return Math.round((a.partsWallet * (100 - a.partsCapturePct)) / 100);
}

/** Capture target used for upside math: +20 points, capped at 85%. Accounts already at/above 85% have no upside. */
export function targetCapture(a) {
  return a.partsCapturePct >= 85 ? a.partsCapturePct : Math.min(85, a.partsCapturePct + 20);
}

/** Realistic 12-month recoverable dollars if capture moves to the target. */
export function upsideDollars(a) {
  return Math.round((a.partsWallet * (targetCapture(a) - a.partsCapturePct)) / 100);
}

export function equipmentMatches(a, key) {
  if (!key || key === "all") return true;
  const total = fleetSize(a);
  return total > 0 && a.equipment[key] / total >= EQUIPMENT_SHARE_THRESHOLD;
}

/** filters: { region, risk, equipment, search } — each optional; "all"/"" means no filter. */
export function filterAccounts(accounts, filters = {}) {
  const q = String(filters.search || "").trim().toLowerCase();
  return accounts.filter((a) => {
    if (filters.region && filters.region !== "all" && a.region !== filters.region) return false;
    if (filters.risk && filters.risk !== "all" && a.riskTier !== filters.risk) return false;
    if (!equipmentMatches(a, filters.equipment)) return false;
    if (q) {
      const hay = (a.name + " " + a.city + " " + a.state + " " + a.region).toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/** Headline KPIs for any slice of accounts (works on enriched accounts). */
export function summarize(accounts) {
  const n = accounts.length;
  const sum = (f) => accounts.reduce((s, a) => s + f(a), 0);
  return {
    accountsShown: n,
    totalWalletGap: sum((a) => a.walletGap),
    totalUpside: sum((a) => a.upside),
    highRiskAccounts: accounts.filter((a) => a.riskTier === "high").length,
    openTickets: sum((a) => a.openTickets),
    avgPmCompliance: n ? Math.round((sum((a) => a.pmCompliancePct) / n) * 10) / 10 : 0,
  };
}
