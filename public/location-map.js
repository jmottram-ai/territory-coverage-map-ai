// Shared markup for the location layer on the Coverage and Route Planner maps.
// Corporate offices are solid circles; satellites are hollow diamonds.

import { project } from "./projection.js";
import { haversineMiles } from "./crm.js";
import { viewBoxString, shortCustomerName } from "./briefing.js";
import { locationViewBox, spreadMarkers, placeLabels, locationAriaLabel, locationsFor } from "./locations.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const f = (n) => n.toFixed(2);
const diamond = (x, y, r) => [[x, y - r], [x + r, y], [x, y + r], [x - r, y]].map((p) => f(p[0]) + "," + f(p[1])).join(" ");

export const MARKER_SPACING_PX = { phone: 22, desktop: 28 };

/** Lay out markers for a location view. extra: route stops that must stay on the map. */
export function layoutLocations(view, clientWidth, { extra = [], stops = [], activeId = null } = {}) {
  const cw = clientWidth || 975;
  const phone = cw < 560;
  const ids = new Set(view.shown.map((l) => l.id));
  const locs = [...view.shown, ...extra.filter((l) => !ids.has(l.id))];
  const base = view.zoomed ? view.shown : locs.filter((l) => l.accountId === view.focus?.id);
  let vb = locationViewBox(base, project, cw);
  if (!vb) return null;
  const clipped = extra.some((l) => { const [x, y] = project(l.lat, l.lng); return x < vb.x || x > vb.x + vb.w || y < vb.y || y > vb.y + vb.h; });
  if (clipped) vb = locationViewBox([...base, ...extra], project, cw);
  const u = vb.w / cw;
  const spacing = (phone ? MARKER_SPACING_PX.phone : MARKER_SPACING_PX.desktop) * u;
  const stopIdx = new Map(stops.map((s, i) => [s.id, i]));
  const inside = (x, y) => x >= vb.x && x <= vb.x + vb.w && y >= vb.y && y <= vb.y + vb.h;

  const items = [];
  for (const l of locs) {
    const [x, y] = project(l.lat, l.lng);
    if (!inside(x, y)) continue;
    const stop = stopIdx.has(l.id) ? stopIdx.get(l.id) : -1;
    const sat = l.kind === "satellite";
    const dim = view.isDimmed(l) && stop < 0;
    const r = (stop >= 0 ? (sat ? 11 : 9.5) : sat ? (phone ? 7 : 8) : (phone ? 6.5 : 8)) * u;
    let label = "", priority = 9;
    if (!dim) {
      if (view.focus) { label = sat ? (phone ? l.city : l.locationName) : l.city + " HQ"; priority = sat ? 2 : 1; }
      else if (!sat) { label = phone ? l.city : shortCustomerName(l.parentName); priority = 3; }
      else if (!phone) { label = l.city; priority = 5; }
      if (stop >= 0) { priority = 1; if (!label) label = l.city; }
      if (l.id === activeId) priority = 0;
    }
    items.push({ id: l.id, loc: l, x, y, r, stop, sat, dim, label, priority });
  }
  const markers = spreadMarkers(items, spacing, vb, 13 * u);
  const labels = placeLabels(markers, { vb, fontSize: (phone ? 11 : 12) * u, gap: 4 * u });
  return { vb, u, spacing, markers, labels, phone };
}

/** Apply (or clear) the frame for a location layout. */
export function applyFrame(svg, layout) {
  const wrap = svg.parentElement;
  svg.classList.toggle("loc-mode", Boolean(layout));
  if (layout) {
    svg.setAttribute("viewBox", viewBoxString(layout.vb));
    const ar = layout.vb.w + " / " + layout.vb.h;
    wrap.style.aspectRatio = ar; svg.style.aspectRatio = ar;
  } else {
    wrap.style.aspectRatio = ""; svg.style.aspectRatio = "";
  }
}

