import { filterAccounts, summarize, REGIONS, EQUIPMENT } from "/filters.js";
import { project } from "/projection.js";
import { buildFleetProfile, triageTicketsUrl, openBreakdownLabel, requestedAccountId } from "/fleet.js";
import { initFieldSalesSuite } from "/field-sales-ui.js";
import { watchCrmArrival } from "/crm-arrival.js";
import { STATE_REGION, locationView, locationCountLabel, satellitesFor, locationsFor, parentIdOf } from "/locations.js";
import { layoutLocations, applyFrame, locationLayerSvg, focusBarHtml, keepMarkerFocus, LEGEND_HTML, isPhone, phoneBar, renderPhoneBar, revealMapAndBar, bindNearestTap } from "/location-map.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const usd = (n) => "$" + Math.round(n).toLocaleString("en-US");
const usdShort = (n) => (n >= 1e6 ? "$" + (n / 1e6).toFixed(2).replace(/\.?0+$/, "") + "M" : n >= 1e3 ? "$" + Math.round(n / 1e3) + "K" : "$" + n);

const RISK_COLORS = { high: "#ef4444", medium: "#f59e0b", low: "#22c55e" };
const EQ_COLORS = { excavators: "#38bdf8", wheelLoaders: "#a78bfa", generators: "#f59e0b", skidSteers: "#34d399" };
const lerp = (a, b, t) => a + (b - a) * t;
function ramp(stops, t) {
  t = Math.max(0, Math.min(1, t));
  const x = t * (stops.length - 1), i = Math.min(Math.floor(x), stops.length - 2), f = x - i;
  const c = stops[i].map((v, k) => Math.round(lerp(v, stops[i + 1][k], f)));
  return "rgb(" + c.join(",") + ")";
}
const GAP_STOPS = [[56, 189, 248], [168, 85, 247], [244, 63, 94]];
const TIX_STOPS = [[134, 239, 172], [250, 204, 21], [249, 115, 22], [220, 38, 38]];

let suite = null;
const state = { all: [], map: null, filters: { region: "all", risk: "all", equipment: "all", search: "" }, metric: "risk",
  selectedId: null, focusId: null, activeLocId: null, sort: { key: "priorityScore", dir: -1 }, mode: "demo", maxGap: 1, maxTix: 12, minGap: 0,
  fleetOpen: false, fleetReturnFocus: null };

const COLS = [
  { key: "priorityScore", label: "Priority", fmt: (a) => '<span class="pri">' + a.priorityScore.toFixed(0) + "</span>" },
  { key: "name", label: "Account", l: true, fmt: (a) => '<div class="nm">' + esc(a.name) + '</div><div class="sm">' + esc(a.city + ", " + a.state) + "</div>" },
  { key: "region", label: "Region", l: true, fmt: (a) => esc(a.region) },
  { key: "riskScore", label: "Risk", fmt: (a) => '<span class="risk ' + a.riskTier + '">' + a.riskTier + "</span>" },
  { key: "walletGap", label: "Parts Opportunity", fmt: (a) => usd(a.walletGap) },
  { key: "upside", label: "12-mo upside", fmt: (a) => usd(a.upside) },
  { key: "partsCapturePct", label: "Capture", fmt: (a) => a.partsCapturePct + "%" },
  { key: "openTickets", label: "Tickets", fmt: (a) => a.openTickets },
  { key: "pmCompliancePct", label: "PM", fmt: (a) => a.pmCompliancePct + "%" },
  { key: "daysSinceVisit", label: "Days since visit", fmt: (a) => a.daysSinceVisit },
];

const colorFor = (a) =>
  state.metric === "risk" ? RISK_COLORS[a.riskTier]
  : state.metric === "gap" ? ramp(GAP_STOPS, (a.walletGap - state.minGap) / (state.maxGap - state.minGap || 1))
  : ramp(TIX_STOPS, a.openTickets / state.maxTix);
const radiusFor = (a) => 5 + Math.sqrt(a.walletGap / state.maxGap) * 15;
const visible = () => filterAccounts(state.all, state.filters);

