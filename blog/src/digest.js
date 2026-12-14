// The weekly AI readiness digest: the page, the archive, the RSS feed, the KV
// reader and the one admin route that builds an edition.
//
// The rules this file keeps:
//  - every number comes from the index payload or from a stored edition;
//  - a missing number is said out loud, never filled in;
//  - the page is server-rendered and needs no JavaScript;
//  - only /admin/digest/build writes KV, at most two keys per run.

import { SITE } from "./catalog.js";
import { escapeHtml } from "./markdown.js";
import { breadcrumbJsonLd, formatDate, monthName } from "./site.js";
import { checkLabel } from "./report.js";
import {
  DIGEST_API,
  DIGEST_INDEX_URL,
  DIGEST_METHOD_URL,
  MIN_CATEGORY_SITES,
  buildEdition,
  editionSummary,
  median,
  parseWeekId,
  referenceFromEditions,
  sortEditions,
  weekIdOf,
  weekFromPath,
  weekRange,
} from "./digest-core.js";
import { DIGEST_EDITIONS, DIGEST_STATUS } from "./digest.generated.js";

export const DIGEST_PATH = "/digest";
export const DIGEST_PATH_DE = "/de/digest";
export const DIGEST_RSS_PATH = "/digest/rss.xml";
export const DIGEST_KV_INDEX = "digest:editions";
export const DIGEST_KV_PREFIX = "digest:edition:";
export const DIGEST_KV_KEY = (week) => `${DIGEST_KV_PREFIX}${week}`;
export const DATA_API_URL = "https://data.codered-engine.workers.dev/";
export const DATA_API_NAME = "Codered Data API";
export const DATA_API_PRICE = "$19 a month";

export function digestPath(week, lang = "en") {
  return lang === "de" ? `${DIGEST_PATH_DE}/${week}` : `${DIGEST_PATH}/${week}`;
}

export function digestArchivePath(lang = "en") {
  return lang === "de" ? DIGEST_PATH_DE : DIGEST_PATH;
}

/** The digest routes, so the worker knows when to read KV. */
export function isDigestPath(pathname) {
  const path = String(pathname || "").toLowerCase();
  return path === DIGEST_PATH || path.startsWith(`${DIGEST_PATH}/`) || path === DIGEST_PATH_DE || path.startsWith(`${DIGEST_PATH_DE}/`);
}

// --- numbers and dates ----------------------------------------------------

function num(value) {
  if (!Number.isFinite(value)) return "—";
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10);
}

function dec(value, lang) {
  const text = num(value);
  return lang === "de" ? text.replace(".", ",") : text;
}

function pct(value, lang) {
  return lang === "de" ? `${dec(value, "de")} %` : `${num(value)}%`;
}

function stamp(iso, lang) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return { day: String(iso || ""), time: "", full: String(iso || "") };
  const day = formatDate(date.toISOString().slice(0, 10), lang);
  const time = `${String(date.getUTCHours()).padStart(2, "0")}:${String(date.getUTCMinutes()).padStart(2, "0")} UTC`;
  return { day, time, full: `${day}, ${time}` };
}

function rangeText(start, end, lang) {
  const a = new Date(`${start}T00:00:00Z`);
  const b = new Date(`${end}T00:00:00Z`);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return `${start}–${end}`;
  const sameMonth = a.getUTCMonth() === b.getUTCMonth() && a.getUTCFullYear() === b.getUTCFullYear();
  if (sameMonth) {
    return lang === "de"
      ? `${a.getUTCDate()}.–${b.getUTCDate()}. ${monthName(start, "de")} ${b.getUTCFullYear()}`
      : `${a.getUTCDate()}–${b.getUTCDate()} ${monthName(start, "en")} ${b.getUTCFullYear()}`;
  }
  return lang === "de"
    ? `${a.getUTCDate()}. ${monthName(start, "de")} – ${b.getUTCDate()}. ${monthName(end, "de")} ${b.getUTCFullYear()}`
    : `${a.getUTCDate()} ${monthName(start, "en")} – ${b.getUTCDate()} ${monthName(end, "en")} ${b.getUTCFullYear()}`;
}

function signed(value) {
  return value > 0 ? `+${value}` : String(value);
}

function categoryName(id, lang) {
  const known = {
    ai: { en: "AI", de: "KI" },
    ecommerce: { en: "E-commerce", de: "E-Commerce" },
    government: { en: "Government", de: "Behörden" },
    education: { en: "Education", de: "Bildung" },
    developer: { en: "Developer", de: "Entwickler" },
    finance: { en: "Finance", de: "Finanzen" },
    travel: { en: "Travel", de: "Reisen" },
    news: { en: "News", de: "Nachrichten" },
    saas: { en: "SaaS", de: "SaaS" },
    unfiled: { en: "Unfiled", de: "Ohne Kategorie" },
  };
  if (known[id]) return known[id][lang] || known[id].en;
  return String(id).replace(/-/g, " ").replace(/^./, (letter) => letter.toUpperCase());
}

// --- copy -----------------------------------------------------------------

