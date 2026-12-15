import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { freshScript, startScript, welcomeScript } from "./client-fresh.mjs";
import { freshnessFor, badgeStateOf, historyStats } from "./snapshot.mjs";
import { PLANS, SOLD_PLAN_ORDER, planForOwner, proBuyLink } from "./plans.mjs";
import { RUN_STALE_AFTER_MS, staleAfterMs, pricePromise } from "./limits.mjs";
import { esc, fmtAgo, fmtDay, fmtUtc, hostOf, percent, plural } from "./text.mjs";
import { issueFormUrl, siteUrl, statusPageUrl } from "./store.mjs";

/**
 * The static site: plain HTML, one small CSS block, three tiny scripts.
 * Everything is built from the committed JSON. Links are relative, so the
 * site works at /watch/ on the shared Pages site and from any local folder.
 */

export const PRODUCT = "Codered Watch";

const CSS = `
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;color-scheme:dark}
body{margin:0;font:16px/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;background:#0b1016;color:#e7eef7}
a{color:#7cc4ff;text-decoration:none}
a:hover{text-decoration:underline}
.wrap{max-width:900px;margin:0 auto;padding:0 20px}
header.site{border-bottom:1px solid #1c2634;background:#0b1016}
header.site .wrap{display:flex;align-items:center;gap:18px;flex-wrap:wrap;padding:14px 20px}
.brand{font-weight:700;letter-spacing:-.01em;color:#fff;font-size:17px}
.brand span{color:#ff5b5b}
header.site nav{display:flex;gap:16px;align-items:center;margin-left:auto;flex-wrap:wrap;font-size:14px}
main{padding:8px 0 12px}
h1{font-size:32px;line-height:1.15;margin:26px 0 10px;letter-spacing:-.02em}
h2{font-size:21px;margin:30px 0 10px;letter-spacing:-.01em}
h3{font-size:16px;margin:18px 0 6px}
p{margin:10px 0}
.lead{font-size:18px;line-height:1.5;color:#c9d8e8;max-width:70ch}
.muted{color:#93a4b8}
.small{font-size:13px}
.kicker{font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#93a4b8;font-weight:700;margin:22px 0 0}
.grid{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));margin:18px 0}
.card{background:#111a24;border:1px solid #1e2a38;border-radius:12px;padding:16px}
.card h3{margin-top:0}
.card p:last-child{margin-bottom:0}
.pill{display:inline-block;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:700;letter-spacing:.02em}
.pill.up{background:#0e3a2b;color:#5ce2ae}
.pill.down{background:#3d1620;color:#ff8f8f}
.pill.stale{background:#3a3013;color:#ffd479}
.pill.waiting{background:#1d2735;color:#a9bacd}
table{width:100%;border-collapse:collapse;font-size:14px}
th,td{text-align:left;padding:7px 8px;border-bottom:1px solid #1c2634;vertical-align:top}
th{color:#93a4b8;font-weight:600;font-size:12px;text-transform:uppercase;letter-spacing:.04em}
label{display:block;font-size:13px;font-weight:600;margin-bottom:5px;color:#c3d2e2}
input{width:100%;padding:10px 12px;border-radius:8px;border:1px solid #26364a;background:#0d1520;color:#e7eef7;font:inherit}
input:focus{outline:2px solid #2a6ea8;outline-offset:1px}
.btn{display:inline-block;font-weight:700;padding:10px 16px;border-radius:8px;border:1px solid #2b6ea8;background:#1d7fd4;color:#fff;white-space:nowrap}
.btn:hover{text-decoration:none;background:#2689dd}
.btn.ghost{background:#16222f;border-color:#2a3a4d;color:#d7e3f0}
.row{display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap;margin:18px 0}
.row input{flex:1 1 280px}
.spread{display:flex;gap:12px;justify-content:space-between;align-items:flex-start;flex-wrap:wrap}
.notice{border:1px solid #2c4a63;background:#10202c;border-radius:10px;padding:10px 14px;margin:14px 0}
.notice.ok{border-color:#1d5a44;background:#0d2419;color:#b6f4d6}
.stale-banner{border:1px solid #6d4b16;background:#2a1f0b;color:#ffd479;border-radius:10px;padding:11px 14px;margin:14px 0;font-weight:600}
.notice.stale{border-color:#6d4b16;background:#2a1f0b;color:#ffd479}
.spark{display:block;width:100%;background:#0d1520;border-radius:8px;padding:6px;border:1px solid #1e2a38}
.dots{display:flex;gap:3px;flex-wrap:wrap;margin:8px 0}
.dots i{width:10px;height:18px;border-radius:2px;display:block}
.dots i.up{background:#2fbf87}
.dots i.down{background:#e05555}
.price{font-size:28px;font-weight:700;margin:4px 0}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13px;word-break:break-all}
pre{background:#0d1520;border:1px solid #1e2a38;border-radius:8px;padding:10px 12px;overflow-x:auto;font-size:12px;line-height:1.5}
code{background:#0d1520;padding:1px 5px;border-radius:4px;font-size:13px}
ol.steps{padding-left:20px}
ol.steps li{margin:6px 0}
footer.site{border-top:1px solid #1c2634;margin-top:44px;color:#93a4b8;font-size:13px}
footer.site .wrap{padding:18px 20px;display:flex;gap:16px;flex-wrap:wrap;align-items:center}
footer.site a{margin-right:6px}
.powered{margin-left:auto}
ul.plain{padding-left:18px}
ul.plain li{margin:6px 0}
.stack{display:grid;gap:14px}
`;

const favicon =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#0b1016"/><circle cx="16" cy="16" r="7" fill="none" stroke="#ff5b5b" stroke-width="3"/></svg>',
  );

const CHROME = {
  en: {
    pricing: "Pricing",
    start: "Start free",
    privacy: "Privacy",
    terms: "Terms",
    footer: "No cookies. No analytics. No tracking.",
    runs: "Pages on GitHub Pages. Checks in GitHub Actions. Results in this public repository.",
    other: "Deutsch",
  },
  de: {
    pricing: "Preise",
    start: "Kostenlos starten",
    privacy: "Datenschutz",
    terms: "Bedingungen",
    footer: "Keine Cookies. Keine Analyse. Kein Tracking.",
    runs: "Seiten auf GitHub Pages. Prüfungen in GitHub Actions. Ergebnisse in diesem öffentlichen Repository.",
    other: "English",
  },
};

/** Relative links to the same page in the other language, from this page's own base. */
const LANG_TARGETS = {
  landing: {
    en: { href: "de/", hreflang: "de", label: "Deutsch" },
    de: { href: "../", hreflang: "en", label: "English" },
  },
  pricing: {
    en: { href: "../de/pricing/", hreflang: "de", label: "Deutsch" },
    de: { href: "../../pricing/", hreflang: "en", label: "English" },
  },
  welcome: {
    en: { href: "../de/welcome/", hreflang: "de", label: "Deutsch" },
    de: { href: "../../welcome/", hreflang: "en", label: "English" },
  },
};

