// The State of AI Readiness, December 2026.
//
// A fixed data report, not a live page. scripts/build-state-report.mjs reads the
// public data API at build time and writes src/state-report.generated.js; this
// file only formats that snapshot. Every figure comes from the snapshot, and
// every section prints the snapshot date next to its numbers.

import { SITE } from "./catalog.js";
import { escapeHtml } from "./markdown.js";
import { REPORT_PDF_FILENAME, REPORT_PDF_PAGES, REPORT_PDF_PATH } from "./report-pdf.js";
import { breadcrumbJsonLd, formatDate } from "./site.js";

export const STATE_REPORT_PATH_EN = "/state-of-ai-readiness-december-2026";
export const STATE_REPORT_PATH_DE = "/de/stand-der-ki-lesbarkeit-dezember-2026";
export const STATE_REPORT_PATHS = [STATE_REPORT_PATH_EN, STATE_REPORT_PATH_DE];
export const STATE_REPORT_PUBLISHED = "2026-12-11";
export const STATE_REPORT_DATASET = "https://huggingface.co/datasets/codered-engine/ai-readiness-index";
export const STATE_REPORT_API = "https://data.codered-engine.workers.dev";
export const STATE_REPORT_LICENCE_URL = "https://creativecommons.org/licenses/by/4.0/";
export const STATE_REPORT_LICENCE = "CC BY 4.0";

export function stateReportPath(lang) {
  return lang === "de" ? STATE_REPORT_PATH_DE : STATE_REPORT_PATH_EN;
}

const FONT = "ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif";
const ACCENT = "#1b4d3e";
const MUTED = "#8b8f97";

const REASON_LABELS = {
  "robots-blocked": { en: "robots.txt blocks the crawler", de: "robots.txt sperrt den Crawler" },
  "http-error": { en: "HTTP error", de: "HTTP-Fehler" },
  "rate-limited": { en: "rate limit", de: "Ratenbegrenzung" },
  timeout: { en: "timeout", de: "Zeitüberschreitung" },
  "blocked-url": { en: "redirect to another domain", de: "Weiterleitung auf eine andere Domain" },
};

function decimal(value, lang) {
  return lang === "de" ? String(value).replace(".", ",") : String(value);
}

function shareText(value, lang) {
  return lang === "de" ? `${decimal(value, "de")} %` : `${value}%`;
}

function stamp(s, lang) {
  const date = new Date(s.asOf);
  const day = formatDate(date.toISOString().slice(0, 10), lang);
  const time = `${String(date.getUTCHours()).padStart(2, "0")}:${String(date.getUTCMinutes()).padStart(2, "0")} UTC`;
  return { day, time, full: `${day}, ${time}` };
}

function gradeSlug(grade) {
  return grade.replace("+", "-plus");
}

/** The exact strings the tables print, keyed by their data-figure name. */
export function stateFigures(s, lang) {
  const figures = {
    "state-listed": String(s.counts.listed),
    "state-scored": String(s.counts.scored),
    "state-unscored": String(s.counts.unscored),
    "state-median": decimal(s.scores.median, lang),
    "state-mean": decimal(s.scores.mean, lang),
    "state-min": String(s.scores.min),
    "state-max": String(s.scores.max),
    "state-q1": String(s.scores.q1),
    "state-q3": String(s.scores.q3),
    "state-ge60": String(s.scores.ge60),
    "state-ge60-share": shareText(s.scores.ge60Share, lang),
    "state-ge80": String(s.scores.ge80),
    "state-llms-served": String(s.llms.served),
    "state-llms-served-share": shareText(s.llms.servedShare, lang),
    "state-llms-complete": String(s.llms.complete),
    "state-llms-partial": String(s.llms.partial),
    "state-llms-none": String(s.llms.none),
    "state-robots-pass": String(s.robots.pass),
    "state-robots-partial": String(s.robots.partial),
    "state-robots-fail": String(s.robots.fail),
    "state-robots-pass-share": shareText(s.robots.passShare, lang),
    "state-sitemap-fail": String(s.sitemap.fail),
    "state-blocked-robots-share": shareText(s.blocked.robotsShare, lang),
    "state-blocked-unscored": String(s.blocked.unscored),
    "state-blocked-share": shareText(s.blocked.share, lang),
  };
  for (const grade of s.grades) figures[`state-grade-${gradeSlug(grade.key)}`] = String(grade.count);
  for (const band of s.bands) figures[`state-band-${band.key}`] = String(band.count);
  for (const check of s.checks) {
    figures[`state-check-${check.id}-fail`] = String(check.fail);
    figures[`state-check-${check.id}-mean`] = decimal(check.meanPoints, lang);
  }
  for (const category of s.categories) {
    figures[`state-category-${category.id}-median`] = decimal(category.median, lang);
    figures[`state-category-${category.id}-count`] = String(category.count);
  }
  for (const reason of s.blocked.reasons) figures[`state-reason-${reason.code}`] = String(reason.count);
  return figures;
}

function cell(figures, name, { num = true, extra = "" } = {}) {
  const value = figures[name];
  if (value === undefined) throw new Error(`no figure named ${name}`);
  return `<td${num ? ' class="num"' : ""}${extra ? ` ${extra}` : ""} data-figure="${name}">${escapeHtml(value)}</td>`;
}

