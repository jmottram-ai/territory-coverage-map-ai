import { project } from "/projection.js";
import { triageTicketsUrl, openBreakdownLabel } from "/fleet.js";
import {
  VIEWS,
  ROLES,
  LOST_REASONS,
  VISIT_TYPES,
  BRANCH_TERRITORIES,
  enrichAccountCrm,
  SYNTHETIC_PROSPECTS,
  buildSeedQuotes,
  buildSeedActivities,
  addQuote,
  setQuoteStatus,
  addActivity,
  haversineMiles,
  routeDistanceMiles,
  buildNavigateDirectUrl,
  buildGoogleMapsRouteUrl,
  buildAppleMapsRouteUrl,
  buildWazeNextStopUrl,
  computeScorecard,
  parseCustomerUpload,
  parseView,
  suiteCoverageLabel,
  isPreviewTestQuote,
  buildAppUrl,
  canLogFieldActivity,
  canCloseQuote,
} from "/crm.js";
import {
  buildCustomerSnapshot,
  buildTalkingPoints,
  fitViewBox,
  viewBoxString,
  regionSlug,
  parseRouteRegion,
  routeRegionFilter,
    computeManagerScorecard,
  nearestAccounts,
  SIMULATED_LOCATIONS,
  daysBetween,
  DEMO_TODAY_ISO,
  locationFiguresFor,
  ytdAsOfLabel,
} from "/briefing.js";
import { locationView, locationCountLabel, resolveStops, allLocations, locationsFor, satellitesFor, parentIdOf, shortestOrder } from "/locations.js";
import { layoutLocations, applyFrame, locationLayerSvg, focusBarHtml, siteCardHtml, keepMarkerFocus, LEGEND_HTML, isPhone, phoneBar, renderPhoneBar, revealMapAndBar, bindNearestTap } from "/location-map.js";
const STORAGE_KEY = "field_sales_crm_v1";
const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const usd = (n) => "$" + Math.round(Number(n) || 0).toLocaleString("en-US");
const usdShort = (n) =>
  n >= 1e6 ? "$" + (n / 1e6).toFixed(2).replace(/\.?0+$/, "") + "M" : n >= 1e3 ? "$" + Math.round(n / 1e3) + "K" : "$" + Math.round(n || 0);

const STATUS_COLORS = { active: "#10b981", slow: "#f59e0b", new: "#3b82f6" };

function loadStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveStorage(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore private-mode storage quota errors.
  }
}