function layout({
  lang = "en",
  base = "./",
  kind = "",
  title,
  description,
  canonical,
  body,
  bodyAttrs = "",
  noindex = false,
  scripts = [],
  alternates,
}) {
  const words = CHROME[lang];
  const fullTitle = `${title} — ${PRODUCT}`;
  const other = kind && LANG_TARGETS[kind] ? LANG_TARGETS[kind][lang] : null;
  const startHref = kind === "landing" ? "#start" : lang === "de" ? `${base}de/#start` : `${base}#start`;
  const altTags = (alternates || [])
    .map((entry) => `<link rel="alternate" hreflang="${esc(entry.hreflang)}" href="${esc(entry.href)}">`)
    .join("\n");
  const scriptTags = scripts.map((name) => `<script src="${base}assets/${name}" defer></script>`).join("\n");
  return `<!doctype html>
<html lang="${esc(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(description || "")}">
${noindex ? '<meta name="robots" content="noindex">' : ""}
${canonical ? `<link rel="canonical" href="${esc(canonical)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(PRODUCT)}">
<meta property="og:title" content="${esc(fullTitle)}">
<meta property="og:description" content="${esc(description || "")}">
<meta property="og:url" content="${esc(canonical)}">
<meta name="twitter:card" content="summary">` : ""}
${altTags}
<link rel="icon" href="${favicon}">
<style>${CSS}</style>
</head>
<body${bodyAttrs ? " " + bodyAttrs : ""}>
<header class="site"><div class="wrap">
  <a class="brand" href="${base}">Codered <span>Watch</span></a>
  <nav>
    <a href="${base}pricing/">${esc(words.pricing)}</a>
    ${other ? `<a href="${esc(other.href)}" hreflang="${esc(other.hreflang)}" lang="${esc(other.hreflang)}">${esc(other.label)}</a>` : ""}
    <a href="${esc(startHref)}">${esc(words.start)}</a>
  </nav>
</div></header>
<main class="wrap">
${body}
</main>
<footer class="site"><div class="wrap">
  <a href="${base}pricing/">${esc(words.pricing)}</a>
  <a href="${base}privacy/">${esc(words.privacy)}</a>
  <a href="${base}terms/">${esc(words.terms)}</a>
  <span class="muted small">${esc(words.footer)}</span>
  <span class="powered small muted">${esc(words.runs)}</span>
</div></footer>
${scriptTags}
</body>
</html>`;
}

/** <time> with the absolute UTC value server-side and a relative value client-side. */
function timeTag(ms, { showAgo = true } = {}) {
  const value = Number(ms);
  if (!Number.isFinite(value) || value <= 0) return "—";
  return `<time datetime="${new Date(value).toISOString()}" data-ts="${value}">${esc(
    showAgo ? fmtUtc(value) : fmtUtc(value),
  )}</time>`;
}

function staleReasonText(reason, fresh, plan, check, lastRun) {
  switch (reason) {
    case "never":
      return "No check has run for this monitor yet. The first result appears after the next scheduled run.";
    case "run_failed":
      return `The last scheduled run failed at ${fmtUtc(lastRun?.at)}${
        lastRun?.error ? ` (${lastRun.error})` : ""
      }. The result below is from ${fmtUtc(check?.checked_at)} and is not fresh.`;
    case "late":
      return `The last result is from ${fmtUtc(check?.checked_at)}, ${fmtAgo(fresh.age_ms)} ago. This monitor is checked every ${
        plan.intervalMinutes
      } minutes; a run should have reported by now, so this result is not fresh.`;
    case "run_late":
      return `The scheduled runner has not reported since ${fmtUtc(lastRun?.at)}. The result below is from ${fmtUtc(
        check?.checked_at,
      )} and may be old.`;
    default:
      return "";
  }
}

function freshnessAttrs(check, plan, lastRun) {
  if (!check || !check.checked_at) return "";
  const attrs = [
    `data-checked-at="${Number(check.checked_at)}"`,
    `data-stale-after="${Number(staleAfterMs(plan))}"`,
    `data-run-at="${Number(lastRun?.at || 0)}"`,
    `data-run-ok="${lastRun ? (lastRun.ok ? "1" : "0") : "1"}"`,
    `data-run-stale-after="${Number(RUN_STALE_AFTER_MS)}"`,
  ];
  return attrs.join(" ");
}

function pill(id, state) {
  const label = { up: "Up", down: "Down", stale: "Stale", waiting: "Waiting" }[state] || "Waiting";
  return `<span class="pill ${esc(state)}"${id ? ` id="${esc(id)}"` : ""}>${esc(label)}</span>`;
}

function hiddenStaleBanner() {
  return `<div class="stale-banner" id="stale-now" hidden><span data-stale-text></span></div>`;
}

function sparkline(history, height = 44) {
  const recent = (Array.isArray(history) ? history : []).slice(-60);
  if (recent.length === 0) return "";
  const max = Math.max(50, ...recent.map((entry) => Number(entry[3]) || 0));
  const width = 320;
  const gap = 1;
  const barWidth = Math.max(1, (width - gap * (recent.length - 1)) / recent.length);
  const bars = recent
    .map((entry, index) => {
      const value = Number(entry[3]) || 0;
      const barHeight = Math.max(2, Math.round((value / max) * (height - 6)));
      const fill = entry[1] === 1 ? "#2fbf87" : "#e05555";
      const label = `${fmtUtc(entry[0])} · ${entry[1] === 1 ? "up" : "down"}${
        entry[2] ? ` · HTTP ${entry[2]}` : ""
      }${entry[3] ? ` · ${entry[3]} ms` : ""}`;
      return `<rect x="${(index * (barWidth + gap)).toFixed(2)}" y="${height - barHeight}" width="${barWidth.toFixed(
        2,
      )}" height="${barHeight}" rx="1" fill="${fill}"><title>${esc(label)}</title></rect>`;
    })
    .join("");
  return `<svg class="spark" viewBox="0 0 ${width} ${height}" height="${height}" role="img" aria-label="Last ${
    recent.length
  } checks">${bars}</svg>`;
}

function checkDots(history, limit = 30) {
  const recent = (Array.isArray(history) ? history : []).slice(-limit);
  if (recent.length === 0) return "";
  const cells = recent
    .map((entry) => {
      const ok = entry[1] === 1;
      const label = `${fmtUtc(entry[0])} · ${ok ? "up" : "down"}${entry[2] ? ` · HTTP ${entry[2]}` : ""}`;
      return `<i class="${ok ? "up" : "down"}" title="${esc(label)}"></i>`;
    })
    .join("");
  return `<div class="dots" aria-label="Last ${recent.length} checks">${cells}</div>`;
}

const BADGE_COLORS = { up: "#2fbf87", down: "#e05555", stale: "#c9922e", waiting: "#5b6777" };
const BADGE_LABELS = { up: "up", down: "down", stale: "stale", waiting: "waiting" };

export function badgeSvg({ label, state, title }) {
  const key = BADGE_COLORS[state] ? state : "waiting";
  const text = (String(label || "status").trim() || "status").slice(0, 26);
  const value = BADGE_LABELS[key];
  const left = 8 + text.length * 6.2 + 8;
  const right = 10 + value.length * 6.4 + 10;
  const width = Math.round(left + right);
  const leftX = Math.round(left);
  const tip = title || `${text}: ${value}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" role="img" aria-label="${esc(tip)}">
  <title>${esc(tip)}</title>
  <linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#fff" stop-opacity=".1"/><stop offset="1" stop-opacity=".1"/></linearGradient>
  <rect width="${width}" height="20" rx="3" fill="#1c2634"/>
  <rect x="${leftX}" width="${width - leftX}" height="20" rx="3" fill="${BADGE_COLORS[key]}"/>
  <rect width="${width}" height="20" rx="3" fill="url(#s)"/>
  <g fill="#fff" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11">
    <text x="8" y="14" fill="#c7d4e2">${esc(text)}</text>
    <text x="${leftX + 7}" y="14">${esc(value)}</text>
  </g>
</svg>`;
}