async function init() {
  const arriveAtCrm = watchCrmArrival();
  const [acc, map] = await Promise.all([fetch("/api/accounts").then((r) => r.json()), fetch("/us-map.json").then((r) => r.json())]);
  state.all = acc.accounts;
  state.map = map;
  state.maxGap = Math.max(...state.all.map((a) => a.walletGap));
  state.minGap = Math.min(...state.all.map((a) => a.walletGap));
  state.maxTix = Math.max(...state.all.map((a) => a.openTickets));
  for (const r of REGIONS) $("f-region").insertAdjacentHTML("beforeend", '<option value="' + esc(r) + '">' + esc(r) + "</option>");
  for (const e of EQUIPMENT) $("f-equipment").insertAdjacentHTML("beforeend", '<option value="' + e.key + '">' + e.label.replace(/s$/, "") + "-heavy fleets</option>");
  const top = [...state.all].sort((a, b) => b.priorityScore - a.priorityScore)[0];
  const hash = new URLSearchParams(location.hash.slice(1));
  const requested = requestedAccountId(location.search, location.hash);
  state.selectedId = state.all.find((a) => a.id === requested)?.id || top.id;
  state.focusRequested = !!requested && state.selectedId === requested;
  buildStaticMap();
  bind();
  render();
  suite = initFieldSalesSuite({
    baseAccounts: state.all,
    mapData: state.map,
    initialAccountId: state.focusRequested ? state.selectedId : null,
    onSelectCoverageAccount: (id) => {
      if (state.all.some((a) => a.id === id)) {
        state.selectedId = id;
        if (state.focusId && state.focusId !== id) { state.focusId = null; state.activeLocId = null; }
        render();
      }
    },
    onPickLocation: (locId) => {
      if (state.focusId !== parentIdOf(locId)) return;
      state.activeLocId = locId;
      renderMap(); renderPanel();
    },
    onRouteChange: () => { if (state.focusId && isPhone()) renderMap(); },
    onShowCoverage: () => { if (state.focusId || state.filters.region !== "all") renderMap(); },
  });
  if (state.focusId && isPhone()) renderMap();
  if (hash.has("brief")) { await runBrief(); $("advisor").scrollIntoView({ block: "start" }); }
  else if (state.focusRequested) {
    const row = document.querySelector('#tbody tr[data-id="' + state.selectedId + '"]');
    if (row) row.scrollIntoView({ block: "nearest" });
    if (window.matchMedia("(max-width: 900px)").matches) $("panel").scrollIntoView({ block: "start" });
  }
  arriveAtCrm(state.focusRequested ? state.selectedId : null);
}

function buildStaticMap() {
  const { states, borders } = state.map;
  $("map").innerHTML =
    '<g id="states">' + states.map((s) => '<path class="state r-' + esc(STATE_REGION[s.abbr] || "none") + '" data-st="' + s.abbr + '" d="' + s.d + '"><title>' + esc(s.name) + "</title></path>").join("") + "</g>" +
    '<path class="borders" d="' + borders + '"/><g id="pins"></g>';
}

