// Suite bar and ?from= handoff banner. The Worker fills in the banner; this file handles the rest.
(function () {
  var top = document.getElementById("suiteTop");
  if (!top) return;
  var bar = document.getElementById("suiteHandoff");

  // The briefing panel starts below the header, which sits lower while the bar is on screen.
  var header = document.querySelector("header.topbar");
  function place() {
    var extra = Math.max(0, Math.round(top.offsetHeight - window.scrollY));
    document.documentElement.style.setProperty("--suite-offset", extra + "px");
  }
  if (header) {
    place();
    window.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
  }

  if (!bar) return;
  document.getElementById("suiteDismiss").addEventListener("click", function () {
    bar.remove();
    var params = new URLSearchParams(location.search);
    params.delete("from");
    var q = params.toString();
    try { history.replaceState(history.state, "", location.pathname + (q ? "?" + q : "") + location.hash); } catch (e) {}
    if (header) place();
    var next = top.querySelector("a");
    if (next) next.focus({ preventScroll: true });
  });
})();