// ---------------------------------------------------------------------------
// landing
// ---------------------------------------------------------------------------

const LANDING_COPY = {
  en: {
    title: "Website monitoring that runs on GitHub",
    description:
      "Codered Watch checks your website on a schedule and shows the real result, with its time, on a public page. Free: 5 monitors every 15 minutes. Pro: $9 per month.",
    kicker: "Website monitoring on GitHub",
    h1: "Know when your site goes down.",
    promise: "Codered Watch checks your website on a schedule and shows the real result, with its time, on a public page you can share.",
    startTitle: "Start free in under a minute",
    startLabel: "Your website address",
    startButton: "Check my site free on GitHub",
    startNote:
      "Sign-up uses GitHub: you need a free GitHub account, and you do not create a password here. When you submit the form, a GitHub Action checks your URL at once and replies on your issue with the real result. Your monitor is a file in this public repository, so your GitHub username and the URL are public.",
    exampleTitle: "A real check, from this repository",
    exampleNote: "This is one real check stored in this repository. No invented numbers.",
    exampleMissing:
      "No real check is recorded yet. The first result appears here as soon as the scheduled workflow runs. This page never shows a made-up example.",
    exampleOpen: "Open the status page",
    checksTitle: "What you get",
    checks: [
      { name: "A real check", text: "HTTP status, response time, page title and the days left on the TLS certificate. Every number is measured." },
      { name: "An honest clock", text: "Every result carries the time it was made. If the check is late or the run fails, the page says stale. It never shows an old result as fresh." },
      { name: "One page and a badge", text: "A public status page per monitor with the recorded history, and an SVG badge you can put on your own site." },
    ],
    limitsTitle: "The plans, as the code enforces them",
    head: ["", "Free", "Pro"],
    rowInterval: "Check every",
    rowHistory: "History",
    rowAlerts: "Alerts",
    rowAlertsFree: "no",
    rowAlertsPro: "comment on your GitHub issue",
    rowPage: "Status page and badge",
    rowPageValue: "yes",
    rowPrice: "Price",
    perMonth: "per month",
    priceLine: pricePromise(),
    freeNote: "Free needs no card.",
    proNote: "Pay on Stripe. The welcome page after payment turns your payment into Pro on your GitHub account.",
    startFree: "Start free",
    buyPro: (price) => `Buy Pro — $${price} per month`,
    honesty:
      "No uptime guarantee and no SLA. GitHub runs the checks on its own schedule and can delay a run at busy times. A check runs from one GitHub Actions runner, so what it sees can differ from what your visitor sees. No customer quotes, no logos and no invented numbers.",
    howTitle: "How this works without a server",
    how: [
      "GitHub Pages serves these pages. There is no server and no database.",
      "A GitHub Action checks due monitors every five minutes, then commits the result files to this public repository.",
      "Your sign-up is a GitHub issue. The bot answers on the issue, so your first result arrives in about a minute.",
      "If the scheduled run fails or stops, the page says stale. It never pretends an old result is fresh.",
    ],
  },
  de: {
    title: "Website-Überwachung, die auf GitHub läuft",
    description:
      "Codered Watch prüft deine Website in festem Takt und zeigt das echte Ergebnis mit seiner Uhrzeit auf einer öffentlichen Seite. Free: 5 Monitore alle 15 Minuten. Pro: 9 $ pro Monat.",
    kicker: "Website-Überwachung auf GitHub",
    h1: "Erfahre, wenn deine Website ausfällt.",
    promise: "Codered Watch prüft deine Website in festem Takt und zeigt das echte Ergebnis mit seiner Uhrzeit auf einer öffentlichen Seite, die du teilen kannst.",
    startTitle: "Kostenlos starten in unter einer Minute",
    startLabel: "Adresse deiner Website",
    startButton: "Meine Website kostenlos auf GitHub prüfen",
    startNote:
      "Die Anmeldung läuft über GitHub: du brauchst ein kostenloses GitHub-Konto und legst hier kein Passwort an. Nach dem Formular prüft eine GitHub Action deine URL sofort und antwortet auf deinem Issue mit dem echten Ergebnis. Dein Monitor ist eine Datei in diesem öffentlichen Repository; dein GitHub-Name und die URL sind also öffentlich.",
    exampleTitle: "Eine echte Prüfung aus diesem Repository",
    exampleNote: "Das ist eine echte Prüfung, gespeichert in diesem Repository. Keine erfundenen Zahlen.",
    exampleMissing:
      "Noch keine echte Prüfung gespeichert. Das erste Ergebnis erscheint hier, sobald der geplante Workflow läuft. Diese Seite zeigt niemals ein erfundenes Beispiel.",
    exampleOpen: "Statusseite öffnen",
    checksTitle: "Was du bekommst",
    checks: [
      { name: "Eine echte Prüfung", text: "HTTP-Status, Antwortzeit, Seitentitel und die restlichen Tage des TLS-Zertifikats. Jede Zahl ist gemessen." },
      { name: "Eine ehrliche Uhr", text: "Jedes Ergebnis trägt den Zeitpunkt seiner Messung. Ist die Prüfung überfällig oder der Lauf fehlgeschlagen, steht dort veraltet. Ein altes Ergebnis wird nie als frisch gezeigt." },
      { name: "Eine Seite und ein Badge", text: "Eine öffentliche Statusseite pro Monitor mit der gespeicherten Historie, und ein SVG-Badge für deine eigene Website." },
    ],
    limitsTitle: "Die Tarife, wie der Code sie durchsetzt",
    head: ["", "Free", "Pro"],
    rowInterval: "Prüfung alle",
    rowHistory: "Historie",
    rowAlerts: "Meldungen",
    rowAlertsFree: "nein",
    rowAlertsPro: "Kommentar auf deinem GitHub-Issue",
    rowPage: "Statusseite und Badge",
    rowPageValue: "ja",
    rowPrice: "Preis",
    perMonth: "pro Monat",
    priceLine: `Pro kostet ${PLANS.pro.priceUsd} $ pro Monat für ${PLANS.pro.monitors} Monitore, eine Prüfung alle ${PLANS.pro.intervalMinutes} Minuten, 1 Jahr Historie und Meldungen auf deinem GitHub-Issue.`,
    freeNote: "Free braucht keine Karte.",
    proNote: "Zahlung über Stripe. Die Willkommensseite nach der Zahlung macht daraus Pro für dein GitHub-Konto.",
    startFree: "Kostenlos starten",
    buyPro: (price) => `Pro kaufen – ${price} $ pro Monat`,
    honesty:
      "Keine Uptime-Garantie und kein SLA. GitHub führt die Prüfungen im eigenen Takt aus und kann einen Lauf bei viel Last verschieben. Eine Prüfung läuft von einem GitHub-Actions-Runner; was er sieht, kann von dem abweichen, was dein Besucher sieht. Keine Kundenstimmen, keine Logos und keine erfundenen Zahlen.",
    howTitle: "So funktioniert das ohne Server",
    how: [
      "GitHub Pages liefert diese Seiten aus. Es gibt keinen Server und keine Datenbank.",
      "Eine GitHub Action prüft fällige Monitore alle fünf Minuten und schreibt die Ergebnisdateien in dieses öffentliche Repository.",
      "Deine Anmeldung ist ein GitHub-Issue. Der Bot antwortet auf dem Issue, dein erstes Ergebnis kommt in etwa einer Minute.",
      "Wenn der geplante Lauf fehlschlägt oder ausfällt, sagt die Seite veraltet. Sie zeigt ein altes Ergebnis nie als frisch.",
    ],
  },
};