function bind() {
  $("f-region").onchange = (e) => { state.filters.region = e.target.value; render(); };
  $("f-risk").onchange = (e) => { state.filters.risk = e.target.value; render(); };
  $("f-equipment").onchange = (e) => { state.filters.equipment = e.target.value; render(); };
  $("f-search").oninput = (e) => { state.filters.search = e.target.value; render(); };
  $("reset").onclick = () => {
    state.filters = { region: "all", risk: "all", equipment: "all", search: "" };
    for (const id of ["f-region", "f-risk", "f-equipment"]) $(id).value = "all";
    $("f-search").value = "";
    clearFocus();
    render();
  };
  $("colorby").onclick = (e) => {
    const b = e.target.closest("button"); if (!b) return;
    state.metric = b.dataset.metric;
    for (const x of $("colorby").children) x.classList.toggle("active", x === b);
    render();
  };
  $("mode").onclick = (e) => {
    const b = e.target.closest("button"); if (!b) return;
    state.mode = b.dataset.mode;
    for (const x of $("mode").children) x.classList.toggle("active", x === b);
    $("live-fields").hidden = state.mode !== "live";
    $("live-note").hidden = state.mode !== "live";
    $("run").textContent = state.mode === "live" ? "Generate live AI brief" : "Generate brief";
  };
  $("run").onclick = () => runBrief();
  $("thead").onclick = (e) => {
    const th = e.target.closest("th"); if (!th) return;
    const key = th.dataset.key;
    state.sort = { key, dir: state.sort.key === key ? -state.sort.dir : key === "name" || key === "region" ? 1 : -1 };
    renderTable();
  };
  $("tbody").onclick = (e) => { const tr = e.target.closest("tr"); if (tr) { state.focusId = tr.dataset.id; state.activeLocId = tr.dataset.id; select(tr.dataset.id); } };
  const pins = $("map");
  const bar = $("coverage-phone-bar");
  const touchHandled = bindNearestTap(pins, ".pin, .loc-marker", (p) => p.dataset.locId || p.dataset.id, (id) => {
    if (id) { hideTip(); openLocation(id); } else if (state.focusId) { clearFocus(); render(); }
  });
  bar.addEventListener("click", (e) => {
    const b = e.target.closest("[data-pb]");
    if (!b) return;
    if (b.dataset.pb === "route") suite?.toggleRouteStop(b.dataset.id);
    else if (b.dataset.pb === "brief") suite?.openBriefing(b.dataset.id, { returnTo: bar, fromMap: true });
    else { const id = state.focusId; clearFocus(); render(); document.querySelector('#pins .pin[data-id="' + id + '"], #pins [data-loc-id="' + id + '"]')?.focus({ preventScroll: true }); }
  });
  pins.addEventListener("click", (e) => {
    if (touchHandled(e)) return;
    const p = e.target.closest(".pin, .loc-marker");
    if (p) { hideTip(); openLocation(p.dataset.locId || p.dataset.id); }
    else if (state.focusId) { clearFocus(); render(); }
  });
  pins.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
    const p = e.target.closest(".pin, .loc-marker");
    if (p) { e.preventDefault(); openLocation(p.dataset.locId || p.dataset.id); }
  });
  $("coverage-focus-bar").addEventListener("click", (e) => { if (e.target.closest("[data-clear-focus]")) { clearFocus(); render(); } });
  $("panel").addEventListener("click", (e) => {
    const b = e.target.closest("[data-pick-loc], [data-show-locs]");
    if (!b) return;
    openLocation(b.dataset.pickLoc || b.dataset.showLocs);
    if (window.matchMedia("(max-width: 1100px)").matches) $("map-wrap").scrollIntoView({ block: "start" });
  });
  let lastWidth = 0;
  window.addEventListener("resize", () => {
    const w = $("map").clientWidth;
    if (w && w !== lastWidth) { lastWidth = w; if (state.focusId || state.filters.region !== "all") renderMap(); }
  });
  pins.addEventListener("pointermove", (e) => {
    const p = e.target.closest(".pin, .loc-marker");
    if (!p || (e.pointerType === "touch" && isPhone())) return hideTip();
    if (p.classList.contains("loc-sat")) return showSiteTip(p.dataset.locId, e);
    showTip(state.all.find((a) => a.id === (p.dataset.acctId || p.dataset.id)), e);
  });
  pins.addEventListener("pointerleave", hideTip);
  $("fleet-close").onclick = () => closeFleetDrawer();
  $("fleet-backdrop").onclick = () => closeFleetDrawer();
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && state.focusId && !state.fleetOpen && $("briefing").hidden && !$("view-coverage").hidden) { clearFocus(); render(); }
    if (e.key === "Escape" && state.fleetOpen) {
      e.preventDefault();
      closeFleetDrawer();
    }
  });
}

function openLocation(locId) {
  state.focusId = parentIdOf(locId);
  state.activeLocId = locId;
  select(state.focusId);
  if (isPhone()) { suite?.closeBriefing(); revealMapAndBar($("map-wrap"), $("coverage-phone-bar")); }
  else suite?.openBriefing(locId, { fromMap: true });
}

function clearFocus() {
  if (!state.focusId) return;
  state.focusId = null; state.activeLocId = null;
  suite?.closeBriefing();
}

// Satellites follow their parent's risk, equipment and search filters, but their own region.
function coverageView() {
  const eligible = filterAccounts(state.all, { ...state.filters, region: "all" });
  const region = state.filters.region;
  let view = locationView(eligible, { region, focusId: state.focusId });
  if (state.focusId && (!view.focus || !view.shown.some((l) => l.accountId === state.focusId))) {
    state.focusId = null; state.activeLocId = null;
    view = locationView(eligible, { region });
  }
  return view;
}

function select(id) {
  if (state.fleetOpen && id !== state.selectedId) closeFleetDrawer();
  state.selectedId = id;
  renderMap(); renderTable(); renderPanel();
}

function render() {
  const list = visible();
  renderKpis(list); renderMap(); renderLegend(); renderTable(); renderPanel();
  $("advisor-scope").textContent = list.length + " of " + state.all.length + " accounts in scope";
}

