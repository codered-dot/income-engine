/**
 * The small browser scripts the static site ships. No framework, no external
 * request, no tracking. `fresh.js` repeats the freshness rules in the browser
 * so a page left open, or a snapshot that stopped updating, turns stale on its
 * own instead of showing an old "up" as fresh.
 */

export const freshScript = `(function () {
  var DAY = 86400000;
  function pad(n) { return n < 10 ? "0" + n : "" + n; }
  function fmt(ms) {
    var d = new Date(ms);
    return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()) + " " + pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()) + " UTC";
  }
  function ago(diff) {
    if (diff < 60000) return "just now";
    var m = Math.round(diff / 60000);
    if (m < 60) return m + " min ago";
    var h = Math.round(m / 60);
    if (h < 24) return h + " h ago";
    return Math.round(h / 24) + " d ago";
  }
  var now = Date.now();
  var times = document.querySelectorAll("time[data-ts]");
  for (var i = 0; i < times.length; i++) {
    var ts = Number(times[i].getAttribute("data-ts"));
    if (ts > 0) times[i].textContent = fmt(ts) + " (" + ago(now - ts) + ")";
  }
  var existing = document.getElementById("fresh-banner");
  if (existing && !existing.hidden) return;
  var body = document.body;
  if (!body) return;
  var checkedAt = Number(body.getAttribute("data-checked-at") || 0);
  if (!checkedAt) return;
  var staleAfter = Number(body.getAttribute("data-stale-after") || 0);
  var runAt = Number(body.getAttribute("data-run-at") || 0);
  var runOk = body.getAttribute("data-run-ok") !== "0";
  var runStaleAfter = Number(body.getAttribute("data-run-stale-after") || 0);
  var late = staleAfter > 0 && now - checkedAt > staleAfter;
  var runLate = runAt > 0 && runStaleAfter > 0 && now - runAt > runStaleAfter;
  var failed = runAt > 0 && !runOk && runAt >= checkedAt;
  if (!(late || runLate || failed)) return;
  document.documentElement.setAttribute("data-stale", "1");
  var banner = document.getElementById("stale-now");
  if (banner) {
    var text = "This result is old. Last checked " + fmt(checkedAt) + " (" + ago(now - checkedAt) + "). ";
    if (failed) text += "The last scheduled check failed at " + fmt(runAt) + ". ";
    else if (runLate) text += "The scheduled runner has not reported since " + fmt(runAt) + ". ";
    else text += "The scheduled check has not reported since " + fmt(checkedAt) + ". ";
    text += "This page does not show it as fresh.";
    var span = banner.querySelector("[data-stale-text]");
    if (span) span.textContent = text; else banner.textContent = text;
    banner.hidden = false;
    banner.removeAttribute("hidden");
  }
  var pill = document.getElementById("state-pill");
  if (pill) { pill.className = "pill stale"; pill.textContent = "Stale"; }
})();
`;

export const startScript = `(function () {
  var input = document.getElementById("watch-url");
  var link = document.getElementById("watch-start");
  if (!input || !link) return;
  var base = link.getAttribute("href");
  function sync() {
    var value = (input.value || "").trim();
    if (!value) { link.href = base; return; }
    if (!/^https?:\\/\\//i.test(value)) value = "https://" + value;
    link.href = base + (base.indexOf("?") === -1 ? "?" : "&") + "url=" + encodeURIComponent(value);
  }
  input.addEventListener("input", sync);
  input.addEventListener("change", sync);
  input.addEventListener("keydown", function (event) {
    if (event.key === "Enter") { event.preventDefault(); sync(); link.click(); }
  });
})();
`;

export const welcomeScript = `(function () {
  var input = document.getElementById("session-input");
  var link = document.getElementById("claim-link");
  var shown = document.getElementById("session-id");
  var missing = document.getElementById("no-session");
  if (!input || !link) return;
  var base = link.getAttribute("href");
  function sync() {
    var value = (input.value || "").trim();
    if (shown) shown.textContent = value || "not filled in yet";
    if (missing) missing.hidden = Boolean(value);
    link.href = value ? base + (base.indexOf("?") === -1 ? "?" : "&") + "session=" + encodeURIComponent(value) : base;
  }
  try {
    var params = new URLSearchParams(window.location.search);
    var fromUrl = params.get("session_id");
    if (fromUrl) input.value = fromUrl;
  } catch (error) {
    // an old browser without URLSearchParams: the field still works by hand
  }
  input.addEventListener("input", sync);
  input.addEventListener("change", sync);
  sync();
})();
`;