function exampleBlock({ config, monitorsDoc, proDoc, statusDoc, now, c, base = "./" }) {
  const exampleId = String(config.example_monitor || "");
  const monitor = monitorsDoc.monitors.find((entry) => entry.id === exampleId);
  if (!monitor) {
    return `<h2>${esc(c.exampleTitle)}</h2>\n<p class="small muted">${esc(c.exampleMissing)}</p>`;
  }
  const check = statusDoc.checks?.[monitor.id] || null;
  if (!check || !check.checked_at) {
    return `<h2>${esc(c.exampleTitle)}</h2>\n<p class="small muted">${esc(c.exampleMissing)}</p>`;
  }
  const plan = planForOwner(proDoc, monitor.owner, now);
  const fresh = freshnessFor(check, plan, statusDoc.last_run || null, now);
  const state = badgeStateOf(check, fresh.fresh);
  const tls = check.tls_days_left === null || check.tls_days_left === undefined ? "—" : `${check.tls_days_left} days left`;
  const staleBanner = fresh.fresh
    ? hiddenStaleBanner()
    : `<div class="stale-banner" id="fresh-banner">${esc(staleReasonText(fresh.reason, fresh, plan, check, statusDoc.last_run || null))}</div>${hiddenStaleBanner()}`;
  return `<h2>${esc(c.exampleTitle)}</h2>
<div class="card">
  <div class="spread">
    <div>
      <h3>${esc(monitor.name || hostOf(monitor.url))}</h3>
      <p class="small muted mono">${esc(monitor.url)}</p>
    </div>
    ${pill("state-pill", state)}
  </div>
  ${staleBanner}
  <table>
    <tbody>
      <tr><td>Last check</td><td>${esc(check.summary)}</td></tr>
      <tr><td>Checked at</td><td>${timeTag(check.checked_at)}</td></tr>
      <tr><td>HTTP status</td><td>${esc(check.status_code ?? "no answer")}</td></tr>
      <tr><td>Response time</td><td>${esc(check.latency_ms === null || check.latency_ms === undefined ? "—" : `${check.latency_ms} ms`)}</td></tr>
      <tr><td>TLS certificate</td><td>${esc(tls)}</td></tr>
      <tr><td>Page title</td><td>${esc(check.title ?? "—")}</td></tr>
      <tr><td>Checked every</td><td>${esc(plan.intervalMinutes)} minutes (${esc(plan.name)})</td></tr>
    </tbody>
  </table>
  <p class="small" style="margin-bottom:0"><a href="${esc(base)}status/${esc(monitor.id)}/">${esc(c.exampleOpen)}</a></p>
</div>
<p class="small muted">${esc(c.exampleNote)}</p>`;
}

export function renderLanding({ config, monitorsDoc, proDoc, statusDoc, lang = "en", now = Date.now() }) {
  const c = LANDING_COPY[lang] || LANDING_COPY.en;
  const base = lang === "de" ? "../" : "./";
  const site = config.site_url;
  const startUrl = issueFormUrl(config, "watch-check.yml");
  const buy = proBuyLink(config);
  const free = PLANS.free;
  const pro = PLANS.pro;
  const exampleId = String(config.example_monitor || "");
  const exampleMonitor = monitorsDoc.monitors.find((entry) => entry.id === exampleId);
  const exampleCheck = exampleMonitor ? statusDoc.checks?.[exampleId] : null;
  const examplePlan = exampleMonitor ? planForOwner(proDoc, exampleMonitor.owner, now) : free;
  const bodyAttrs = exampleMonitor && exampleCheck ? freshnessAttrs(exampleCheck, examplePlan, statusDoc.last_run || null) : "";

  const rows = [
    { label: lang === "de" ? "Monitore" : "Monitors", free: `${free.monitors}`, pro: `${pro.monitors}` },
    { label: c.rowInterval, free: `${free.intervalMinutes} min`, pro: `${pro.intervalMinutes} min` },
    { label: c.rowHistory, free: lang === "de" ? `${free.historyDays} Tage` : `${free.historyDays} days`, pro: lang === "de" ? "1 Jahr" : "1 year" },
    { label: c.rowAlerts, free: c.rowAlertsFree, pro: c.rowAlertsPro },
    { label: c.rowPage, free: c.rowPageValue, pro: c.rowPageValue },
    { label: c.rowPrice, free: "$0", pro: `$${pro.priceUsd} ${c.perMonth}` },
  ];

  const cards = c.checks
    .map((entry) => `<div class="card"><h3>${esc(entry.name)}</h3><p class="small muted">${esc(entry.text)}</p></div>`)
    .join("");
  const how = c.how.map((line) => `<li>${esc(line)}</li>`).join("");
  const buyBlock = buy
    ? `<a class="btn" href="${esc(buy)}" rel="noopener">${esc(c.buyPro(pro.priceUsd))}</a>`
    : `<span class="small muted">${lang === "de" ? "Der Pro-Checkout-Link ist noch nicht gesetzt." : "The Pro checkout link is not set yet."}</span>`;

  const body = `
<p class="kicker">${esc(c.kicker)}</p>
<h1>${esc(c.h1)}</h1>
<p class="lead">${esc(c.promise)}</p>

<div class="card" id="start">
  <h2 style="margin-top:0">${esc(c.startTitle)}</h2>
  <label for="watch-url">${esc(c.startLabel)}</label>
  <div class="row">
    <input id="watch-url" name="url" type="url" inputmode="url" maxlength="500" placeholder="https://example.com" autocomplete="url">
    <a class="btn" id="watch-start" href="${esc(startUrl)}" rel="noopener">${esc(c.startButton)}</a>
  </div>
  <p class="small muted" style="margin-bottom:0">${esc(c.startNote)}</p>
</div>

${exampleBlock({ config, monitorsDoc, proDoc, statusDoc, now, c, base })}

<h2>${esc(c.checksTitle)}</h2>
<div class="grid">${cards}</div>

<h2 id="pricing">${esc(c.limitsTitle)}</h2>
<table>
  <thead><tr>${c.head.map((head) => `<th>${esc(head)}</th>`).join("")}</tr></thead>
  <tbody>${rows
    .map(
      (row) => `<tr><td>${esc(row.label)}</td><td>${esc(row.free)}</td><td>${esc(row.pro)}</td></tr>`,
    )
    .join("")}</tbody>
</table>
<p>${esc(c.priceLine)}</p>
<p class="row" style="margin:14px 0">${buyBlock}<a class="btn ghost" href="${esc(startUrl)}" rel="noopener">${esc(c.startFree)}</a></p>
<p class="small muted">${esc(c.freeNote)} ${esc(c.proNote)}</p>
<p class="small muted">${esc(c.honesty)}</p>

<h2>${esc(c.howTitle)}</h2>
<ul class="plain">${how}</ul>
<p class="small muted"><a href="pricing/">${esc(CHROME[lang].pricing)}</a> · <a href="${base}privacy/">${esc(CHROME[lang].privacy)}</a> · <a href="${base}terms/">${esc(CHROME[lang].terms)}</a></p>
`;

  return layout({
    lang,
    base,
    kind: "landing",
    title: c.title,
    description: c.description,
    canonical: site,
    alternates: [
      { hreflang: "en", href: site },
      { hreflang: "de", href: siteUrl(config, "de/") },
      { hreflang: "x-default", href: site },
    ],
    bodyAttrs,
    scripts: ["start.js", ...(bodyAttrs ? ["fresh.js"] : [])],
    body,
  });
}