function renderKpis(list) {
  const k = summarize(list);
  const card = (cls, label, value, sub) => '<div class="kpi ' + cls + '"><div class="label">' + label + '</div><div class="value">' + value + '</div><div class="sub2">' + sub + "</div></div>";
  $("kpis").innerHTML =
    card("", "Accounts shown", k.accountsShown, "of " + state.all.length + " in territory") +
    card("k-gap", "Total Parts Opportunity", usdShort(k.totalWalletGap), usd(k.totalUpside) + " recoverable upside") +
    card("k-risk", "High-risk accounts", k.highRiskAccounts, "need action this week") +
    card("k-tix", "Open service tickets", k.openTickets, "across the slice") +
    card("k-pm", "Avg PM compliance", k.avgPmCompliance + "%", "scheduled maintenance on time");
}

function renderMap() {
  const list = visible(), ids = new Set(list.map((a) => a.id));
  const region = state.filters.region;
  const view = coverageView();
  const layout = (view.zoomed || view.focus) && view.shown.length ? layoutLocations(view, $("map").clientWidth, { activeId: state.activeLocId }) : null;
  document.querySelectorAll(".state").forEach((el) => {
    const r = STATE_REGION[el.dataset.st];
    el.classList.toggle("dim", region !== "all" && r !== region);
  });
  const svg = $("map");
  svg.classList.toggle("zoomed", Boolean(layout));
  applyFrame(svg, layout);
  keepMarkerFocus($("pins"), () => {
    if (layout) {
      const byId = new Map(state.all.map((a) => [a.id, a]));
      $("pins").innerHTML = locationLayerSvg(view, layout, { colorFor: (l) => colorFor(byId.get(l.accountId)), activeId: state.activeLocId });
      return;
    }
    svg.setAttribute("viewBox", "0 0 975 610");
    const ghosts = state.all.filter((a) => !ids.has(a.id)).map((a) => { const [x, y] = project(a.lat, a.lng); return '<circle class="ghost-pin" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="3.50"/>'; }).join("");
    const pins = [...list].sort((a, b) => b.walletGap - a.walletGap).map((a) => {
      const [x, y] = project(a.lat, a.lng);
      return '<circle class="pin' + (a.id === state.selectedId ? " selected" : "") + '" data-id="' + esc(a.id) + '" tabindex="0" role="button" aria-label="' + esc(a.name + ", " + a.city + ", " + a.state + ", corporate office") + '" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + radiusFor(a).toFixed(2) + '" fill="' + colorFor(a) + '"><title>' + esc(a.name) + "</title></circle>";
    }).join("");
    const sel = state.all.find((a) => a.id === state.selectedId);
    let ring = "";
    if (sel && ids.has(sel.id)) { const [x, y] = project(sel.lat, sel.lng); ring = '<circle class="ring" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (radiusFor(sel) + 5).toFixed(2) + '"/>'; }
    $("pins").innerHTML = ghosts + pins + ring;
  });
  $("map-empty").hidden = list.length > 0 || Boolean(layout);
  if (Boolean(layout) !== state.legendLoc) { state.legendLoc = Boolean(layout); renderLegend(); }
  const fb = $("coverage-focus-bar");
  const phone = isPhone();
  fb.hidden = !view.focus || phone;
  fb.innerHTML = phone ? "" : focusBarHtml(view, region, (l) => l.region);
  renderPhoneBar($("coverage-phone-bar"), $("coverage-phone-live"), phone ? phoneBar(view, { activeId: state.activeLocId, region, allowRoute: false, ytdLine: suite?.ytdLineFor(state.activeLocId || state.focusId) || "" }) : { text: "", html: "" });
  const lg = $("coverage-loc-legend");
  lg.hidden = !layout;
  lg.innerHTML = layout ? LEGEND_HTML + '<span class="hint">Satellite color reflects the parent account · tap a marker for details</span>' : "";

  const bar = $("coverage-zoom-bar");
  if (bar) {
    bar.hidden = region === "all";
    if (region !== "all") {
      bar.innerHTML = '<span><b>' + esc(region) + '</b> · ' + locationCountLabel(view.shown) + '</span>' +
        '<button type="button" class="ghost btn-sm" id="coverage-zoom-reset">Show all regions</button>';
      $("coverage-zoom-reset").onclick = () => { state.filters.region = "all"; $("f-region").value = "all"; render(); };
    }
  }
}

function renderLegend() {
  const gradient = (stops) => "linear-gradient(90deg," + [0, 0.5, 1].map((t) => ramp(stops, t)).join(",") + ")";
  const sizes = [state.maxGap * 0.15, state.maxGap * 0.5, state.maxGap].map((g) => { const r = 5 + Math.sqrt(g / state.maxGap) * 15; return '<i style="width:' + r * 1.2 + "px;height:" + r * 1.2 + 'px"></i>'; }).join("");
  let left;
  if (state.metric === "risk") left = ["high", "medium", "low"].map((t) => '<span class="item"><span class="dot" style="background:' + RISK_COLORS[t] + '"></span>' + t[0].toUpperCase() + t.slice(1) + " risk</span>").join("");
  else if (state.metric === "gap") left = '<span class="item">' + usdShort(state.minGap) + '<span class="bar" style="background:' + gradient(GAP_STOPS) + '"></span>' + usdShort(state.maxGap) + " Parts Opportunity</span>";
  else left = '<span class="item">0<span class="bar" style="background:' + gradient(TIX_STOPS) + '"></span>' + state.maxTix + "+ open tickets</span>";
  $("legend").innerHTML = left + ($("map").classList.contains("loc-mode") ? "" : '<span class="size">Pin size = Parts Opportunity ' + sizes + "</span>");
}

function showTip(a, e) {
  const t = $("tooltip");
  t.innerHTML = "<b>" + esc(a.name) + '</b><div class="tl">' + esc(a.city + ", " + a.state + " · " + a.region) + '</div>' +
    '<div class="row"><span>Risk</span><span class="risk ' + a.riskTier + '">' + a.riskTier + "</span></div>" +
    '<div class="row"><span>Parts Opportunity</span><b>' + usd(a.walletGap) + "</b></div>" +
    '<div class="row"><span>Parts capture</span><b>' + a.partsCapturePct + "%</b></div>" +
    '<div class="row"><span>Open tickets</span><b>' + a.openTickets + "</b></div>" +
    '<div class="row"><span></span><span class="tl">' + esc(openBreakdownLabel(a.openTickets)) + "</span></div>";
  placeTip(e);
}

function showSiteTip(locId, e) {
  const parent = state.all.find((a) => a.id === parentIdOf(locId));
  const s = parent && locationsFor(parent).find((l) => l.id === locId);
  if (!s) return hideTip();
  const row = (k, v) => '<div class="row"><span>' + k + "</span><b>" + esc(v) + "</b></div>";
  $("tooltip").innerHTML = "<b>" + esc(s.locationName) + '</b><div class="tl">Satellite location</div>' + row("Type", s.type) + row("City", s.city + ", " + s.state) + row("Parent account", parent.name);
  placeTip(e);
}

function placeTip(e) {
  const t = $("tooltip");
  t.hidden = false;
  const box = $("map-wrap").getBoundingClientRect();
  let x = e.clientX - box.left + 14, y = e.clientY - box.top + 14;
  if (x + t.offsetWidth > box.width - 6) x = e.clientX - box.left - t.offsetWidth - 14;
  if (y + t.offsetHeight > box.height - 6) y = e.clientY - box.top - t.offsetHeight - 14;
  t.style.left = Math.max(4, x) + "px"; t.style.top = Math.max(4, y) + "px";
}
const hideTip = () => { $("tooltip").hidden = true; };

function renderPanel() {
  const a = state.all.find((x) => x.id === state.selectedId);
  if (!a) { $("panel").innerHTML = '<p class="placeholder">Select an account.</p>'; return; }
  const total = a.fleetSize;
  const mix = EQUIPMENT.map((e) => '<i style="width:' + (a.equipment[e.key] / total) * 100 + "%;background:" + EQ_COLORS[e.key] + '" title="' + e.label + '"></i>').join("");
  const mixLegend = EQUIPMENT.map((e) => '<span><span style="color:' + EQ_COLORS[e.key] + '">●</span> ' + e.label + " <b>" + a.equipment[e.key] + "</b></span>").join("");
  const signals = signalList(a).map((s) => "<li>" + esc(s) + "</li>").join("");
  const inScope = visible().some((x) => x.id === a.id);
  const ticketsHref = triageTicketsUrl(a, "field-sales");
  $("panel").innerHTML =
    '<div><span class="risk ' + a.riskTier + '">' + a.riskTier + " risk · score " + a.riskScore.toFixed(0) + '</span><div class="pname" style="margin-top:8px">' + esc(a.name) + '</div><div class="ploc">' + esc(a.city + ", " + a.state + " · " + a.region) + " · " + locChip(a) + "</div></div>" +
    '<div class="pmetrics">' +
      m("Annual Parts Spend", usd(a.partsWallet)) + m("Parts Opportunity", usd(a.walletGap)) +
      m("12-mo upside", usd(a.upside)) +
      '<button type="button" class="m m-action" id="open-fleet" aria-haspopup="dialog" aria-controls="fleet-drawer" aria-expanded="' + (state.fleetOpen ? "true" : "false") + '"><div class="l">Fleet size</div><div class="v">' + a.fleetSize + ' units</div><div class="hint-inline">View roster</div></button>' +
      '<a class="m m-action m-ext" id="open-tickets" href="' + esc(ticketsHref) + '" target="_blank" rel="noopener noreferrer"><div class="l">Open tickets</div><div class="v">' + a.openTickets + ' <span class="ext" aria-hidden="true">↗</span></div><div class="hint-inline">Open Service Coordinator</div></a>' +
      m("PM compliance", a.pmCompliancePct + "%") + "</div>" +
    '<div class="open-breakdown" id="open-breakdown">Open tickets: ' + a.openTickets + ' · ' + esc(openBreakdownLabel(a.openTickets)) + ' in the Service Coordinator queue</div>' +
        '<div><h3>Parts capture ' + a.partsCapturePct + "% → target " + a.targetCapturePct + '%</h3><div class="bar-track"><div class="bar-fill" style="width:' + a.partsCapturePct + '%"></div><div class="bar-target" style="left:' + a.targetCapturePct + '%"></div></div></div>' +
    '<div><h3>Equipment mix</h3><div class="mix">' + mix + '</div><div class="mixlegend">' + mixLegend + "</div></div>" +
    '<div><h3>Risk signals · last visit ' + a.daysSinceVisit + " days ago</h3><ul class=\"signals\">" + signals + "</ul></div>" +
    '<div class="pnote">' + esc(a.note) + "</div>" +
    '<button type="button" class="primary" id="analyze-one"' + (inScope ? "" : " disabled") + ">Analyze this account in the brief</button>";
  $("analyze-one").onclick = () => { runBrief(a.id); $("advisor").scrollIntoView({ behavior: "smooth", block: "start" }); };
  $("open-fleet").onclick = () => openFleetDrawer(a);
  if (state.fleetOpen) fillFleetDrawer(a);
}
function locChip(a) {
  const n = satellitesFor(a).length;
  if (!n) return "";
  return state.focusId === a.id ? '<span class="loc-chip">' + n + ' satellites shown</span>'
    : '<button type="button" class="loc-chip" data-show-locs="' + esc(a.id) + '" aria-label="Show ' + n + ' satellite locations on the map">Show ' + n + ' satellites</button>';
}
const m = (l, v) => '<div class="m"><div class="l">' + l + '</div><div class="v">' + v + "</div></div>";

function openFleetDrawer(account) {
  state.fleetOpen = true;
  state.fleetReturnFocus = $("open-fleet");
  fillFleetDrawer(account);
  $("fleet-drawer").hidden = false;
  document.body.classList.add("drawer-open");
  const btn = $("open-fleet");
  if (btn) btn.setAttribute("aria-expanded", "true");
  $("fleet-close").focus();
}

function closeFleetDrawer() {
  if (!state.fleetOpen && $("fleet-drawer").hidden) return;
  state.fleetOpen = false;
  $("fleet-drawer").hidden = true;
  document.body.classList.remove("drawer-open");
  const btn = $("open-fleet");
  if (btn) btn.setAttribute("aria-expanded", "false");
  const back = state.fleetReturnFocus;
  state.fleetReturnFocus = null;
  if (back && document.contains(back)) back.focus();
}

function fillFleetDrawer(account) {
  const profile = buildFleetProfile(account);
  $("fleet-title").textContent = account.name + " · " + account.city + ", " + account.state;
  const rec = profile.publicRecord;
  const permits = rec.permits.map((p) => "<li><b>" + esc(p.name) + "</b><span>" + esc(p.agency + " · " + p.status + " · " + p.year) + "</span></li>").join("");
  const bids = rec.bids.map((b) => "<li><b>" + esc(b.name) + "</b><span>" + esc(b.agency + " · " + b.status + " · " + b.year) + "</span></li>").join("");
  const notes = rec.complianceNotes.map((n) => "<li>" + esc(n) + "</li>").join("");
  const units = profile.roster.map((u) => {
    const gpsClass = u.gps.live ? "gps live" : "gps exception";
    const pin = u.gps.lat == null
      ? '<div class="pin-preview muted">No pin · ' + esc(u.gps.preview) + "</div>"
      : '<div class="pin-preview"><span class="pin-dot" aria-hidden="true"></span><span>' + esc(u.gps.preview) + "</span></div>";
    return '<article class="unit">' +
      '<div class="unit-top"><div><div class="unit-id">' + esc(u.unitId) + '</div><div class="unit-name">' + esc(u.make + " " + u.model) + '</div></div>' +
      '<span class="' + gpsClass + '">' + esc(u.gps.label) + "</span></div>" +
      '<div class="unit-meta">' + esc(u.categoryLabel) + " · " + u.year + " · " + u.ageYears + " yr · " + u.hours.toLocaleString("en-US") + " hr</div>" +
      pin + "</article>";
  }).join("");
  $("fleet-body").innerHTML =
    '<p class="synth-banner">' + esc(profile.disclaimer) + "</p>" +
    '<div class="fleet-summary"><div><div class="l">Units</div><div class="v">' + profile.fleetSize + '</div></div>' +
    '<div><div class="l">Live GPS</div><div class="v">' + profile.liveCount + '</div></div>' +
    '<div><div class="l">Field exceptions</div><div class="v">' + profile.exceptionCount + "</div></div></div>" +
    '<section class="drawer-sec"><h3>Simulated public record on file</h3>' +
    '<dl class="record-grid"><div><dt>USDOT</dt><dd>' + esc(rec.usdot) + "</dd></div>" +
    "<div><dt>FMCSA profile</dt><dd>" + esc(rec.fmcsaProfileId) + "</dd></div>" +
    "<div><dt>Safety rating</dt><dd>" + esc(rec.safetyRating) + "</dd></div></dl>" +
    "<h4>Public permits</h4><ul class=\"record-list\">" + permits + "</ul>" +
    "<h4>Municipal bids</h4><ul class=\"record-list\">" + bids + "</ul>" +
    "<h4>Safety &amp; compliance notes</h4><ul class=\"record-notes\">" + notes + "</ul></section>" +
    '<section class="drawer-sec"><h3>Synthetic equipment roster</h3><div class="unit-list">' + units + "</div></section>";
}
function signalList(a) {
  const s = [];
  if (a.partsCapturePct < 60) s.push("Parts capture " + a.partsCapturePct + "% (" + usd(a.walletGap) + " Parts Opportunity)");
  if (a.pmCompliancePct < 65) s.push("PM compliance only " + a.pmCompliancePct + "%");
  if (a.openTickets >= 6) s.push(a.openTickets + " open service tickets");
  if (a.daysSinceVisit >= 45) s.push(a.daysSinceVisit + " days since last rep visit");
  return s.length ? s : ["No risk thresholds tripped"];
}

function renderTable() {
  const { key, dir } = state.sort;
  $("thead").innerHTML = COLS.map((c) => '<th data-key="' + c.key + '" class="' + (c.l ? "l " : "") + (c.key === key ? "sorted" : "") + '">' + c.label + (c.key === key ? (dir > 0 ? " ▲" : " ▼") : "") + "</th>").join("");
  const rows = [...visible()].sort((a, b) => (typeof a[key] === "string" ? a[key].localeCompare(b[key]) : a[key] - b[key]) * dir);
  $("tbody").innerHTML = rows.map((a) => '<tr data-id="' + esc(a.id) + '" class="' + (a.id === state.selectedId ? "selected" : "") + '">' + COLS.map((c) => '<td class="' + (c.l ? "l" : "") + '">' + c.fmt(a) + "</td>").join("") + "</tr>").join("") ||
    '<tr><td class="l" colspan="' + COLS.length + '">No accounts match these filters.</td></tr>';
}

async function runBrief(selectedId) {
  const list = visible();
  const btn = $("run");
  const out = $("brief");
  if (!list.length) { out.innerHTML = '<div class="error">No accounts match these filters. Loosen them and try again.</div>'; return; }
  const body = { mode: state.mode, accountIds: list.map((a) => a.id), focus: $("focus").value.trim() };
  if (selectedId) body.selectedId = selectedId;
  if (state.mode === "live") {
    body.provider = $("provider").value; body.apiKey = $("apikey").value.trim();
    if ($("model").value.trim()) body.model = $("model").value.trim();
    if (!body.apiKey) { out.innerHTML = '<div class="error">Enter your own API key to use Live AI mode, or switch back to Demo Mode ($0, no key).</div>'; return; }
  }
  btn.disabled = true; const label = btn.textContent; btn.innerHTML = '<span class="spinner"></span>Analyzing…';
  try {
    const res = await fetch("/api/analyze", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error?.message || "Request failed (" + res.status + ")");
    out.innerHTML = renderBrief(data.brief, data.meta);
  } catch (err) {
    out.innerHTML = '<div class="error">' + esc(err.message) + "</div>";
  } finally {
    btn.disabled = false; btn.textContent = label;
  }
}

function renderBrief(b, meta) {
  const chips = (l) => '<div class="chips">' + l.map((s) => '<span class="chip">' + esc(s) + "</span>").join("") + "</div>";
  const metaLine = '<span class="pill">' + (meta.mode === "live" ? "Live AI · " + esc(meta.provider) + " · " + esc(meta.model) : "Demo Mode · deterministic · $0") + "</span>" +
    '<span class="pill">' + meta.accountsAnalyzed + " accounts</span><span class='pill'>" + meta.latencyMs + " ms</span>" +
    (meta.mode === "live" ? '<span class="pill">' + meta.piiRedactions + " PII redactions</span>" : "");
  const pri = b.topPriorities.map((p) =>
    '<div class="bcard"><div class="top"><div><div class="rank">#' + p.rank + ' PRIORITY</div><div class="nm">' + esc(p.name) + '</div><div class="loc">' + esc(p.city + ", " + p.state + " · " + p.region) + ' · <span class="risk ' + p.riskTier + '">' + p.riskTier + '</span></div></div><div class="usd">' + usd(p.upside) + "<small>12-mo upside</small></div></div>" +
    chips(p.signals) + "<p><b>Why:</b> " + esc(p.rationale) + "</p><p><b>Next step:</b> " + esc(p.nextStep) + "</p></div>").join("");
  const plays = b.recoveryPlays.map((p) => '<div class="bcard"><div class="nm">' + esc(p.title) + "</div>" + (p.metric ? '<div class="metric">' + esc(p.metric) + "</div>" : "") + "<p>" + esc(p.detail) + "</p></div>").join("");
  const days = b.weeklyPlan.map((d) =>
    '<div class="bcard day"><div class="dn">' + esc(d.day) + '</div><div class="focus">' + esc(d.focus) + "</div>" + (d.driveMiles ? '<div class="miles">≈ ' + d.driveMiles + " mi between stops</div>" : '<div class="miles">Office day</div>') +
    "<ul>" + d.actions.map((a) => "<li>" + esc(a) + "</li>").join("") + "</ul></div>").join("");
  const focus = b.accountFocus ? '<div class="bsec"><h3>Account focus · ' + esc(b.accountFocus.name) + '</h3><div class="bcard"><div class="top"><div class="nm">' + esc(b.accountFocus.city + ", " + b.accountFocus.state) + '</div><div class="usd">' + usd(b.accountFocus.upside) + "<small>12-mo upside</small></div></div>" + chips(b.accountFocus.signals) +
    "<p><b>Next step:</b> " + esc(b.accountFocus.nextStep) + "</p>" + (b.accountFocus.versusRegion ? "<p>" + esc(b.accountFocus.versusRegion) + "</p>" : "") + "</div></div>" : "";
  return '<div class="brief-title">' + esc(b.title) + '</div><div class="brief-summary">' + esc(b.headline || b.summary) + '</div><div class="brief-meta">' + metaLine + "</div>" +
    '<div class="bsec"><h3>Top 3 priority accounts</h3><div class="cards3">' + pri + "</div></div>" + focus +
    '<div class="bsec"><h3>Parts &amp; PM recovery plays</h3><div class="cards2">' + plays + "</div></div>" +
    '<div class="bsec"><h3>Suggested weekly field route</h3><div class="days">' + days + "</div></div>" +
    '<div class="bsec"><h3>Executive risk callouts</h3><ul class="callouts">' + b.executiveCallouts.map((c) => "<li>" + esc(c) + "</li>").join("") + "</ul></div>";
}

init().catch((err) => { document.body.insertAdjacentHTML("afterbegin", '<div class="error" style="margin:16px">Failed to load: ' + esc(err.message) + "</div>"); });

// Site emblem back-home button: keep sticky offsets in sync, and if the emblem cannot load,
// swap the broken image for its alt text so the link stays a legible button.
(() => {
  const header = document.querySelector("header");
  if (header) {
    const sync = () => document.documentElement.style.setProperty("--site-header-h", header.offsetHeight + "px");
    sync();
    if ("ResizeObserver" in window) new ResizeObserver(sync).observe(header);
    else window.addEventListener("resize", sync);
  }
  const img = document.querySelector("img.site-emblem");
  if (!img) return;
  const fallback = () => {
    const link = img.closest("a.site-emblem-link");
    if (!link || link.classList.contains("site-emblem-fallback")) return;
    const text = document.createElement("span");
    text.className = "site-emblem-fallback-text";
    text.textContent = img.getAttribute("alt") || "";
    img.replaceWith(text);
    link.classList.add("site-emblem-fallback");
  };
  img.addEventListener("error", fallback);
  if (img.complete && img.naturalWidth === 0) fallback();
})();