function copy(lang) {
  const isDe = lang === "de";
  return {
    title: (edition) => (isDe ? `KI-Lesbarkeit im Wochenrückblick, KW ${edition.week_number}/${edition.iso_year}` : `AI readiness digest, ${edition.week}`),
    h1: (edition) =>
      isDe
        ? `KI-Lesbarkeit im Wochenrückblick: KW ${edition.week_number}/${edition.iso_year}`
        : `AI readiness digest: week ${edition.week_number} of ${edition.iso_year}`,
    kicker: isDe ? "Wochenrückblick" : "Weekly digest",
    home: isDe ? "Startseite" : "Home",
    window: isDe ? "ISO-Woche" : "ISO week",
    numbersRead: isDe ? "Zahlen gelesen" : "Numbers read",
    method: isDe ? "Wie der Index bewertet" : "How the index scores a site",
    archive: isDe ? "Alle Ausgaben" : "Every edition",
    feed: "RSS",
    keyHeading: isDe ? "Die Woche in Zahlen" : "The week in numbers",
    colMeasure: isDe ? "Messgröße" : "Measure",
    colValue: isDe ? "Wert" : "Value",
    colNote: isDe ? "Hinweis" : "Note",
    rowListed: isDe ? "Gelistete Websites" : "Listed sites",
    rowScored: isDe ? "Bewertet" : "Scored",
    rowBlocked: isDe ? "Blockiert" : "Blocked",
    rowUnreachable: isDe ? "Nicht erreichbar" : "Unreachable",
    rowMedian: isDe ? "Median der Bewertung" : "Median score",
    rowMean: isDe ? "Mittelwert" : "Mean",
    colMedian: isDe ? "Median" : "Median",
    ofHundred: isDe ? "von 100" : "of 100",
    noteBlocked: isDe ? "Der Crawler wurde abgewiesen" : "The crawler was refused",
    noteUnreachable: isDe ? "Kein brauchbarer Abruf" : "No usable response",
    noteMedian: isDe ? "Exakt, nicht aufgerundet" : "Exact, not rounded up",
    noteMean: isDe ? "Auf eine Stelle gerundet" : "Rounded to one decimal",
    moversHeading: isDe ? "Die größten Veränderungen" : "The biggest movers",
    upHeading: isDe ? "Nach oben" : "Moved up",
    downHeading: isDe ? "Nach unten" : "Moved down",
    colSite: isDe ? "Website" : "Site",
    colThen: isDe ? "Vorher" : "Then",
    colNow: isDe ? "Jetzt" : "Now",
    colChange: isDe ? "Änderung" : "Change",
    colAgainst: isDe ? "Verglichen mit" : "Compared with",
    noMovers: isDe
      ? "Keine bewertete Website hat ihre Punktzahl gegenüber dem Vergleichswert geändert. Das ist ein Ergebnis: Der Index prüft jede Website etwa einmal am Tag, und eine Punktzahl ändert sich nur, wenn sich ein Prüfergebnis ändert."
      : "No scored site changed its score against the reference. That is a result: the index re-checks each site about once a day, and a score only changes when a check result changes.",
    moreUp: (total) => (isDe ? `${total} Websites sind insgesamt gestiegen; gezeigt werden die fünf größten.` : `${total} sites moved up in total; the five largest are shown.`),
    moreDown: (total) => (isDe ? `${total} Websites sind insgesamt gefallen; gezeigt werden die fünf größten.` : `${total} sites moved down in total; the five largest are shown.`),
    setHeading: isDe ? "Dazugekommen und herausgefallen" : "Sites that entered and left the scored set",
    enteredLabel: isDe ? "Neu bewertet" : "Entered the scored set",
    leftLabel: isDe ? "Nicht mehr bewertet" : "Left the scored set",
    weakHeading: isDe ? "Die schwächste Kategorie" : "The weakest category",
    colCategory: isDe ? "Kategorie" : "Category",
    colSites: isDe ? "Seiten" : "Sites",
    whatHeading: isDe ? "Was das für Ihre Website bedeutet" : "What this means if you own a site",
    aboutHeading: isDe ? "Zu diesen Zahlen" : "About these numbers",
    citeHeading: isDe ? "Diese Ausgabe zitieren" : "Cite this edition",
    citeLabel: isDe ? "Quellenzeile:" : "Attribution line:",
  };
}

function referenceName(edition, lang, dative = false) {
  const isDe = lang === "de";
  const reference = edition.reference || { kind: "none" };
  if (reference.kind === "edition") {
    return isDe
      ? `Ausgabe ${reference.week}, erstellt am ${stamp(reference.at, "de").day}`
      : `edition ${reference.week}, built on ${stamp(reference.at, "en").day}`;
  }
  if (reference.kind === "previous_check") {
    if (!isDe) return "the previous check the index recorded for each site";
    return dative
      ? "der vorherigen Prüfung, die der Index je Website gespeichert hat"
      : "die vorherige Prüfung, die der Index je Website gespeichert hat";
  }
  return "";
}

function leadText(edition, lang) {
  const isDe = lang === "de";
  const t = stamp(edition.source_as_of, lang);
  const c = edition.counts;
  const m = edition.movement;
  const parts = [];
  parts.push(
    isDe
      ? `Diese Ausgabe gilt für die ISO-Woche ${edition.week}. Der Index hat die Zahlen am ${t.day} um ${t.time} gelesen, also vor dem Ende der Woche. Von ${c.listed} gelisteten Websites erhielten ${c.scored} eine Bewertung, ${c.blocked} blockierten den Crawler, ${c.unreachable} waren nicht erreichbar. Der Median der bewerteten Seiten liegt bei ${dec(c.median, "de")} von 100.`
      : `This edition covers ISO week ${edition.week}. The index gave these numbers on ${t.full}, before the week ended. Of ${c.listed} listed sites, ${c.scored} were scored, ${c.blocked} blocked the crawler and ${c.unreachable} could not be reached. The median scored site has ${num(c.median)} of 100.`,
  );
  if (edition.reference.kind === "none") {
    parts.push(
      isDe
        ? "Es gibt keine frühere Ausgabe, mit der diese Zahlen zu vergleichen wären. Ab der nächsten Ausgabe steht hier, welche Websites sich bewegt haben."
        : "There is no earlier edition to compare these numbers with. From the next edition on, this paragraph names the sites that moved.",
    );
  } else {
    parts.push(
      isDe
        ? `Gegenüber ${referenceName(edition, "de", true)}, sind ${m.up} Websites gestiegen und ${m.down} gefallen. Vergleichen ließen sich ${m.compared} Websites.`
        : `Against ${referenceName(edition, "en")}, ${m.up} sites moved up and ${m.down} moved down. ${m.compared} sites could be compared.`,
    );
    const rise = edition.movers.up[0];
    const fall = edition.movers.down[0];
    if (rise || fall) {
      const riseText = rise ? signed(rise.delta) : "—";
      const fallText = fall ? signed(fall.delta) : "—";
      parts.push(
        isDe
          ? `Der größte Anstieg beträgt ${riseText}, der größte Rückgang ${fallText}.`
          : `The largest rise is ${riseText} and the largest fall is ${fallText}.`,
      );
    }
  }
  return parts.join(" ");
}

