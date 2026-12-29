// Arrival on a CRM deep link (?view=crm&account=<id>): if the customer's record starts below
// the first screen, bring it into view once.
const GAP = 12;
const SETTLE_MS = 5000;
const USER_EVENTS = ["wheel", "touchstart", "touchmove", "pointerdown", "mousedown", "keydown"];

/** True only when the link itself names view=crm and the account the app actually opened. */
export function isCrmArrival(search, openedId) {
  if (!openedId) return false;
  const q = new URLSearchParams(search || "");
  const norm = (k) => (q.get(k) || "").trim().toLowerCase();
  return norm("view") === "crm" && norm("account") === openedId;
}

/** Bottom edge of whatever stays pinned to the top of the screen once the page has scrolled. */
export function pinnedTopInset(bars, viewportHeight) {
  let inset = 0;
  const pinned = bars
    .filter((b) => (b.position === "fixed" || b.position === "sticky") && Number.isFinite(b.top) &&
      b.height > 0 && b.height < viewportHeight / 2)
    .sort((a, b) => a.top - b.top);
  for (const b of pinned) {
    // Count bars at the top edge and any stacked directly beneath them, such as the view tabs.
    if (b.top > Math.max(inset + 2, viewportHeight / 4)) continue;
    inset = Math.max(inset, b.top + b.height);
  }
  return inset;
}

export function arrivalScrollTop(panelTop, scrollY, inset) {
  return Math.max(0, Math.round(panelTop + scrollY - inset - GAP));
}

/** The record needs a jump when its heading is not fully inside the first screen. */
export function startsBelowFold(headingBottom, viewportHeight) {
  return headingBottom > viewportHeight;
}

function measureInset(win) {
  const doc = win.document;
  const els = [...doc.body.children, ...doc.querySelectorAll("body > * > *, header, header *, nav")];
  return pinnedTopInset(els.map((el) => {
    const cs = win.getComputedStyle(el);
    if (cs.position !== "fixed" && cs.position !== "sticky") return {};
    return { position: cs.position, top: parseFloat(cs.top), height: el.getBoundingClientRect().height };
  }), win.innerHeight);
}

/** Resolves once the page, its fonts and the first layout pass are done. */
function whenSettled(win, fn) {
  const loaded = win.document.readyState === "complete" ? Promise.resolve()
    : new Promise((r) => win.addEventListener("load", r, { once: true }));
  return loaded.then(() => win.document.fonts?.ready).then(() => win.requestAnimationFrame(() => win.requestAnimationFrame(fn)));
}

/** Call before data loads, so scrolling or tapping during the load cancels the jump. */
export function watchCrmArrival(win = window) {
  const { search, hash } = win.location;
  const q = new URLSearchParams(search);
  const nav = win.performance?.getEntriesByType?.("navigation")[0];
  if (!q.get("account") || (q.get("view") || "").trim().toLowerCase() !== "crm" || hash ||
      nav?.type === "back_forward") return () => {};

  let done = false;
  const observers = [];
  const stop = () => {
    done = true;
    observers.forEach((o) => o.disconnect());
    for (const e of USER_EVENTS) win.removeEventListener(e, stop, true);
  };
  for (const e of USER_EVENTS) win.addEventListener(e, stop, { capture: true, passive: true });

  return function arrive(openedId) {
    const doc = win.document;
    const panel = doc.getElementById("crm-panel");
    const heading = () => panel?.querySelector("h2");
    if (done || !isCrmArrival(search, openedId) || !heading()) return stop();
    const name = heading().textContent;
    let jumped = false;
    const settle = () => {
      if (done) return;
      const h = heading();
      if (!h || h.textContent !== name || !panel.getClientRects().length) return stop();
      if (!jumped) {
        if (win.scrollY > 0 || (doc.activeElement && doc.activeElement !== doc.body)) return stop();
        if (!startsBelowFold(h.getBoundingClientRect().bottom, win.innerHeight)) return;
        jumped = true;
      }
      const top = arrivalScrollTop(panel.getBoundingClientRect().top, win.scrollY, measureInset(win));
      // Always an instant jump: nothing animates, with or without reduced motion.
      if (Math.abs(top - win.scrollY) > 1) win.scrollTo({ top, left: 0, behavior: "instant" });
      if (doc.activeElement !== h) {
        h.setAttribute("tabindex", "-1");
        h.style.outline = "none"; // A heading, not a control.
        h.focus({ preventScroll: true });
      }
    };
    return whenSettled(win, () => {
      settle();
      if (done) return;
      // Re-check, and hold the record in place, while late content above it settles.
      if (win.ResizeObserver) {
        const ro = new win.ResizeObserver(settle);
        ro.observe(doc.body);
        for (const el of doc.querySelectorAll("header, .brand-lockup, nav")) ro.observe(el);
        observers.push(ro);
      }
      if (win.MutationObserver) {
        const mo = new win.MutationObserver(settle);
        mo.observe(panel, { childList: true });
        observers.push(mo);
      }
      win.setTimeout(stop, SETTLE_MS);
    });
  };
}