// ---------------------------------------------------------------------------
// pricing
// ---------------------------------------------------------------------------

const PRICING_COPY = {
  en: {
    title: "Pricing",
    description:
      "Two plans. Free: 5 monitors, a check every 15 minutes, 7 days of history. Pro: $9 per month for 50 monitors, a check every 5 minutes, 1 year of history and alerts on your GitHub issue.",
    h1: "One price. Two plans.",
    lead: "Every number on this page lives in one file in the code, and the same file enforces the limits. Free costs nothing and needs no card.",
    startFree: "Start free",
    freeNote: "No card. Sign-up is a GitHub issue.",
    paidNote: "Pay on Stripe. Your card never touches this site.",
    tableTitle: "What each plan gets",
    howTitle: "How Pro turns on without a server",
    steps: [
      "Pay on Stripe with the button on this page. Stripe sends you back to the welcome page with your checkout session id.",
      "Open the claim form on that page. GitHub signs you in and copies the session id into the form.",
      "A GitHub Actions workflow asks Stripe about that session. When Stripe says it is paid, Pro is on for your GitHub account and the bot replies on your issue.",
    ],
    cancelTitle: "Cancelling",
    cancel: [
      "Pro is a Stripe subscription. Cancel it in Stripe; the receipt has the link.",
      "A daily workflow reads the subscription state from Stripe and turns Pro off when the paid period ends. Until then Pro stays on.",
      "Cancelling is not a refund. The charge itself is in Stripe.",
    ],
    honestTitle: "What this design cannot do",
    honest: [
      "GitHub Actions starts scheduled runs at most every 5 minutes and can delay them at busy times. Checks can arrive late; the page shows the real time of every check.",
      "Alerts are comments on your GitHub issue. GitHub delivers them by email or in the app, depending on your GitHub notification settings.",
      "There is no SMS, no phone call and no uptime guarantee. No SLA.",
      "If the repository secret STRIPE_SECRET_KEY is missing, Pro claims cannot be verified automatically. The comment on the claim issue says so and names no guess.",
    ],
    head: ["", "Free", "Pro"],
    rows: [
      { label: "Monitors", free: `${PLANS.free.monitors}`, pro: `${PLANS.pro.monitors}` },
      { label: "Check every", free: `${PLANS.free.intervalMinutes} min`, pro: `${PLANS.pro.intervalMinutes} min` },
      { label: "History", free: `${PLANS.free.historyDays} days`, pro: "1 year" },
      { label: "Alerts", free: "no", pro: "comment on your GitHub issue" },
      { label: "Status page and badge", free: "yes", pro: "yes" },
      { label: "Price", free: "$0", pro: `$${PLANS.pro.priceUsd} per month` },
    ],
    buy: (price) => `Buy Pro — $${price} per month`,
    freeTitle: "Free",
    proTitle: "Pro",
    perMonth: "per month",
    historyNote: "Pro keeps full-resolution history for 7 days and then one point per hour for the rest of the year.",
  },
  de: {
    title: "Preise",
    description:
      "Zwei Tarife. Free: 5 Monitore, eine Prüfung alle 15 Minuten, 7 Tage Historie. Pro: 9 $ pro Monat für 50 Monitore, eine Prüfung alle 5 Minuten, 1 Jahr Historie und Meldungen auf deinem GitHub-Issue.",
    h1: "Ein Preis. Zwei Tarife.",
    lead: "Jede Zahl auf dieser Seite steht in einer Datei im Code, und dieselbe Datei setzt die Grenzen durch. Free kostet nichts und braucht keine Karte.",
    startFree: "Kostenlos starten",
    freeNote: "Keine Karte. Die Anmeldung ist ein GitHub-Issue.",
    paidNote: "Zahlung über Stripe. Deine Kartendaten kommen nie auf diese Seite.",
    tableTitle: "Was jeder Tarif bekommt",
    howTitle: "So wird Pro ohne Server aktiv",
    steps: [
      "Zahle auf Stripe mit dem Button auf dieser Seite. Stripe schickt dich mit deiner Checkout-Session-ID auf die Willkommensseite zurück.",
      "Öffne dort das Anmeldeformular. GitHub meldet dich an und trägt die Session-ID in das Formular ein.",
      "Eine GitHub-Actions-Workflow fragt Stripe nach dieser Session. Wenn Stripe die Zahlung bestätigt, ist Pro für dein GitHub-Konto aktiv und der Bot antwortet auf deinem Issue.",
    ],
    cancelTitle: "Kündigen",
    cancel: [
      "Pro ist ein Stripe-Abo. Kündige es in Stripe; die Quittung enthält den Link.",
      "Ein täglicher Workflow liest den Abo-Status bei Stripe und beendet Pro am Ende des bezahlten Zeitraums. Bis dahin bleibt Pro aktiv.",
      "Eine Kündigung ist keine Rückzahlung. Die Zahlung selbst liegt bei Stripe.",
    ],
    honestTitle: "Was dieses Design nicht kann",
    honest: [
      "GitHub Actions startet geplante Läufe höchstens alle 5 Minuten und kann sie bei viel Last verschieben. Prüfungen können später ankommen; die Seite zeigt die echte Uhrzeit jeder Prüfung.",
      "Meldungen sind Kommentare auf deinem GitHub-Issue. GitHub stellt sie per E-Mail oder in der App zu, je nach deinen GitHub-Benachrichtigungseinstellungen.",
      "Es gibt kein SMS, keinen Anruf und keine Uptime-Garantie. Kein SLA.",
      "Fehlt das Repository-Secret STRIPE_SECRET_KEY, können Pro-Anmeldungen nicht automatisch geprüft werden. Der Kommentar auf dem Issue sagt das und nennt keine Vermutung.",
    ],
    head: ["", "Free", "Pro"],
    rows: [
      { label: "Monitore", free: `${PLANS.free.monitors}`, pro: `${PLANS.pro.monitors}` },
      { label: "Prüfung alle", free: `${PLANS.free.intervalMinutes} Min.`, pro: `${PLANS.pro.intervalMinutes} Min.` },
      { label: "Historie", free: `${PLANS.free.historyDays} Tage`, pro: "1 Jahr" },
      { label: "Meldungen", free: "nein", pro: "Kommentar auf deinem GitHub-Issue" },
      { label: "Statusseite und Badge", free: "ja", pro: "ja" },
      { label: "Preis", free: "0 $", pro: `${PLANS.pro.priceUsd} $ pro Monat` },
    ],
    buy: (price) => `Pro kaufen – ${price} $ pro Monat`,
    freeTitle: "Free",
    proTitle: "Pro",
    perMonth: "pro Monat",
    historyNote: "Pro speichert die volle Historie 7 Tage lang und danach einen Punkt pro Stunde für den Rest des Jahres.",
  },
};