function moverTable(items, edition, lang, heading) {
  const text = copy(lang);
  const rows = items
    .map((item) => {
      const when = item.reference_at ? stamp(item.reference_at, lang).day : "—";
      return `<tr><td><a href="${escapeHtml(`${DIGEST_INDEX_URL}s/${encodeURIComponent(item.domain)}`)}" rel="noopener">${escapeHtml(item.name)}</a> <span class="tag">${escapeHtml(item.domain)}</span></td><td class="num">${item.from}</td><td class="num">${item.score}</td><td class="num">${signed(item.delta)}</td><td>${escapeHtml(when)}</td></tr>`;
    })
    .join("");
  return `<h3>${escapeHtml(heading)}</h3>
<div class="table-wrap"><table class="data-table">
<thead><tr><th scope="col">${text.colSite}</th><th scope="col">${text.colThen}</th><th scope="col">${text.colNow}</th><th scope="col">${text.colChange}</th><th scope="col">${text.colAgainst}</th></tr></thead>
<tbody>${rows}</tbody>
</table></div>`;
}

function siteList(items, lang) {
  return `<ul class="product-list">${items
    .map((item) => {
      const score = Number.isFinite(item.score) ? ` — ${item.score}` : "";
      return `<li><a href="${escapeHtml(`${DIGEST_INDEX_URL}s/${encodeURIComponent(item.domain)}`)}" rel="noopener">${escapeHtml(item.name)}</a><p>${escapeHtml(item.domain)}${escapeHtml(score)}</p></li>`;
    })
    .join("")}</ul>`;
}

function keyTable(edition, lang) {
  const text = copy(lang);
  const c = edition.counts;
  const noteScored = `${pct((c.scored / c.listed) * 100, lang)} ${lang === "de" ? "der Liste" : "of the list"}`;
  return `<div class="table-wrap"><table class="data-table">
<thead><tr><th scope="col">${text.colMeasure}</th><th scope="col">${text.colValue}</th><th scope="col">${text.colNote}</th></tr></thead>
<tbody>
<tr><td>${text.rowListed}</td><td class="num" data-figure="listed">${c.listed}</td><td>${text.window} ${escapeHtml(edition.week)}</td></tr>
<tr><td>${text.rowScored}</td><td class="num" data-figure="scored">${c.scored}</td><td>${escapeHtml(noteScored)}</td></tr>
<tr><td>${text.rowBlocked}</td><td class="num" data-figure="blocked">${c.blocked}</td><td>${text.noteBlocked}</td></tr>
<tr><td>${text.rowUnreachable}</td><td class="num" data-figure="unreachable">${c.unreachable}</td><td>${text.noteUnreachable}</td></tr>
<tr><td>${text.rowMedian}</td><td class="num" data-figure="median">${dec(c.median, lang)}</td><td>${text.noteMedian} · ${text.ofHundred}</td></tr>
<tr><td>${text.rowMean}</td><td class="num" data-figure="mean">${dec(c.mean, lang)}</td><td>${text.noteMean}</td></tr>
</tbody></table></div>`;
}

function movementBlock(edition, lang) {
  const isDe = lang === "de";
  const text = copy(lang);
  const up = edition.movers.up;
  const down = edition.movers.down;
  const lines = [];
  if (up.length === 0 && down.length === 0) {
    lines.push(`<p>${text.noMovers}</p>`);
  } else {
    if (up.length > 0) lines.push(moverTable(up, edition, lang, text.upHeading));
    if (down.length > 0) lines.push(moverTable(down, edition, lang, text.downHeading));
    const notes = [];
    if (edition.movement.up > up.length) notes.push(text.moreUp(edition.movement.up));
    if (edition.movement.down > down.length) notes.push(text.moreDown(edition.movement.down));
    if (notes.length > 0) lines.push(`<p class="meta">${notes.map(escapeHtml).join(" ")}</p>`);
  }
  return lines.join("\n");
}

// How many of the drops are one point. A single sentence, derived from the
// same deltas the tables print, so a reader can check it.
function dropLine(edition, lang) {
  const isDe = lang === "de";
  const down = edition.movement.down;
  const one = edition.movement.down_one || 0;
  if (down === 0 || one === 0) return "";
  if (one === down) return isDe ? " Jeder Rückgang beträgt einen Punkt." : " Every drop is a single point.";
  return isDe ? ` ${one} der ${down} Rückgänge betragen einen Punkt.` : ` ${one} of the ${down} drops are a single point.`;
}

function setBlock(edition, lang) {
  const isDe = lang === "de";
  const text = copy(lang);
  const entered = edition.entered || { count: 0, sites: [] };
  const left = edition.left;
  const parts = [];
  if (edition.reference.kind === "none") {
    parts.push(
      isDe
        ? `<p>Diese Ausgabe hat keine frühere Ausgabe zum Vergleich. Deshalb nennt sie weder Zugänge noch Abgänge. Der nächste Lauf vergleicht gegen diese Ausgabe.</p>`
        : `<p>This edition has no earlier edition to compare with, so it reports neither entries nor exits. The next run compares against this edition.</p>`,
    );
    return parts.join("\n");
  }
  parts.push(
    left
      ? isDe
        ? `<p><strong data-figure="entered">${entered.count}</strong> Websites kamen in die bewertete Menge, <strong data-figure="left">${left.count}</strong> fielen heraus.</p>`
        : `<p><strong data-figure="entered">${entered.count}</strong> sites entered the scored set and <strong data-figure="left">${left.count}</strong> left it.</p>`
      : isDe
        ? `<p><strong data-figure="entered">${entered.count}</strong> Websites kamen in die bewertete Menge. Wie viele herausfielen, lässt sich ohne frühere Ausgabe nicht messen.</p>`
        : `<p><strong data-figure="entered">${entered.count}</strong> sites entered the scored set. How many left it cannot be measured without an earlier edition.</p>`,
  );
  if (entered.count > 0) {
    parts.push(`<h3>${text.enteredLabel}</h3>${siteList(entered.sites, lang)}`);
    if (entered.count > entered.sites.length) {
      parts.push(
        `<p class="meta">${escapeHtml(isDe ? `${entered.count - entered.sites.length} weitere sind nicht einzeln aufgeführt.` : `${entered.count - entered.sites.length} more are not listed one by one.`)}</p>`,
      );
    }
  }
  if (left && left.count > 0) {
    const rows = left.sites
      .map((item) => `<tr><td><a href="${escapeHtml(`${DIGEST_INDEX_URL}s/${encodeURIComponent(item.domain)}`)}" rel="noopener">${escapeHtml(item.name)}</a> <span class="tag">${escapeHtml(item.domain)}</span></td><td>${escapeHtml(String(item.status))}</td><td class="num">${item.score}</td></tr>`)
      .join("");
    parts.push(`<h3>${text.leftLabel}</h3>
<div class="table-wrap"><table class="data-table">
<thead><tr><th scope="col">${text.colSite}</th><th scope="col">${isDe ? "Status jetzt" : "Status now"}</th><th scope="col">${text.colThen}</th></tr></thead>
<tbody>${rows}</tbody></table></div>`);
  }
  if (edition.reference.kind === "previous_check") {
    parts.push(
      `<p class="meta">${escapeHtml(
        isDe
          ? "Gezählt sind Websites, die im Index noch keine frühere Punktzahl haben."
          : "The entry count covers sites with no earlier score in the index.",
      )}</p>`,
    );
  }
  return parts.join("\n");
}

