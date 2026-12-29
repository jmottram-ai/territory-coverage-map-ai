// Phone arrival on a CRM deep link (?view=crm&account=<id>): bring the customer's record into view once.
export const PHONE_QUERY = "(max-width: 760px)";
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
  for (const b of bars) {
    if (b.position !== "fixed" && b.position !== "sticky") continue;
    if (!Number.isFinite(b.top) || b.height <= 0 || b.top > viewportHeight / 3) continue;
    inset = Math.max(inset, b.top + b.height);
  }
  return inset;
}

export function arrivalScrollTop(panelTop, scrollY, inset) {
  return Math.max(0, Math.round(panelTop + scrollY - inset - GAP));
}

function measureInset(win) {
  const doc = win.document;
  const els = [...doc.body.children, ...doc.querySelectorAll("header, header *, nav")];
  return pinnedTopInset(els.map((el) => {
    const cs = win.getComputedStyle(el);
    if (cs.position !== "fixed" && cs.position !== "sticky") return {};
    return { position: cs.position, top: parseFloat(cs.top), height: el.getBoundingClientRect().height };
  }), win.innerHeight);
}

/** Call before data loads, so scrolling or tapping during the load cancels the jump. */
export function watchCrmArrival(win = window) {
  const { search, hash } = win.location;
  const q = new URLSearchParams(search);
  const nav = win.performance?.getEntriesByType?.("navigation")[0];
  if (!q.get("account") || (q.get("view") || "").trim().toLowerCase() !== "crm" || hash ||
      nav?.type === "back_forward" || !win.matchMedia(PHONE_QUERY).matches) return () => {};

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
    if (done || !isCrmArrival(search, openedId) || !heading() || !panel.getClientRects().length ||
        !win.matchMedia(PHONE_QUERY).matches || win.scrollY > 0 ||
        (doc.activeElement && doc.activeElement !== doc.body)) return stop();
    const name = heading().textContent;
    const settle = () => {
      if (done) return;
      const h = heading();
      if (!h || h.textContent !== name || !panel.getClientRects().length) return stop();
      const top = arrivalScrollTop(panel.getBoundingClientRect().top, win.scrollY, measureInset(win));
      // Always an instant jump: nothing animates, with or without reduced motion.
      if (Math.abs(top - win.scrollY) > 1) win.scrollTo({ top, left: 0, behavior: "instant" });
      if (doc.activeElement !== h) {
        h.setAttribute("tabindex", "-1");
        h.style.outline = "none"; // A heading, not a control.
        h.focus({ preventScroll: true });
      }
    };
    settle();
    // Hold the record in place while late content above it settles.
    if (win.ResizeObserver) {
      const ro = new win.ResizeObserver(settle);
      ro.observe(doc.body);
      for (const el of doc.querySelectorAll("header, .brand-lockup")) ro.observe(el);
      observers.push(ro);
    }
    if (win.MutationObserver) {
      const mo = new win.MutationObserver(settle);
      mo.observe(panel, { childList: true });
      observers.push(mo);
    }
    doc.fonts?.ready.then(settle);
    win.setTimeout(stop, SETTLE_MS);
  };
}