export function renderPricing({ config, lang = "en", now = Date.now() }) {
  const c = PRICING_COPY[lang] || PRICING_COPY.en;
  const base = lang === "de" ? "../../" : "../";
  const path = lang === "de" ? "de/pricing/" : "pricing/";
  const site = siteUrl(config, path);
  const startUrl = issueFormUrl(config, "watch-check.yml");
  const buy = proBuyLink(config);
  const free = PLANS.free;
  const pro = PLANS.pro;

  const cards = SOLD_PLAN_ORDER.map((id) => {
    const plan = PLANS[id];
    const cta =
      id === "free"
        ? `<a class="btn ghost" href="${esc(startUrl)}" rel="noopener">${esc(c.startFree)}</a>
           <p class="small muted" style="margin:8px 0 0">${esc(c.freeNote)}</p>`
        : buy
          ? `<a class="btn" href="${esc(buy)}" rel="noopener">${esc(c.buy(plan.priceUsd))}</a>
           <p class="small muted" style="margin:8px 0 0">${esc(c.paidNote)}</p>`
          : `<p class="small muted">${lang === "de" ? "Der Pro-Checkout-Link ist noch nicht gesetzt." : "The Pro checkout link is not set yet."}</p>`;
    const history = plan.historyDays === 365 ? (lang === "de" ? "1 Jahr" : "1 year") : lang === "de" ? `${plan.historyDays} Tage` : `${plan.historyDays} days`;
    return `<div class="card">
      <h3>${esc(id === "free" ? c.freeTitle : c.proTitle)}</h3>
      <div class="price">${esc(plan.priceUsd === 0 ? "$0" : `$${plan.priceUsd} ${c.perMonth}`)}</div>
      <p class="small">${esc(plan.monitors)} ${lang === "de" ? "Monitore" : "monitors"} · ${esc(plan.intervalMinutes)} ${lang === "de" ? "Min." : "min"} · ${esc(history)}</p>
      <p class="small muted">${esc(plan.pitch)}</p>
      ${cta}
    </div>`;
  }).join("");

  const rows = c.rows
    .map((row) => `<tr><td>${esc(row.label)}</td><td>${esc(row.free)}</td><td>${esc(row.pro)}</td></tr>`)
    .join("");
  const steps = c.steps.map((line) => `<li>${esc(line)}</li>`).join("");
  const cancel = c.cancel.map((line) => `<li>${esc(line)}</li>`).join("");
  const honest = c.honest.map((line) => `<li>${esc(line)}</li>`).join("");

  const body = `
<h1>${esc(c.h1)}</h1>
<p class="lead">${esc(c.lead)}</p>
<div class="grid">${cards}</div>

<h2>${esc(c.tableTitle)}</h2>
<table>
  <thead><tr>${c.head.map((head) => `<th>${esc(head)}</th>`).join("")}</tr></thead>
  <tbody>${rows}</tbody>
</table>
<p class="small muted">${esc(c.historyNote)}</p>

<h2>${esc(c.howTitle)}</h2>
<ol class="steps">${steps}</ol>

<h2>${esc(c.cancelTitle)}</h2>
<ul class="plain">${cancel}</ul>

<h2>${esc(c.honestTitle)}</h2>
<ul class="plain">${honest}</ul>
`;

  return layout({
    lang,
    base,
    kind: "pricing",
    title: c.title,
    description: c.description,
    canonical: site,
    alternates: [
      { hreflang: "en", href: siteUrl(config, "pricing/") },
      { hreflang: "de", href: siteUrl(config, "de/pricing/") },
      { hreflang: "x-default", href: siteUrl(config, "pricing/") },
    ],
    body,
  });
}

// ---------------------------------------------------------------------------
// status page
// ---------------------------------------------------------------------------

export function renderStatusPage({ config, monitor, check, plan, lastRun, now = Date.now() }) {
  const base = "../../";
  const path = `status/${monitor.id}/`;
  const site = statusPageUrl(config, monitor.id);
  const fresh = freshnessFor(check, plan, lastRun, now);
  const badgeState = badgeStateOf(check, fresh.fresh);
  const stats = historyStats(check);
  const name = monitor.name || hostOf(monitor.url);
  const staleBanner = !fresh.fresh
    ? `<div class="stale-banner" id="fresh-banner">${esc(staleReasonText(fresh.reason, fresh, plan, check, lastRun))}</div>`
    : "";
  const tls = check?.tls_days_left === null || check?.tls_days_left === undefined ? "—" : `${check.tls_days_left} days left`;
  const redirect =
    check?.final_url && check.final_url !== monitor.url
      ? `<tr><td>Redirects to</td><td class="mono">${esc(check.final_url)}</td></tr>`
      : "";
  const statusText = check
    ? check.status_code === null || check.status_code === undefined
      ? "no answer"
      : `HTTP ${check.status_code}`
    : "no check yet";
  const latencyText = check?.latency_ms === null || check?.latency_ms === undefined ? "—" : `${check.latency_ms} ms`;
  const historyNote =
    stats.total > 0
      ? `${plural(stats.total, "check")} recorded since ${fmtDay(stats.first_at)}: ${stats.passed} passed, ${stats.failed} failed (${percent(
          stats.passed,
          stats.total,
        )}).`
      : "No checks recorded yet.";

  const badgeSvgUrl = `${site}badge.svg`;
  const markdown = `[![${name} status](${badgeSvgUrl})](${site})`;
  const html = `<a href="${site}"><img src="${badgeSvgUrl}" alt="${name} status badge" width="150" height="20"></a>`;

  const body = `
<p class="kicker">Status page · <a href="${base}">${esc(PRODUCT)}</a></p>
<h1>${esc(name)}</h1>
<p class="small muted mono">${esc(monitor.url)}</p>
<div class="spread" style="margin:12px 0 4px">
  <div class="row" style="margin:0;gap:12px">
    ${pill("state-pill", badgeState === "waiting" ? "waiting" : badgeState)}
    <span class="small muted">Checked every ${esc(plan.intervalMinutes)} minutes · ${esc(plan.name)} plan</span>
  </div>
</div>
${staleBanner}
${hiddenStaleBanner()}

<div class="card">
  <table>
    <tbody>
      <tr><td>Last check</td><td>${esc(check?.summary ?? "No check has run yet.")}</td></tr>
      <tr><td>Checked at</td><td>${check ? timeTag(check.checked_at) : "—"}</td></tr>
      <tr><td>HTTP status</td><td>${esc(statusText)}</td></tr>
      <tr><td>Response time</td><td>${esc(latencyText)}</td></tr>
      <tr><td>TLS certificate</td><td>${esc(tls)}</td></tr>
      <tr><td>Page title</td><td>${esc(check?.title ?? "—")}</td></tr>
      ${redirect}
      <tr><td>Monitor</td><td class="mono">${esc(monitor.id)}</td></tr>
      <tr><td>History</td><td>${esc(historyNote)}</td></tr>
    </tbody>
  </table>
</div>

<h2>Recorded checks</h2>
${sparkline(check?.history || []) || '<p class="small muted">No checks recorded yet.</p>'}
${checkDots(check?.history || [])}
<p class="small muted">Newest on the right. Green passed, red failed. Every bar is one check in the committed history and links to its time. ${
    plan.historyDays === 365
      ? "Pro keeps full-resolution history for 7 days and one point per hour for the rest of the year."
      : `Free keeps ${plan.historyDays} days of history at full resolution; older checks are dropped.`
  }</p>

<h2>Put this status on your own site</h2>
<p>SVG badge: <img src="badge.svg" alt="${esc(name)} status badge" width="150" height="20" style="vertical-align:middle"></p>
<p class="small muted">Markdown:</p>
<pre>${esc(markdown)}</pre>
<p class="small muted">HTML:</p>
<pre>${esc(html)}</pre>
${badgeState === "stale" || badgeState === "waiting" ? `<p class="small muted">The badge reads <code>stale</code> or <code>waiting</code> until a fresh result exists. It never shows an old result as <code>up</code>.</p>` : ""}

<h2>How this page stays honest</h2>
<ul class="plain">
  <li>This page is a static file built from the committed snapshot. There is no server rendering it.</li>
  <li>Every result carries the time it was made, in UTC. The page also checks the age in your browser and shows a stale banner when the result is too old.</li>
  <li>If the scheduled run fails, the snapshot records the failure. This page then says so instead of showing the old result as fresh.</li>
  <li>No uptime guarantee, no SLA. Checks run from one GitHub Actions runner; GitHub can delay a scheduled run at busy times.</li>
</ul>
<p class="small muted">Built from <code>watch/github/data/monitors.json</code> and <code>status.json</code> in the public repository. Add a monitor for your own site from the <a href="${base}#start">start form</a>.</p>
`;

  const badgeLabel = name;
  const badgeTitle = check?.checked_at
    ? `${name}: ${badgeState} (checked ${fmtUtc(check.checked_at)})`
    : `${name}: waiting for the first check`;

  const json = {
    schema: 1,
    id: monitor.id,
    name,
    url: monitor.url,
    plan: plan.id,
    state: check?.state ?? "pending",
    fresh: fresh.fresh,
    fresh_reason: fresh.reason,
    checked_at: check?.checked_at ?? null,
    last_run_at: lastRun?.at ?? null,
    last_run_ok: lastRun ? lastRun.ok !== false : null,
    status_code: check?.status_code ?? null,
    latency_ms: check?.latency_ms ?? null,
    tls_days_left: check?.tls_days_left ?? null,
    title: check?.title ?? null,
    summary: check?.summary ?? null,
    checks_recorded: stats.total,
    checks_passed: stats.passed,
    page: site,
    badge: badgeSvgUrl,
  };

  return {
    html: layout({
      lang: "en",
      base,
      kind: "",
      title: `${name} status`,
      description: `Last check of ${monitor.url} at ${fmtUtc(check?.checked_at)}. ${check?.summary ?? "No check yet."}`,
      canonical: site,
      bodyAttrs: check ? freshnessAttrs(check, plan, lastRun) : "",
      scripts: check ? ["fresh.js"] : [],
      body,
    }),
    badgeSvg: badgeSvg({ label: badgeLabel, state: badgeState, title: badgeTitle }),
    json,
  };
}