function categoryBlock(edition, lang) {
  const isDe = lang === "de";
  const text = copy(lang);
  const rows = edition.categories
    .map((row) => `<tr><td>${escapeHtml(categoryName(row.id, lang))}</td><td class="num">${row.sites}</td><td class="num"${row === edition.weakest ? ' data-figure="weakest-median"' : ""}>${dec(row.median, lang)}</td></tr>`)
    .join("");
  const table = `<div class="table-wrap"><table class="data-table">
<thead><tr><th scope="col">${text.colCategory}</th><th scope="col">${text.colSites}</th><th scope="col">${text.colMedian}</th></tr></thead>
<tbody>${rows}</tbody></table></div>`;
  const weakest = edition.weakest;
  const lead = weakest
    ? isDe
      ? `<p>Die schwächste Kategorie ist <strong data-figure="weakest">${escapeHtml(categoryName(weakest.id, "de"))}</strong> mit einem Median von ${dec(weakest.median, "de")} von 100 über ${weakest.sites} Seiten. Gezählt sind nur Kategorien mit mindestens drei Seiten; darunter wäre eine Seite die ganze Kategorie.</p>`
      : `<p>The weakest category is <strong data-figure="weakest">${escapeHtml(categoryName(weakest.id, "en"))}</strong>, with a median of ${num(weakest.median)} of 100 over ${weakest.sites} sites. Only categories with at least three sites are counted; below that, one site would be the whole category.</p>`
    : isDe
      ? `<p>Noch keine Kategorie hat mindestens drei Seiten. Deshalb nennt diese Ausgabe keine schwächste Kategorie. Die Tabelle zeigt, was der Index dazu hat.</p>`
      : `<p>No category has at least three sites yet, so this edition names no weakest category. The table shows what the index holds.</p>`;
  return `${lead}\n${table}`;
}

function meaningBlock(edition, lang) {
  const isDe = lang === "de";
  const weakest = edition.weakest;
  const strongest = edition.categories.length > 0 ? edition.categories[edition.categories.length - 1] : null;
  const check = edition.top_check;
  const checkLabelText = check ? checkLabel(check.id, lang) : isDe ? "die am häufigsten scheiternde Prüfung" : "the most-failing check";
  const gap =
    weakest && strongest && weakest.id !== strongest.id
      ? isDe
        ? `Der Abstand zwischen der schwächsten Kategorie (${categoryName(weakest.id, "de")}, Median ${dec(weakest.median, "de")}) und der stärksten (${categoryName(strongest.id, "de")}, Median ${dec(strongest.median, "de")}) beträgt ${dec(strongest.median - weakest.median, "de")} Punkte. `
        : `The gap between the weakest category (${categoryName(weakest.id, "en")}, median ${num(weakest.median)}) and the strongest (${categoryName(strongest.id, "en")}, median ${num(strongest.median)}) is ${num(strongest.median - weakest.median)} points. `
      : "";
  const universal = Boolean(check && check.failing === edition.counts.scored);
  const firstStep = check
    ? universal
      ? isDe
        ? `sehen Sie zuerst nach der Prüfung „${escapeHtml(checkLabelText)}“: Sie scheitert bei allen ${edition.counts.scored} bewerteten Seiten. Scheitert eine Prüfung bei jeder Seite, lesen Sie das zuerst als Grenze der Messung und dann als Fehler Ihrer Seite`
        : `look at the ${escapeHtml(checkLabelText)} check first: it fails on all ${edition.counts.scored} scored sites. When a check fails on every site, read it as a limit of the measurement before you treat it as a fault on yours`
      : isDe
        ? `sehen Sie zuerst nach der Prüfung „${escapeHtml(checkLabelText)}“: Sie scheitert in dieser Ausgabe bei ${check.failing} Websites und bei keiner anderen so oft, und sie kostet weniger als ein Umbau`
        : `look at the ${escapeHtml(checkLabelText)} check first: it fails on ${check.failing} sites in this edition, more often than any other, and it costs less to pass than a rebuild`
    : isDe
      ? "sehen Sie zuerst nach der Prüfung, die am häufigsten scheitert"
      : "look at the check that fails most often first";
  return isDe
    ? `<p>${gap}Eine Punktzahl bewegt sich, wenn sich ein Prüfergebnis ändert, nicht weil diese Seite erscheint. Wenn Ihre Website im Index steht, ${firstStep}. Der <a href="https://tools.codered-engine.workers.dev/de/scan" rel="noopener">kostenlose Scan</a> liest eine Seite und zeigt jede Prüfung einzeln.</p>`
    : `<p>${gap}A score moves when a check result changes, not because this page exists. If your site is in the index, ${firstStep}. The <a href="https://tools.codered-engine.workers.dev/scan" rel="noopener">free scan</a> reads one page and shows each check on its own.</p>`;
}

