// The living AI readiness report.
// The numbers are computed from the public index API, never typed by hand:
// scripts/build-report.mjs writes src/report.generated.js at build time, and the
// Worker fetches the same API with a one hour cache at request time.

import { ARTICLES, SITE, articlePath } from "./catalog.js";
import { escapeHtml } from "./markdown.js";
import { breadcrumbJsonLd, formatDate } from "./site.js";
import { STATE_REPORT } from "./state-report.generated.js";
import { stateReportPath, stateReportTitle } from "./state-report.js";

export const REPORT_API = "https://aiindex.codered-engine.workers.dev/api/v1/index.json";
export const REPORT_INDEX_URL = "https://aiindex.codered-engine.workers.dev/";
export const SCAN_URL = "https://tools.codered-engine.workers.dev/scan";
export const LICENCE_URL = "https://creativecommons.org/licenses/by/4.0/";
export const LICENCE = "CC BY 4.0";

export const REPORT_PATH_EN = "/ai-readiness-report";
export const REPORT_PATH_DE = "/de/ai-readiness-report";
export const REPORT_PATHS = [REPORT_PATH_EN, REPORT_PATH_DE];

export function reportPath(lang) {
  return lang === "de" ? REPORT_PATH_DE : REPORT_PATH_EN;
}

const CHECK_LABELS = {
  "robots-ai": { en: "robots.txt for AI crawlers", de: "robots.txt für KI-Crawler" },
  "llms-txt": { en: "llms.txt", de: "llms.txt" },
  mcp: { en: "MCP endpoint", de: "MCP-Endpunkt" },
  "markdown-negotiation": { en: "markdown negotiation", de: "Markdown-Aushandlung" },
  sitemap: { en: "sitemap", de: "Sitemap" },
  "structured-data": { en: "structured data (JSON-LD)", de: "strukturierte Daten (JSON-LD)" },
  "semantic-html": { en: "semantic HTML", de: "semantisches HTML" },
  extractability: { en: "extractable text", de: "extrahierbarer Text" },
  "answer-signals": { en: "answer signals", de: "Antwortsignale" },
  "machine-interfaces": { en: "machine interfaces", de: "Maschinenschnittstellen" },
  "performance-safety": { en: "performance and safety", de: "Performance und Sicherheit" },
};

const REASON_LABELS = {
  "robots-blocked": { en: "robots.txt says no", de: "robots.txt verbietet den Zugriff" },
  "http-error": { en: "HTTP error", de: "HTTP-Fehler" },
  "rate-limited": { en: "rate limit", de: "Ratenbegrenzung" },
  "blocked-url": { en: "redirected to another domain", de: "Weiterleitung auf eine andere Domain" },
  timeout: { en: "timeout", de: "Zeitüberschreitung" },
};

export function checkLabel(name, lang = "en") {
  const label = CHECK_LABELS[name];
  return label ? label[lang] || label.en : name;
}

function percent(part, total) {
  return total > 0 ? Math.round((part / total) * 1000) / 10 : 0;
}

// German writes 34,3 % where English writes 34.3%.
function decimal(value, lang) {
  return lang === "de" ? String(value).replace(".", ",") : String(value);
}

function shareText(value, lang) {
  return lang === "de" ? `${decimal(value, "de")} %` : `${value}%`;
}

/**
 * Turn the index payload into the numbers the report prints. Every field comes
 * from the payload; nothing is estimated.
 */