// ---------------------------------------------------------------------------
// welcome (after Stripe payment)
// ---------------------------------------------------------------------------

const WELCOME_COPY = {
  en: {
    title: "Turn on Watch Pro",
    description: "After paying on Stripe, turn on Watch Pro for your GitHub account with one issue. No server, no password.",
    h1: "Payment received. One more step.",
    lead: "Stripe handles the payment. This page turns your payment into Pro on your GitHub account, with no server.",
    sessionLabel: "Your Stripe checkout session id",
    sessionPlaceholder: "cs_live_...",
    sessionNote: "The welcome page fills this in from the URL after payment. It starts with cs_live_, or cs_test_ in Stripe test mode. It is also on the Stripe receipt.",
    button: "Open the claim form on GitHub",
    stepsTitle: "What happens next",
    steps: [
      "Open the claim form. GitHub asks you to sign in to a free GitHub account; the form already holds the session id.",
      "Submit the form. A GitHub Actions workflow asks Stripe about this session with the existing secret key.",
      "When Stripe says the payment is paid and is the Watch Pro subscription, Pro is on for your GitHub account and the bot replies on your issue.",
      "Add up to 50 monitors with the free sign-up form. Alerts arrive as comments on each monitor issue.",
    ],
    honestTitle: "Honest notes",
    honest: [
      "Your card data never reaches this site. Stripe handles the payment.",
      "This page is a static file. Activation runs in GitHub Actions; no webhook and no server.",
      "If the payment check cannot run, the bot says so on your issue and nothing is turned on by guesswork.",
      "Cancel in Stripe (the receipt has the link). A daily workflow reads the subscription state and turns Pro off at the end of the paid period.",
    ],
    missing: "No session id in the address. If you just paid, open the link from the Stripe receipt or copy the cs_live_ id (cs_test_ in Stripe test mode) from the URL on the Stripe confirmation page, then paste it above.",
  },
  de: {
    title: "Watch Pro aktivieren",
    description: "Nach der Zahlung auf Stripe aktivierst du Watch Pro für dein GitHub-Konto mit einem Issue. Kein Server, kein Passwort.",
    h1: "Zahlung erhalten. Ein Schritt fehlt noch.",
    lead: "Stripe erledigt die Zahlung. Diese Seite macht daraus Pro für dein GitHub-Konto, ohne Server.",
    sessionLabel: "Deine Stripe-Checkout-Session-ID",
    sessionPlaceholder: "cs_live_...",
    sessionNote: "Die Willkommensseite trägt sie nach der Zahlung aus der URL ein. Sie beginnt mit cs_live_ oder im Stripe-Testmodus mit cs_test_. Sie steht auch auf der Stripe-Quittung.",
    button: "Anmeldeformular auf GitHub öffnen",
    stepsTitle: "So geht es weiter",
    steps: [
      "Öffne das Anmeldeformular. GitHub bittet um die Anmeldung mit einem kostenlosen GitHub-Konto; die Session-ID steht schon im Formular.",
      "Sende das Formular ab. Eine GitHub-Actions-Workflow fragt Stripe mit dem vorhandenen Secret Key nach dieser Session.",
      "Wenn Stripe die Zahlung bestätigt und es das Watch-Pro-Abo ist, ist Pro für dein GitHub-Konto aktiv und der Bot antwortet auf deinem Issue.",
      "Lege bis zu 50 Monitore mit dem kostenlosen Anmeldeformular an. Meldungen kommen als Kommentare auf dem jeweiligen Monitor-Issue.",
    ],
    honestTitle: "Ehrliche Hinweise",
    honest: [
      "Deine Kartendaten kommen nie auf diese Seite. Stripe erledigt die Zahlung.",
      "Diese Seite ist eine statische Datei. Die Aktivierung läuft in GitHub Actions; kein Webhook und kein Server.",
      "Kann die Zahlungsprüfung nicht laufen, sagt der Bot das auf deinem Issue; geraten wird nichts.",
      "Kündige in Stripe (die Quittung enthält den Link). Ein täglicher Workflow liest den Abo-Status und beendet Pro am Ende des bezahlten Zeitraums.",
    ],
    missing: "Keine Session-ID in der Adresse. Wenn du gerade bezahlt hast, öffne den Link aus der Stripe-Quittung oder kopiere die cs_live_-ID (cs_test_ im Stripe-Testmodus) aus der URL der Stripe-Bestätigungsseite und füge sie oben ein.",
  },
};