export function citeLine(edition, lang) {
  const c = edition.counts;
  return lang === "de"
    ? `KI-Lesbarkeit im Wochenrückblick, KW ${edition.week_number}/${edition.iso_year}: ${c.scored} von ${c.listed} gelisteten Websites bewertet, Median ${dec(c.median, "de")} von 100, ${c.blocked} blockiert. AI Readiness Index, aiindex.codered-engine.workers.dev, gelesen am ${stamp(edition.source_as_of, "de").day}.`
    : `AI readiness digest, ${edition.week}: ${c.scored} of ${c.listed} listed sites scored, median ${num(c.median)} of 100, ${c.blocked} blocked. AI Readiness Index, aiindex.codered-engine.workers.dev, read on ${stamp(edition.source_as_of, "en").day}.`;
}

export function digestSummaryLine(edition, lang) {
  // Works for a full edition and for the small summary the archive holds.
  const c = edition.counts || { listed: edition.listed, scored: edition.scored, median: edition.median };
  const movement = edition.movement || { up: edition.up, down: edition.down };
  return lang === "de"
    ? `Wochenrückblick ${edition.week}: ${c.scored} von ${c.listed} Websites bewertet, Median ${dec(c.median, "de")}/100, ${movement.up} gestiegen, ${movement.down} gefallen.`
    : `Digest ${edition.week}: ${c.scored} of ${c.listed} sites scored, median ${num(c.median)}/100, ${movement.up} up and ${movement.down} down.`;
}

export function digestPageData(edition, lang = "en") {
  const isDe = lang === "de";
  const text = copy(lang);
  const canonical = `${SITE.origin}${digestPath(edition.week, lang)}`;
  const read = stamp(edition.source_as_of, lang);
  const description = isDe
    ? `Wochenrückblick ${edition.week}: ${edition.counts.scored} von ${edition.counts.listed} Websites bewertet, Median ${dec(edition.counts.median, "de")}/100, ${edition.movement.up} gestiegen, ${edition.movement.down} gefallen. Zahlen vom ${read.day}.`
    : `Digest for ${edition.week}: ${edition.counts.scored} of ${edition.counts.listed} sites scored, median ${num(edition.counts.median)}/100, ${edition.movement.up} up and ${edition.movement.down} down. Numbers read on ${read.day}.`;

  const content = `<p class="crumbs"><a href="${isDe ? "/de/" : "/"}">${text.home}</a> / <a href="${digestArchivePath(lang)}">${text.archive}</a> / ${escapeHtml(edition.week)}</p>
<h1>${escapeHtml(text.h1(edition))}</h1>
<p class="meta">${text.window} ${escapeHtml(edition.week)} · ${escapeHtml(rangeText(edition.start, edition.end, lang))} · ${text.numbersRead}: <time datetime="${escapeHtml(edition.source_as_of)}">${escapeHtml(read.full)}</time> · <a href="${DIGEST_METHOD_URL}" rel="noopener">${text.method}</a></p>
<p class="lead">${leadText(edition, lang)}</p>

<section class="block"><h2>${text.keyHeading}</h2>
${keyTable(edition, lang)}</section>

<section class="block"><h2>${text.moversHeading}</h2>
<p>${escapeHtml(
    isDe
      ? `Vergleichswert: ${referenceName(edition, "de")}. Eine Website, die der Index seitdem nicht erneut geprüft hat, steht hier nicht: ihre Punktzahl hat sich nicht geändert.`
      : `Reference: ${referenceName(edition, "en")}. A site the index has not re-checked since then is not listed here: its score has not changed.`,
  )}${escapeHtml(dropLine(edition, lang))}</p>
${movementBlock(edition, lang)}</section>

<section class="block"><h2>${text.setHeading}</h2>
${setBlock(edition, lang)}</section>

<section class="block"><h2>${text.weakHeading}</h2>
${categoryBlock(edition, lang)}</section>

<section class="block"><h2>${text.whatHeading}</h2>
${meaningBlock(edition, lang)}</section>

<section class="block"><h2>${text.aboutHeading}</h2>
<p>${escapeHtml(
    isDe
      ? `Die Zahlen stammen aus der öffentlichen Index-API (${DIGEST_API}), einmal gelesen am ${read.day} um ${read.time}. Diese Ausgabe behält dieses Datum: ein späterer Indexlauf ändert die nächste Ausgabe, nicht diese.`
      : `The numbers come from the public index API (${DIGEST_API}), read once on ${read.full}. This edition keeps that date: a later index run changes the next edition, not this one.`,
  )}</p>
<p>${escapeHtml(
    isDe
      ? "Der Index liest eine Seite pro Domain, meist die Startseite. Eine gute Startseite kann einen kaputten Checkout verdecken. Blockierte Websites sind nicht schlecht, sondern für den Crawler nicht lesbar, und sie werden nicht bewertet. Fehlt eine Zahl, steht hier keine Schätzung."
      : "The index reads one page per domain, usually the home page. A good home page can hide a broken checkout. A blocked site is not a bad site: it is unreadable to the crawler and is not scored. Where a number is missing, this page prints no estimate.",
  )}</p>
<p>${isDe ? `Der <a href="${DATA_API_URL}" rel="noopener">${DATA_API_NAME}</a> liefert dieselben Datensätze mit vollständiger Änderungshistorie im Pro-Plan für <strong>19 US-Dollar pro Monat</strong>; dieser Rückblick nutzt nur den öffentlichen Index, der ohne Schlüssel auskommt.` : `The <a href="${DATA_API_URL}" rel="noopener">${DATA_API_NAME}</a> serves the same records with full change history on its Pro plan for <strong>${DATA_API_PRICE}</strong>; this digest uses only the public index, which needs no key.`}</p>
<div class="cite"><p>${escapeHtml(citeLine(edition, lang))}</p></div>
<p class="meta">${isDe ? "Lesen und vergleichen" : "Read and compare"}: <a href="${digestArchivePath(lang)}">${text.archive}</a> · <a href="${DIGEST_RSS_PATH}">${text.feed}</a> · <a href="${DIGEST_METHOD_URL}" rel="noopener">${text.method}</a> · <a href="${DIGEST_INDEX_URL}" rel="noopener">${isDe ? "Der Index" : "The index"}</a></p></section>`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        "@id": `${canonical}#article`,
        headline: text.title(edition),
        name: text.title(edition),
        description,
        url: canonical,
        inLanguage: lang,
        datePublished: edition.built_at,
        dateModified: edition.built_at,
        isAccessibleForFree: true,
        author: { "@type": "Organization", name: SITE.author, url: SITE.origin },
        publisher: { "@type": "Organization", name: SITE.author, url: SITE.origin },
        isBasedOn: {
          "@type": "Dataset",
          name: "AI Readiness Index",
          url: DIGEST_INDEX_URL,
          dateModified: edition.source_as_of,
        },
      },
      breadcrumbJsonLd([
        { name: text.home, url: isDe ? `${SITE.origin}/de/` : `${SITE.origin}/` },
        { name: text.archive, url: `${SITE.origin}${digestArchivePath(lang)}` },
        { name: edition.week, url: canonical },
      ]),
    ],
  };

  return {
    title: text.title(edition),
    description,
    canonical,
    content,
    jsonLd,
    alternates: [
      { hreflang: "en", href: `${SITE.origin}${digestPath(edition.week, "en")}` },
      { hreflang: "de", href: `${SITE.origin}${digestPath(edition.week, "de")}` },
      { hreflang: "x-default", href: `${SITE.origin}${digestPath(edition.week, "en")}` },
    ],
    asOf: edition.source_as_of,
    published: edition.built_at,
  };
}