export function locationLayerSvg(view, layout, { colorFor = () => "#60a5fa", activeId = null, stops = [], route = false } = {}) {
  const { markers, labels, u } = layout;
  const pos = new Map(markers.map((m) => [m.id, m]));
  let under = "";
  if (view.focus) {
    const [hx, hy] = pos.has(view.focus.id) ? [pos.get(view.focus.id).x, pos.get(view.focus.id).y] : project(view.focus.lat, view.focus.lng);
    under += markers.filter((m) => m.sat && m.loc.accountId === view.focus.id)
      .map((m) => '<line class="loc-spoke" x1="' + f(hx) + '" y1="' + f(hy) + '" x2="' + f(m.x) + '" y2="' + f(m.y) + '"/>').join("");
  }
  under += markers.filter((m) => Math.hypot(m.x - m.tx, m.y - m.ty) > 4 * u)
    .map((m) => '<line class="loc-leader' + (m.dim ? " dimmed" : "") + '" x1="' + f(m.tx) + '" y1="' + f(m.ty) + '" x2="' + f(m.x) + '" y2="' + f(m.y) + '"/>').join("");
  if (stops.length >= 2) {
    under += '<polyline class="route-line" points="' + stops.map((s) => { const m = pos.get(s.id); const p = m ? [m.x, m.y] : project(s.lat, s.lng); return f(p[0]) + "," + f(p[1]); }).join(" ") + '"/>';
  }
  const rank = (m) => (m.stop >= 0 ? 3 : m.dim ? 0 : m.sat ? 1 : 2);
  const hit = layout.spacing / 2;
  const body = [...markers].sort((a, b) => rank(a) - rank(b)).map((m) => {
    const l = m.loc, color = colorFor(l);
    const cls = ["loc-marker", m.sat ? "loc-sat" : "loc-corp"];
    if (m.dim) cls.push("dimmed");
    if (l.id === activeId) cls.push("active");
    if (m.stop >= 0) cls.push("route-stop-g");
    if (route && l.crmStatus === "new") cls.push("prospect");
    const attrs = ' data-loc-id="' + esc(l.id) + '" data-acct-id="' + esc(l.accountId) + '"' + (route ? ' data-cust-id="' + esc(l.id) + '"' + (m.stop >= 0 ? ' data-route-id="' + esc(l.id) + '"' : "") : "");
    const name = locationAriaLabel(l) + (m.stop >= 0 ? ", route stop " + (m.stop + 1) : "");
    const fill = m.stop >= 0 ? "#2563EB" : m.sat ? "#0a1326" : color;
    const stroke = m.stop >= 0 || !m.sat ? "#fff" : color;
    const style = ' class="loc-shape" fill="' + fill + '" stroke="' + stroke + '"';
    const shape = m.sat ? '<polygon points="' + diamond(m.x, m.y, m.r) + '"' + style + "/>" : '<circle cx="' + f(m.x) + '" cy="' + f(m.y) + '" r="' + f(m.r) + '"' + style + "/>";
    const inner = m.stop >= 0
      ? '<text class="route-stop-lbl" x="' + f(m.x) + '" y="' + f(m.y) + '" style="font-size:' + f(10.5 * u) + 'px">' + (m.stop + 1) + "</text>"
      : m.sat ? '<circle class="loc-core" cx="' + f(m.x) + '" cy="' + f(m.y) + '" r="' + f(2.2 * u) + '" fill="' + color + '"/>' : "";
    const halo = '<circle class="loc-halo" cx="' + f(m.x) + '" cy="' + f(m.y) + '" r="' + f(m.r + 3.5 * u) + '"/>';
    const tip = m.sat ? l.locationName + " · " + l.type + " · " + l.city + ", " + l.state + " · " + l.parentName : l.parentName + " · Corporate office · " + l.city + ", " + l.state;
    return '<g class="' + cls.join(" ") + '"' + attrs + ' tabindex="0" role="button" aria-label="' + esc(name) + '"><title>' + esc(tip) + "</title>" +
      '<circle class="dot-hit" cx="' + f(m.x) + '" cy="' + f(m.y) + '" r="' + f(hit) + '"/>' + halo + shape + inner + "</g>";
  }).join("");
  const text = labels.map((l) => '<text class="cust-label loc-label' + (l.priority <= 1 ? " selected" : l.priority === 5 ? " minor" : "") + '" x="' + f(l.x) + '" y="' + f(l.y) + '" text-anchor="' + l.anchor + '" font-size="' + f(l.fontSize) + '" style="stroke-width:' + f(3 * u) + 'px">' + esc(l.text) + "</text>").join("");
  return under + body + text;
}