export function summarizeReport(payload) {
  const scores = Array.isArray(payload?.scores) ? payload.scores : [];
  if (scores.length === 0) throw new Error("the index payload has no scores");

  const asOf = payload.generated_at || payload.last_run?.at || null;
  if (!asOf || Number.isNaN(new Date(asOf).getTime())) throw new Error("the index payload has no usable date");

  const scored = scores
    .filter((entry) => entry.status === "scored" && typeof entry.score === "number" && Number.isFinite(entry.score))
    .sort((a, b) => b.score - a.score || String(a.domain).localeCompare(String(b.domain)));
  const blocked = scores.filter((entry) => entry.status === "blocked");
  const unreachable = scores.filter((entry) => entry.status === "unreachable");
  if (scored.length === 0) throw new Error("the index payload has no scored sites");

  const values = scored.map((entry) => entry.score).sort((a, b) => a - b);
  const middle = Math.floor(values.length / 2);
  const median = values.length % 2 === 1 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;

  const definitions = [
    { key: "0-39", label: "0–39", test: (score) => score < 40 },
    { key: "40-59", label: "40–59", test: (score) => score >= 40 && score < 60 },
    { key: "60-79", label: "60–79", test: (score) => score >= 60 && score < 80 },
    { key: "80-100", label: "80–100", test: (score) => score >= 80 },
  ];
  const bands = definitions.map((band) => {
    const count = values.filter((score) => band.test(score)).length;
    return { key: band.key, label: band.label, count, share: percent(count, values.length) };
  });

  const checkNames = new Set();
  for (const entry of scored) for (const name of Object.keys(entry.checks || {})) checkNames.add(name);
  const checks = [...checkNames]
    .map((name) => {
      let failing = 0;
      let partial = 0;
      let passing = 0;
      for (const entry of scored) {
        const check = entry.checks?.[name];
        if (!check) continue;
        if (check.status === "fail") failing += 1;
        else if (check.status === "partial") partial += 1;
        else passing += 1;
      }
      return { name, label: checkLabel(name, "en"), labelDe: checkLabel(name, "de"), failing, partial, passing, share: percent(failing, scored.length) };
    })
    .sort((a, b) => b.failing - a.failing || b.partial - a.partial);

  // Reasons for blocked sites only: the report sentence says "N of the M
  // blocked sites", so every count has to come from the same group.
  const reasonCounts = new Map();
  for (const entry of blocked) {
    const code = entry.reason?.code || "unknown";
    reasonCounts.set(code, (reasonCounts.get(code) || 0) + 1);
  }
  const reasons = [...reasonCounts.entries()]
    .map(([code, count]) => ({ code, count, label: REASON_LABELS[code]?.["en"] || code, labelDe: REASON_LABELS[code]?.de || code }))
    .sort((a, b) => b.count - a.count);

  const strip = (entry) => ({
    domain: entry.domain,
    name: entry.name || entry.domain,
    score: entry.score,
    grade: entry.grade || null,
    url: entry.url || `https://${entry.domain}/`,
  });

  return {
    asOf,
    source: REPORT_API,
    schema: payload.schema ?? null,
    methodVersion: payload.method_version ?? null,
    engine: payload.engine || null,
    counts: {
      listed: scores.length,
      scored: scored.length,
      blocked: blocked.length,
      unreachable: unreachable.length,
    },
    shares: {
      scored: percent(scored.length, scores.length),
      blocked: percent(blocked.length, scores.length),
      unreachable: percent(unreachable.length, scores.length),
    },
    median,
    mean: Math.round(mean * 10) / 10,
    bands,
    checks,
    reasons,
    best: scored.slice(0, 5).map(strip),
    worst: scored.slice(-5).reverse().map(strip),
  };
}

/** Read the API and summarize it. Returns null on any failure so the page falls back. */
export async function fetchLiveReport() {
  try {
    const response = await fetch(REPORT_API, {
      headers: { "user-agent": "codered-blog-report/1.0" },
      cf: { cacheEverything: true, cacheTtl: 3600 },
    });
    if (!response.ok) return null;
    return summarizeReport(await response.json());
  } catch {
    return null;
  }
}

function stamp(s, lang) {
  const date = new Date(s.asOf);
  const day = formatDate(date.toISOString().slice(0, 10), lang);
  const time = `${String(date.getUTCHours()).padStart(2, "0")}:${String(date.getUTCMinutes()).padStart(2, "0")} UTC`;
  return { day, time, full: `${day}, ${time}` };
}