export function digestArchiveData(editions, lang = "en", status = DIGEST_STATUS) {
  const isDe = lang === "de";
  const list = sortEditions(editions).map((edition) => (edition.counts ? editionSummary(edition) : edition));
  const canonical = `${SITE.origin}${digestArchivePath(lang)}`;
  const title = isDe ? "KI-Lesbarkeit im Wochenrückblick: alle Ausgaben" : "AI readiness digest: every edition";
  const description = isDe
    ? "Eine Ausgabe pro ISO-Woche, aus dem öffentlichen AI Readiness Index gebaut, ohne Handarbeit. Jede Ausgabe behält das Datum, an dem die Zahlen gelesen wurden."
    : "One edition per ISO week, built from the public AI Readiness Index with no hand edits. Each edition keeps the date its numbers were read.";
  const statusLine =
    !status || status.ok !== false
      ? ""
      : `<p class="notice">${escapeHtml(
          isDe
            ? `Der Index lieferte beim letzten Lauf keine brauchbaren Zahlen (${status.reason || "ohne Grund"}), gelesen am ${stamp(status.at, "de").full}. Es wurde keine Ausgabe gebaut. Diese Seite schätzt nichts.`
            : `The index returned no usable numbers on the last run (${status.reason || "no reason given"}), read on ${stamp(status.at, "en").full}. No edition was built. This page estimates nothing.`,
        )}</p>`;
  const items = list
    .map((row) => {
      const range = rangeText(row.start, row.end, lang);
      const read = stamp(row.source_as_of, lang).day;
      const line = isDe
        ? `${row.scored} von ${row.listed} Websites bewertet, Median ${dec(row.median, "de")} von 100, ${row.up} gestiegen, ${row.down} gefallen. Zahlen vom ${read}.`
        : `${row.scored} of ${row.listed} sites scored, median ${num(row.median)} of 100, ${row.up} up and ${row.down} down. Numbers read on ${read}.`;
      return `<li><a href="${digestPath(row.week, lang)}">${escapeHtml(isDe ? `KW ${Number(row.week.slice(6))}/${row.week.slice(0, 4)}` : `Week ${Number(row.week.slice(6))} of ${row.week.slice(0, 4)}`)} · ${escapeHtml(range)}</a><p>${escapeHtml(line)}</p></li>`;
    })
    .join("");
  const content = `<p class="crumbs"><a href="${isDe ? "/de/" : "/"}">${isDe ? "Startseite" : "Home"}</a> / ${isDe ? "Wochenrückblick" : "Digest"}</p>
<h1>${escapeHtml(isDe ? "KI-Lesbarkeit im Wochenrückblick" : "The AI readiness digest")}</h1>
<p class="lead">${escapeHtml(
    isDe
      ? "Jede ISO-Woche eine Ausgabe, gebaut aus dem öffentlichen AI Readiness Index, ohne Handarbeit. Jede Ausgabe ist ein fester Eintrag mit dem Datum, an dem die Zahlen gelesen wurden. Die Seite braucht kein JavaScript, und keine Zahl ist geschätzt."
      : "One edition for each ISO week, built from the public AI Readiness Index with no hand edits. Each edition is a fixed record that keeps the date its numbers were read. The page needs no JavaScript, and no number is an estimate.",
  )}</p>
${statusLine}
<section class="block"><h2>${escapeHtml(isDe ? `${list.length} ${list.length === 1 ? "Ausgabe" : "Ausgaben"}` : `${list.length} ${list.length === 1 ? "edition" : "editions"}`)}</h2>
${list.length > 0 ? `<ul class="product-list">${items}</ul>` : `<p>${escapeHtml(isDe ? "Noch keine Ausgabe gebaut. Der erste Lauf des Wartungsaufrufs legt sie an." : "No edition has been built yet. The first run of the build call creates one.")}</p>`}</section>
<section class="block"><h2>${escapeHtml(isDe ? "So liest sich eine Ausgabe" : "How to read an edition")}</h2>
<p>${escapeHtml(
    isDe
      ? "Jede Ausgabe nennt das Fenster, den Median und den Vergleichswert. „Gestiegen“ und „gefallen“ heißen: Die Punktzahl ist gegenüber dem Vergleichswert anders. Eine Website, die der Index nicht erneut geprüft hat, steht nicht in der Liste — sie ist nicht unverändert, sie wurde nur nicht neu gemessen."
      : "Each edition names its window, its median and its reference. “Up” and “down” mean the score differs from that reference. A site the index has not re-checked is not in the list: it is not unchanged, it was simply not measured again.",
  )}</p>
<p>${escapeHtml(isDe ? "Die Methode steht auf" : "The method is at")} <a href="${DIGEST_METHOD_URL}" rel="noopener">${DIGEST_METHOD_URL.replace(/^https:\/\//, "")}</a>. ${escapeHtml(isDe ? "Alle Zahlen als JSON:" : "Every number as JSON:")} <a href="${DIGEST_API}">index.json</a>.</p>
<p><a href="${DIGEST_RSS_PATH}">RSS</a> · <a href="${DIGEST_INDEX_URL}" rel="noopener">${isDe ? "Der Index" : "The index"}</a> · <a href="${isDe ? "/de/ki-sichtbarkeit" : "/ai-readiness"}">${isDe ? "KI-Sichtbarkeit auf Deutsch" : "AI readiness hub"}</a></p></section>`;

  return {
    title,
    description,
    canonical,
    content,
    jsonLd: {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "CollectionPage",
          "@id": `${canonical}#page`,
          name: title,
          description,
          url: canonical,
          inLanguage: lang,
          isPartOf: { "@type": "WebSite", name: SITE.title, url: SITE.origin },
        },
        {
          "@type": "ItemList",
          "@id": `${canonical}#list`,
          name: title,
          numberOfItems: list.length,
          itemListElement: list.map((row, index) => ({
            "@type": "ListItem",
            position: index + 1,
            url: `${SITE.origin}${digestPath(row.week, lang)}`,
            name: row.week,
          })),
        },
      ],
    },
    alternates: [
      { hreflang: "en", href: `${SITE.origin}${DIGEST_PATH}` },
      { hreflang: "de", href: `${SITE.origin}${DIGEST_PATH_DE}` },
      { hreflang: "x-default", href: `${SITE.origin}${DIGEST_PATH}` },
    ],
  };
}