export function initFieldSalesSuite({ baseAccounts, mapData, initialAccountId, onSelectCoverageAccount, onPickLocation, onShowCoverage, onRouteChange }) {
  const enrichedBase = baseAccounts.map((a) => enrichAccountCrm(a));
  const enrichedProspects = SYNTHETIC_PROSPECTS.map((p) => enrichAccountCrm(p));
  const defaultAccounts = [...enrichedBase, ...enrichedProspects];
  const coverageLabel = suiteCoverageLabel(enrichedBase, enrichedProspects);
  const suiteCountEl = $("suite-count");
  if (suiteCountEl) suiteCountEl.textContent = coverageLabel;

  const saved = loadStorage();
  const hasExplicitView = new URLSearchParams(location.search).has("view");
  const savedRole = saved?.role === "inside" ? "inside" : "field";
  const crm = {
    // Inside Sales lands on Follow-ups & Quotes unless the link names a view.
    view: !hasExplicitView && savedRole === "inside" ? "followups" : parseView(location.search),
    role: saved?.role === "inside" ? "inside" : "field",
    statusFilter: "all",
    branchFilter: "all",
    search: "",
    selectedId: initialAccountId || enrichedBase[0]?.id || null,
    activityOpen: false,
    uploadedAccounts: Array.isArray(saved?.uploadedAccounts) ? saved.uploadedAccounts : [],
    hiddenProspectIds: new Set(Array.isArray(saved?.hiddenProspectIds) ? saved.hiddenProspectIds : []),
    quotes: Array.isArray(saved?.quotes) ? saved.quotes.filter((q) => !isPreviewTestQuote(q)) : buildSeedQuotes(defaultAccounts),
    activities: Array.isArray(saved?.activities) ? saved.activities : buildSeedActivities(defaultAccounts),
    routeIds: Array.isArray(saved?.routeIds) ? saved.routeIds : [],
    feedback: "",
    briefingId: null,
    briefingExpanded: false,
    briefingScope: "account",
    briefingFromMap: false,
    nearMeId: "houston",
    routeRegion: parseRouteRegion(location.search, BRANCH_TERRITORIES).region,
    routeFocusId: null,
    activeLocId: null,
    orderNote: "",
    followUpFilter: "all",
    quoteFilter: "all",
  };

  function allCrmAccounts() {
    return [...enrichedBase, ...enrichedProspects, ...crm.uploadedAccounts].map((a) => ({
      ...a,
      hiddenProspect: crm.hiddenProspectIds.has(a.id),
    }));
  }

  function activeMapAccounts() {
    return allCrmAccounts().filter((a) => !a.hiddenProspect);
  }

  function filteredCrmAccounts() {
    const q = crm.search.trim().toLowerCase();
    return activeMapAccounts().filter((a) => {
      if (crm.statusFilter !== "all" && a.crmStatus !== crm.statusFilter) return false;
      if (crm.branchFilter !== "all" && a.branchTerritory !== crm.branchFilter) return false;
      if (q) {
        const hay = (a.name + " " + a.city + " " + a.state + " " + a.contactName + " " + a.branchTerritory).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function persist() {
    saveStorage({
      role: crm.role,
      uploadedAccounts: crm.uploadedAccounts,
      hiddenProspectIds: [...crm.hiddenProspectIds],
      quotes: crm.quotes,
      activities: crm.activities,
      routeIds: crm.routeIds,
    });
  }

  function syncUrl() {
    let next = buildAppUrl({ view: crm.view, accountId: crm.selectedId });
    if (crm.view === "routes" && crm.routeRegion && crm.routeRegion !== "all") {
      next += (next.includes("?") ? "&" : "?") + "region=" + encodeURIComponent(regionSlug(crm.routeRegion));
    }
    // Keep the handoff source in the address until the visitor dismisses its banner.
    const handoff = $("suiteHandoff");
    if (handoff) next += (next.includes("?") ? "&" : "?") + "from=" + encodeURIComponent(handoff.dataset.from);
    try {
      history.replaceState(null, "", next);
    } catch {
      // Ignore history errors in restricted frames.
    }
  }

  function buildBaseMapSvg(svgId, layerId) {
    const svg = $(svgId);
    if (!svg || !mapData) return;
    const states = mapData.states
      .map((s) => '<path class="state" data-st="' + s.abbr + '" d="' + s.d + '"/>')
      .join("");
    svg.innerHTML =
      '<g class="states">' +
      states +
      '</g><path class="borders" d="' +
      mapData.borders +
      '"/><g id="' +
      layerId +
      '"></g>';
  }

  function setView(view, { skipUrl = false } = {}) {
    crm.view = VIEWS.includes(view) ? view : "coverage";
    for (const v of VIEWS) {
      const panel = $("view-" + v);
      const tab = $("tab-" + v);
      if (panel) panel.hidden = v !== crm.view;
      if (tab) {
        tab.classList.toggle("active", v === crm.view);
        tab.setAttribute("aria-selected", v === crm.view ? "true" : "false");
      }
    }
    if (!skipUrl) syncUrl();
    renderAll();
    if (crm.view === "coverage" && onShowCoverage) onShowCoverage();
  }

  function setRole(role) {
    crm.role = role === "inside" ? "inside" : "field";
    persist();
    if (crm.role === "inside") {
      setView("followups");
      return;
    }
    renderRoleControls();
    renderCrmPanel();
    renderFollowUpsView();
  }

  function renderRoleControls() {
    const sw = $("role-switcher");
    if (sw) {
      sw.querySelectorAll("button").forEach((b) => {
        b.classList.toggle("active", b.dataset.role === crm.role);
      });
    }
    const banner = $("role-banner");
    if (banner) {
      if (crm.role === "inside") {
        banner.hidden = false;
        banner.innerHTML =
          '<div><strong>Inside Sales — Quotes Only</strong> · You can log quotes for any customer. Switch to <b>Field Sales Rep</b> to log visits, schedule follow-ups, or close quotes Won/Lost.</div>' +
          '<button type="button" class="btn-outline btn-sm" id="banner-switch-field">Switch to Field Sales Rep</button>';
        $("banner-switch-field")?.addEventListener("click", () => setRole("field"));
      } else {
        banner.hidden = true;
      }
    }
  }

  function updateRouteBadge() {
    const pill = $("route-count-pill");
    if (pill) pill.textContent = String(crm.routeIds.length);
  }

  function toggleRouteStop(accountId) {
    const idx = crm.routeIds.indexOf(accountId);
    if (idx >= 0) crm.routeIds.splice(idx, 1);
    else crm.routeIds.push(accountId);
    crm.orderNote = "";
    persist();
    updateRouteBadge();
    renderCrmMap();
    renderCrmPanel();
    renderRouteView();
    if (crm.view === "coverage" && onRouteChange) onRouteChange();
  }

  // --- CRM Tab Rendering ---

  function renderCrmFilters() {
    const visible = activeMapAccounts();
    const counts = {
      all: visible.length,
      active: visible.filter((a) => a.crmStatus === "active").length,
      slow: visible.filter((a) => a.crmStatus === "slow").length,
      new: visible.filter((a) => a.crmStatus === "new").length,
    };
    const statusPills = [
      { id: "all", label: "All" },
      { id: "active", label: "Active" },
      { id: "slow", label: "Slow" },
      { id: "new", label: "New" },
    ];
    $("crm-status-pills").innerHTML = statusPills
      .map(
        (p) =>
          '<button type="button" class="pill-btn' +
          (crm.statusFilter === p.id ? " active" : "") +
          '" data-status="' +
          p.id +
          '">' +
          (p.id !== "all" ? '<span class="dot dot-' + p.id + '"></span>' : "") +
          p.label +
          ' <span class="cnt">(' +
          counts[p.id] +
          ")</span></button>",
      )
      .join("");

    const branches = ["all", ...BRANCH_TERRITORIES];
    $("crm-branch-pills").innerHTML = branches
      .map(
        (b) =>
          '<button type="button" class="pill-btn' +
          (crm.branchFilter === b ? " active" : "") +
          '" data-branch="' +
          esc(b) +
          '">' +
          (b === "all" ? "All branches" : esc(b)) +
          "</button>",
      )
      .join("");
  }

  function renderCrmMap() {
    const layer = $("crm-pins");
    if (!layer) return;
    const allVis = activeMapAccounts();
    const list = filteredCrmAccounts();
    const listIds = new Set(list.map((a) => a.id));

    const ghosts = allVis
      .filter((a) => !listIds.has(a.id))
      .map((a) => {
        const [x, y] = project(a.lat, a.lng);
        return '<circle class="ghost-pin" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="4"/>';
      })
      .join("");

    const pins = list
      .map((a) => {
        const [x, y] = project(a.lat, a.lng);
        const r = a.id === crm.selectedId ? 10 : a.crmStatus === "new" ? 7.5 : 8.5;
        const stopIdx = crm.routeIds.indexOf(a.id);
        const pin =
          '<circle class="pin' +
          (a.id === crm.selectedId ? " selected" : "") +
          '" data-id="' +
          esc(a.id) +
          '" cx="' +
          x.toFixed(1) +
          '" cy="' +
          y.toFixed(1) +
          '" r="' +
          r +
          '" fill="' +
          (STATUS_COLORS[a.crmStatus] || "#3b82f6") +
          '"><title>' +
          esc(a.name + " (" + a.crmStatus.toUpperCase() + ")") +
          "</title></circle>";
        const badge =
          stopIdx >= 0
            ? '<text class="route-stop-lbl" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '">' + (stopIdx + 1) + "</text>"
            : "";
        return pin + badge;
      })
      .join("");

    const sel = list.find((a) => a.id === crm.selectedId);
    let ring = "";
    if (sel) {
      const [x, y] = project(sel.lat, sel.lng);
      ring = '<circle class="ring" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="15"/>';
    }

    layer.innerHTML = ghosts + pins + ring;
    $("crm-map-empty").hidden = list.length > 0;
    applyCrmBranchZoom(list);
  }

  function applyCrmBranchZoom(list) {
    const svg = $("crm-map");
    const bar = $("crm-zoom-bar");
    if (!svg) return;
    const zoomed = crm.branchFilter !== "all" && list.length > 0;
    const vb = zoomed ? fitViewBox(list.map((a) => project(a.lat, a.lng)), { pad: 46, minSpan: 150 }) : null;
    svg.setAttribute("viewBox", vb ? viewBoxString(vb) : "0 0 975 610");
    const k = vb ? vb.w / 975 : 1;
    svg.querySelectorAll("#crm-pins circle").forEach((c) => {
      if (!c.dataset.r0) c.dataset.r0 = c.getAttribute("r");
      c.setAttribute("r", (Number(c.dataset.r0) * Math.max(0.45, k)).toFixed(2));
    });
    svg.querySelectorAll(".route-stop-lbl").forEach((t) => t.setAttribute("font-size", (11 * Math.max(0.5, k)).toFixed(2)));
    if (bar) {
      bar.hidden = !zoomed;
      if (zoomed) {
        bar.innerHTML =
          '<span><b>' + esc(crm.branchFilter) + '</b> · ' + list.length + ' customer location' + (list.length === 1 ? "" : "s") + ' · tap a pin for the customer card</span>' +
          '<button type="button" class="ghost btn-sm" data-clear-branch>Show all branches</button>';
      }
    }
  }

  function renderCrmList() {
    const list = filteredCrmAccounts();
    $("crm-list-count").textContent = "(" + list.length + ")";
    const el = $("crm-account-list");
    if (!el) return;
    if (list.length === 0) {
      el.innerHTML = '<p class="placeholder">No accounts match the active status or branch filters.</p>';
      return;
    }
    el.innerHTML = list
      .map((a) => {
        const openQ = crm.quotes.filter((q) => q.accountId === a.id && q.status === "open").length;
        const stopIdx = crm.routeIds.indexOf(a.id);
        return (
          '<button type="button" class="crm-list-row' +
          (a.id === crm.selectedId ? " selected" : "") +
          '" data-id="' +
          esc(a.id) +
          '">' +
          '<div><div class="row-title">' +
          esc(a.name) +
          '</div><div class="row-sub">' +
          esc(a.city + ", " + a.state + " · " + a.branchTerritory) +
          "</div></div>" +
          '<div class="row-meta">' +
          (openQ > 0 ? '<span class="chip">' + openQ + " quote" + (openQ > 1 ? "s" : "") + "</span>" : "") +
          (stopIdx >= 0 ? '<span class="chip">Stop #' + (stopIdx + 1) + "</span>" : "") +
          '<span class="status-pill ' +
          a.crmStatus +
          '">' +
          a.crmStatus +
          "</span></div></button>"
        );
      })
      .join("");
  }

  function renderCrmPanel() {
    const panel = $("crm-panel");
    if (!panel) return;
    const all = activeMapAccounts();
    let acct = all.find((a) => a.id === crm.selectedId);
    if (!acct) {
      acct = filteredCrmAccounts()[0] || all[0] || null;
      crm.selectedId = acct?.id || null;
    }
    if (!acct) {
      panel.innerHTML = '<p class="placeholder">Select an account pin on the map to inspect its CRM card.</p>';
      return;
    }

    const acctQuotes = crm.quotes.filter((q) => q.accountId === acct.id);
    const openQuotes = acctQuotes.filter((q) => q.status === "open");
    const openQuoteValue = openQuotes.reduce((s, q) => s + q.amount, 0);
    const acctActivities = crm.activities.filter((x) => x.accountId === acct.id);
    const latestAct = acctActivities[0];
    const lastVisitDisplay = latestAct
      ? latestAct.date + " (" + latestAct.visitType + ")"
      : acct.lastVisitDate
        ? acct.lastVisitDate + " (" + acct.daysSinceVisit + "d ago)"
        : "No visits yet";

    const maxMo = Math.max(1, ...acct.last90DaysByMonth.map((m) => m.amount));
    const barsHtml = acct.last90DaysByMonth
      .map((m) => {
        const pct = Math.max(10, Math.round((m.amount / maxMo) * 100));
        return (
          '<div class="rev-bar-col">' +
          '<div class="rev-bar-amt">' +
          usdShort(m.amount) +
          "</div>" +
          '<div class="rev-bar-fill" style="height:' +
          Math.round(pct * 0.44) +
          'px"></div>' +
          '<div class="rev-bar-mo">' +
          esc(m.month) +
          "</div></div>"
        );
      })
      .join("");

    const trendClass = acct.trend === "up" ? "trend-up" : acct.trend === "down" ? "trend-down" : "trend-flat";
    const trendLabel =
      acct.trend === "new"
        ? "New Prospect"
        : acct.trend === "up"
          ? "▲ Up +" + Math.abs(acct.trendPct) + "%"
          : acct.trend === "down"
            ? "▼ Down -" + Math.abs(acct.trendPct) + "%"
            : "● Flat (" + (acct.trendPct >= 0 ? "+" : "") + acct.trendPct + "%)";

    const stopIdx = crm.routeIds.indexOf(acct.id);
    const navUrl = buildNavigateDirectUrl(acct);

    const hasTriage = !acct.isProspect && !acct.isUploaded;
    const triageBlock = hasTriage
      ? '<div class="crm-metric">' +
        '<div class="lbl">Open Tickets &amp; Work Orders</div>' +
        '<div class="val"><a class="ticket-link" href="' +
        esc(triageTicketsUrl(acct, "field-sales")) +
        '" target="_blank" rel="noopener">' +
        acct.openTickets +
        " open ↗</a></div>" +
        '<div class="sub">' +
        esc(openBreakdownLabel(acct.openTickets)) +
        " · Service Coordinator</div></div>"
      : '<div class="crm-metric">' +
        '<div class="lbl">Service History</div>' +
        '<div class="val" style="font-size:14px">New Prospect</div>' +
        '<div class="sub">No Service Coordinator tickets yet</div></div>';

    const removeProspectHtml =
      acct.crmStatus === "new"
        ? '<label class="prospect-remove"><input type="checkbox" id="crm-remove-prospect" /> Do not revisit / Remove from map</label>'
        : "";

    const fieldAllowed = canLogFieldActivity(crm.role);
    const closeAllowed = canCloseQuote(crm.role);

    const quotesHtml =
      acctQuotes.length === 0
        ? '<p class="placeholder" style="margin:0">No quotes logged for this account yet.</p>'
        : acctQuotes
            .map((q) => {
              const badge =
                q.status === "won"
                  ? '<span class="status-pill active">Won</span>'
                  : q.status === "lost"
                    ? '<span class="status-pill slow">Lost · ' + esc(q.lostReason || "Unspecified") + "</span>"
                    : '<span class="status-pill new">Open</span>';
              const controls =
                q.status === "open"
                  ? '<div class="quote-controls">' +
                    '<button type="button" class="btn-won" data-qwon="' +
                    esc(q.id) +
                    '"' +
                    (closeAllowed ? "" : " disabled") +
                    ">Mark Won</button>" +
                    '<select data-qreason="' +
                    esc(q.id) +
                    '" aria-label="Lost reason"' +
                    (closeAllowed ? "" : " disabled") +
                    ">" +
                    LOST_REASONS.map((r) => '<option value="' + esc(r) + '">' + esc(r) + "</option>").join("") +
                    "</select>" +
                    '<button type="button" class="btn-lost" data-qlost="' +
                    esc(q.id) +
                    '"' +
                    (closeAllowed ? "" : " disabled") +
                    ">Mark Lost</button>" +
                    "</div>"
                  : "";
              return (
                '<div class="quote-item">' +
                '<div class="quote-top"><div><strong>' +
                esc(q.id) +
                "</strong> · " +
                esc(q.description) +
                '</div><div class="quote-amt">' +
                usd(q.amount) +
                "</div></div>" +
                '<div class="quote-top"><div>' +
                badge +
                ' <span class="hint">Logged ' +
                esc(q.createdAt) +
                " · " +
                (q.createdBy === "inside" ? "Inside Sales" : "Field Rep") +
                "</span></div></div>" +
                controls +
                "</div>"
              );
            })
            .join("");

    const actsHtml =
      acctActivities.length === 0
        ? '<p class="placeholder" style="margin:0">No field visits logged for this account yet.</p>'
        : acctActivities
            .slice(0, 6)
            .map(
              (a) =>
                '<div class="act-item"><div class="quote-top"><strong>' +
                esc(a.visitType) +
                '</strong><span class="hint">' +
                esc(a.date) +
                "</span></div><div>" +
                esc(a.notes) +
                "</div>" +
                (a.followUpDate ? '<div class="hint">Follow-up scheduled: <b>' + esc(a.followUpDate) + "</b></div>" : "") +
                "</div>",
            )
            .join("");

    panel.innerHTML =
      '<div class="crm-card-head">' +
      "<div><h2>" +
      esc(acct.name) +
      '</h2><div class="loc">' +
      esc(acct.city + ", " + acct.state + " · " + acct.branchTerritory) +
      "</div></div>" +
      '<span class="status-pill ' +
      acct.crmStatus +
      '">' +
      acct.crmStatus +
      "</span></div>" +
      '<div class="crm-contact-box">' +
      "<div><strong>" +
      esc(acct.contactName) +
      "</strong> · " +
      esc(acct.contactTitle) +
      " · " +
      esc(acct.contactPhone) +
      "</div>" +
      '<div class="addr">' +
      esc(acct.address) +
      "</div></div>" +
      '<div class="crm-metrics">' +
      '<div class="crm-metric"><div class="lbl">YTD Revenue</div><div class="val">' +
      usd(acct.ytdRevenue) +
      '</div><div class="sub">Synthetic YTD parts &amp; service</div></div>' +
      '<div class="crm-metric"><div class="lbl">Open Quotes</div><div class="val">' +
      openQuotes.length +
      " · " +
      usdShort(openQuoteValue) +
      '</div><div class="sub">' +
      acctQuotes.length +
      " total logged</div></div>" +
      '<div class="crm-metric"><div class="lbl">90-Day Trend</div><div class="val ' +
      trendClass +
      '">' +
      trendLabel +
      '</div><div class="sub">Oct → Dec monthly run-rate</div></div>' +
      '<div class="crm-metric"><div class="lbl">Last Visit / Contact</div><div class="val" style="font-size:14px">' +
      esc(lastVisitDisplay) +
      '</div><div class="sub">Branch: ' +
      esc(acct.branchTerritory) +
      "</div></div>" +
      triageBlock +
      '<div class="crm-metric"><div class="lbl">Branch Territory</div><div class="val" style="font-size:14px">' +
      esc(acct.branchTerritory) +
      '</div><div class="sub">' +
      esc(acct.region) +
      " region</div></div>" +
      "</div>" +
      '<div class="rev-90-box"><div class="rev-90-title"><span>Last 90 Days Revenue by Month</span><span>3-month total: ' +
      usd(acct.last90DaysByMonth.reduce((s, m) => s + m.amount, 0)) +
      '</span></div><div class="rev-bars">' +
      barsHtml +
      "</div></div>" +
      removeProspectHtml +
      '<div class="crm-actions">' +
      '<a class="btn-outline" href="' +
      esc(navUrl) +
      '" target="_blank" rel="noopener">Navigate Directly ↗</a>' +
      '<button type="button" class="' +
      (stopIdx >= 0 ? "btn-outline" : "primary") +
      '" id="crm-toggle-route">' +
      (stopIdx >= 0 ? "In Route (Stop #" + (stopIdx + 1) + ") · Remove" : "Add to Route") +
      "</button>" +
      '<button type="button" class="btn-outline" id="crm-open-activity">' +
      (crm.activityOpen ? "Hide Customer Activity" : "Open Customer Activity") +
      "</button>" +
      "</div>" +
      (crm.feedback ? '<div class="role-note">' + esc(crm.feedback) + "</div>" : "") +
      '<div class="crm-section" id="crm-quotes-sec">' +
      "<h3>Quotes (" +
      acctQuotes.length +
      ")</h3>" +
      (!closeAllowed
        ? '<div class="role-note">Inside Sales mode: log quotes below. Switch to Field Sales Rep to mark Won or Lost.</div>'
        : "") +
      '<form class="inline-form" id="crm-quote-form">' +
      '<label class="full">Quote description<input id="q-desc" type="text" required placeholder="e.g. 1,000-hr PM kit &amp; hydraulic filters" /></label>' +
      '<label>Amount ($)<input id="q-amount" type="number" min="500" step="100" required placeholder="25000" /></label>' +
      '<div style="display:flex;align-items:flex-end"><button type="submit" class="primary" style="width:100%">Log Quote</button></div>' +
      "</form>" +
      quotesHtml +
      "</div>" +
      '<div class="crm-section" id="crm-activity-sec">' +
      "<h3>Customer Activity &amp; Follow-Ups (" +
      acctActivities.length +
      ")</h3>" +
      (fieldAllowed
        ? '<form class="inline-form" id="crm-activity-form">' +
          '<label>Visit Type<select id="act-type">' +
          VISIT_TYPES.map((v) => '<option value="' + esc(v) + '">' + esc(v) + "</option>").join("") +
          "</select></label>" +
          '<label>Schedule Follow-Up<input id="act-followup" type="date" value="2027-01-05" /></label>' +
          '<label class="full">Notes<textarea id="act-notes" rows="2" required placeholder="Summary of visit, parts need, or next commitment…"></textarea></label>' +
          '<div class="full"><button type="submit" class="primary" style="width:100%">Save Visit &amp; Follow-Up</button></div>' +
          "</form>"
        : '<div class="role-note">Inside Sales — Quotes Only mode: field visit logging and follow-up scheduling are disabled. Switch to Field Sales Rep to log visits.</div>') +
      actsHtml +
      "</div>";

    // Wire dynamic card listeners
    $("crm-toggle-route")?.addEventListener("click", () => toggleRouteStop(acct.id));
    $("crm-open-activity")?.addEventListener("click", () => {
      crm.activityOpen = !crm.activityOpen;
      renderCrmPanel();
      if (crm.activityOpen) $("crm-activity-sec")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
    $("crm-remove-prospect")?.addEventListener("change", (e) => {
      if (e.target.checked) {
        crm.hiddenProspectIds.add(acct.id);
        crm.routeIds = crm.routeIds.filter((id) => parentIdOf(id) !== acct.id);
        crm.feedback = acct.name + " removed from map (Reset demo data to restore).";
        persist();
        updateRouteBadge();
        renderAll();
      }
    });
    $("crm-quote-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const desc = $("q-desc").value.trim();
      const amt = Number($("q-amount").value);
      if (!desc || !Number.isFinite(amt) || amt <= 0) return;
      crm.quotes = addQuote(crm.quotes, {
        accountId: acct.id,
        accountName: acct.name,
        description: desc,
        amount: amt,
        createdBy: crm.role,
      });
      crm.feedback = "Logged quote (" + usd(amt) + ") for " + acct.name + ".";
      persist();
      renderAll();
    });
    $("crm-activity-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!canLogFieldActivity(crm.role)) return;
      const visitType = $("act-type").value;
      const notes = $("act-notes").value.trim();
      const followUpDate = $("act-followup").value || null;
      if (!notes) return;
      crm.activities = addActivity(crm.activities, {
        accountId: acct.id,
        accountName: acct.name,
        visitType,
        notes,
        followUpDate,
        role: crm.role,
      });
      crm.feedback = "Saved " + visitType + " for " + acct.name + ".";
      persist();
      renderAll();
    });
    panel.querySelectorAll("[data-qwon]").forEach((btn) => {
      btn.addEventListener("click", () => {
        crm.quotes = setQuoteStatus(crm.quotes, btn.dataset.qwon, "won", null, crm.role);
        crm.feedback = "Marked quote " + btn.dataset.qwon + " as Won.";
        persist();
        renderAll();
      });
    });
    panel.querySelectorAll("[data-qlost]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const qid = btn.dataset.qlost;
        const sel = panel.querySelector('[data-qreason="' + CSS.escape(qid) + '"]');
        const reason = sel ? sel.value : LOST_REASONS[0];
        crm.quotes = setQuoteStatus(crm.quotes, qid, "lost", reason, crm.role);
        crm.feedback = "Marked quote " + qid + " as Lost (" + reason + ").";
        persist();
        renderAll();
      });
    });
  }

  // --- Route Planner Tab Rendering ---

  function resolveRouteStops() {
    return resolveStops(crm.routeIds, activeMapAccounts());
  }

  // SVG units that render as about `px` screen pixels on the route map.
  function routeDotUnits(px) {
    const cw = $("route-map")?.clientWidth || 975;
    return (px * 975) / cw;
  }

  const routeRegionOf = (acct) => acct.branchTerritory;

  function renderRouteRegionControls(filter, view) {
    const sel = $("route-region");
    if (sel) {
      if (sel.options.length <= 1) {
        for (const r of BRANCH_TERRITORIES) sel.insertAdjacentHTML("beforeend", '<option value="' + esc(r) + '">' + esc(r) + "</option>");
      }
      sel.value = crm.routeRegion;
    }
    const note = $("route-outside-note");
    if (note) {
      note.hidden = !filter.outsideNote;
      note.textContent = filter.outsideNote;
    }
    const bar = $("route-zoom-bar");
    if (bar) {
      bar.hidden = !filter.zoomed;
      if (filter.zoomed) {
        bar.innerHTML =
          "<span><b>" + esc(crm.routeRegion) + "</b> · " + locationCountLabel(view.shown) +
          "</span>" +
          '<button type="button" class="ghost btn-sm" id="route-zoom-reset">Show all regions</button>';
      }
    }
  }

  function setRouteRegion(region) {
    crm.routeRegion = BRANCH_TERRITORIES.includes(region) ? region : "all";
    syncUrl();
    renderRouteView();
  }

  function renderRouteView() {
    const stops = resolveRouteStops();
    const totalMiles = routeDistanceMiles(stops);
    const hint = $("route-summary-hint");
    if (hint) {
      hint.textContent =
        stops.length === 0
          ? "Tap a marker to select it · add stops from this map, the selector, or Accounts & Activity"
          : stops.length + " stop" + (stops.length > 1 ? "s" : "") + " · ≈ " + totalMiles.toLocaleString("en-US") + " straight-line mi";
    }

    const accounts = activeMapAccounts();
    const filter = routeRegionFilter(allLocations(accounts), stops, crm.routeRegion, routeRegionOf);
    let view = locationView(accounts, { region: crm.routeRegion, focusId: crm.routeFocusId, regionOf: routeRegionOf });
    if (crm.routeFocusId && (!view.focus || !view.shown.some((l) => l.accountId === crm.routeFocusId))) {
      crm.routeFocusId = null;
      view = locationView(accounts, { region: crm.routeRegion, regionOf: routeRegionOf });
    }
    renderRouteRegionControls(filter, view);
    const svg = $("route-map");
    const cw = svg?.clientWidth || 975;
    // Region or customer selected: location layer. Route stops outside the frame widen the fit so they stay visible.
    const layout = view.zoomed || view.focus ? layoutLocations(view, cw, { extra: stops, stops, activeId: view.focus ? crm.activeLocId : null }) : null;
    const fb = $("route-focus-bar");
    const phone = isPhone();
    if (fb) { fb.hidden = !view.focus || phone; fb.innerHTML = phone ? "" : focusBarHtml(view, crm.routeRegion, routeRegionOf); }
    if ($("routes-phone-bar")) renderPhoneBar($("routes-phone-bar"), $("routes-phone-live"), view.focus ? phoneBar(view, { activeId: crm.activeLocId, routeIds: crm.routeIds, region: crm.routeRegion, regionOf: routeRegionOf, allowRoute: true, ytdLine: ytdLineFor(view.focus, crm.activeLocId) }) : { text: "", html: "" });
    const lg = $("route-loc-legend");
    if (lg) { lg.hidden = !layout; lg.innerHTML = layout ? LEGEND_HTML + '<span class="hint">Tap a marker to view it or add it as a stop</span>' : ""; }
    if (svg) {
      svg.classList.toggle("zoomed", Boolean(layout));
      applyFrame(svg, layout);
      if (!layout) svg.setAttribute("viewBox", "0 0 975 610");
    }

    const layer = $("route-layer");
    if (layer && layout) {
      keepMarkerFocus(layer, () => {
        layer.innerHTML = locationLayerSvg(view, layout, { colorFor: (l) => (l.crmStatus === "new" ? "#3b82f6" : "#60a5fa"), activeId: view.focus ? crm.activeLocId : null, stops, route: true });
      });
    } else if (layer) {
      const stopSet = new Set(stops.map((s) => s.id));
      const bgPins = accounts
        .filter((acct) => !stopSet.has(acct.id))
        .map((acct) => {
          const [x, y] = project(acct.lat, acct.lng);
          return (
            '<circle class="cust-dot' +
            (acct.id === crm.briefingId ? " selected" : "") +
            (acct.crmStatus === "new" ? " prospect" : "") +
            '" data-cust-id="' + esc(acct.id) + '" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) +
            '" r="' + routeDotUnits(8).toFixed(2) + '" tabindex="0" role="button" aria-label="' +
            esc(acct.name + ", " + acct.city + ", " + acct.state + ", corporate office") +
            '"><title>' + esc(acct.name + " · " + acct.city + ", " + acct.state) + "</title></circle>" +
            '<circle class="dot-hit" data-cust-id="' + esc(acct.id) + '" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + routeDotUnits(13).toFixed(2) + '"/>'
          );
        })
        .join("");
      const pts = stops.map((s) => project(s.lat, s.lng));
      const polyline = pts.length >= 2 ? '<polyline class="route-line" points="' + pts.map(([x, y]) => x.toFixed(1) + "," + y.toFixed(1)).join(" ") + '"/>' : "";
      const stopR = routeDotUnits(12);
      const markers = stops
        .map((s, idx) => {
          const [x, y] = pts[idx];
          const d = stopR * 1.2;
          const shape = s.kind === "satellite"
            ? '<polygon class="route-stop-pin" points="' + [[x, y - d], [x + d, y], [x, y + d], [x - d, y]].map((p) => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" ") + '"/>'
            : '<circle class="route-stop-pin" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + stopR.toFixed(2) + '"/>';
          return (
            '<g class="route-stop-g" data-route-id="' + esc(s.id) + '" data-cust-id="' + esc(s.id) + '" tabindex="0" role="button" aria-label="' +
            esc("Open briefing for " + s.name) + '">' + shape +
            '<circle class="dot-hit" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + routeDotUnits(15).toFixed(2) + '"/><text class="route-stop-lbl" x="' +
            x.toFixed(1) + '" y="' + y.toFixed(1) + '">' + (idx + 1) + "</text></g>"
          );
        })
        .join("");
      keepMarkerFocus(layer, () => { layer.innerHTML = bgPins + polyline + markers; });
    }
    renderNearMe();

    const panel = $("route-panel");
    if (!panel) return;
    const opt = (l, text) => '<option value="' + esc(l.id) + '">' + esc(text) + "</option>";
    const open = (l) => !crm.routeIds.includes(l.id);
    // Grouped by customer; the selected customer and the zoomed territory come first.
    const rankOf = (a) => (a.id === crm.routeFocusId ? 0 : filter.zoomed && locationsFor(a).some((l) => l.branchTerritory === crm.routeRegion) ? 1 : 2);
    const optionsHtml = [...accounts].sort((a, b) => rankOf(a) - rankOf(b)).map((a) => {
      const locs = locationsFor(a).filter(open);
      if (!locs.length) return "";
      if (!satellitesFor(a).length) return opt(a, a.name + " (" + a.city + ", " + a.state + ")");
      return '<optgroup label="' + esc(a.name) + '">' + locs.map((l) => opt(l, a.name + " · " + (l.kind === "satellite" ? l.locationName + ", " + l.state : "Corporate office (" + l.city + ", " + l.state + ")"))).join("") + "</optgroup>";
    }).join("");
    const orderHtml = stops.length >= 3
      ? '<div class="route-order"><button type="button" class="btn-outline btn-sm" id="route-shortest">Shortest order</button><span class="hint" id="route-order-note" role="status">' +
        esc(crm.orderNote || "Keeps Stop #1 as the start and reorders the rest to cut miles.") + "</span></div>"
      : "";
    const gUrl = buildGoogleMapsRouteUrl(stops);
    const aUrl = buildAppleMapsRouteUrl(stops);
    const wUrl = buildWazeNextStopUrl(stops);

    const stopsHtml =
      stops.length === 0
        ? '<p class="placeholder">No stops queued yet. Pick accounts below or click <b>Add to Route</b> on any customer card in Accounts &amp; Activity.</p>'
        : '<div class="route-stops">' +
          stops
            .map((s, idx) => {
              const leg =
                idx > 0
                  ? " · +" + haversineMiles(stops[idx - 1].lat, stops[idx - 1].lng, s.lat, s.lng) + " mi"
                  : " · Start";
              return (
                '<div class="route-stop-card">' +
                '<span class="stop-num">' +
                (idx + 1) +
                "</span>" +
                '<div class="stop-info"><div class="stop-name">' +
                esc(s.name) +
                '</div><div class="stop-sub">' +
                esc((s.kind === "satellite" ? s.type + " · " : "") + s.city + ", " + s.state + " · " + s.branchTerritory) +
                leg +
                "</div></div>" +
                '<div class="stop-btns">' +
                '<button type="button" class="icon-btn" data-up="' +
                idx +
                '" title="Move up"' +
                (idx === 0 ? " disabled" : "") +
                ">↑</button>" +
                '<button type="button" class="icon-btn" data-down="' +
                idx +
                '" title="Move down"' +
                (idx === stops.length - 1 ? " disabled" : "") +
                ">↓</button>" +
                '<button type="button" class="icon-btn" data-del="' +
                esc(s.id) +
                '" title="Remove stop">✕</button>' +
                "</div></div>"
              );
            })
            .join("") +
          "</div>";

    panel.innerHTML =
      '<div class="crm-card-head"><h2>Route Stops (' +
      stops.length +
      ")</h2>" +
      (stops.length > 0 ? '<button type="button" class="ghost btn-sm" id="route-clear">Clear route</button>' : "") +
      "</div>" +
      '<div class="route-add-row">' +
      '<select id="route-add-select" aria-label="Add account to route">' +
      '<option value="">Add a location stop…</option>' +
        optionsHtml +
      "</select>" +
      '<button type="button" class="primary btn-sm" id="route-add-btn">Add Stop</button>' +
      "</div>" +
      orderHtml +
        stopsHtml +
      '<div class="route-exports">' +
      '<div class="lbl" style="font-size:11.5px;text-transform:uppercase;letter-spacing:.06em;color:#93c5fd;font-weight:700">One-Click Navigation Export</div>' +
      (stops.length > 0
        ? '<div class="route-exports-row">' +
          '<a class="primary" id="export-google" href="' +
          esc(gUrl) +
          '" target="_blank" rel="noopener">Google Maps (' +
          stops.length +
          " stops) ↗</a>" +
          '<a class="btn-outline" id="export-apple" href="' +
          esc(aUrl) +
          '" target="_blank" rel="noopener">Apple Maps ↗</a>' +
          '<a class="btn-outline" id="export-waze" href="' +
          esc(wUrl) +
          '" target="_blank" rel="noopener">Waze · Next Stop (' +
          esc(stops[0].name) +
          ") ↗</a>" +
          "</div>" +
          '<p class="hint" style="margin:0">Waze supports a single destination per link, so it launches Stop #1 (' +
          esc(stops[0].name) +
          ").</p>"
        : '<p class="hint" style="margin:0">Add at least one stop to enable Google Maps, Apple Maps, and Waze export links.</p>') +
      "</div>";

    $("route-add-btn")?.addEventListener("click", () => {
      const id = $("route-add-select")?.value;
      if (id) toggleRouteStop(id);
    });
    $("route-shortest")?.addEventListener("click", () => {
      const res = shortestOrder(stops);
      if (res.changed) {
        const ids = res.stops.map((s) => s.id);
        crm.routeIds = [...ids, ...crm.routeIds.filter((id) => !ids.includes(id))];
        persist();
        renderCrmMap();
        renderCrmList();
        renderCrmPanel();
        if (crm.briefingId) renderBriefing();
      }
      crm.orderNote = res.changed ? "Reordered: " + res.before + " → " + res.after + " mi (saves " + res.saved + " mi)." : "Already the shortest order from Stop #1.";
      renderRouteView();
      $("route-shortest")?.focus({ preventScroll: true });
    });
    $("route-clear")?.addEventListener("click", () => {
      crm.routeIds = [];
      crm.orderNote = "";
      persist();
      updateRouteBadge();
      renderAll();
    });
    panel.querySelectorAll("[data-up]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const i = Number(btn.dataset.up);
        if (i > 0) {
          [crm.routeIds[i - 1], crm.routeIds[i]] = [crm.routeIds[i], crm.routeIds[i - 1]];
        crm.orderNote = "";
          persist();
          renderRouteView();
          renderCrmMap();
        }
      });
    });
    panel.querySelectorAll("[data-down]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const i = Number(btn.dataset.down);
        if (i < crm.routeIds.length - 1) {
          [crm.routeIds[i + 1], crm.routeIds[i]] = [crm.routeIds[i], crm.routeIds[i + 1]];
        crm.orderNote = "";
          persist();
          renderRouteView();
          renderCrmMap();
        }
      });
    });
    panel.querySelectorAll("[data-del]").forEach((btn) => {
      btn.addEventListener("click", () => toggleRouteStop(btn.dataset.del));
    });
  }

  // --- Follow-ups & Quotes Tab ---

  function followUpRows() {
    const ids = new Set(activeMapAccounts().map((a) => a.id));
    return crm.activities
      .filter((x) => x.followUpDate && ids.has(x.accountId))
      .map((x) => {
        const d = daysBetween(x.followUpDate) ?? 0;
        return { ...x, overdue: d > 0, dueInDays: -d };
      })
      .sort((a, b) => String(a.followUpDate).localeCompare(String(b.followUpDate)));
  }

  function updateFollowUpsBadge() {
    const pill = $("followups-count-pill");
    if (!pill) return;
    const due = followUpRows().filter((f) => f.overdue || f.dueInDays <= 7).length;
    const openQ = crm.quotes.filter((q) => q.status === "open" && !isPreviewTestQuote(q)).length;
    pill.textContent = String(due + openQ);
    pill.title = due + " follow-ups due or overdue · " + openQ + " open quotes";
  }

  function renderFollowUpsView() {
    const root = $("followups-root");
    if (!root) return;
    const fus = followUpRows();
    const shownFu = fus.filter((f) =>
      crm.followUpFilter === "overdue" ? f.overdue : crm.followUpFilter === "week" ? !f.overdue && f.dueInDays <= 7 : true,
    );
    const quotes = crm.quotes.filter((q) => !isPreviewTestQuote(q));
    const shownQ = quotes.filter((q) => crm.quoteFilter === "all" || q.status === crm.quoteFilter);
    const fieldAllowed = canLogFieldActivity(crm.role);
    const closeAllowed = canCloseQuote(crm.role);
    const overdueN = fus.filter((f) => f.overdue).length;
    const weekN = fus.filter((f) => !f.overdue && f.dueInDays <= 7).length;

    const fuPill = (id, label, n) =>
      '<button type="button" class="pill-btn' + (crm.followUpFilter === id ? " active" : "") + '" data-fu-filter="' + id + '">' + label + ' <span class="cnt">(' + n + ")</span></button>";
    const qPill = (id, label) =>
      '<button type="button" class="pill-btn' + (crm.quoteFilter === id ? " active" : "") + '" data-q-filter="' + id + '">' + label + ' <span class="cnt">(' + (id === "all" ? quotes.length : quotes.filter((q) => q.status === id).length) + ")</span></button>";

    const fuHtml =
      shownFu.length === 0
        ? '<p class="placeholder" style="margin:0">No follow-ups in this filter.</p>'
        : shownFu
            .map((f) => {
              const chip = f.overdue
                ? '<span class="status-pill slow">Overdue ' + (-f.dueInDays) + "d</span>"
                : '<span class="chip">' + (f.dueInDays === 0 ? "Due today" : "In " + f.dueInDays + "d") + "</span>";
              return (
                '<div class="followup-item fq-item"><div class="fq-main"><strong>' +
                esc(f.accountName) +
                '</strong><div class="hint">' +
                esc(f.visitType + " · " + f.date) +
                '</div><div class="fq-note">' +
                esc(f.notes) +
                '</div></div><div class="fq-side"><div class="fq-date">' +
                esc(f.followUpDate) +
                "</div>" +
                chip +
                '<button type="button" class="btn-outline btn-sm" data-brief="' +
                esc(f.accountId) +
                '">Briefing</button></div></div>'
              );
            })
            .join("");

    const qHtml =
      shownQ.length === 0
        ? '<p class="placeholder" style="margin:0">No quotes in this filter.</p>'
        : shownQ
            .map((q) => {
              const age = Math.max(0, daysBetween(q.createdAt) ?? 0);
              const badge =
                q.status === "won"
                  ? '<span class="status-pill active">Won</span>'
                  : q.status === "lost"
                    ? '<span class="status-pill slow">Lost · ' + esc(q.lostReason || "Unspecified") + "</span>"
                    : '<span class="status-pill new">Open · ' + age + "d</span>";
              const controls =
                q.status === "open" && closeAllowed
                  ? '<div class="quote-controls"><button type="button" class="btn-won" data-fq-won="' +
                    esc(q.id) +
                    '">Mark Won</button><select data-fq-reason="' +
                    esc(q.id) +
                    '" aria-label="Lost reason">' +
                    LOST_REASONS.map((r) => '<option value="' + esc(r) + '">' + esc(r) + "</option>").join("") +
                    '</select><button type="button" class="btn-lost" data-fq-lost="' +
                    esc(q.id) +
                    '">Mark Lost</button></div>'
                  : "";
              return (
                '<div class="followup-item fq-item fq-quote"><div class="fq-main"><strong>' +
                esc(q.accountName) +
                '</strong><div class="hint">' +
                esc(q.id + " · " + q.description) +
                '</div><div class="hint">Logged ' +
                esc(q.createdAt) +
                " · " +
                (q.createdBy === "inside" ? "Inside Sales" : "Field Rep") +
                "</div>" +
                controls +
                '</div><div class="fq-side"><strong>' +
                usd(q.amount) +
                "</strong>" +
                badge +
                '<button type="button" class="btn-outline btn-sm" data-brief="' +
                esc(q.accountId) +
                '">Briefing</button></div></div>'
              );
            })
            .join("");

    root.innerHTML =
      '<div class="fq-head"><div><h2 class="fq-title">Follow-ups &amp; Quotes</h2><p class="sc-sub">Your working list: scheduled follow-ups and every quote logged by field or inside sales. Today is ' +
      DEMO_TODAY_ISO +
      " (demo date).</p></div>" +
      (fieldAllowed ? "" : '<span class="role-note">Inside Sales — Quotes Only: log quotes from a customer card; Won/Lost closeout needs Field Sales Rep.</span>') +
      "</div>" +
      '<div class="sc-grid-2 fq-grid">' +
      '<section class="card sc-card" id="fq-followups"><div class="fq-card-head"><h2>Follow-ups (' +
      fus.length +
      ')</h2><span class="hint">' +
      overdueN +
      " overdue · " +
      weekN +
      ' due in 7 days</span></div><div class="pill-group">' +
      fuPill("all", "All", fus.length) +
      fuPill("overdue", "Overdue", overdueN) +
      fuPill("week", "Next 7 days", weekN) +
      '</div><div class="followup-list fq-list">' +
      fuHtml +
      "</div></section>" +
      '<section class="card sc-card" id="fq-quotes"><div class="fq-card-head"><h2>Quote Log (' +
      quotes.length +
      ')</h2><span class="hint">Open quotes show their age in days</span></div><div class="pill-group">' +
      qPill("all", "All") +
      qPill("open", "Open") +
      qPill("won", "Won") +
      qPill("lost", "Lost") +
      '</div><div class="followup-list fq-list">' +
      qHtml +
      "</div></section>" +
      "</div>";

    root.querySelectorAll("[data-fu-filter]").forEach((b) =>
      b.addEventListener("click", () => {
        crm.followUpFilter = b.dataset.fuFilter;
        renderFollowUpsView();
      }),
    );
    root.querySelectorAll("[data-q-filter]").forEach((b) =>
      b.addEventListener("click", () => {
        crm.quoteFilter = b.dataset.qFilter;
        renderFollowUpsView();
      }),
    );
    root.querySelectorAll("[data-brief]").forEach((b) => b.addEventListener("click", () => openBriefing(b.dataset.brief)));
    root.querySelectorAll("[data-fq-won]").forEach((b) =>
      b.addEventListener("click", () => {
        crm.quotes = setQuoteStatus(crm.quotes, b.dataset.fqWon, "won", null, crm.role);
        persist();
        renderAll();
      }),
    );
    root.querySelectorAll("[data-fq-lost]").forEach((b) =>
      b.addEventListener("click", () => {
        const qid = b.dataset.fqLost;
        const sel = root.querySelector('[data-fq-reason="' + CSS.escape(qid) + '"]');
        crm.quotes = setQuoteStatus(crm.quotes, qid, "lost", sel ? sel.value : LOST_REASONS[0], crm.role);
        persist();
        renderAll();
      }),
    );
  }

  // --- Scorecard Tab Rendering (manager view) ---

  function pctBar(pct) {
    const w = Math.max(0, Math.min(100, Number(pct) || 0));
    return '<div class="progress-track"><div class="progress-fill" style="width:' + w + '%"></div></div>';
  }

  function renderScorecard() {
    const root = $("scorecard-root");
    if (!root) return;
    const quotes = crm.quotes.filter((q) => !isPreviewTestQuote(q));
    const m = computeManagerScorecard(allCrmAccounts(), quotes, crm.activities, { weeks: 4 });
    const t = m.team;
    const kpi = (label, value, sub, id) =>
      '<section class="card sc-card mgr-kpi"><h2>' + label + '</h2><div class="sc-big"' + (id ? ' id="' + id + '"' : "") + ">" + value + '</div><div class="sc-sub">' + sub + "</div></section>";

    const branchRows = m.branches
      .map((b) => {
        const tone = b.attainmentPct >= 100 ? "trend-up" : b.attainmentPct >= 90 ? "" : "trend-down";
        return (
          '<div class="mgr-branch"><div class="mgr-branch-head"><strong>' +
          esc(b.branch) +
          '</strong><span class="hint">' +
          esc(b.rep) +
          " · " +
          b.accounts +
          ' accounts</span><span class="mgr-attain ' +
          tone +
          '">' +
          b.attainmentPct +
          "%</span></div>" +
          pctBar(b.attainmentPct) +
          '<div class="mgr-branch-sub"><span>YTD ' +
          usd(b.ytdRevenue) +
          "</span><span>Target " +
          usd(b.target) +
          "</span><span>Pipeline " +
          usdShort(b.pipelineValue) +
          "</span></div></div>"
        );
      })
      .join("");

    const lbRows = m.leaderboard
      .map(
        (b) =>
          "<tr><td>" +
          b.rank +
          '</td><td class="l"><div class="nm">' +
          esc(b.rep) +
          '</div><div class="sm">' +
          esc(b.branch) +
          '</div></td><td class="' +
          (b.attainmentPct >= 100 ? "trend-up" : "") +
          '">' +
          b.attainmentPct +
          "%</td><td>" +
          usdShort(b.ytdRevenue) +
          "</td><td>" +
          usdShort(b.pipelineValue) +
          "</td><td>" +
          (b.winRatePct == null ? "—" : b.winRatePct + "%") +
          "</td><td>" +
          b.visitsPerWeek +
          "</td><td>" +
          (b.followUpCompliancePct == null ? "—" : b.followUpCompliancePct + "%") +
          "</td></tr>",
      )
      .join("");

    const branchTable = m.branches
      .map(
        (b) =>
          '<tr><td class="l">' +
          esc(b.branch) +
          "</td><td>" +
          (b.winRatePct == null ? "—" : b.winRatePct + "%") +
          "</td><td>" +
          b.visits +
          "</td><td>" +
          b.visitsPerWeek +
          "</td><td>" +
          (b.followUpCompliancePct == null ? "—" : b.followUpCompliancePct + "%") +
          "</td><td>" +
          b.openService +
          "</td></tr>",
      )
      .join("");

    root.innerHTML =
      '<div class="fq-head"><div><h2 class="fq-title">Manager Scorecard</h2><p class="sc-sub" id="sc-coverage-summary">Team view across ' +
      esc(coverageLabel) +
      " · synthetic data</p></div>" +
      '<button type="button" class="btn-outline btn-sm" data-goto-followups>Open Follow-ups &amp; Quotes →</button></div>' +
      '<div class="mgr-kpis">' +
      kpi("Revenue YTD vs Target", t.attainmentPct + "%", usd(t.ytdRevenue) + " of " + usd(t.target) + " synthetic target", "sc-attain") +
      kpi("Pipeline Value", usdShort(t.pipelineValue), t.pipelineCount + " open quotes", "sc-pipeline") +
      kpi("Quote Win Rate", t.winRatePct + "%", "Won ÷ (won + lost) quotes", "sc-winrate") +
      kpi("Visits per Week", String(t.visitsPerWeek), t.visits + " activities logged over " + m.weeks + " weeks", "sc-visits") +
      kpi("Follow-up Compliance", t.followUpCompliancePct + "%", t.followUpsOverdue + " of " + t.followUps + " scheduled follow-ups overdue", "sc-compliance") +
      "</div>" +
      '<div class="sc-grid-2">' +
      '<section class="card sc-card"><h2>Revenue YTD vs Target by Branch</h2><div class="mgr-branches">' +
      branchRows +
      '</div><p class="hint" style="margin:0">Target = synthetic prior-year YTD + 8% growth goal. Not a pricing or margin figure.</p></section>' +
      '<section class="card sc-card"><h2>Rep Leaderboard</h2><div class="table-scroll"><table class="mgr-table"><thead><tr><th>#</th><th class="l">Rep · Branch</th><th>Attain.</th><th>YTD</th><th>Pipeline</th><th>Win</th><th>Visits/wk</th><th>FU compl.</th></tr></thead><tbody>' +
      lbRows +
      "</tbody></table></div></section>" +
      "</div>" +
      '<section class="card sc-card"><h2>Branch Activity &amp; Service Load</h2><div class="table-scroll"><table class="mgr-table"><thead><tr><th class="l">Branch</th><th>Win rate</th><th>Visits</th><th>Visits/wk</th><th>Follow-up compl.</th><th>Open tickets &amp; WOs</th></tr></thead><tbody>' +
      branchTable +
      "</tbody></table></div>" +
      '<p class="hint" style="margin:0">Follow-up compliance = scheduled follow-ups not yet past due as of ' +
      DEMO_TODAY_ISO +
      ". Open tickets &amp; work orders match the Service Coordinator queue.</p></section>";

    root.querySelector("[data-goto-followups]")?.addEventListener("click", () => setView("followups"));
  }

  // --- Customer briefing card (pre-visit / on-site snapshot) ---

  function findAnyAccount(id) {
    return allCrmAccounts().find((a) => a.id === id) || null;
  }

  function accountLocationIds(acct) {
    return locationsFor(acct).map((l) => l.id);
  }

  function figuresFor(acct, locId) {
    if (!acct) return null;
    return locationFiguresFor(acct, locId || acct.id, accountLocationIds(acct));
  }

  function ytdLineFor(acct, locId) {
    if (!acct) return "";
    const ytd = Number(acct.ytdRevenue) || 0;
    if (!ytd) return "No revenue yet";
    const fig = figuresFor(acct, locId || acct.id);
    if (!fig) return "";
    const pct = fig.vsPriorPct == null ? "" : " · " + (fig.vsPriorPct >= 0 ? "+" : "") + fig.vsPriorPct + "% vs last year";
    return usd(fig.ytdRevenue) + " YTD" + pct;
  }

  function openBriefing(id, { expand = false, returnTo = null, fromMap = false } = {}) {
    const acct = findAnyAccount(parentIdOf(id));
    if (!acct) return;
    crm.returnTo = returnTo;
    crm.briefingId = acct.id;
    crm.activeLocId = id;
    crm.briefingFromMap = Boolean(fromMap) && (crm.view === "coverage" || crm.view === "routes");
    const site = locationsFor(acct).find((l) => l.id === id);
    const satellite = site && site.kind === "satellite";
    const canSwitch = crm.briefingFromMap && satellitesFor(acct).length > 0 && !acct.isUploaded;
    crm.briefingScope = canSwitch && satellite ? "location" : "account";
    if (crm.view === "routes") crm.routeFocusId = acct.id;
    crm.briefingExpanded = expand;
    crm.selectedId = acct.id;
    renderBriefing();
    renderRouteView();
    if (onSelectCoverageAccount) onSelectCoverageAccount(acct.id);
    if (returnTo) $("briefing-close")?.focus({ preventScroll: true });
  }

  // Route Planner map taps select the location and show the bar; the briefing opens from View briefing.
  function tapRouteLocation(id) {
    if (crm.briefingId) closeBriefing();
    crm.routeFocusId = parentIdOf(id);
    crm.activeLocId = id;
    renderRouteView();
    revealMapAndBar($("route-map-wrap"), $("routes-phone-bar"));
  }

  function dismissBriefing() {
    const back = crm.returnTo;
    closeBriefing();
    back?.querySelector('[data-pb="brief"]')?.focus({ preventScroll: true });
  }

  function closeBriefing() {
    crm.returnTo = null;
    crm.briefingId = null;
    crm.briefingExpanded = false;
    crm.briefingFromMap = false;
    crm.briefingScope = "account";
    const el = $("briefing");
    if (el) el.hidden = true;
    document.body.classList.remove("briefing-open");
    renderRouteView();
  }

  function setBriefingExpanded(on) {
    crm.briefingExpanded = on;
    const el = $("briefing");
    if (!el) return;
    el.classList.toggle("expanded", on);
    for (const id of ["briefing-expand", "briefing-expand-2"]) {
      $(id)?.setAttribute("aria-expanded", on ? "true" : "false");
    }
    const b2 = $("briefing-expand-2");
    if (b2) b2.textContent = on ? "Collapse" : "Expand";
    const h = $("briefing-expand");
    if (h) h.setAttribute("aria-label", on ? "Collapse briefing" : "Expand briefing to full height");
  }

  const fmtDay = (iso) => {
    const d = new Date(String(iso) + "T12:00:00Z");
    return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  };

  function renderBriefing() {
    const el = $("briefing");
    if (!el) return;
    const acct = crm.briefingId ? findAnyAccount(crm.briefingId) : null;
    if (!acct) {
      el.hidden = true;
      document.body.classList.remove("briefing-open");
      return;
    }
    const quotes = crm.quotes.filter((q) => !isPreviewTestQuote(q));
    const snap = buildCustomerSnapshot(acct, { quotes, activities: crm.activities, routeIds: crm.routeIds });
    // When a satellite is selected, route, call and directions act on that site.
    const site = crm.activeLocId && crm.activeLocId !== acct.id ? locationsFor(acct).find((l) => l.id === crm.activeLocId) || acct : acct;
    const isSite = site !== acct;
    snap.routeIndex = crm.routeIds.indexOf(site.id);
    const points = buildTalkingPoints(snap);
    const svc = snap.service;

    const canSwitch = crm.briefingFromMap && satellitesFor(acct).length > 0 && !acct.isUploaded;
    if (!canSwitch) crm.briefingScope = "account";
    const showLocation = canSwitch && crm.briefingScope === "location";
    const locFig = figuresFor(acct, site.id);
    const heading = showLocation
      ? (isSite ? site.locationName : "Corporate office")
      : acct.name;
    $("briefing-title").textContent = heading;
    $("briefing-loc").textContent = showLocation
      ? (isSite ? site.type + " · " + site.city + ", " + site.state + " · " + acct.name : acct.city + ", " + acct.state + " · " + acct.name)
      : acct.city + ", " + acct.state + " · " + acct.branchTerritory + (acct.crmStatus === "new" ? " · New prospect" : "");
    $("briefing-kicker").textContent = "Pre-visit briefing · " + fmtDay(DEMO_TODAY_ISO);

    const ytdNow = showLocation ? locFig?.ytdRevenue : snap.ytdRevenue;
    const ytdPrior = showLocation ? locFig?.priorYearYtd : snap.priorYearYtd;
    const ytdPct = showLocation ? locFig?.vsPriorPct : snap.vsPriorPct;
    const vsHtml =
      !(Number(acct.ytdRevenue) || 0)
        ? ""
        : ytdPct == null
        ? '<div class="sub">No prior-year revenue</div>'
        : '<div class="sub ' + (ytdPct >= 0 ? "trend-up" : "trend-down") + '">' +
          (ytdPct >= 0 ? "▲ +" : "▼ ") +
          ytdPct +
          "% vs last year (" +
          usdShort(ytdPrior) +
          ")</div>";

    const lv = snap.lastVisit;
    const lastVisitHtml = lv
      ? '<div class="val">' + esc(fmtDay(lv.date)) + (lv.daysAgo != null ? ' <span class="sub-inline">· ' + lv.daysAgo + "d ago</span>" : "") + "</div>" +
        '<div class="sub">' + esc(lv.type) + "</div>"
      : '<div class="val">No visits yet</div><div class="sub">New prospect</div>';

    const svcHtml = snap.hasTriage
      ? '<div class="val">' + svc.open + ' open</div><div class="sub">' + svc.tickets.length + " tickets · " + svc.workOrders.length + " work orders</div>"
      : '<div class="val">None yet</div><div class="sub">No Service Coordinator history</div>';

    const switchHtml = canSwitch
      ? '<div class="brief-scope" role="group" aria-label="YTD figures for">' +
        '<button type="button" class="brief-scope-btn' + (showLocation ? " active" : "") + '" data-brief-scope="location" aria-pressed="' + (showLocation ? "true" : "false") + '">This location</button>' +
        '<button type="button" class="brief-scope-btn' + (!showLocation ? " active" : "") + '" data-brief-scope="account" aria-pressed="' + (!showLocation ? "true" : "false") + '">Whole account</button>' +
        "</div>"
      : "";
    const shareHtml = showLocation && locFig?.sharePct != null
      ? '<div class="sub">' + locFig.sharePct + "% of account total</div>"
      : "";
    const accountYtdHtml = showLocation
      ? '<div class="brief-kpi"><div class="lbl">Whole account YTD</div><div class="val">' + ((Number(acct.ytdRevenue) || 0) ? usd(snap.ytdRevenue) : "No revenue yet") + '</div><div class="sub">' + esc(ytdAsOfLabel()) + "</div></div>"
      : "";
    const ytdVal = !(Number(acct.ytdRevenue) || 0) ? "No revenue yet" : usd(ytdNow);
    const kpiHtml =
      switchHtml +
      '<p class="brief-ytd-asof">' + esc(ytdAsOfLabel()) + "</p>" +
      '<div class="brief-kpis">' +
      '<div class="brief-kpi"><div class="lbl">YTD Revenue</div><div class="val">' + ytdVal + "</div>" + vsHtml + shareHtml + "</div>" +
      accountYtdHtml +
      '<div class="brief-kpi"><div class="lbl">Last Visit <span class="whole-acct">Whole account</span></div>' + lastVisitHtml + "</div>" +
      '<div class="brief-kpi"><div class="lbl">Open Tickets &amp; WOs <span class="whole-acct">Whole account</span></div>' + svcHtml + "</div>" +
      '<div class="brief-kpi"><div class="lbl">Open Quotes <span class="whole-acct">Whole account</span></div><div class="val">' + snap.openQuotes.length + " · " + usdShort(snap.openQuoteValue) + '</div><div class="sub">' +
      (snap.openQuotes.length ? "Oldest " + snap.openQuotes[0].ageDays + "d" : "None open") +
      "</div></div>" +
      "</div>";

    const noteHtml = lv && lv.note ? '<div class="brief-note"><span class="lbl">Last visit note</span>' + esc(lv.note) + "</div>" : "";

    const talkHtml =
      '<section class="brief-sec brief-talk"><h3>Talking points</h3><ul>' +
      points.map((p) => "<li>" + esc(p) + "</li>").join("") +
      "</ul></section>";

    const statusChip = (st) => '<span class="svc-status svc-' + esc(String(st).toLowerCase().replace(/[^a-z]+/g, "-")) + '">' + esc(st) + "</span>";
    let svcList = "";
    if (snap.hasTriage) {
      const woRows = svc.workOrders
        .map((w) => '<li><span class="svc-kind">WO</span><span class="svc-title">' + esc(w.title) + "</span>" + statusChip(w.status) + "</li>")
        .join("");
      const tRows = svc.tickets
        .map((t) => '<li><span class="svc-kind">Ticket</span><span class="svc-title">' + esc(t.title) + "</span>" + statusChip(t.status) + "</li>")
        .join("");
      svcList =
        '<section class="brief-sec"><h3>Open tickets &amp; work orders (' +
        svc.open +
        ")</h3>" +
        (svc.open ? '<ul class="svc-list">' + woRows + tRows + "</ul>" : '<p class="placeholder" style="margin:0">Nothing open in Service Coordinator.</p>') +
        "</section>";
    }

    const quotesHtml =
      '<section class="brief-sec"><h3>Open quotes (' +
      snap.openQuotes.length +
      ")</h3>" +
      (snap.openQuotes.length
        ? '<ul class="svc-list">' +
          snap.openQuotes
            .map(
              (q) =>
                '<li><span class="svc-kind">' +
                esc(q.id) +
                '</span><span class="svc-title">' +
                esc(q.description) +
                '</span><span class="svc-status">' +
                usd(q.amount) +
                " · " +
                q.ageDays +
                "d old</span></li>",
            )
            .join("") +
          "</ul>"
        : '<p class="placeholder" style="margin:0">No open quotes.</p>') +
      "</section>";

    const fuHtml =
      '<section class="brief-sec"><h3>Follow-ups (' +
      snap.followUps.length +
      ")</h3>" +
      (snap.followUps.length
        ? '<ul class="svc-list">' +
          snap.followUps
            .map(
              (f) =>
                '<li><span class="svc-kind">' +
                esc(fmtDay(f.followUpDate)) +
                '</span><span class="svc-title">' +
                esc(f.visitType + " · " + f.notes) +
                "</span>" +
                (f.overdue ? '<span class="svc-status svc-overdue">Overdue ' + f.overdueDays + "d</span>" : '<span class="svc-status">' + (f.dueInDays === 0 ? "Due today" : "In " + f.dueInDays + "d") + "</span>") +
                "</li>",
            )
            .join("") +
          "</ul>"
        : '<p class="placeholder" style="margin:0">No follow-ups scheduled.</p>') +
      "</section>";

    const contactHtml =
      '<section class="brief-sec"><h3>Contact</h3><div class="brief-contact"><strong>' +
      esc(acct.contactName) +
      "</strong> · " +
      esc(acct.contactTitle) +
      "<br>" +
      esc(acct.contactPhone) +
      '<div class="addr">' +
      esc(acct.address) +
      "</div></div></section>";

    const tel = "tel:" + String(site.contactPhone || "").replace(/[^\d+]/g, "");
    const triageHref = snap.hasTriage ? triageTicketsUrl(acct, "field-sales") : null;
    const actionsHtml =
      '<div class="brief-actions" role="group" aria-label="Quick actions">' +
      '<button type="button" class="brief-action primary" id="brief-log-visit"><span aria-hidden="true">📝</span>Log visit</button>' +
      '<a class="brief-action" id="brief-call" href="' + esc(tel) + '"><span aria-hidden="true">📞</span>Call</a>' +
      '<a class="brief-action" id="brief-directions" href="' + esc(buildNavigateDirectUrl(site)) + '" target="_blank" rel="noopener"><span aria-hidden="true">🧭</span>Directions</a>' +
      (triageHref
        ? '<a class="brief-action" id="brief-triage" href="' + esc(triageHref) + '" target="_blank" rel="noopener" aria-label="Open in Service Coordinator"><span aria-hidden="true">🔧</span>Service queue</a>'
        : '<span class="brief-action disabled" aria-disabled="true"><span aria-hidden="true">🔧</span>No service history yet</span>') +
      "</div>";

    const linksHtml =
      '<div class="brief-links">' +
      '<button type="button" class="btn-outline" id="brief-open-crm">Open in Accounts &amp; Activity</button></div>' +
      (crm.feedback && crm.briefingFeedback ? '<div class="role-note">' + esc(crm.feedback) + "</div>" : "");

    const onRoutes = crm.view === "routes";
    const siteHtml = isSite ? siteCardHtml(site, acct, { territory: onRoutes }) : "";
    $("briefing-body").innerHTML = siteHtml + actionsHtml + kpiHtml + talkHtml + noteHtml + svcList + quotesHtml + fuHtml + contactHtml + linksHtml;
    el.hidden = false;
    document.body.classList.add("briefing-open");
    setBriefingExpanded(crm.briefingExpanded);

    $("brief-log-visit")?.addEventListener("click", () => {
      crm.selectedId = acct.id;
      crm.activityOpen = true;
      crm.feedback = "";
      closeBriefing();
      setView("crm");
      const sec = $("crm-activity-sec");
      sec?.scrollIntoView({ behavior: "smooth", block: "start" });
      $("act-notes")?.focus({ preventScroll: true });
    });
    $("brief-open-crm")?.addEventListener("click", () => {
      crm.selectedId = acct.id;
      closeBriefing();
      setView("crm");
      if (window.matchMedia("(max-width: 760px)").matches) $("crm-panel")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    $("briefing-body").querySelectorAll("[data-brief-scope]").forEach((b) => b.addEventListener("click", () => {
      crm.briefingScope = b.dataset.briefScope === "location" ? "location" : "account";
      renderBriefing();
      $("briefing-body").querySelector('[data-brief-scope="' + crm.briefingScope + '"]')?.focus({ preventScroll: true });
    }));
  }

  function renderNearMe() {
    const sel = $("near-me-location");
    const list = $("near-me-list");
    if (!sel || !list) return;
    if (!sel.options.length) {
      sel.innerHTML = SIMULATED_LOCATIONS.map((l) => '<option value="' + esc(l.id) + '">' + esc(l.label) + "</option>").join("");
    }
    sel.value = crm.nearMeId;
    const origin = SIMULATED_LOCATIONS.find((l) => l.id === crm.nearMeId) || SIMULATED_LOCATIONS[0];
    const near = nearestAccounts(activeMapAccounts(), origin, 5);
    list.innerHTML = near
      .map(
        (n, i) =>
          '<button type="button" class="near-chip' + (n.account.id === crm.briefingId ? " selected" : "") + '" data-near-id="' + esc(n.account.id) + '">' +
          '<span class="near-rank">' + (i + 1) + "</span>" +
          '<span class="near-name">' + esc(n.account.name) + '</span>' +
          '<span class="near-mi">' + (n.miles === 0 ? "At location" : "≈ " + n.miles + " mi") + "</span></button>",
      )
      .join("");
  }

  function renderAll() {
    renderRoleControls();
    updateRouteBadge();
    renderCrmFilters();
    renderCrmMap();
    renderCrmList();
    renderCrmPanel();
    renderRouteView();
    renderFollowUpsView();
    renderScorecard();
    updateFollowUpsBadge();
    if (crm.briefingId) renderBriefing();
  }

  // --- Event Listeners ---
  buildBaseMapSvg("crm-map", "crm-pins");
  buildBaseMapSvg("route-map", "route-layer");

  $("app-tabs")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-view]");
    if (btn) {
      if (crm.briefingId) closeBriefing();
      setView(btn.dataset.view);
    }
  });

  $("role-switcher")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-role]");
    if (btn) setRole(btn.dataset.role);
  });

  $("reset-demo-data")?.addEventListener("click", () => {
    try { localStorage.removeItem(STORAGE_KEY); } catch {}
    crm.role = "field";
    crm.statusFilter = "all";
    crm.branchFilter = "all";
    crm.search = "";
    crm.uploadedAccounts = [];
    crm.hiddenProspectIds = new Set();
    crm.quotes = buildSeedQuotes(defaultAccounts);
    crm.activities = buildSeedActivities(defaultAccounts);
    crm.routeIds = [];
    crm.routeRegion = "all";
    crm.routeFocusId = null;
    crm.orderNote = "";
    crm.feedback = "Demo data reset to seeded synthetic state.";
    if ($("crm-search")) $("crm-search").value = "";
    if ($("crm-upload-status")) $("crm-upload-status").textContent = "";
    renderAll();
  });

  $("crm-status-pills")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-status]");
    if (!btn) return;
    crm.statusFilter = btn.dataset.status;
    renderCrmFilters();
    renderCrmMap();
    renderCrmList();
  });

  $("crm-branch-pills")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-branch]");
    if (!btn) return;
    crm.branchFilter = btn.dataset.branch;
    renderCrmFilters();
    renderCrmMap();
    renderCrmList();
  });

  $("crm-search")?.addEventListener("input", (e) => {
    crm.search = e.target.value;
    renderCrmMap();
    renderCrmList();
  });

  $("crm-map")?.addEventListener("click", (e) => {
    const pin = e.target.closest(".pin");
    if (!pin) return;
    crm.briefingId = null;
    $("briefing").hidden = true;
    crm.selectedId = pin.dataset.id;
    crm.feedback = "";
    syncUrl();
    renderCrmMap();
    renderCrmList();
    renderCrmPanel();
    if (onSelectCoverageAccount) onSelectCoverageAccount(crm.selectedId);
  });

  $("crm-account-list")?.addEventListener("click", (e) => {
    const row = e.target.closest("[data-id]");
    if (!row) return;
    crm.selectedId = row.dataset.id;
    crm.feedback = "";
    syncUrl();
    renderCrmMap();
    renderCrmList();
    renderCrmPanel();
    if (onSelectCoverageAccount) onSelectCoverageAccount(crm.selectedId);
  });

  const routeMapEl = $("route-map");
  const touchHandled = routeMapEl && bindNearestTap(routeMapEl, "[data-cust-id][tabindex]", (d) => d.dataset.custId, (id) => {
    if (id) tapRouteLocation(id); else if (crm.routeFocusId) clearRouteFocus();
  });
  routeMapEl?.addEventListener("click", (e) => {
    if (touchHandled(e)) return;
    const dot = e.target.closest("[data-cust-id]");
    if (dot) tapRouteLocation(dot.dataset.custId);
    else if (crm.routeFocusId) clearRouteFocus();
  });
  function clearRouteFocus() {
    crm.routeFocusId = null;
    crm.activeLocId = null;
    closeBriefing();
  }
  const routeBar = $("routes-phone-bar");
  routeBar?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-pb]");
    if (!b) return;
    if (b.dataset.pb === "route") toggleRouteStop(b.dataset.id);
    else if (b.dataset.pb === "brief") openBriefing(b.dataset.id, { returnTo: routeBar, fromMap: true });
    else {
      const q = CSS.escape(crm.routeFocusId || "");
      clearRouteFocus();
      routeMapEl.querySelector('[tabindex][data-cust-id="' + q + '"]')?.focus({ preventScroll: true });
    }
  });
  $("route-focus-bar")?.addEventListener("click", (e) => { if (e.target.closest("[data-clear-focus]")) clearRouteFocus(); });
  routeMapEl?.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const dot = e.target.closest("[data-cust-id]");
    if (dot) {
      e.preventDefault();
      tapRouteLocation(dot.dataset.custId);
    }
  });

  $("route-region")?.addEventListener("change", (e) => setRouteRegion(e.target.value));
  $("route-zoom-bar")?.addEventListener("click", (e) => {
    if (e.target.closest("#route-zoom-reset")) setRouteRegion("all");
  });
  let routeResizeTimer = null;
  window.addEventListener("resize", () => {
    clearTimeout(routeResizeTimer);
    routeResizeTimer = setTimeout(() => {
      if (crm.view === "routes") renderRouteView();
    }, 120);
  });

  $("near-me-location")?.addEventListener("change", (e) => {
    crm.nearMeId = e.target.value;
    renderNearMe();
  });
  $("near-me-list")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-near-id]");
    if (!b) return;
    if (!isPhone()) openBriefing(b.dataset.nearId, { fromMap: true });
    else tapRouteLocation(b.dataset.nearId);
  });

  $("crm-zoom-bar")?.addEventListener("click", (e) => {
    if (!e.target.closest("[data-clear-branch]")) return;
    crm.branchFilter = "all";
    renderCrmFilters();
    renderCrmMap();
    renderCrmList();
  });

  $("briefing-close")?.addEventListener("click", dismissBriefing);
  const toggleExpand = () => setBriefingExpanded(!crm.briefingExpanded);
  $("briefing-expand")?.addEventListener("click", toggleExpand);
  $("briefing-expand-2")?.addEventListener("click", toggleExpand);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && crm.briefingId) dismissBriefing();
    else if (e.key === "Escape" && crm.view === "routes" && crm.routeFocusId) clearRouteFocus();
  });
  // Swipe the sheet handle up to expand, down to collapse or close (mobile).
  let touchY = null;
  $("briefing")?.addEventListener("touchstart", (e) => {
    touchY = e.target.closest(".briefing-grip, .briefing-head") ? e.touches[0].clientY : null;
  }, { passive: true });
  $("briefing")?.addEventListener("touchend", (e) => {
    if (touchY == null) return;
    const dy = e.changedTouches[0].clientY - touchY;
    touchY = null;
    if (dy < -40) setBriefingExpanded(true);
    else if (dy > 40) {
      if (crm.briefingExpanded) setBriefingExpanded(false);
      else dismissBriefing();
    }
  });

  $("crm-upload-input")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const statusEl = $("crm-upload-status");
    try {
      const text = await file.text();
      const imported = parseCustomerUpload(text, file.name);
      crm.uploadedAccounts = [...imported, ...crm.uploadedAccounts];
      crm.selectedId = imported[0].id;
      persist();
      if (statusEl) statusEl.textContent = "Imported " + imported.length + " test account" + (imported.length > 1 ? "s" : "") + " from " + file.name;
      renderAll();
    } catch (err) {
      if (statusEl) statusEl.textContent = "Upload error: " + err.message;
    } finally {
      e.target.value = "";
    }
  });

  $("crm-sample-csv")?.addEventListener("click", () => {
    const csv = [
      "name,city,state,region,status,ytdRevenue,contactName,contactPhone,address",
      "Prairie Ridge Paving,Wichita,KS,Midwest,new,0,Devon Hart,(316) 555-0192,1400 Kellogg Industrial Dr Wichita KS 67213",
      "Canyon Rim Aggregates,Flagstaff,AZ,Mountain West,active,420000,Sonia Ortiz,(928) 555-0155,890 Quarry Loop Flagstaff AZ 86004",
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "sample-customers.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  // Initialize active view without clobbering incoming query string
  setView(crm.view, { skipUrl: true });
  return {
    selectAccount(id) {
      crm.selectedId = id;
      syncUrl();
      renderCrmMap();
      renderCrmList();
      renderCrmPanel();
    },
    setView,
    openBriefing,
    closeBriefing,
    toggleRouteStop,
    routeIds: () => crm.routeIds,
    ytdLineFor: (locId) => {
      const acct = findAnyAccount(parentIdOf(locId));
      return ytdLineFor(acct, locId);
    },
  };
}