function bandChart(s, text) {
  const labelWidth = 96;
  const valueWidth = 132;
  const rowHeight = 44;
  const top = 34;
  const width = 640;
  const plotWidth = width - labelWidth - valueWidth;
  const max = Math.max(...s.bands.map((band) => band.count), 1);
  const height = top + s.bands.length * rowHeight + 6;
  const rows = s.bands
    .map((band, index) => {
      const y = top + index * rowHeight;
      const bar = Math.max(2, Math.round((band.count / max) * plotWidth));
      return `<g>
<text x="0" y="${y + 19}" font-size="14" fill="#5c6068" font-family="ui-sans-serif,system-ui,sans-serif">${band.label}</text>
<rect x="${labelWidth}" y="${y + 4}" width="${bar}" height="${rowHeight - 12}" rx="3" fill="#1b4d3e"></rect>
<text x="${labelWidth + bar + 8}" y="${y + 19}" font-size="14" fill="#17181c" font-family="ui-sans-serif,system-ui,sans-serif">${band.count} (${band.share}%)</text>
</g>`;
    })
    .join("\n");
  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="band-title band-desc" xmlns="http://www.w3.org/2000/svg">
<title id="band-title">${escapeHtml(text.chartTitle)}</title>
<desc id="band-desc">${escapeHtml(text.chartDesc)}</desc>
<line x1="${labelWidth - 8}" y1="${top - 6}" x2="${labelWidth - 8}" y2="${height - 4}" stroke="#e2e3e7"></line>
${rows}
</svg>`;
}

function article(slug, lang) {
  return ARTICLES.find((candidate) => candidate.slug === slug && candidate.lang === lang) || null;
}

function copy(lang) {
  const isDe = lang === "de";
  return {
    title: isDe ? "Der Stand der KI-Lesbarkeit" : "The state of AI readiness",
    h1: isDe ? "Der Stand der KI-Lesbarkeit" : "The state of AI readiness",
    kicker: isDe ? "Ein laufender Bericht" : "A living report",
    lead: (s, t) =>
      isDe
        ? `Von ${s.counts.listed} geprüften öffentlichen Websites am ${t.full} erhielten ${s.counts.scored} eine Bewertung, ${s.counts.blocked} blockierten den Crawler und ${s.counts.unreachable} waren nicht erreichbar. Der Median der bewerteten Seiten liegt bei ${decimal(s.median, "de")} von 100.`
        : `Of ${s.counts.listed} public sites checked on ${t.full}, ${s.counts.scored} were scored, ${s.counts.blocked} blocked the crawler and ${s.counts.unreachable} could not be reached. The median score of the scored set is ${s.median} of 100.`,
    metaSource: isDe ? "Zahlen aus" : "Numbers from",
    metaRefresh: isDe
      ? "Die Seite ruft die API höchstens einmal pro Stunde neu ab. Das Datum oben zeigt, wann der Index die Werte erhoben hat."
      : "This page reads the API at most once an hour. The date above shows when the index took the numbers.",
    keyHeading: isDe ? "Die Zahlen" : "The numbers",
    keyCaption: (s) =>
      isDe
        ? `Ergebnis für ${s.counts.listed} gelistete Domains. Anteile sind gerundet.`
        : `Result for ${s.counts.listed} listed domains. Shares are rounded.`,
    colResult: isDe ? "Ergebnis" : "Result",
    colSites: isDe ? "Seiten" : "Sites",
    colShare: isDe ? "Anteil" : "Share",
    colChecked: isDe ? "Erhoben" : "Taken",
    rowScored: isDe ? "Bewertet" : "Scored",
    rowBlocked: isDe ? "Blockiert" : "Blocked",
    rowUnreachable: isDe ? "Nicht erreichbar" : "Unreachable",
    rowMedian: isDe ? "Median der Bewertung (bewertete Seiten)" : "Median score (scored sites)",
    ofHundred: isDe ? "von 100" : "of 100",
    bandHeading: isDe ? "Bewertungen nach Klasse" : "Scores by band",
    bandIntro: (s) =>
      isDe
        ? `Verteilung der ${s.counts.scored} bewerteten Seiten am ${stampText(s, "de")}. Die Balken sind auf die größte Klasse skaliert, nicht auf 100.`
        : `Distribution of the ${s.counts.scored} scored sites on ${stampText(s, "en")}. Bars are scaled to the largest band, not to 100.`,
    chartTitle: (s) =>
      isDe ? `Bewertungen nach Klasse, ${s.counts.scored} Seiten` : `Scores by band, ${s.counts.scored} sites`,
    chartDesc: (s) =>
      s.bands.map((band) => `${band.label}: ${band.count} (${band.share}%)`).join("; "),
    bandCaption: isDe
      ? "Jeder Balken ist eine Klasse. Die Zahlen stehen auch in der Tabelle darunter."
      : "Each bar is one band. The same numbers are in the table below.",
    colBand: isDe ? "Klasse" : "Band",
    topHeading: isDe ? "Die fünf besten und die fünf schwächsten Seiten" : "The five best and the five worst sites",
    topCaption: (s) =>
      isDe ? `Bewertet am ${stampText(s, "de")}, Punktzahl von 100.` : `Scored on ${stampText(s, "en")}, points out of 100.`,
    colRank: "#",
    colSite: isDe ? "Website" : "Site",
    colDomain: "Domain",
    colScore: isDe ? "Punkte" : "Score",
    bestHeading: isDe ? "Die fünf besten" : "Best five",
    worstHeading: isDe ? "Die fünf schwächsten" : "Worst five",
    checkHeading: isDe ? "Die häufigste fehlgeschlagene Prüfung" : "The most common failing check",
    checkIntro: (s, top, t) =>
      isDe
        ? `Am häufigsten scheitert „${top.labelDe}“: bei ${top.failing} von ${s.counts.scored} bewerteten Seiten (${shareText(top.share, "de")}), erhoben am ${t.full}. „Fehlgeschlagen“ heißt: Die Prüfung fand nichts Verwertbares.`
        : `“${top.label}” fails most often: on ${top.failing} of ${s.counts.scored} scored sites (${top.share}%), taken on ${t.full}. “Failing” means the check found nothing usable.`,
    checkCaption: (s) =>
      isDe ? `Die drei häufigsten Fehlschläge unter ${s.counts.scored} bewerteten Seiten.` : `The three most common failures across ${s.counts.scored} scored sites.`,
    colCheck: isDe ? "Prüfung" : "Check",
    colFailing: isDe ? "Fehlgeschlagen" : "Failing",
    colShareShort: isDe ? "Anteil" : "Share",
    findingHeading: isDe ? "Was die Zahlen sagen" : "What the numbers say",
    citeHeading: isDe ? "Zitieren" : "Cite this report",
    citeIntro: isDe
      ? "Der folgende Absatz ist zum Kopieren gedacht. Die Quellenzeile darunter gehört dazu."
      : "The paragraph below is written to be copied. The attribution line belongs with it.",
    citeLineLabel: isDe ? "Quellenzeile:" : "Attribution line:",
    licenceLine: isDe
      ? `Lizenz: ${LICENCE}. Text und Zahlen dürfen mit dieser Quellenangabe übernommen werden.`
      : `Licence: ${LICENCE}. You may reuse the text and the numbers with this attribution.`,
    licenceLink: isDe ? "Lizenztext" : "Licence text",
    checkYourHeading: isDe ? "Prüfen Sie die eigene Seite" : "Check your own site",
    checkYourText: isDe
      ? "Der Bericht beschreibt eine Stichprobe. Ihre eigene Adresse zeigt der Index nicht."
      : "The report describes a sample. The index does not show your own address.",
    scanLabel: isDe ? "Kostenloser Scan" : "Free scan",
    scanText: isDe
      ? "Eine URL einfügen und die Prüfungen einzeln sehen. Ohne Konto."
      : "Paste one URL and see each check on its own. No account.",
    indexLabel: isDe ? "Der AI Readiness Index" : "The AI Readiness Index",
    indexText: isDe
      ? "Die vollständige Rangliste, die Prüfungen je Domain und die API, aus der dieser Bericht gebaut wird."
      : "The full ranking, the checks per domain and the API this report is built from.",
    readMore: isDe ? "Hintergrund:" : "Background:",
    hubLabel: isDe ? "Alle Artikel und Werkzeuge zum Thema" : "Every article and tool on the subject",
    footnote: (s) =>
      isDe
        ? `Datenquelle: ${s.engine || "AgentReady"} Index, Methodenversion ${s.methodVersion ?? "–"}. Diese Seite berechnet alle Zahlen aus der API.`
        : `Data source: ${s.engine || "AgentReady"} index, method version ${s.methodVersion ?? "–"}. This page computes every number from the API.`,
  };
}

function stampText(s, lang) {
  return stamp(s, lang).full;
}

function findingParagraphs(s, lang, links) {
  const isDe = lang === "de";
  const t = stamp(s, lang);
  const robots = s.reasons.find((reason) => reason.code === "robots-blocked")?.count || 0;
  const httpError = s.reasons.find((reason) => reason.code === "http-error")?.count || 0;
  const rateLimited = s.reasons.find((reason) => reason.code === "rate-limited")?.count || 0;
  const top = s.checks[0];
  const llms = s.checks.find((check) => check.name === "llms-txt");
  const band = (key) => s.bands.find((item) => item.key === key)?.count ?? 0;
  const best = s.best[0];
  const allFail = top && top.failing === s.counts.scored;
  const scan = `<a href="${SCAN_URL}">${isDe ? "dem kostenlosen Scan" : "the free scan"}</a>`;

  if (isDe) {
    return [
      `Am ${t.full} hat der Index ${s.counts.listed} öffentliche Startseiten abgerufen. ${s.counts.scored} Seiten erhielten eine Bewertung, ${s.counts.blocked} wurden blockiert, ${s.counts.unreachable} waren nicht erreichbar. Damit konnte ein KI-Agent ${shareText(s.shares.blocked, "de")} der Liste überhaupt nicht lesen. Die meisten Sperren sind Absicht: ${robots} der ${s.counts.blocked} blockierten Seiten liefern dem Prüf-Crawler in der robots.txt „Disallow: /“, ${httpError} antworten mit einem HTTP-Fehler, ${rateLimited} mit einer Ratenbegrenzung. Eine Seite, die den Crawler aussperrt, ist nicht defekt. Aber kein Assistent kann sie zitieren.`,
      `Der Median der ${s.counts.scored} bewerteten Seiten liegt bei ${decimal(s.median, "de")} von 100. ${band("0-39")} Seiten liegen unter 40, ${band("40-59")} zwischen 40 und 59, ${band("60-79")} zwischen 60 und 79, ${band("80-100")} erreichen 80 oder mehr. Am häufigsten scheitert die Prüfung „${top.labelDe}“: bei ${top.failing} von ${s.counts.scored} Seiten.${allFail ? " Keine bewertete Seite besteht sie in diesem Lauf. Das sagt mehr über die Prüfung als über das Web." : ""} Die Spitze ist klein: ${escapeHtml(best.name)} erreicht ${best.score} Punkte, ${best.score - s.median} mehr als der Median.`,
      `Für Betreiber gilt eine Reihenfolge nach Aufwand. Zuerst muss die Seite abrufbar und lesbar sein: Status 200, Text im HTML, robots.txt-Regeln für die Crawler, die Sie zulassen wollen. Danach die Maschinendateien: Bei ${llms ? llms.failing : 0} der bewerteten Seiten fehlt llms.txt oder ist unvollständig, und diese Prüfung ist eine der günstigsten. Danach strukturierte Daten. Prüfungen, die fast keine Seite besteht, brauchen Arbeit am Server und kommen zuletzt. Prüfen Sie Ihre eigene Adresse mit ${scan}. Zwei Artikel gehen tiefer: <a href="${links[0].href}">${escapeHtml(links[0].title)}</a> und <a href="${links[1].href}">${escapeHtml(links[1].title)}</a>.`,
      `Der Index sieht nicht die ganze Website: Er liest eine Seite pro Domain, eine gute Startseite kann also einen kaputten Checkout verdecken. Er kann nicht beurteilen, ob der Text stimmt, nützlich ist oder von einem Menschen stammt. Er kommt nicht hinter Anmeldung, Consent-Wall oder Bot-Challenge; wer ihn aussperrt, zählt als nicht lesbar, nicht als schlecht.${allFail ? " Eine Prüfung scheitert in diesem Lauf bei jeder Seite; das ist eine Grenze der Messung, keine Aussage über jede Sitemap." : ""} Die Liste umfasst ${s.counts.listed} ausgewählte Sites, nicht das Web. Lesen Sie die Zahlen als Momentaufnahme mit Datum und vergleichen Sie dieselbe Seite über die Zeit, nicht zwei Seiten miteinander.`,
    ];
  }

  return [
    `On ${t.full} the index tried ${s.counts.listed} public home pages. ${s.counts.scored} produced a score, ${s.counts.blocked} were blocked and ${s.counts.unreachable} could not be reached. So an AI agent could not read ${s.shares.blocked}% of the list at all. Most of that blocking is deliberate: ${robots} of the ${s.counts.blocked} blocked sites return “Disallow: /” for the audit crawler in robots.txt, ${httpError} refuse the request with an HTTP error and ${rateLimited} answer with a rate limit. A site that blocks the crawler is not broken. But no assistant can quote it.`,
    `The ${s.counts.scored} scored sites have a median of ${s.median} out of 100. ${band("0-39")} score below 40, ${band("40-59")} land in 40–59, ${band("60-79")} in 60–79 and ${band("80-100")} reach 80 or more. The check that fails most often is ${top.label.toLowerCase()}: it fails on ${top.failing} of ${s.counts.scored} sites.${allFail ? " No scored site passes it in this run, which says more about the check than about the web." : ""} The top of the list is a small group: ${escapeHtml(best.name)} scores ${best.score}, ${best.score - s.median} points above the median.`,
    `For a site owner the order is set by cost. First make the page reachable and readable: a 200 status, the text in the HTML and robots.txt rules for the crawlers you want to allow. Then the machine files: llms.txt is missing or incomplete on ${llms ? llms.failing : 0} of the scored sites, and that check is one of the cheapest to pass. Then structured data. Checks that almost no site passes need work on the server, so plan them last. Run ${scan} on your own URL to see where you land. Two articles go deeper: <a href="${links[0].href}">${escapeHtml(links[0].title)}</a> and <a href="${links[1].href}">${escapeHtml(links[1].title)}</a>.`,
    `The index cannot see a whole site: it reads one page per domain, so a good home page can hide a broken checkout. It cannot judge whether the text is true, useful or written by a person. It does not get past a login, a consent wall or a bot challenge, so a site that blocks it counts as unreadable, not as bad.${allFail ? " One check fails on every site in this run, and that is a limit of the measurement, not a fact about every sitemap." : ""} The list is ${s.counts.listed} chosen sites, not the web. Read the numbers as a snapshot with a date, and compare the same site over time rather than two sites against each other.`,
  ];
}

function bestWorstTable(rows, lang, text) {
  const body = rows
    .map(
      (entry, index) => `<tr><td class="num">${index + 1}</td><td><a href="${escapeHtml(entry.url)}" rel="noopener">${escapeHtml(entry.name)}</a></td><td>${escapeHtml(entry.domain)}</td><td class="num">${entry.score}</td></tr>`,
    )
    .join("");
  return `<div class="table-wrap"><table class="data-table">
<thead><tr><th scope="col">${text.colRank}</th><th scope="col">${text.colSite}</th><th scope="col">${text.colDomain}</th><th scope="col">${text.colScore}</th></tr></thead>
<tbody>${body}</tbody>
</table></div>`;
}

export function reportPageData(lang, summary) {
  const s = summary;
  const isDe = lang === "de";
  const text = copy(lang);
  const t = stamp(s, isDe ? "de" : "en");
  const canonical = `${SITE.origin}${reportPath(lang)}`;
  const slugPair = isDe
    ? ["website-fuer-ki-agenten", "chatgpt-sieht-website-nicht"]
    : ["make-site-readable-by-ai-agents", "how-to-check-ai-crawler-access"];
  const links = slugPair.map((slug) => article(slug, isDe ? "de" : "en")).filter(Boolean).map((item) => ({
    href: articlePath(item),
    title: item.title,
  }));

  const description = isDe
    ? `Ein laufender Bericht über die Lesbarkeit öffentlicher Websites für KI-Agenten: ${s.counts.scored} von ${s.counts.listed} bewertet am ${t.day}, Median ${s.median}/100, ${s.counts.blocked} blockiert.`
    : `A living report on how well AI agents can read public sites: ${s.counts.scored} of ${s.counts.listed} scored on ${t.day}, median ${s.median}/100, ${s.counts.blocked} blocked.`;

  const top = s.checks.slice(0, 3);
  const failingTable = `<div class="table-wrap"><table class="data-table">
<caption>${escapeHtml(text.checkCaption(s))}</caption>
<thead><tr><th scope="col">${text.colCheck}</th><th scope="col">${text.colFailing}</th><th scope="col">${text.colShareShort}</th></tr></thead>
<tbody>${top
    .map(
      (check) =>
        `<tr><td>${escapeHtml(isDe ? check.labelDe : check.label)}</td><td class="num" data-figure="check-${check.name}">${check.failing}</td><td class="num">${shareText(check.share, lang)}</td></tr>`,
    )
    .join("")}</tbody>
</table></div>`;

  const keyTable = `<div class="table-wrap"><table class="data-table">
<caption>${escapeHtml(text.keyCaption(s))}</caption>
<thead><tr><th scope="col">${text.colResult}</th><th scope="col">${text.colSites}</th><th scope="col">${text.colShare}</th><th scope="col">${text.colChecked}</th></tr></thead>
<tbody>
<tr><td>${text.rowScored}</td><td class="num" data-figure="scored">${s.counts.scored}</td><td class="num">${shareText(s.shares.scored, lang)}</td><td><time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time></td></tr>
<tr><td>${text.rowBlocked}</td><td class="num" data-figure="blocked">${s.counts.blocked}</td><td class="num">${shareText(s.shares.blocked, lang)}</td><td><time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time></td></tr>
<tr><td>${text.rowUnreachable}</td><td class="num" data-figure="unreachable">${s.counts.unreachable}</td><td class="num">${shareText(s.shares.unreachable, lang)}</td><td><time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time></td></tr>
<tr><td>${text.rowMedian}</td><td class="num" data-figure="median">${decimal(s.median, lang)}</td><td class="num">${text.ofHundred}</td><td><time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time></td></tr>
</tbody></table></div>`;

  const bandTable = `<div class="table-wrap"><table class="data-table">
<thead><tr><th scope="col">${text.colBand}</th><th scope="col">${text.colSites}</th><th scope="col">${text.colShare}</th></tr></thead>
<tbody>${s.bands
    .map((band) => `<tr><td>${band.label}</td><td class="num" data-figure="band-${band.key}">${band.count}</td><td class="num">${shareText(band.share, lang)}</td></tr>`)
    .join("")}</tbody>
</table></div>`;

  const paragraphs = findingParagraphs(s, lang, links)
    .map((paragraph) => `<p>${paragraph}</p>`)
    .join("\n");

  const attribution = `AI Readiness Index, aiindex.codered-engine.workers.dev, checked ${formatDate(new Date(s.asOf).toISOString().slice(0, 10), "en")}`;
  const quote = isDe
    ? `Von ${s.counts.listed} öffentlichen Websites am ${t.full} erhielten ${s.counts.scored} eine Bewertung, ${s.counts.blocked} blockierten den Crawler und ${s.counts.unreachable} waren nicht erreichbar. Der Median der ${s.counts.scored} bewerteten Seiten liegt bei ${decimal(s.median, "de")} von 100. Die Prüfung „${s.checks[0].labelDe}“ scheitert bei ${s.checks[0].failing} Seiten.`
    : `Of ${s.counts.listed} public sites checked on ${t.full}, ${s.counts.scored} were scored, ${s.counts.blocked} blocked the crawler and ${s.counts.unreachable} could not be reached. The median score of the ${s.counts.scored} scored sites is ${s.median} of 100. The ${s.checks[0].label.toLowerCase()} check fails on ${s.checks[0].failing} of them.`;

  const content = `<p class="crumbs"><a href="${isDe ? "/de/" : "/"}">${isDe ? "Startseite" : "Home"}</a> / <a href="/ai-readiness">AI readiness</a> / ${escapeHtml(text.kicker)}</p>
<h1>${escapeHtml(text.h1)}</h1>
<p class="meta">${text.metaSource}: <a href="${REPORT_INDEX_URL}">${escapeHtml(REPORT_INDEX_URL.replace(/^https:\/\//, "").replace(/\/$/, ""))}</a> · <time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time></p>
<p class="lead">${escapeHtml(text.lead(s, t))}</p>

<section class="block"><h2>${text.keyHeading}</h2>
${keyTable}
<p>${escapeHtml(text.metaRefresh)}</p></section>

<section class="block"><h2>${text.bandHeading}</h2>
<p>${text.bandIntro(s)}</p>
<figure class="report-figure">
${bandChart(s, { chartTitle: text.chartTitle(s), chartDesc: text.chartDesc(s) })}
<figcaption>${escapeHtml(text.bandCaption)}</figcaption>
</figure>
${bandTable}</section>

<section class="block"><h2>${text.topHeading}</h2>
<p>${escapeHtml(text.topCaption(s))}</p>
<h3>${text.bestHeading}</h3>
${bestWorstTable(s.best, lang, text)}
<h3>${text.worstHeading}</h3>
${bestWorstTable(s.worst, lang, text)}</section>

<section class="block"><h2>${text.checkHeading}</h2>
<p>${text.checkIntro(s, s.checks[0], t)}</p>
${failingTable}</section>

<section class="block"><h2>${text.findingHeading}</h2>
${paragraphs}</section>

<section class="block"><h2>${text.citeHeading}</h2>
<p>${text.citeIntro}</p>
<div class="cite"><p>${escapeHtml(quote)}</p></div>
<p class="cite-line"><strong>${text.citeLineLabel}</strong> ${escapeHtml(attribution)}</p>
<p class="licence">${escapeHtml(text.licenceLine)} <a href="${LICENCE_URL}" rel="noopener">${text.licenceLink}</a></p>
<p>${escapeHtml(text.footnote(s))} <a href="${REPORT_API}">index.json</a></p></section>

<section class="block"><h2>${isDe ? "Der Bericht für Dezember 2026" : "The December 2026 report"}</h2>
<p>${isDe
    ? `Eine feste Momentaufnahme desselben Index: die Notenverteilung, die häufigsten Fehlschläge, der Abstand zwischen den Kategorien und die Grenzen der Daten. <a href="${stateReportPath("de")}">${escapeHtml(stateReportTitle("de"))}</a> — Zahlen vom ${formatDate(String(STATE_REPORT.asOf).slice(0, 10), "de")}.`
    : `A fixed snapshot of the same index: the grade distribution, the checks that fail most often, the gap between categories and the limits of the data. <a href="${stateReportPath("en")}">${escapeHtml(stateReportTitle("en"))}</a> — numbers taken ${formatDate(String(STATE_REPORT.asOf).slice(0, 10), "en")}.`}</p></section>

<section class="block"><h2>${text.checkYourHeading}</h2>
<p>${text.checkYourText}</p>
<ul class="product-list">
<li><a href="${SCAN_URL}" rel="noopener">${text.scanLabel}</a><p>${text.scanText}</p></li>
<li><a href="${REPORT_INDEX_URL}" rel="noopener">${text.indexLabel}</a><p>${text.indexText}</p></li>
</ul>
<p>${text.readMore} ${links.map((link) => `<a href="${link.href}">${escapeHtml(link.title)}</a>`).join(" · ")}</p>
<p><a href="/ai-readiness">${text.hubLabel}</a></p></section>`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        "@id": `${canonical}#report`,
        headline: text.title,
        name: text.title,
        description,
        url: canonical,
        inLanguage: lang,
        dateModified: s.asOf,
        isAccessibleForFree: true,
        license: LICENCE_URL,
        author: { "@type": "Organization", name: SITE.author, url: SITE.origin },
        publisher: { "@type": "Organization", name: SITE.author, url: SITE.origin },
        isBasedOn: {
          "@type": "Dataset",
          name: "AI Readiness Index",
          url: REPORT_INDEX_URL,
          dateModified: s.asOf,
          license: LICENCE_URL,
        },
      },
      breadcrumbJsonLd([
        { name: isDe ? "Startseite" : "Home", url: isDe ? `${SITE.origin}/de/` : `${SITE.origin}/` },
        { name: "AI readiness", url: `${SITE.origin}/ai-readiness` },
        { name: text.title, url: canonical },
      ]),
    ],
  };

  const alternates = [
    { hreflang: "en", href: `${SITE.origin}${REPORT_PATH_EN}` },
    { hreflang: "de", href: `${SITE.origin}${REPORT_PATH_DE}` },
    { hreflang: "x-default", href: `${SITE.origin}${REPORT_PATH_EN}` },
  ];

  return {
    title: text.title,
    description,
    canonical,
    content,
    alternates,
    jsonLd,
    asOf: s.asOf,
  };
}

/** One line for the feeds and for cross-links. */
export function reportSummaryLine(lang, summary) {
  const t = stamp(summary, lang);
  return lang === "de"
    ? `Laufender Bericht: ${summary.counts.scored} von ${summary.counts.listed} öffentlichen Websites bewertet (Median ${summary.median}/100), ${summary.counts.blocked} blockiert. Stand ${t.full}.`
    : `Living report: ${summary.counts.scored} of ${summary.counts.listed} public sites scored (median ${summary.median}/100), ${summary.counts.blocked} blocked. Taken ${t.full}.`;
}

export { stampText };