export const LEGEND_HTML = '<span class="loc-key"><i class="key-corp" aria-hidden="true"></i>Corporate office</span><span class="loc-key"><i class="key-sat" aria-hidden="true"></i>Satellite location</span>';

/** Focus strip shown above the map while a customer is selected. */
export function focusBarHtml(view, region, regionOf) {
  if (!view.focus) return "";
  const n = view.focusSatelliteCount;
  const count = n ? n + " satellite location" + (n === 1 ? "" : "s") : "No satellite locations on file";
  let note = "";
  if (view.outsideCount) {
    const where = [...new Set(view.outside.map(regionOf))].join(", ");
    note += '<span class="loc-outside">' + esc(view.outsideNote) + " (" + esc(where) + ")</span>";
  }
  if (view.corpOutside) note += '<span class="loc-outside">Corporate office is in ' + esc(view.focus.city + ", " + view.focus.state) + ", outside " + esc(region) + "</span>";
  return '<div class="loc-focus-text"><b>' + esc(view.focus.name) + "</b> · " + count + note + '</div><button type="button" class="ghost btn-sm" data-clear-focus>Clear customer</button>';
}

/** Details for one satellite. */
export function siteCardHtml(site, parent, { territory = false } = {}) {
  const miles = haversineMiles(parent.lat, parent.lng, site.lat, site.lng);
  const row = (k, v) => "<div><dt>" + k + "</dt><dd>" + esc(v) + "</dd></div>";
  return '<section class="loc-card" aria-label="Selected satellite location"><div class="loc-kicker"><i class="key-sat" aria-hidden="true"></i>Satellite location</div>' +
    '<div class="loc-card-name">' + esc(site.locationName) + "</div><dl>" +
    row("Type", site.type) + row("City", site.city + ", " + site.state) + row("Parent account", parent.name) +
    row(territory ? "Territory" : "Region", territory ? site.branchTerritory : site.region) +
    row("From HQ", "≈ " + miles + " mi") + row("Phone", site.phone) + row("Address", site.address) +
    '</dl><p class="hint">Revenue, tickets and quotes below are for the whole account.</p></section>';
}

/** List of every location for an account. */
export function siteListHtml(account, { activeId = null, routeIds = null, region = "all", regionOf = (l) => l.region } = {}) {
  const locs = locationsFor(account);
  if (locs.length < 2) return "";
  return '<ul class="loc-list">' + locs.map((l) => {
    const sat = l.kind === "satellite";
    const idx = routeIds ? routeIds.indexOf(l.id) : -1;
    const out = region !== "all" && regionOf(l) !== region;
    const sub = l.city + ", " + l.state + (sat ? " · ≈ " + haversineMiles(account.lat, account.lng, l.lat, l.lng) + " mi" : "") + (out ? " · outside " + region : "");
    return '<li class="' + (l.id === activeId ? "active" : "") + '"><button type="button" class="loc-pick" data-pick-loc="' + esc(l.id) + '"><i class="' + (sat ? "key-sat" : "key-corp") + '" aria-hidden="true"></i><span><b>' + esc(l.locationName) + "</b><small>" + esc(sub) + "</small></span></button>" +
      (routeIds ? '<button type="button" class="btn-outline btn-sm loc-route' + (idx >= 0 ? " on" : "") + '" data-route-loc="' + esc(l.id) + '" aria-pressed="' + (idx >= 0) + '" aria-label="' + esc((idx >= 0 ? "Remove " : "Add ") + l.locationName + (idx >= 0 ? " from route" : " to route")) + '">' + (idx >= 0 ? "✓ Stop " + (idx + 1) : "+ Route") + "</button>" : "") + "</li>";
  }).join("") + "</ul>";
}

/** Re-render without dropping keyboard focus from a marker. */
export function keepMarkerFocus(layer, fn) {
  const el = document.activeElement;
  const id = el && layer.contains(el) ? el.getAttribute("data-loc-id") || el.getAttribute("data-cust-id") || el.getAttribute("data-id") : null;
  fn();
  if (!id) return;
  const q = CSS.escape(id);
  layer.querySelector('[tabindex][data-loc-id="' + q + '"],[tabindex][data-cust-id="' + q + '"],[tabindex][data-id="' + q + '"]')?.focus({ preventScroll: true });
}