export function renderWelcome({ config, lang = "en" }) {
  const c = WELCOME_COPY[lang] || WELCOME_COPY.en;
  const base = lang === "de" ? "../../" : "../";
  const path = lang === "de" ? "de/welcome/" : "welcome/";
  const claimBase = issueFormUrl(config, "watch-pro.yml");
  const steps = c.steps.map((line) => `<li>${esc(line)}</li>`).join("");
  const honest = c.honest.map((line) => `<li>${esc(line)}</li>`).join("");

  const body = `
<p class="kicker">${esc(PRODUCT)} · Pro</p>
<h1>${esc(c.h1)}</h1>
<p class="lead">${esc(c.lead)}</p>

<div class="card">
  <label for="session-input">${esc(c.sessionLabel)}</label>
  <input id="session-input" name="session" type="text" maxlength="200" spellcheck="false" autocomplete="off" placeholder="${esc(c.sessionPlaceholder)}">
  <p class="small muted">${esc(c.sessionNote)}</p>
  <p class="small">${lang === "de" ? "Session-ID:" : "Session id:"} <code id="session-id">${lang === "de" ? "noch nicht eingetragen" : "not filled in yet"}</code></p>
  <p><a class="btn" id="claim-link" href="${esc(claimBase)}" rel="noopener">${esc(c.button)}</a></p>
  <p class="small muted" id="no-session">${esc(c.missing)}</p>
</div>

<h2>${esc(c.stepsTitle)}</h2>
<ol class="steps">${steps}</ol>

<h2>${esc(c.honestTitle)}</h2>
<ul class="plain">${honest}</ul>
<p class="small muted">Pro: ${esc(PLANS.pro.monitors)} ${lang === "de" ? "Monitore" : "monitors"}, ${esc(PLANS.pro.intervalMinutes)} ${lang === "de" ? "Minuten" : "minutes"}, ${lang === "de" ? "1 Jahr Historie" : "1 year of history"}, $${esc(PLANS.pro.priceUsd)} ${lang === "de" ? "pro Monat" : "per month"}. <a href="${base}pricing/">${esc(CHROME[lang].pricing)}</a> · <a href="${base}#start">${esc(CHROME[lang].start)}</a></p>
`;

  return layout({
    lang,
    base,
    kind: "welcome",
    title: c.title,
    description: c.description,
    canonical: siteUrl(config, path),
    scripts: ["welcome.js"],
    noindex: true,
    body,
  });
}

// ---------------------------------------------------------------------------
// privacy and terms
// ---------------------------------------------------------------------------

export function renderPrivacy({ config }) {
  const base = "../";
  const body = `
<h1>Privacy</h1>
<p class="lead">Codered Watch runs on GitHub alone. This page lists exactly what is stored and where.</p>
<h2>What is stored, and where</h2>
<ul class="plain">
  <li><strong>In this public repository</strong> (<code>watch/github/data</code>): your monitor's URL and name, your GitHub username, the number of the issue you opened, the check results and history, and for Pro the Stripe checkout session id, subscription id, status and period dates.</li>
  <li><strong>Not stored here:</strong> your email address, your password (you never create one), your card data, your Stripe customer id, and any cookie or analytics identifier.</li>
  <li><strong>GitHub</strong> stores the issues, comments and Actions logs under its own terms. Stripe stores the payment under its own terms.</li>
</ul>
<h2>Public by design</h2>
<p>This repository is public and every monitor has a public status page. Do not add a URL you need to keep secret. If you want a monitor removed, open an issue on the repository; removal deletes its entry from <code>monitors.json</code> and its history from <code>status.json</code>.</p>
<h2>Cookies and tracking</h2>
<p>None. The pages load no third-party script, no font and no image from another host. The only calls are to the relative files on this site.</p>
<h2>Contact</h2>
<p>Open an issue at <a href="https://github.com/${esc(config.repo)}/issues">github.com/${esc(config.repo)}/issues</a>.</p>
`;
  return layout({ lang: "en", base, kind: "", title: "Privacy", description: "What Codered Watch stores, and where.", canonical: siteUrl(config, "privacy/"), body });
}

export function renderTerms({ config }) {
  const base = "../";
  const body = `
<h1>Terms</h1>
<p class="lead">Codered Watch is a small monitoring tool that runs on GitHub. These are the rules in plain words.</p>
<h2>The service</h2>
<ul class="plain">
  <li>Free: ${PLANS.free.monitors} monitors, a check every ${PLANS.free.intervalMinutes} minutes, ${PLANS.free.historyDays} days of history.</li>
  <li>Pro: $${PLANS.pro.priceUsd} per month for ${PLANS.pro.monitors} monitors, a check every ${PLANS.pro.intervalMinutes} minutes, 1 year of history and alerts as comments on your GitHub issue. Billing is a Stripe subscription.</li>
  <li>The checks run on GitHub Actions at GitHub's schedule. Runs can be delayed. There is no uptime guarantee and no SLA.</li>
  <li>A check runs from one GitHub Actions runner; what it sees can differ from what your visitors see.</li>
</ul>
<h2>Your part</h2>
<ul class="plain">
  <li>Only monitor public addresses you are allowed to monitor. Do not use it to probe private networks or to overload a service.</li>
  <li>The monitor list, results and your GitHub username are public in this repository.</li>
</ul>
<h2>Money</h2>
<ul class="plain">
  <li>Stripe handles payment, receipts and refunds. Cancel the subscription in Stripe; Pro stays on until the end of the paid period.</li>
  <li>Change the price only by changing the plan file and the Stripe price together. This site shows the price in the plan file.</li>
</ul>
<h2>Ending it</h2>
<p>Stop a monitor or delete the data by opening an issue at <a href="https://github.com/${esc(config.repo)}/issues">github.com/${esc(config.repo)}/issues</a>. The code is MIT licensed.</p>
`;
  return layout({ lang: "en", base, kind: "", title: "Terms", description: "The terms for Codered Watch.", canonical: siteUrl(config, "terms/"), body });
}

// ---------------------------------------------------------------------------
// build
// ---------------------------------------------------------------------------

export async function buildSite({ data, now = Date.now(), outDir, configOverride, log = () => {} }) {
  const config = { ...data.config, ...(configOverride || {}) };
  config.site_url = String(config.site_url || "https://codered-dot.github.io/income-engine/watch/").replace(/\/+$/, "/");
  const out = outDir;
  if (!out) throw new Error("buildSite needs an outDir");
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });

  const files = [];
  const write = async (rel, content) => {
    const file = join(out, rel);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, content, "utf8");
    files.push(rel);
  };

  const landingData = {
    config,
    monitorsDoc: data.monitors,
    proDoc: data.pro,
    statusDoc: data.status,
    now,
  };
  await write("index.html", renderLanding({ ...landingData, lang: "en" }));
  await write("de/index.html", renderLanding({ ...landingData, lang: "de" }));
  await write("pricing/index.html", renderPricing({ config, lang: "en", now }));
  await write("de/pricing/index.html", renderPricing({ config, lang: "de", now }));
  await write("welcome/index.html", renderWelcome({ config, lang: "en" }));
  await write("de/welcome/index.html", renderWelcome({ config, lang: "de" }));
  await write("privacy/index.html", renderPrivacy({ config }));
  await write("terms/index.html", renderTerms({ config }));
  await write("assets/fresh.js", freshScript);
  await write("assets/start.js", startScript);
  await write("assets/welcome.js", welcomeScript);

  for (const monitor of data.monitors.monitors) {
    const plan = planForOwner(data.pro, monitor.owner, now);
    const check = data.status.checks?.[monitor.id] || null;
    const lastRun = data.status.last_run || null;
    const page = renderStatusPage({ config, monitor, check, plan, lastRun, now });
    await write(`status/${monitor.id}/index.html`, page.html);
    await write(`status/${monitor.id}/badge.svg`, page.badgeSvg);
    await write(`status/${monitor.id}/index.json`, `${JSON.stringify(page.json, null, 2)}\n`);
  }

  log(`[watch] built ${files.length} files into ${out}`);
  return { files, outDir: out, pages: files.length, monitors: data.monitors.monitors.length };
}