function svgOpen(id, title, desc, width, height) {
  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="${id}-title ${id}-desc" xmlns="http://www.w3.org/2000/svg">
<title id="${id}-title">${escapeHtml(title)}</title>
<desc id="${id}-desc">${escapeHtml(desc)}</desc>`;
}

/**
 * A horizontal bar chart. Bars are scaled to `max`, which is either the largest
 * value (counts) or 100 (a share). No library, no request, no script.
 */
function barsChart({ id, rows, max, title, desc, labelWidth = 178, valueWidth = 132, height = null }) {
  const width = 640;
  const rowHeight = 30;
  const top = 8;
  const barHeight = 16;
  const plotWidth = width - labelWidth - valueWidth;
  const totalHeight = height || top * 2 + rows.length * rowHeight;
  const bars = rows
    .map((row, index) => {
      const y = top + index * rowHeight;
      const raw = Number.isFinite(row.value) ? row.value : 0;
      const bar = Math.max(raw <= 0 ? 2 : 3, Math.round((raw / max) * plotWidth));
      const fill = row.muted ? MUTED : ACCENT;
      return `<g>
<text x="0" y="${y + 15}" font-size="11" fill="#3a3d44" font-family="${FONT}">${escapeHtml(row.label)}</text>
<rect x="${labelWidth}" y="${y + 4}" width="${bar}" height="${barHeight}" rx="2" fill="${fill}"></rect>
<text x="${labelWidth + bar + 7}" y="${y + 16}" font-size="11" fill="#17181c" font-family="${FONT}">${escapeHtml(row.text)}</text>
</g>`;
    })
    .join("\n");
  return `${svgOpen(id, title, desc, width, totalHeight)}
<line x1="${labelWidth - 5}" y1="${top}" x2="${labelWidth - 5}" y2="${totalHeight - top}" stroke="#e2e3e7"></line>
${bars}
</svg>`;
}

function populationChart(s, lang, t) {
  const width = 640;
  const barY = 8;
  const barHeight = 38;
  const scale = width - 2;
  const segments = [
    { key: "scored", label: lang === "de" ? "bewertet" : "scored", count: s.counts.scored, fill: ACCENT },
    { key: "robots", label: "robots.txt", count: s.blocked.robots, fill: "#7a3b12" },
    { key: "http", label: lang === "de" ? "HTTP-Fehler" : "HTTP error", count: s.blocked.reasons.find((r) => r.code === "http-error")?.count ?? 0, fill: "#a5643b" },
    { key: "rate", label: lang === "de" ? "Rate-Limit" : "rate limit", count: s.blocked.reasons.find((r) => r.code === "rate-limited")?.count ?? 0, fill: "#c99a76" },
    { key: "timeout", label: "timeout", count: s.blocked.reasons.find((r) => r.code === "timeout")?.count ?? 0, fill: "#dcc2ae" },
    { key: "url", label: lang === "de" ? "Weiterleitung" : "redirect", count: s.blocked.reasons.find((r) => r.code === "blocked-url")?.count ?? 0, fill: "#b9bcc2" },
  ];
  let x = 1;
  const rects = segments.map((segment) => {
    const w = Math.max(3, Math.round((segment.count / s.counts.listed) * scale));
    const rect = `<rect x="${x}" y="${barY}" width="${w}" height="${barHeight}" fill="${segment.fill}"><title>${escapeHtml(segment.label)}: ${segment.count}</title></rect>`;
    x += w;
    return rect;
  }).join("");
  const line1 = [segments[0], segments[1]].map((segment) => `${segment.label} ${segment.count}`).join(" · ");
  const line2 = segments.slice(2).map((segment) => `${segment.label} ${segment.count}`).join(" · ");
  return `${svgOpen("state-chart-population", lang === "de" ? `Die 300 gelisteten Domains am ${t.full}` : `The 300 listed domains on ${t.full}`, line1 + "; " + line2, width, 96)}
${rects}
<text x="1" y="66" font-size="10.5" fill="#5c6068" font-family="${FONT}">${escapeHtml(line1)}</text>
<text x="1" y="84" font-size="10.5" fill="#5c6068" font-family="${FONT}">${escapeHtml(line2)}</text>
</svg>`;
}

function figure(id, chart, caption, lang, s) {
  return `<figure class="report-figure">\n${chart}\n<figcaption><span class="fig-label">${lang === "de" ? "Abbildung" : "Figure"} ${id}.</span> ${escapeHtml(caption)} <time datetime="${escapeHtml(s.asOf)}">${escapeHtml(stamp(s, lang).full)}</time>.</figcaption>\n</figure>`;
}

export function stateReportTitle(lang) {
  return lang === "de"
    ? "Der Stand der KI-Lesbarkeit, Dezember 2026"
    : "The State of AI Readiness, December 2026";
}

function articleTitle(lang) {
  return stateReportTitle(lang);
}

export function stateReportPageData(lang, s) {
  const isDe = lang === "de";
  const t = stamp(s, lang);
  const figures = stateFigures(s, lang);
  const canonical = `${SITE.origin}${stateReportPath(lang)}`;
  const title = articleTitle(lang, s);
  const description = isDe
    ? `Ein Datenbericht über ${s.counts.scored} öffentliche Startseiten, erhoben am ${t.day}: Noten, Prüfungen, Kategorien und die Grenzen der Messung.`
    : `A data report on ${s.counts.scored} public home pages, taken on ${t.day}: grades, checks, categories and the limits of the measurement.`;
  const checkLabel = (check) => (isDe ? check.de : check.name);

  const meta = `<p class="meta">${isDe ? "Datenbericht" : "Data report"} · <time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time> · ${s.counts.listed} ${isDe ? "Domains gelistet" : "domains listed"}, ${s.counts.scored} ${isDe ? "bewertet" : "scored"}</p>`;

  const keyTable = `<div class="table-wrap"><table class="data-table">
<caption>${isDe ? `Die Liste auf einen Blick. Erhoben am ${t.full}.` : `The list at a glance. Taken ${t.full}.`}</caption>
<thead><tr><th scope="col">${isDe ? "Zahl" : "Figure"}</th><th scope="col">${isDe ? "Wert" : "Value"}</th><th scope="col">${isDe ? "Erhoben" : "Taken"}</th></tr></thead>
<tbody>
<tr><td>${isDe ? "Gelistete Domains" : "Domains listed"}</td>${cell(figures, "state-listed")}<td><time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time></td></tr>
<tr><td>${isDe ? "Bewertete Seiten" : "Scored sites"}</td>${cell(figures, "state-scored")}<td><time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time></td></tr>
<tr><td>${isDe ? "Ohne Bewertung" : "Without a score"}</td>${cell(figures, "state-unscored")}<td><time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time></td></tr>
<tr><td>${isDe ? "Median der Punktzahl" : "Median score"}</td>${cell(figures, "state-median")}<td><time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time></td></tr>
<tr><td>${isDe ? "Mittelwert" : "Mean score"}</td>${cell(figures, "state-mean")}<td><time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time></td></tr>
<tr><td>${isDe ? "Niedrigster Wert" : "Lowest score"}</td>${cell(figures, "state-min")}<td><time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time></td></tr>
<tr><td>${isDe ? "Unteres Quartil" : "Lower quartile"}</td>${cell(figures, "state-q1")}<td><time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time></td></tr>
<tr><td>${isDe ? "Oberes Quartil" : "Upper quartile"}</td>${cell(figures, "state-q3")}<td><time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time></td></tr>
<tr><td>${isDe ? "Bester Wert" : "Best score"}</td>${cell(figures, "state-max")}<td><time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time></td></tr>
<tr><td>${isDe ? "Seiten mit 60 oder mehr" : "Sites at 60 or more"}</td>${cell(figures, "state-ge60")}<td><time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time></td></tr>
<tr><td>${isDe ? "Seiten mit 80 oder mehr" : "Sites at 80 or more"}</td><td class="num" data-figure="state-ge80">${s.scores.ge80}</td><td><time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time></td></tr>
</tbody></table></div>`;

  const gradeTable = `<div class="table-wrap"><table class="data-table">
<caption>${isDe ? `Noten der ${s.counts.scored} bewerteten Seiten. Erhoben am ${t.full}.` : `Grades of the ${s.counts.scored} scored sites. Taken ${t.full}.`}</caption>
<thead><tr><th scope="col">${isDe ? "Note" : "Grade"}</th><th scope="col">${isDe ? "Seiten" : "Sites"}</th><th scope="col">${isDe ? "Anteil" : "Share"}</th></tr></thead>
<tbody>${s.grades.map((grade) => `<tr><td>${escapeHtml(grade.key)}</td>${cell(figures, `state-grade-${gradeSlug(grade.key)}`)}<td>${escapeHtml(shareText(grade.share, lang))}</td></tr>`).join("")}</tbody>
</table></div>`;

  const bandTable = `<div class="table-wrap"><table class="data-table">
<caption>${isDe ? `Punktzahl in Zehnerschritten, ${s.counts.scored} Seiten. Erhoben am ${t.full}.` : `Score in ten-point steps, ${s.counts.scored} sites. Taken ${t.full}.`}</caption>
<thead><tr><th scope="col">${isDe ? "Punkte" : "Score"}</th><th scope="col">${isDe ? "Seiten" : "Sites"}</th><th scope="col">${isDe ? "Anteil" : "Share"}</th></tr></thead>
<tbody>${s.bands.map((band) => `<tr><td>${band.label}</td>${cell(figures, `state-band-${band.key}`)}<td>${escapeHtml(shareText(band.share, lang))}</td></tr>`).join("")}</tbody>
</table></div>`;

  const checkTable = `<div class="table-wrap"><table class="data-table">
<caption>${isDe ? `Die ${s.counts.checks} Prüfungen und ihre Punkte, über ${s.counts.scored} Seiten. Erhoben am <time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time>.` : `The ${s.counts.checks} checks and their points, across ${s.counts.scored} sites. Taken <time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time>.`}</caption>
<thead><tr><th scope="col">${isDe ? "Prüfung" : "Check"}</th><th scope="col">${isDe ? "Max." : "Max"}</th><th scope="col">${isDe ? "Ø Punkte" : "Mean points"}</th><th scope="col">${isDe ? "Null" : "Zero"}</th><th scope="col">${isDe ? "Teilweise" : "Partial"}</th><th scope="col">${isDe ? "Voll" : "Full"}</th></tr></thead>
<tbody>${s.checks.map((check) => `<tr><td>${escapeHtml(checkLabel(check))}</td><td class="num">${check.max}</td>${cell(figures, `state-check-${check.id}-mean`)}${cell(figures, `state-check-${check.id}-fail`)}<td class="num">${check.partial}</td><td class="num">${check.pass}</td></tr>`).join("")}</tbody>
</table></div>`;

  const topTable = `<div class="table-wrap"><table class="data-table">
<caption>${isDe ? `Die 20 besten Domains nach Punktzahl, Stand ${t.full}.` : `The top 20 domains by score, as held on ${t.full}.`}</caption>
<thead><tr><th scope="col">#</th><th scope="col">${isDe ? "Domain" : "Domain"}</th><th scope="col">${isDe ? "Kategorie" : "Category"}</th><th scope="col">${isDe ? "Punkte" : "Score"}</th><th scope="col">${isDe ? "Note" : "Grade"}</th></tr></thead>
<tbody>${s.top.map((site) => `<tr><td class="num">${site.rank}</td><td><a href="https://${escapeHtml(site.domain)}/" rel="noopener">${escapeHtml(site.domain)}</a></td><td>${escapeHtml(isDe ? site.de : site.category)}</td><td class="num">${site.score}</td><td>${escapeHtml(site.grade)}</td></tr>`).join("")}</tbody>
</table></div>`;

  const categoryTable = `<div class="table-wrap"><table class="data-table">
<caption>${isDe ? `Median je Kategorie, ${s.counts.scored} Seiten. Erhoben am ${t.full}.` : `Median by category, ${s.counts.scored} sites. Taken ${t.full}.`}</caption>
<thead><tr><th scope="col">${isDe ? "Kategorie" : "Category"}</th><th scope="col">${isDe ? "Seiten" : "Sites"}</th><th scope="col">${isDe ? "Median" : "Median"}</th><th scope="col">${isDe ? "Spanne" : "Range"}</th></tr></thead>
<tbody>${s.categories.map((category) => `<tr><td>${escapeHtml(isDe ? category.de : category.id)}</td>${cell(figures, `state-category-${category.id}-count`)}${cell(figures, `state-category-${category.id}-median`)}<td class="num">${category.min}–${category.max}</td></tr>`).join("")}</tbody>
</table></div>`;

  const reasonTable = `<div class="table-wrap"><table class="data-table">
<caption>${isDe ? `Warum ${s.blocked.unscored} Domains keine Bewertung haben. Erhoben am ${t.full}.` : `Why ${s.blocked.unscored} domains have no score. Taken ${t.full}.`}</caption>
<thead><tr><th scope="col">${isDe ? "Grund" : "Reason"}</th><th scope="col">${isDe ? "Domains" : "Domains"}</th><th scope="col">${isDe ? "Anteil der 300" : "Share of 300"}</th></tr></thead>
<tbody>${s.blocked.reasons.map((reason) => `<tr><td>${escapeHtml((REASON_LABELS[reason.code] || { en: reason.code, de: reason.code })[isDe ? "de" : "en"])}</td>${cell(figures, `state-reason-${reason.code}`)}<td>${escapeHtml(shareText(reason.share, lang))}</td></tr>`).join("")}
<tr><td><strong>${isDe ? "Zusammen" : "Total"}</strong></td><td class="num" data-figure="state-blocked-unscored">${s.blocked.unscored}</td><td data-figure="state-blocked-share">${escapeHtml(figures["state-blocked-share"])}</td></tr></tbody>
</table></div>`;

  const robotsTable = `<div class="table-wrap"><table class="data-table">
<thead><tr><th scope="col">${isDe ? "Ergebnis" : "Result"}</th><th scope="col">${isDe ? "Seiten" : "Sites"}</th><th scope="col">${isDe ? "Anteil" : "Share"}</th></tr></thead>
<tbody>
<tr><td>${isDe ? "Volle Punktzahl" : "Full points"}</td>${cell(figures, "state-robots-pass")}<td data-figure="state-robots-pass-share">${escapeHtml(figures["state-robots-pass-share"])}</td></tr>
<tr><td>${isDe ? "Teilweise" : "Partial"}</td>${cell(figures, "state-robots-partial")}<td>${escapeHtml(shareText(Math.round((s.robots.partial / s.counts.scored) * 1000) / 10, lang))}</td></tr>
<tr><td>${isDe ? "Null" : "Zero"}</td>${cell(figures, "state-robots-fail")}<td>${escapeHtml(shareText(Math.round((s.robots.fail / s.counts.scored) * 1000) / 10, lang))}</td></tr>
</tbody></table></div>`;

  const llmsTable = `<div class="table-wrap"><table class="data-table">
<thead><tr><th scope="col">${isDe ? "Ergebnis" : "Result"}</th><th scope="col">${isDe ? "Seiten" : "Sites"}</th><th scope="col">${isDe ? "Anteil" : "Share"}</th></tr></thead>
<tbody>
<tr><td>${isDe ? "Volle Punktzahl" : "Full points"}</td>${cell(figures, "state-llms-complete")}<td>${escapeHtml(shareText(s.llms.completeShare, lang))}</td></tr>
<tr><td>${isDe ? "Teilweise" : "Partial"}</td>${cell(figures, "state-llms-partial")}<td>${escapeHtml(shareText(Math.round((s.llms.partial / s.counts.scored) * 1000) / 10, lang))}</td></tr>
<tr><td>${isDe ? "Nichts Verwertbares" : "Nothing usable"}</td>${cell(figures, "state-llms-none")}<td>${escapeHtml(shareText(Math.round((s.llms.none / s.counts.scored) * 1000) / 10, lang))}</td></tr>
<tr><td>${isDe ? "Mindestens ein Punkt" : "At least one point"}</td>${cell(figures, "state-llms-served")}<td data-figure="state-llms-served-share">${escapeHtml(figures["state-llms-served-share"])}</td></tr>
</tbody></table></div>`;

  const chartGrades = barsChart({
    id: "state-chart-grades",
    title: isDe ? `Noten der ${s.counts.scored} bewerteten Seiten` : `Grades of the ${s.counts.scored} scored sites`,
    desc: s.grades.map((grade) => `${grade.key}: ${grade.count}`).join("; "),
    max: Math.max(...s.grades.map((grade) => grade.count), 1),
    rows: s.grades.map((grade) => ({ label: grade.key, value: grade.count, text: `${grade.count} (${shareText(grade.share, lang)})` })),
  });

  const chartBands = barsChart({
    id: "state-chart-bands",
    title: isDe ? `Punktzahl in Zehnerschritten, ${s.counts.scored} Seiten` : `Score in ten-point steps, ${s.counts.scored} sites`,
    desc: s.bands.map((band) => `${band.label}: ${band.count}`).join("; "),
    max: Math.max(...s.bands.map((band) => band.count), 1),
    rows: s.bands.map((band) => ({ label: band.label, value: band.count, text: `${band.count} (${shareText(band.share, lang)})` })),
  });

  const chartChecks = barsChart({
    id: "state-chart-checks",
    title: isDe ? "Anteil der Seiten ohne Punkt je Prüfung" : "Share of sites with zero points, by check",
    desc: s.checks.map((check) => `${checkLabel(check)}: ${check.fail} (${check.failShare}%)`).join("; "),
    max: 100,
    labelWidth: 186,
    valueWidth: 132,
    rows: s.checks.map((check) => ({
      label: checkLabel(check),
      value: check.failShare,
      text: `${check.fail} (${shareText(check.failShare, lang)})`,
      muted: check.id === "sitemap",
    })),
  });

  const chartRobots = barsChart({
    id: "state-chart-robots",
    title: isDe ? "KI-Crawler-Zugriff in robots.txt" : "AI crawler access in robots.txt",
    desc: `${s.robots.pass} / ${s.robots.partial} / ${s.robots.fail}`,
    max: s.counts.scored,
    rows: [
      { label: isDe ? "Volle Punktzahl" : "Full points", value: s.robots.pass, text: `${s.robots.pass} (${shareText(s.robots.passShare, lang)})` },
      { label: isDe ? "Teilweise" : "Partial", value: s.robots.partial, text: String(s.robots.partial) },
      { label: isDe ? "Null" : "Zero", value: s.robots.fail, text: String(s.robots.fail) },
    ],
  });

  const chartLlms = barsChart({
    id: "state-chart-llms",
    title: isDe ? "llms.txt: volle, teilweise und keine Punkte" : "llms.txt: full, partial and zero points",
    desc: `${s.llms.complete} / ${s.llms.partial} / ${s.llms.none}`,
    max: s.counts.scored,
    rows: [
      { label: isDe ? "Volle Punktzahl" : "Full points", value: s.llms.complete, text: `${s.llms.complete} (${shareText(s.llms.completeShare, lang)})` },
      { label: isDe ? "Teilweise" : "Partial", value: s.llms.partial, text: String(s.llms.partial) },
      { label: isDe ? "Nichts Verwertbares" : "Nothing usable", value: s.llms.none, text: String(s.llms.none) },
    ],
  });

  const chartCategories = barsChart({
    id: "state-chart-categories",
    title: isDe ? "Median der Punktzahl je Kategorie" : "Median score by category",
    desc: s.categories.map((category) => `${isDe ? category.de : category.id}: ${category.median} (n=${category.count})`).join("; "),
    max: 100,
    rows: s.categories.map((category) => ({
      label: `${isDe ? category.de : category.id} (n=${category.count})`,
      value: category.median,
      text: `${decimal(category.median, lang)}`,
    })),
  });

  const gradeCount = (key) => s.grades.find((grade) => grade.key === key)?.count ?? 0;
  const band = (key) => s.bands.find((item) => item.key === key);
  const check = (id) => s.checks.find((item) => item.id === id);
  const category = (id) => s.categories.find((item) => item.id === id);
  const saas = category("saas");
  const ecommerce = category("ecommerce");
  const gap = saas && ecommerce ? Math.round((saas.median - ecommerce.median) * 10) / 10 : null;
  const markdown = check("markdown-negotiation");
  const mcp = check("mcp");
  const interfaces = check("machine-interfaces");
  const llmsCheck = check("llms-txt");
  const answer = check("answer-signals");
  const semantic = check("semantic-html");

  const lead = isDe
    ? `Am ${t.full} enthielt der AI Readiness Index ${s.counts.listed} öffentliche Startseiten. ${s.counts.scored} hatten eine vollständige Bewertung, ${s.counts.unscored} nicht: Sie sperrten den Crawler, verweigerten die Anfrage oder antworteten nicht rechtzeitig. Der Median der ${s.counts.scored} liegt bei ${decimal(s.scores.median, lang)} von 100 Punkten. Eine Seite erreichte die Note B, keine ein A.`
    : `On ${t.full} the AI Readiness Index held ${s.counts.listed} public home pages. ${s.counts.scored} had a complete score and ${s.counts.unscored} did not: they blocked the crawler, refused the request or did not answer in time. The median of the ${s.counts.scored} is ${s.scores.median} out of 100. One site reached grade B. None reached A.`;

  // The PDF is the printed form of this page. The link text prints the page
  // count that scripts/build-report-pdf.mjs reads from the file, so the two
  // cannot drift apart.
  const downloadBlock = `<div class="block" id="download">
<p><a href="${REPORT_PDF_PATH}">${isDe ? `Den Bericht herunterladen (PDF, ${REPORT_PDF_PAGES} Seiten)` : `Download the report (PDF, ${REPORT_PDF_PAGES} pages)`}</a></p>
<p class="cite-line">${escapeHtml(`${title}. CodeRed Engineering, ${isDe ? "Dezember 2026" : "December 2026"}. ${canonical}`)}</p>
</div>`;

  const content = `<p class="crumbs"><a href="${isDe ? "/de/" : "/"}">${isDe ? "Startseite" : "Home"}</a> / <a href="/ai-readiness">AI readiness</a> / ${isDe ? "Datenbericht" : "Data report"}</p>
<h1>${escapeHtml(title)}</h1>
${meta}
<p class="lead">${escapeHtml(lead)}</p>
${downloadBlock}

<section class="block"><h2>${isDe ? "Die Liste auf einen Blick" : "The list at a glance"}</h2>
${keyTable}
<p>${isDe ? "Anteile sind auf eine Nachkommastelle gerundet. Die Summen in den Tabellen ergeben die bewertete Menge." : "Shares are rounded to one decimal. The tables add up to the scored set."}</p></section>

<section class="block"><h2>${isDe ? "So wurde gemessen" : "How we measured"}</h2>
<p>${isDe
    ? `Jede bewertete Startseite wurde einmal abgerufen und mit ${s.counts.checks} festen Prüfungen getestet, zusammen ${s.counts.points} Punkte. Die Punktzahl ist die Summe der Prüfpunkte. Methodenversion ${escapeHtml(String(s.methodVersion))}. Die Daten stammen aus der API unter <code>${escapeHtml(STATE_REPORT_API)}</code>; der Abruf erfolgte am ${t.full}.`
    : `Each scored home page was fetched once and tested with ${s.counts.checks} fixed checks worth ${s.counts.points} points. The score is the sum of the check points. Method version ${escapeHtml(String(s.methodVersion))}. The data comes from the API at <code>${escapeHtml(STATE_REPORT_API)}</code>; it was taken on ${t.full}.`}</p>
${checkTable}
<p>${isDe ? "„Null“ heißt: Die Prüfung fand nichts Verwertbares. „Teilweise“ heißt: einige Punkte. „Voll“ verlangt alle Punkte der Prüfung." : "“Zero” means the check found nothing usable. “Partial” means some points. “Full” requires every point of the check."}</p></section>

<section class="block" id="finding-1"><h2>1. ${isDe ? "Vier von fünf Seiten haben die Note F" : "Four in five sites grade F"}</h2>
<p>${isDe
    ? `<time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time>: ${gradeCount("F")} der ${s.counts.scored} bewerteten Seiten (${shareText(s.grades.find((g) => g.key === "F")?.share ?? 0, lang)}) erhielten ein F. ${gradeCount("D")} bekamen ein D, ${gradeCount("C")} ein C und ${gradeCount("B")} ein B. Keine Seite erreichte A oder A+. Die Notenstufen sind fest: A+ 95–100, A 88–94, B 80–87, C 70–79, D 60–69, F unter 60.`
    : `<time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time>: ${gradeCount("F")} of the ${s.counts.scored} scored sites (${shareText(s.grades.find((g) => g.key === "F")?.share ?? 0, lang)}) received an F. ${gradeCount("D")} got a D, ${gradeCount("C")} a C and ${gradeCount("B")} a B. No site reached A or A+. The grade bands are fixed: A+ 95–100, A 88–94, B 80–87, C 70–79, D 60–69, F below 60.`}</p>
<p>${isDe
    ? `Der Median liegt bei ${decimal(s.scores.median, lang)}. ${s.scores.ge60} Seiten (<span data-figure="state-ge60-share">${escapeHtml(shareText(s.scores.ge60Share, lang))}</span>) erreichen 60 oder mehr; nur ${s.scores.ge80} erreicht 80 oder mehr. Der beste Wert ist ${s.scores.max} (${escapeHtml(s.scores.best.domain)}), der schlechteste ${s.scores.min} (${escapeHtml(s.scores.worst.domain)}).`
    : `The median is ${s.scores.median}. ${s.scores.ge60} sites (<span data-figure="state-ge60-share">${escapeHtml(shareText(s.scores.ge60Share, lang))}</span>) reach 60 or more; only ${s.scores.ge80} reaches 80 or more. The best score is ${s.scores.max} (${escapeHtml(s.scores.best.domain)}) and the worst is ${s.scores.min} (${escapeHtml(s.scores.worst.domain)}).`}</p>
${figure(1, chartGrades, isDe ? `Noten der ${s.counts.scored} bewerteten Seiten. Jeder Balken ist eine Note; die Zahlen stehen auch in der Tabelle.` : `Grades of the ${s.counts.scored} scored sites. Each bar is one grade; the numbers are also in the table.`, lang, s)}
${gradeTable}</section>

<section class="block" id="finding-2"><h2>2. ${isDe ? "Die Mitte der Liste ist schmal" : "The middle of the list is narrow"}</h2>
<p>${isDe
    ? `<time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time>: Die Hälfte der bewerteten Seiten liegt zwischen ${s.scores.q1} und ${s.scores.q3} Punkten. ${band("40-49")?.count ?? 0} Seiten fallen in 40–49, ${band("50-59")?.count ?? 0} in 50–59; zusammen sind das ${(band("40-49")?.count ?? 0) + (band("50-59")?.count ?? 0)} von ${s.counts.scored}. Nur ${s.bands.filter((b) => b.key === "0-9" || b.key === "10-19").reduce((sum, b) => sum + b.count, 0)} liegen unter 20, nur ${s.bands.filter((b) => b.key === "90-100").reduce((sum, b) => sum + b.count, 0) + (band("80-89")?.count ?? 0)} über 80.`
    : `<time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time>: half of the scored sites lie between ${s.scores.q1} and ${s.scores.q3} points. ${band("40-49")?.count ?? 0} sites fall in 40–49 and ${band("50-59")?.count ?? 0} in 50–59; together that is ${(band("40-49")?.count ?? 0) + (band("50-59")?.count ?? 0)} of ${s.counts.scored}. Only ${s.bands.filter((b) => b.key === "0-9" || b.key === "10-19").reduce((sum, b) => sum + b.count, 0)} score below 20, and only ${s.bands.filter((b) => b.key === "90-100").reduce((sum, b) => sum + b.count, 0) + (band("80-89")?.count ?? 0)} above 80.`}</p>
<p>${isDe
    ? "Die Liste verteilt sich nicht über die ganze Skala. Sie sammelt sich in den Vierzigern und Fünfzigern, mit einem kurzen oberen Ende und einem etwas längeren unteren Ende."
    : "The list does not spread across the whole scale. It clusters in the forties and fifties, with a short upper tail and a slightly longer lower one."}</p>
${figure(2, chartBands, isDe ? `Punktzahl in Zehnerschritten. Die Balken sind auf die größte Gruppe skaliert, nicht auf 100.` : `Score in ten-point steps. Bars are scaled to the largest group, not to 100.`, lang, s)}
${bandTable}</section>

<section class="block" id="finding-3"><h2>3. ${isDe ? "Die Maschinendateien kosten die Punkte" : "The machine files are where sites lose points"}</h2>
<p>${isDe
    ? `<time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time>: Die Sitemap-Prüfung gab allen <span data-figure="state-sitemap-fail">${s.sitemap.fail}</span> Seiten null Punkte. Eine so gleichmäßige Zahl sagt mehr über die Regel als über das Web; wir werten sie deshalb nicht als Befund (siehe Grenzen). Ohne sie scheitert die Markdown-Aushandlung am häufigsten: ${markdown?.fail ?? 0} Seiten (${shareText(markdown?.failShare ?? 0, lang)}). Danach folgen MCP mit ${mcp?.fail ?? 0} (${shareText(mcp?.failShare ?? 0, lang)}), die Maschinenschnittstellen mit ${interfaces?.fail ?? 0} (${shareText(interfaces?.failShare ?? 0, lang)}) und llms.txt mit ${llmsCheck?.fail ?? 0} (${shareText(llmsCheck?.failShare ?? 0, lang)}).`
    : `<time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time>: the sitemap check gave zero points to all <span data-figure="state-sitemap-fail">${s.sitemap.fail}</span> sites. A result that uniform says more about the rule than about the web, so we do not count it as a finding (see Limits). Without it, markdown negotiation fails most often: ${markdown?.fail ?? 0} sites (${shareText(markdown?.failShare ?? 0, lang)}). MCP follows with ${mcp?.fail ?? 0} (${shareText(mcp?.failShare ?? 0, lang)}), machine interfaces with ${interfaces?.fail ?? 0} (${shareText(interfaces?.failShare ?? 0, lang)}) and llms.txt with ${llmsCheck?.fail ?? 0} (${shareText(llmsCheck?.failShare ?? 0, lang)}).`}</p>
<p>${isDe
    ? `Am anderen Ende stehen die Prüfungen, die die meisten Seiten bestehen: KI-Crawler-Zugriff (${s.robots.pass} voll, ${s.robots.partial} teilweise) und semantisches HTML (${semantic?.pass ?? 0} voll, ${semantic?.partial ?? 0} teilweise, kein Null). Ein „voll“ verlangt alle Punkte; deshalb zählt auch der teilweise Anteil: ${answer?.any ?? 0} Seiten holen einige Punkte für Antwortsignale, aber nur ${answer?.pass ?? 0} alle.`
    : `At the other end sit the checks most sites pass: AI crawler access (${s.robots.pass} full, ${s.robots.partial} partial) and semantic HTML (${semantic?.pass ?? 0} full, ${semantic?.partial ?? 0} partial, no zero). Full means every point, so the partial count matters too: ${answer?.any ?? 0} sites earn some points for answer signals, but only ${answer?.pass ?? 0} earn all of them.`}</p>
${figure(3, chartChecks, isDe ? `Anteil der Seiten ohne Punkt je Prüfung. Der graue Balken ist die Sitemap-Prüfung: null Punkte für alle Seiten, deshalb keine Aussage über Sitemaps.` : `Share of sites with zero points, by check. The grey bar is the sitemap check: zero points for every site, so it says nothing about sitemaps.`, lang, s)}
</section>

<section class="block" id="finding-4"><h2>4. ${isDe ? "Crawler-Zugriff ist die Ausnahme" : "Crawler access is the exception"}</h2>
<p>${isDe
    ? `<time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time>: ${s.robots.pass} der ${s.counts.scored} Seiten (${shareText(s.robots.passShare, lang)}) erhielten die volle Punktzahl für den KI-Crawler-Zugriff in der robots.txt, ${s.robots.partial} teilweise und ${s.robots.fail} keine. Eine robots.txt, die den Prüf-Crawler zulässt, ist die billigste der ${s.counts.checks} Prüfungen, und die meisten Seiten erfüllen sie bereits.`
    : `<time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time>: ${s.robots.pass} of the ${s.counts.scored} sites (${shareText(s.robots.passShare, lang)}) earned full points for AI crawler access in robots.txt, ${s.robots.partial} earned part and ${s.robots.fail} earned none. A robots.txt that allows the audit crawler is the cheapest of the ${s.counts.checks} checks, and most sites already do it.`}</p>
${figure(4, chartRobots, isDe ? `Ergebnis der robots.txt-Prüfung. Die Balken sind auf die ${s.counts.scored} bewerteten Seiten skaliert.` : `Result of the robots.txt check. Bars are scaled to the ${s.counts.scored} scored sites.`, lang, s)}
${robotsTable}</section>

<section class="block" id="finding-5"><h2>5. ${isDe ? "Nur zwei von fünf Seiten liefern llms.txt" : "llms.txt is served by two in five sites"}</h2>
<p>${isDe
    ? `<time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time>: ${s.llms.served} Seiten (${shareText(s.llms.servedShare, lang)}) holten mindestens einen Punkt für llms.txt. ${s.llms.complete} (${shareText(s.llms.completeShare, lang)}) erreichten alle ${llmsCheck?.max ?? 10} Punkte, ${s.llms.partial} einen Teil. ${s.llms.none} Seiten (${shareText(Math.round((s.llms.none / s.counts.scored) * 1000) / 10, lang)}) lieferten nichts, was die Prüfung verwenden konnte.`
    : `<time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time>: ${s.llms.served} sites (${shareText(s.llms.servedShare, lang)}) earned at least one point for llms.txt. ${s.llms.complete} (${shareText(s.llms.completeShare, lang)}) earned all ${llmsCheck?.max ?? 10} points and ${s.llms.partial} earned part of it. ${s.llms.none} sites (${shareText(Math.round((s.llms.none / s.counts.scored) * 1000) / 10, lang)}) served nothing the check could use.`}</p>
<p>${isDe
    ? "„Mindestens ein Punkt“ ist die Messgrenze: Eine Datei, die existiert, aber unbrauchbar ist, zählt hier nicht als Angebot."
    : "“At least one point” is the line: a file that exists but is unusable does not count as an offering here."}</p>
${figure(5, chartLlms, isDe ? `llms.txt nach Punkten. Ein voller Punktwert verlangt eine vollständige, verwendbare Datei.` : `llms.txt by points. A full score requires a complete, usable file.`, lang, s)}
${llmsTable}</section>

<section class="block" id="finding-6"><h2>6. ${isDe ? "SaaS führt, E-Commerce liegt hinten" : "SaaS leads, e-commerce trails"}</h2>
<p>${isDe
    ? `<time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time>: Der Median liegt bei ${decimal(saas?.median ?? 0, lang)} für SaaS (${saas?.count ?? 0} Seiten) und bei ${decimal(ecommerce?.median ?? 0, lang)} für E-Commerce (${ecommerce?.count ?? 0} Seiten), ein Abstand von ${decimal(gap ?? 0, lang)} Punkten. Danach folgen Entwickler mit ${decimal(category("developer")?.median ?? 0, lang)} (${category("developer")?.count ?? 0}), KI mit ${decimal(category("ai")?.median ?? 0, lang)} (${category("ai")?.count ?? 0}), Finanzen mit ${decimal(category("finance")?.median ?? 0, lang)} (${category("finance")?.count ?? 0}), Bildung mit ${decimal(category("education")?.median ?? 0, lang)} (${category("education")?.count ?? 0}), Behörden mit ${decimal(category("government")?.median ?? 0, lang)} (${category("government")?.count ?? 0}), Reisen mit ${decimal(category("travel")?.median ?? 0, lang)} (${category("travel")?.count ?? 0}) und Nachrichten mit ${decimal(category("news")?.median ?? 0, lang)} (${category("news")?.count ?? 0}).`
    : `<time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time>: the median is ${saas?.median ?? 0} for SaaS (${saas?.count ?? 0} sites) and ${ecommerce?.median ?? 0} for e-commerce (${ecommerce?.count ?? 0} sites), a gap of ${gap ?? 0} points. Developer sites follow at ${category("developer")?.median ?? 0} (${category("developer")?.count ?? 0}), AI at ${category("ai")?.median ?? 0} (${category("ai")?.count ?? 0}), finance at ${category("finance")?.median ?? 0} (${category("finance")?.count ?? 0}), education at ${category("education")?.median ?? 0} (${category("education")?.count ?? 0}), government at ${category("government")?.median ?? 0} (${category("government")?.count ?? 0}), travel at ${category("travel")?.median ?? 0} (${category("travel")?.count ?? 0}) and news at ${category("news")?.median ?? 0} (${category("news")?.count ?? 0}).`}</p>
<p>${isDe
    ? "Die Gruppen sind unterschiedlich groß, und die Zuordnung stammt von uns. Lesen Sie den Abstand als Beschreibung dieser Liste, nicht als Beweis, dass eine Art von Website besser gebaut ist."
    : "The groups differ in size and the labels are ours. Read the gap as a description of this list, not as proof that one kind of site is built better."}</p>
${figure(6, chartCategories, isDe ? `Median der Punktzahl je Kategorie, mit der Zahl der Seiten in Klammern.` : `Median score by category, with the number of sites in brackets.`, lang, s)}
${categoryTable}</section>

<section class="block" id="finding-7"><h2>7. ${isDe ? "Ein Drittel der Liste sperrt den Crawler" : "One third of the list blocks the crawler"}</h2>
<p>${isDe
    ? `<time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time>: Von den ${s.counts.listed} gelisteten Domains sperren ${s.blocked.robots} (<span data-figure="state-blocked-robots-share">${escapeHtml(shareText(s.blocked.robotsShare, lang))}</span>) den Prüf-Crawler in der robots.txt. ${s.blocked.reasons.find((r) => r.code === "http-error")?.count ?? 0} verweigern die Anfrage mit einem HTTP-Fehler, ${s.blocked.reasons.find((r) => r.code === "rate-limited")?.count ?? 0} begrenzen die Rate, ${s.blocked.reasons.find((r) => r.code === "timeout")?.count ?? 0} laufen in eine Zeitüberschreitung und ${s.blocked.reasons.find((r) => r.code === "blocked-url")?.count ?? 0} leiten auf eine andere Domain um. Zusammen haben ${s.blocked.unscored} Domains (${shareText(s.blocked.share, lang)}) keine Bewertung.`
    : `<time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time>: of the ${s.counts.listed} listed domains, ${s.blocked.robots} (<span data-figure="state-blocked-robots-share">${escapeHtml(shareText(s.blocked.robotsShare, lang))}</span>) block the audit crawler in robots.txt. ${s.blocked.reasons.find((r) => r.code === "http-error")?.count ?? 0} refuse the request with an HTTP error, ${s.blocked.reasons.find((r) => r.code === "rate-limited")?.count ?? 0} rate-limit it, ${s.blocked.reasons.find((r) => r.code === "timeout")?.count ?? 0} time out and ${s.blocked.reasons.find((r) => r.code === "blocked-url")?.count ?? 0} redirect to another domain. Together ${s.blocked.unscored} domains (${shareText(s.blocked.share, lang)}) have no score.`}</p>
<p>${isDe
    ? "Eine Sperre ist eine Entscheidung, kein Defekt. Aber kein Assistent kann eine Seite zitieren, die er nicht abrufen kann. Die Sperre wird aus der Sicht des Prüf-Crawlers gezählt, nicht als allgemeine Aussage über die Seite."
    : "A block is a decision, not a defect. But no assistant can quote a page it cannot fetch. The block is counted from the audit crawler's point of view, not as a general statement about the site."}</p>
${figure(7, populationChart(s, lang, t), isDe ? `Die ${s.counts.listed} gelisteten Domains nach Ergebnis des Laufs. Jeder Abschnitt nennt seine Zahl.` : `The ${s.counts.listed} listed domains by outcome of the run. Each segment carries its count.`, lang, s)}
${reasonTable}</section>

<section class="block"><h2>${isDe ? "Die 20 besten Domains" : "The top 20 domains"}</h2>
<p>${isDe
    ? `Rang, Punktzahl und Note, wie der Index sie am ${t.full} führte. Bei Gleichstand entscheidet der Index, nicht dieser Bericht. Jede Domain trägt ein eigenes Prüfdatum; die Tabelle ist der Stand des Index, kein gleichzeitiger Crawl.`
    : `Rank, score and grade as the index held them on ${t.full}. Ties are ordered by the index, not by this report. Each domain carries its own check date; the table is the index's state, not one simultaneous crawl.`}</p>
${topTable}</section>

<section class="block"><h2>${isDe ? "Was dieser Bericht nicht sagen kann" : "What this report cannot say"}</h2>
<ul>
<li>${isDe
    ? `<strong>Eine Seite pro Domain.</strong> Der Audit hat die Startseite einmal abgerufen. Eine gute Startseite kann eine kaputte Produktseite oder einen unbrauchbaren Checkout verdecken.`
    : `<strong>One page per domain.</strong> The audit fetched the home page once. A good home page can hide a broken product page or a checkout that does not work.`}</li>
<li>${isDe
    ? `<strong>Feste Regeln.</strong> ${s.counts.checks} Prüfungen, ${s.counts.points} Punkte, Methodenversion ${escapeHtml(String(s.methodVersion))}. Die Regeln sind unsere. Ein anderes Regelwerk ergibt eine andere Rangliste.`
    : `<strong>Fixed rules.</strong> ${s.counts.checks} checks, ${s.counts.points} points, method version ${escapeHtml(String(s.methodVersion))}. The rules are ours. A different rule set gives a different ranking.`}</li>
<li>${isDe
    ? `<strong>${s.counts.unscored} von ${s.counts.listed} ausgeschlossen.</strong> ${s.blocked.robots} robots-blockiert (${shareText(s.blocked.robotsShare, lang)}), ${s.blocked.reasons.find((r) => r.code === "http-error")?.count ?? 0} HTTP-Fehler, ${s.blocked.reasons.find((r) => r.code === "rate-limited")?.count ?? 0} Ratenbegrenzungen, ${s.blocked.reasons.find((r) => r.code === "timeout")?.count ?? 0} Zeitüberschreitungen und ${s.blocked.reasons.find((r) => r.code === "blocked-url")?.count ?? 0} Weiterleitungen. Sie gelten nicht als schlecht, sie fehlen.`
    : `<strong>${s.counts.unscored} of ${s.counts.listed} excluded.</strong> ${s.blocked.robots} robots-blocked (${shareText(s.blocked.robotsShare, lang)}), ${s.blocked.reasons.find((r) => r.code === "http-error")?.count ?? 0} HTTP errors, ${s.blocked.reasons.find((r) => r.code === "rate-limited")?.count ?? 0} rate limits, ${s.blocked.reasons.find((r) => r.code === "timeout")?.count ?? 0} timeouts and ${s.blocked.reasons.find((r) => r.code === "blocked-url")?.count ?? 0} redirects. They are not scored as bad; they are absent.`}</li>
<li>${isDe
    ? `<strong>Die Sitemap-Prüfung ist unbrauchbar.</strong> Sie gab allen ${s.sitemap.fail} Seiten null Punkte. Ein gleichmäßiger Nullwert weist auf die Regel hin, nicht auf das Web. Die ${check("sitemap")?.max ?? 6} Sitemap-Punkte sind für jede Seite null und ändern die Reihenfolge nicht; über Sitemaps sagt der Bericht nichts.`
    : `<strong>The sitemap check is unusable.</strong> It gave zero points to all ${s.sitemap.fail} sites. A uniform zero points at the rule, not at the web. The ${check("sitemap")?.max ?? 6} sitemap points are zero for every site and do not change the order; this report makes no claim about sitemaps.`}</li>
<li>${isDe
    ? `<strong>Der laufende Bericht liest denselben Index über einen anderen Feed.</strong> Er kann eine andere Zahl bewerteter Seiten zeigen. Jede Seite nennt das Datum ihres eigenen Stands; vergleichen Sie Daten, nicht Seiten.`
    : `<strong>The living report reads the same index through a different feed.</strong> It may show a different number of scored sites. Each page prints the date of its own snapshot; compare the dates, not the pages.`}</li>
<li>${isDe
    ? `<strong>Momentaufnahme.</strong> ${t.full}. Jede Domain trägt ein eigenes Prüfdatum; die Liste ist der Stand des Index an diesem Tag. Ein früherer vergleichbarer Stand liegt nicht vor, deshalb gibt es keine Aussage über einen Trend.`
    : `<strong>Point in time.</strong> ${t.full}. Each domain carries its own check date; the list is the index's state that day. No earlier comparable snapshot is available, so this report makes no trend claim.`}</li>
<li>${isDe
    ? `<strong>Keine Kausalität.</strong> Eine hohe Punktzahl beweist keinen Traffic, kein Ranking und keinen Umsatz. Eine niedrige Punktzahl beweist nicht, dass Menschen die Seite nicht nutzen können.`
    : `<strong>No causal claim.</strong> A high score does not prove traffic, ranking or revenue. A low score does not prove that people cannot use the site.`}</li>
<li>${isDe
    ? `<strong>Kategorien sind unsere.</strong> Die Gruppen umfassen ${Math.min(...s.categories.map((c) => c.count))} bis ${Math.max(...s.categories.map((c) => c.count))} Seiten.`
    : `<strong>Categories are ours.</strong> The groups hold ${Math.min(...s.categories.map((c) => c.count))} to ${Math.max(...s.categories.map((c) => c.count))} sites.`}</li>
</ul></section>

<section class="block"><h2>${isDe ? "Zitieren" : "Cite this report"}</h2>
<p>${isDe ? "Der folgende Absatz ist zum Kopieren gedacht. Die Quellenzeile darunter gehört dazu." : "The paragraph below is written to be copied. The attribution line belongs with it."}</p>
<div class="cite"><p>${escapeHtml(isDe
    ? `CodeRed Engineering (2026). Der Stand der KI-Lesbarkeit, Dezember 2026. CodeRed Engineering Blog. ${canonical}. Daten erhoben am ${t.full}.`
    : `CodeRed Engineering (2026). The State of AI Readiness, December 2026. CodeRed Engineering Blog. ${canonical}. Data taken ${t.full}.`)}</p></div>
<p class="cite-line"><strong>${isDe ? "Quellenzeile:" : "Attribution line:"}</strong> ${escapeHtml(`CodeRed Engineering, ${SITE.origin}${stateReportPath(lang)}, ${t.full}`)}</p>
<p class="cite-line"><strong>PDF:</strong> <a href="${REPORT_PDF_PATH}">${REPORT_PDF_FILENAME}</a> (${REPORT_PDF_PAGES} ${isDe ? "Seiten" : "pages"})</p>
<table class="data-table">
<caption>${isDe ? "Quellen und Lizenz" : "Sources and licence"}</caption>
<tbody>
<tr><td>${isDe ? "Datensatz" : "Dataset"}</td><td><a href="${STATE_REPORT_DATASET}" rel="noopener">${escapeHtml(STATE_REPORT_DATASET.replace(/^https:\/\//, ""))}</a></td></tr>
<tr><td>${isDe ? "API" : "API"}</td><td><code>${escapeHtml(STATE_REPORT_API)}</code> — <code>/v1/scores</code>, <code>/v1/domain/{domain}</code></td></tr>
<tr><td>${isDe ? "Methode" : "Method"}</td><td>${escapeHtml(String(s.methodVersion))}</td></tr>
<tr><td>${isDe ? "Abruf" : "Taken"}</td><td><time datetime="${escapeHtml(s.asOf)}">${escapeHtml(t.full)}</time></td></tr>
<tr><td>${isDe ? "Lizenz" : "Licence"}</td><td><a href="${STATE_REPORT_LICENCE_URL}" rel="noopener">${STATE_REPORT_LICENCE}</a></td></tr>
</tbody></table>
<p>${isDe
    ? `Der Datensatz liegt auf Hugging Face: <a href="${STATE_REPORT_DATASET}" rel="noopener">codered-engine/ai-readiness-index</a>. Text und Zahlen dürfen mit der Quellenzeile unter ${STATE_REPORT_LICENCE} übernommen werden.`
    : `The dataset is on Hugging Face: <a href="${STATE_REPORT_DATASET}" rel="noopener">codered-engine/ai-readiness-index</a>. You may reuse the text and the numbers with the attribution line under ${STATE_REPORT_LICENCE}.`}</p>
</section>

<section class="block"><h2>${isDe ? "Prüfen Sie die eigene Seite" : "Check your own site"}</h2>
<p>${isDe
    ? "Dieser Bericht beschreibt eine feste Liste. Ihre eigene Adresse steht vielleicht nicht darin. Der Scan prüft sie ohne Konto, und der laufende Bericht zeigt die Zahlen, die sich bewegen."
    : "This report describes a fixed list. Your own address may not be in it. The scan checks it without an account, and the living report shows the numbers that move."}</p>
<ul class="product-list">
<li><a href="https://tools.codered-engine.workers.dev/${isDe ? "de/" : ""}scan" rel="noopener">${isDe ? "Kostenloser Scan" : "Free scan"}</a><p>${isDe ? "Eine URL einfügen und die Prüfungen einzeln sehen." : "Paste one URL and see each check on its own."}</p></li>
<li><a href="https://aiindex.codered-engine.workers.dev/" rel="noopener">${isDe ? "Der AI Readiness Index" : "The AI Readiness Index"}</a><p>${isDe ? "Die vollständige Rangliste und die Prüfungen je Domain." : "The full ranking and the checks per domain."}</p></li>
<li><a href="${stateReportPath(isDe ? "en" : "de")}" hreflang="${isDe ? "en" : "de"}" lang="${isDe ? "en" : "de"}">${escapeHtml(articleTitle(isDe ? "en" : "de"))}</a><p>${isDe ? "Diese Seite in der anderen Sprache." : "This page in the other language."}</p></li>
</ul>
<p>${isDe ? "Der laufende Bericht, der die API stündlich liest:" : "The living report, which reads the API every hour:"} <a href="/ai-readiness-report">${isDe ? "Der Stand der KI-Lesbarkeit" : "The state of AI readiness"}</a>. ${isDe ? "Alle Artikel und Werkzeuge:" : "Every article and tool:"} <a href="${isDe ? "/de/ki-sichtbarkeit" : "/ai-readiness"}">${isDe ? "KI-Sichtbarkeit auf Deutsch" : "AI readiness"}</a>.</p></section>`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        "@id": `${canonical}#report`,
        headline: title,
        name: title,
        description,
        url: canonical,
        inLanguage: lang,
        datePublished: STATE_REPORT_PUBLISHED,
        dateModified: s.asOf,
        isAccessibleForFree: true,
        license: STATE_REPORT_LICENCE_URL,
        author: { "@type": "Organization", name: SITE.author, url: SITE.origin },
        publisher: { "@type": "Organization", name: SITE.author, url: SITE.origin },
        isBasedOn: {
          "@type": "Dataset",
          name: "AI Readiness Index, December 2026 snapshot",
          url: STATE_REPORT_DATASET,
          dateModified: s.asOf,
          license: STATE_REPORT_LICENCE_URL,
          creator: { "@type": "Organization", name: SITE.author, url: SITE.origin },
        },
      },
      breadcrumbJsonLd([
        { name: isDe ? "Startseite" : "Home", url: isDe ? `${SITE.origin}/de/` : `${SITE.origin}/` },
        { name: "AI readiness", url: `${SITE.origin}/ai-readiness` },
        { name: title, url: canonical },
      ]),
    ],
  };

  const alternates = [
    { hreflang: "en", href: `${SITE.origin}${STATE_REPORT_PATH_EN}` },
    { hreflang: "de", href: `${SITE.origin}${STATE_REPORT_PATH_DE}` },
    { hreflang: "x-default", href: `${SITE.origin}${STATE_REPORT_PATH_EN}` },
  ];

  return { title, description, canonical, content, alternates, jsonLd, asOf: s.asOf, figures };
}

export function stateReportSummaryLine(lang, s) {
  const t = stamp(s, lang);
  return lang === "de"
    ? `Datenbericht: ${s.counts.scored} von ${s.counts.listed} gelisteten Startseiten bewertet (Median ${decimal(s.scores.median, "de")}/100, ${s.grades.find((g) => g.key === "F")?.count ?? 0} mit Note F). ${s.blocked.robots} sperren den Crawler. Stand ${t.full}.`
    : `Data report: ${s.counts.scored} of ${s.counts.listed} listed home pages scored (median ${s.scores.median}/100, ${s.grades.find((g) => g.key === "F")?.count ?? 0} at grade F). ${s.blocked.robots} block the crawler. Snapshot ${t.full}.`;
}