export function digestRss(editions) {
  const list = sortEditions(editions).map((edition) => (edition.counts ? editionSummary(edition) : edition));
  const items = list
    .map((row) => {
      const url = `${SITE.origin}${digestPath(row.week, "en")}`;
      const edition = editions.find((item) => item.week === row.week);
      const description = edition ? digestSummaryLine(edition, "en") : `${row.scored} of ${row.listed} sites scored.`;
      return `<item>
<title>${escapeHtml(`AI readiness digest, ${row.week}`)}</title>
<link>${escapeHtml(url)}</link>
<guid isPermaLink="true">${escapeHtml(url)}</guid>
<pubDate>${new Date(row.built_at).toUTCString()}</pubDate>
<category>Digest</category>
<description>${escapeHtml(description)}</description>
</item>`;
    })
    .join("\n");
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>AI readiness digest</title>
<link>${escapeHtml(`${SITE.origin}${DIGEST_PATH}`)}</link>
<description>One edition per ISO week, built from the public AI Readiness Index. English editions only; the German editions are at ${escapeHtml(`${SITE.origin}${DIGEST_PATH_DE}`)}.</description>
<language>en</language>
<lastBuildDate>${new Date(list[0] ? list[0].built_at : SITE.built).toUTCString()}</lastBuildDate>
<atom:link href="${escapeHtml(`${SITE.origin}${DIGEST_RSS_PATH}`)}" rel="self" type="application/rss+xml"/>
${items}
</channel>
</rss>`;
  return { status: 200, type: "application/rss+xml; charset=utf-8", body, cache: "public, max-age=600" };
}

export function digestNotFoundData(week, lang = "en") {
  const isDe = lang === "de";
  const canonical = `${SITE.origin}${digestPath(week, lang)}`;
  const title = isDe ? `Keine Ausgabe für ${week}` : `No edition for ${week}`;
  const content = `<p class="crumbs"><a href="${isDe ? "/de/" : "/"}">${isDe ? "Startseite" : "Home"}</a> / <a href="${digestArchivePath(lang)}">${isDe ? "Wochenrückblick" : "Digest"}</a></p>
<h1>${escapeHtml(title)}</h1>
<p class="lead">${escapeHtml(
    isDe
      ? `Für die ISO-Woche ${week} ist keine Ausgabe gebaut. Diese Adresse bleibt fest: Sobald die Ausgabe gebaut ist, antwortet sie hier mit 200.`
      : `No edition has been built for ISO week ${week}. This address is permanent: once the edition is built, it answers here with 200.`,
  )}</p>
<p>${escapeHtml(isDe ? "Alle gebauten Ausgaben:" : "Every built edition:")} <a href="${digestArchivePath(lang)}">${isDe ? "zum Wochenrückblick" : "the digest archive"}</a>.</p>`;
  return {
    title,
    description: isDe ? `Für ${week} ist keine Ausgabe gebaut.` : `No edition is built for ${week}.`,
    canonical,
    content,
    noindex: true,
    alternates: [
      { hreflang: "en", href: `${SITE.origin}${digestPath(week, "en")}` },
      { hreflang: "de", href: `${SITE.origin}${digestPath(week, "de")}` },
      { hreflang: "x-default", href: `${SITE.origin}${digestPath(week, "en")}` },
    ],
  };
}

// --- KV -------------------------------------------------------------------

/** The baked editions, as summaries. */
export function bakedEditions() {
  return sortEditions(DIGEST_EDITIONS);
}

function mergeEditions(summaries) {
  const map = new Map(bakedEditions().map((edition) => [edition.week, editionSummary(edition)]));
  for (const row of summaries || []) {
    if (row && typeof row.week === "string") map.set(row.week, row);
  }
  return [...map.values()].sort((a, b) => b.week.localeCompare(a.week));
}

async function readKv(kv, key) {
  try {
    return await kv.get(key, "json");
  } catch {
    return null;
  }
}

/** Every edition summary the worker knows: KV first, the baked edition under it. */
export async function loadDigestEditions(env) {
  const kv = env && env.AFFILIATE_KV;
  if (!kv) return mergeEditions([]);
  const stored = await readKv(kv, DIGEST_KV_INDEX);
  return mergeEditions(Array.isArray(stored) ? stored : []);
}

/** The summaries for the archive, and the one full edition a page needs. */
export async function loadDigestContext(env, pathname) {
  const editions = await loadDigestEditions(env);
  const week = weekFromPath(pathname);
  if (!week) return { editions, edition: null };
  const kv = env && env.AFFILIATE_KV;
  let edition = null;
  if (kv) edition = await readKv(kv, DIGEST_KV_KEY(week));
  if (!edition || edition.week !== week) edition = bakedEditions().find((item) => item.week === week) || null;
  return { editions, edition };
}

// --- the admin route ------------------------------------------------------

function safeEqual(left, right) {
  const a = String(left || "");
  const b = String(right || "");
  if (a.length !== b.length || a.length === 0) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return difference === 0;
}

function jsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...headers,
    },
  });
}

async function fetchIndexPayload() {
  const response = await fetch(DIGEST_API, {
    headers: { "user-agent": "codered-blog-digest/1.0", accept: "application/json" },
    cf: { cacheTtl: 0, cacheEverything: false },
  });
  if (!response.ok) throw new Error(`the index answered HTTP ${response.status}`);
  return response.json();
}

/**
 * POST /admin/digest/build
 *
 * Builds or refreshes one ISO week from the live index and writes two keys:
 * digest:edition:<week> and digest:editions. Calling it twice with the same
 * index payload writes nothing the second time. It is the one call the ops
 * worker's cron needs; a page view never writes.
 */
export async function handleDigestBuild(request, env, deps = {}) {
  if (request.method !== "POST") {
    return jsonResponse({ error: "method_not_allowed", message: "Use POST. This route builds an edition." }, 405, { allow: "POST" });
  }
  const expected = String((env && env.ADMIN_TOKEN) || "");
  if (!expected) {
    return jsonResponse(
      { error: "admin_not_configured", message: "Set the ADMIN_TOKEN secret on this worker: npx wrangler secret put ADMIN_TOKEN" },
      500,
    );
  }
  if (!safeEqual(request.headers.get("x-admin-token"), expected)) {
    return jsonResponse({ error: "unauthorized", message: "Send the ADMIN_TOKEN value in the x-admin-token header." }, 401);
  }

  const url = new URL(request.url);
  const weekParam = url.searchParams.get("week");
  const parsed = weekParam ? parseWeekId(weekParam) : (() => {
    const found = weekIdOf(new Date());
    return found ? parseWeekId(found) : null;
  })();
  if (!parsed) return jsonResponse({ error: "bad_week", message: "week must look like 2026-W50 and must be a real ISO week." }, 400);
  const force = url.searchParams.get("force") === "1";

  const kv = env && env.AFFILIATE_KV;
  if (!kv || typeof kv.put !== "function") {
    return jsonResponse({ error: "kv_missing", message: "The AFFILIATE_KV binding is not available in this worker." }, 500);
  }

  const readIndex = deps.fetchIndex || fetchIndexPayload;
  let payload;
  try {
    payload = await readIndex();
  } catch (error) {
    return jsonResponse({ error: "index_unavailable", message: String((error && error.message) || error) }, 502);
  }

  const stored = await readKv(kv, DIGEST_KV_INDEX);
  const summaries = Array.isArray(stored) ? stored.slice() : [];
  const known = mergeEditions(summaries).map((row) => row.week);
  const existing = await readKv(kv, DIGEST_KV_KEY(parsed.id));

  // The reference is the newest stored edition before this week, never the
  // edition being rebuilt. The baked edition is part of that set. One read is
  // enough: only that edition can be the reference.
  const previousWeek = known.filter((week) => week < parsed.id).sort().at(-1) || null;
  let previous = null;
  if (previousWeek) {
    const storedEdition = await readKv(kv, DIGEST_KV_KEY(previousWeek));
    previous = storedEdition && storedEdition.scores ? storedEdition : bakedEditions().find((item) => item.week === previousWeek) || null;
  }
  let reference = referenceFromEditions(previous ? [previous] : [], parsed.id);
  // A refresh of the same week must not lose its comparison. The first edition
  // has no earlier edition, so it carries the index's own previous check; keep
  // that reference when the week is rebuilt.
  if (reference.kind === "none" && existing && existing.reference && existing.reference.kind && existing.reference.kind !== "none") {
    reference = {
      kind: existing.reference.kind,
      week: existing.reference.week || null,
      at: existing.reference.at || null,
      scores: existing.reference.scores || {},
      dates: existing.reference.dates || {},
    };
  }

  let edition;
  try {
    edition = buildEdition(payload, { week: parsed.id, builtAt: new Date().toISOString(), reference });
  } catch (error) {
    return jsonResponse({ error: "index_unusable", message: String((error && error.message) || error) }, 502);
  }

  if (existing && !force && existing.source_as_of === edition.source_as_of && existing.schema === edition.schema) {
    return jsonResponse(
      {
        ok: true,
        skipped: true,
        week: parsed.id,
        action: "unchanged",
        reason: "the index has not changed since this edition was built",
        source_as_of: edition.source_as_of,
        keys_written: 0,
      },
      200,
    );
  }

  await kv.put(DIGEST_KV_KEY(parsed.id), JSON.stringify(edition));
  const next = summaries.filter((row) => row && row.week !== parsed.id);
  next.push(editionSummary(edition));
  next.sort((a, b) => b.week.localeCompare(a.week));
  await kv.put(DIGEST_KV_INDEX, JSON.stringify(next));

  return jsonResponse(
    {
      ok: true,
      skipped: false,
      week: parsed.id,
      action: existing ? "refreshed" : "created",
      counts: edition.counts,
      movement: edition.movement,
      reference: edition.reference,
      source_as_of: edition.source_as_of,
      built_at: edition.built_at,
      keys_written: 2,
      url: `${SITE.origin}${digestPath(parsed.id, "en")}`,
    },
    200,
  );
}
