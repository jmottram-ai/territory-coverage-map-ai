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

export function initFieldSalesSuite({ baseAccounts, mapData, initialAccountId, onSelectCoverageAccount }) {
  const enrichedBase = baseAccounts.map((a) => enrichAccountCrm(a));
  const enrichedProspects = SYNTHETIC_PROSPECTS.map((p) => enrichAccountCrm(p));
  const defaultAccounts = [...enrichedBase, ...enrichedProspects];
  const coverageLabel = suiteCoverageLabel(enrichedBase, enrichedProspects);
  const suiteCountEl = $("suite-count");
  if (suiteCountEl) suiteCountEl.textContent = coverageLabel;

  const saved = loadStorage();
  const crm = {
    view: parseView(location.search),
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
    const next = buildAppUrl({ view: crm.view, accountId: crm.selectedId });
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
  }

  function setRole(role) {
    crm.role = role === "inside" ? "inside" : "field";
    persist();
    renderRoleControls();
    renderCrmPanel();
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
    persist();
    updateRouteBadge();
    renderCrmMap();
    renderCrmPanel();
    renderRouteView();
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
        esc(triageTicketsUrl(acct)) +
        '" target="_blank" rel="noopener">' +
        acct.openTickets +
        " open ↗</a></div>" +
        '<div class="sub">' +
        esc(openBreakdownLabel(acct.openTickets)) +
        " · Triage</div></div>"
      : '<div class="crm-metric">' +
        '<div class="lbl">Service History</div>' +
        '<div class="val" style="font-size:14px">New Prospect</div>' +
        '<div class="sub">No Triage tickets yet</div></div>';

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
        crm.routeIds = crm.routeIds.filter((id) => id !== acct.id);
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
    const mapById = new Map(activeMapAccounts().map((a) => [a.id, a]));
    return crm.routeIds.map((id) => mapById.get(id)).filter(Boolean);
  }

  function renderRouteView() {
    const stops = resolveRouteStops();
    const totalMiles = routeDistanceMiles(stops);
    const hint = $("route-summary-hint");
    if (hint) {
      hint.textContent =
        stops.length === 0
          ? "Add stops from Accounts & Activity or the selector"
          : stops.length + " stop" + (stops.length > 1 ? "s" : "") + " · ≈ " + totalMiles.toLocaleString("en-US") + " straight-line mi";
    }

    const layer = $("route-layer");
    if (layer) {
      const stopSet = new Set(stops.map((s) => s.id));
      const bgPins = activeMapAccounts()
        .filter((a) => !stopSet.has(a.id))
        .map((a) => {
          const [x, y] = project(a.lat, a.lng);
          return '<circle class="ghost-pin" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="4"/>';
        })
        .join("");

      const pts = stops.map((s) => project(s.lat, s.lng));
      const polyline =
        pts.length >= 2
          ? '<polyline class="route-line" points="' + pts.map(([x, y]) => x.toFixed(1) + "," + y.toFixed(1)).join(" ") + '"/>'
          : "";
      const markers = stops
        .map((s, idx) => {
          const [x, y] = pts[idx];
          return (
            '<g data-route-id="' +
            esc(s.id) +
            '"><circle class="route-stop-pin" cx="' +
            x.toFixed(1) +
            '" cy="' +
            y.toFixed(1) +
            '" r="11"/><text class="route-stop-lbl" x="' +
            x.toFixed(1) +
            '" y="' +
            y.toFixed(1) +
            '">' +
            (idx + 1) +
            "</text></g>"
          );
        })
        .join("");
      layer.innerHTML = bgPins + polyline + markers;
    }

    const panel = $("route-panel");
    if (!panel) return;
    const available = activeMapAccounts().filter((a) => !crm.routeIds.includes(a.id));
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
                esc(s.city + ", " + s.state + " · " + s.branchTerritory) +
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
      '<option value="">Add an account stop…</option>' +
      available.map((a) => '<option value="' + esc(a.id) + '">' + esc(a.name + " (" + a.city + ", " + a.state + ")") + "</option>").join("") +
      "</select>" +
      '<button type="button" class="primary btn-sm" id="route-add-btn">Add Stop</button>' +
      "</div>" +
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
    $("route-clear")?.addEventListener("click", () => {
      crm.routeIds = [];
      persist();
      updateRouteBadge();
      renderAll();
    });
    panel.querySelectorAll("[data-up]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const i = Number(btn.dataset.up);
        if (i > 0) {
          [crm.routeIds[i - 1], crm.routeIds[i]] = [crm.routeIds[i], crm.routeIds[i - 1]];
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

  // --- Scorecard Tab Rendering ---

  function renderScorecard() {
    const root = $("scorecard-root");
    if (!root) return;
    const sc = computeScorecard(allCrmAccounts(), crm.quotes, crm.activities, { visitTarget: 20 });
    const maxMo = Math.max(1, ...sc.monthlyTotals.map((m) => m.amount));

    const trendBars = sc.monthlyTotals
      .map((m) => {
        const pct = Math.max(14, Math.round((m.amount / maxMo) * 100));
        return (
          '<div class="rev-bar-col">' +
          '<div class="rev-bar-amt">' +
          usdShort(m.amount) +
          "</div>" +
          '<div class="rev-bar-fill" style="height:' +
          Math.round(pct * 0.48) +
          'px"></div>' +
          '<div class="rev-bar-mo">' +
          esc(m.month) +
          "</div></div>"
        );
      })
      .join("");

    const reasonsHtml =
      sc.lostReasonMix.length === 0
        ? '<p class="placeholder" style="margin:0">No lost quotes recorded.</p>'
        : sc.lostReasonMix
            .map(
              (r) =>
                '<div class="reason-row"><div class="reason-head"><span>' +
                esc(r.reason) +
                "</span><strong>" +
                r.count +
                " (" +
                r.sharePct +
                "% · " +
                usdShort(r.value) +
                ')</strong></div><div class="progress-track"><div class="progress-fill" style="width:' +
                r.sharePct +
                '%"></div></div></div>',
            )
            .join("");

    const followUpsHtml =
      sc.scheduledFollowUps.length === 0
        ? '<p class="placeholder" style="margin:0">No follow-ups scheduled yet.</p>'
        : sc.scheduledFollowUps
            .slice(0, 8)
            .map(
              (f) =>
                '<div class="followup-item"><div><strong>' +
                esc(f.accountName) +
                '</strong><div class="hint">' +
                esc(f.visitType + " · " + f.notes) +
                '</div></div><div style="text-align:right;flex-shrink:0"><div class="chip">' +
                esc(f.followUpDate) +
                '</div><button type="button" class="ghost btn-sm" style="margin-top:4px" data-open-crm="' +
                esc(f.accountId) +
                '">Open</button></div></div>',
            )
            .join("");

    const recentQuotesHtml = crm.quotes
      .slice(0, 6)
      .map(
        (q) =>
          '<div class="followup-item"><div><strong>' +
          esc(q.accountName) +
          '</strong><div class="hint">' +
          esc(q.id + " · " + q.description) +
          '</div></div><div style="text-align:right;flex-shrink:0"><strong>' +
          usd(q.amount) +
          '</strong><div><span class="status-pill ' +
          (q.status === "won" ? "active" : q.status === "lost" ? "slow" : "new") +
          '">' +
          esc(q.status + (q.lostReason ? " · " + q.lostReason : "")) +
          "</span></div></div></div>",
      )
      .join("");

    root.innerHTML =
      '<p class="sc-sub" id="sc-coverage-summary">' + esc(coverageLabel) + '</p>' +
      '<div class="sc-grid-3">' +
      '<section class="card sc-card"><h2>Revenue (YTD &amp; 90-Day Trend)</h2>' +
      '<div class="sc-big" id="sc-ytd">' +
      usd(sc.ytdRevenue) +
      "</div>" +
      '<div class="sc-sub">Active: ' +
      sc.statusCounts.active +
      " · Slow: " +
      sc.statusCounts.slow +
      " · New: " +
      sc.statusCounts.new +
      " · 90-day trend: " +
      (sc.revenueTrendPct >= 0 ? "+" : "") +
      sc.revenueTrendPct +
      "%</div>" +
      '<div class="rev-bars" style="margin-top:6px">' +
      trendBars +
      "</div></section>" +
      '<section class="card sc-card"><h2>Quoting &amp; Pipeline</h2>' +
      '<div class="sc-big" id="sc-winrate">' +
      sc.winRatePct +
      "% Win Rate</div>" +
      '<div class="sc-kv-row">' +
      '<div class="sc-kv"><div class="k">Quotes Delivered</div><div class="v" id="sc-delivered">' +
      sc.quotesDeliveredCount +
      " · " +
      usdShort(sc.quotesDeliveredValue) +
      "</div></div>" +
      '<div class="sc-kv"><div class="k">Active Pipeline</div><div class="v" id="sc-pipeline">' +
      sc.activePipelineCount +
      " · " +
      usdShort(sc.activePipelineValue) +
      "</div></div>" +
      '<div class="sc-kv"><div class="k">Won</div><div class="v trend-up" id="sc-won">' +
      sc.wonCount +
      " · " +
      usdShort(sc.wonValue) +
      "</div></div>" +
      '<div class="sc-kv"><div class="k">Lost</div><div class="v trend-down" id="sc-lost">' +
      sc.lostCount +
      " · " +
      usdShort(sc.lostValue) +
      "</div></div>" +
      "</div></section>" +
      '<section class="card sc-card"><h2>Field Execution</h2>' +
      '<div class="sc-big" id="sc-visits">' +
      sc.visitsLogged +
      " / " +
      sc.visitTarget +
      " Visits</div>" +
      '<div class="sc-sub">Monthly field visit target (' +
      sc.visitsProgressPct +
      "% complete)</div>" +
      '<div class="progress-track"><div class="progress-fill" style="width:' +
      sc.visitsProgressPct +
      '%"></div></div>' +
      '<div class="sc-kv-row" style="margin-top:4px">' +
      '<div class="sc-kv"><div class="k">Scheduled Follow-Ups</div><div class="v" id="sc-followups">' +
      sc.scheduledFollowUps.length +
      "</div></div>" +
      '<div class="sc-kv"><div class="k">Route Stops Queued</div><div class="v">' +
      crm.routeIds.length +
      "</div></div>" +
      "</div></section>" +
      "</div>" +
      '<div class="sc-grid-2">' +
      '<section class="card sc-card"><h2>Lost Reason Mix</h2>' +
      reasonsHtml +
      "</section>" +
      '<section class="card sc-card"><h2>Scheduled Follow-Ups</h2><div class="followup-list">' +
      followUpsHtml +
      "</div></section>" +
      "</div>" +
      '<section class="card sc-card"><h2>Live Quote Log</h2><div class="followup-list">' +
      recentQuotesHtml +
      "</div></section>";

    root.querySelectorAll("[data-open-crm]").forEach((btn) => {
      btn.addEventListener("click", () => {
        crm.selectedId = btn.dataset.openCrm;
        setView("crm");
      });
    });
  }

  function renderAll() {
    renderRoleControls();
    updateRouteBadge();
    renderCrmFilters();
    renderCrmMap();
    renderCrmList();
    renderCrmPanel();
    renderRouteView();
    renderScorecard();
  }

  // --- Event Listeners ---
  buildBaseMapSvg("crm-map", "crm-pins");
  buildBaseMapSvg("route-map", "route-layer");

  $("app-tabs")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-view]");
    if (btn) setView(btn.dataset.view);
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
  };
}
