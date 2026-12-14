// The case studies: /case-studies and /de/fallstudien, plus one page per site
// and the evidence files. Every number, every evidence row and every request
// comes from src/case-studies.generated.js, which scripts/build-case-studies.mjs
// builds from the exact JSON of the live audit service and one logged run of
// the same engine in this workspace. No figure on these pages is typed by hand.
//
// The copy around the data is fixed strings here on purpose: these pages make
// claims about named companies that are not customers, so a claim may not come
// from data that can move without a person reading the sentence.

import { SITE } from "./catalog.js";
import { escapeHtml } from "./markdown.js";
import { pageShell, formatDate } from "./site.js";
import { CASE_STUDIES, CASE_STUDIES_BUILT } from "./case-studies.generated.js";
import { auditCta } from "./audit-cta.js";
import { caseLeaderboardLine, leaderboardLine } from "./leaderboard.js";
import { hireBlock } from "./hire.js";

const ORIGIN = SITE.origin;

export const CASE_INDEX_PATH = "/case-studies";
export const CASE_INDEX_PATH_DE = "/de/fallstudien";
export const CASE_EVIDENCE_PREFIX = "/case-studies/evidence";

const BY_KEY = new Map(CASE_STUDIES.map((study) => [study.key, study]));
export const CASE_KEYS = CASE_STUDIES.map((study) => study.key);
export const CASE_STUDY_DATE = CASE_STUDIES_BUILT.slice(0, 10);

export function casePath(key, lang = "en") {
  return `${lang === "de" ? CASE_INDEX_PATH_DE : CASE_INDEX_PATH}/${key}`;
}

// The evidence URL carries the run date, so a new run gets a new URL and the
// one-year immutable cache cannot serve old bytes under a current date.
export function caseReportPath(study) {
  return `${CASE_EVIDENCE_PREFIX}/${study.report.file}`;
}

export function caseCheckerPath(study) {
  return `${CASE_EVIDENCE_PREFIX}/${study.checker.file}`;
}

const KIND = {
  "supabase-com": { en: "Developer platform", de: "Entwicklerplattform" },
  "cloudflare-developers": { en: "Documentation site", de: "Dokumentationsseite" },
  "linear-app": { en: "SaaS marketing site", de: "SaaS-Marketingseite" },
};

// Why this site is in the set, and what a reader should look at first. Both
// sentences are checked against the evidence rows by the test suite.
const WHY = {
  "supabase-com": {
    en: "A hosted Postgres platform with a wide documentation surface. It has the highest score in this set, and no check scores zero.",
    de: "Eine gehostete Postgres-Plattform mit umfangreicher Dokumentation. Sie hat die höchste Punktzahl dieser Gruppe, und keine Prüfung steht bei null.",
  },
  "cloudflare-developers": {
    en: "The developer documentation for Cloudflare's platform. Seven of the eleven checks score full marks, more than any other site in this set.",
    de: "Die Entwicklerdokumentation der Cloudflare-Plattform. Sieben der elf Prüfungen erreichen die volle Punktzahl, mehr als bei jeder anderen Website dieser Gruppe.",
  },
  "linear-app": {
    en: "A project and issue tracker sold by subscription. It publishes llms.txt and serves Markdown, and its home page carries no JSON-LD at all.",
    de: "Ein Projekt- und Issue-Tracker im Abonnement. Die Startseite veröffentlicht llms.txt und liefert Markdown, enthält aber kein JSON-LD.",
  },
};

const LOOK = {
  "supabase-com": {
    en: "Look first at structured data: the JSON-LD describes the organization and the offer, but no FAQPage and no BreadcrumbList were found.",
    de: "Schauen Sie zuerst auf die strukturierten Daten: Das JSON-LD beschreibt Organisation und Angebot, aber weder FAQPage noch BreadcrumbList wurden gefunden.",
  },
  "cloudflare-developers": {
    en: "Look first at machine interfaces: no OpenAPI file, no RSS or Atom feed and no API link were found on the home page, so that check scores zero.",
    de: "Schauen Sie zuerst auf die Maschinenschnittstellen: Auf der Startseite wurden keine OpenAPI-Datei, kein RSS- oder Atom-Feed und kein API-Link gefunden, deshalb steht diese Prüfung bei null.",
  },
  "linear-app": {
    en: "Look first at structured data: no JSON-LD block was found on the home page, so the 12 points for that check stay on the table.",
    de: "Schauen Sie zuerst auf die strukturierten Daten: Auf der Startseite wurde kein JSON-LD-Block gefunden, die 12 Punkte dieser Prüfung bleiben liegen.",
  },
};

const CHECK_TITLE_DE = {
  "robots-ai": "Zugriff für KI-Crawler",
  "llms-txt": "llms.txt",
  mcp: "MCP-Erkennung",
  "markdown-negotiation": "Markdown-Aushandlung",
  sitemap: "Sitemap und Aktualität",
  "structured-data": "Strukturierte Daten",
  "semantic-html": "Semantisches HTML",
  extractability: "Extrahierbarkeit der Inhalte",
  "answer-signals": "Signale für Antwortmaschinen",
  "machine-interfaces": "Maschinenschnittstellen",
  "performance-safety": "Leistung und Sicherheit",
};

// The German rendering of the engine's fix text, one entry per check. The
// English pages print the engine's own fix, unchanged, from the report JSON.
const FIX_DE = {
  "robots-ai": [
    "Für jeden gesperrten Crawler eine eigene Gruppe mit Allow: / eintragen.",
    "Private Pfade aus der Freigabe heraushalten.",
    "Die Bot-Gruppen nicht durch den Wildcard-Eintrag ersetzen lassen.",
  ],
  "llms-txt": [
    "llms.txt im Wurzelverzeichnis veröffentlichen: kurze Zusammenfassung, dann verlinkte Abschnitte.",
    "llms-full.txt als Langfassung danebenlegen.",
    "Beide Dateien als UTF-8 ohne HTML ausliefern.",
  ],
  mcp: [
    "Eine Server-Card unter /.well-known/mcp/server-card.json ausliefern.",
    "Name, Beschreibung, Version und die URL des MCP-Endpunkts eintragen.",
    "Die Werkzeugliste nennen, damit ein Agent sie aufrufen kann.",
  ],
  "markdown-negotiation": [
    "Den Accept-Header auswerten, bevor die Seite gerendert wird.",
    "Markdown mit Content-Type: text/markdown; charset=utf-8 zurückgeben.",
    "Vary: Accept setzen und beide Varianten getrennt cachen.",
  ],
  sitemap: [
    "sitemap.xml mit echten lastmod-Werten veröffentlichen.",
    "Die Sitemap in robots.txt mit einer Sitemap-Zeile nennen.",
    "Über 50.000 URLs in mehrere Dateien aufteilen und einen Index ausliefern.",
  ],
  "structured-data": [
    "Einen JSON-LD-Block in den Head legen.",
    "Organization, WebSite, Produkt oder Service, FAQPage und BreadcrumbList über @graph verbinden.",
    "Stabile @id-Werte verwenden, damit die Knoten aufeinander zeigen.",
  ],
  "semantic-html": [
    "Genau eine H1 mit der Antwort der Seite setzen.",
    "Von h2 nach h3 gliedern, ohne eine Ebene zu überspringen.",
    "header, nav, main und footer als Landmarks verwenden und jedem Bild ein alt geben.",
  ],
  extractability: [
    "Die Antwort im HTML rendern, nicht erst im Browser.",
    "Den Hauptinhalt in main legen, nicht in einen leeren Root-Knoten.",
    "Kurze Absätze verwenden, damit ein Parser die Antwort findet.",
  ],
  "answer-signals": [
    "Einen Titel mit 15 bis 65 Zeichen und eine Beschreibung mit 50 bis 160 Zeichen schreiben.",
    "Canonical, og:title, og:description und og:image ergänzen.",
    "Zwei echte Fragen mit kurzen Antworten im Text beantworten und als FAQPage markieren.",
  ],
  "machine-interfaces": [
    "Eine OpenAPI-3.1-Datei unter /openapi.json veröffentlichen.",
    "Einen RSS- oder Atom-Feed ausliefern und im Head verlinken.",
    "Die API von der Seite aus verlinken.",
  ],
  "performance-safety": [
    "HTML mit Brotli oder gzip komprimieren.",
    "Die erste Antwort unter 500 KB halten.",
    "HSTS, CSP, nosniff und Referrer-Policy setzen und kein Vollbild-Overlay vor den Inhalt legen.",
  ],
};

const T = {
  en: {
    home: "Home",
    indexCrumb: "Case studies",
    indexTitle: "Case studies: three public sites, measured with our audit",
    indexDescription:
      "Our own audit, run on supabase.com, linear.app and developer.mozilla.org. Every score, every evidence row, every request and the UTC time of the run, published in full.",
    indexH1: "Three public sites, measured with our own audit",
    indexLead:
      "We ran the audit we sell on three sites we do not work for, in three shapes: a developer platform, a documentation site and a SaaS marketing site. Each page publishes the complete result, including the checks that score zero.",
    indexNonClient:
      "These are unsolicited, public checks on sites we do not work for. Supabase, Cloudflare and Linear are not customers, did not pay for these checks and did not ask for them.",
    tableHead: ["Site", "Shape", "Score", "Grade", "Checks", "Run (UTC)"],
    noMarks: "no marks",
    checksShort: (pass, partial, zero) => `${pass} at full marks · ${partial} at part marks · ${zero} at zero`,
    methodH2: "How we ran it",
    method: [
      "The same engine the paid audit uses: eleven checks, 100 points, version 0.1.0.",
      "The live audit service measured one home page per site, with the user agent <code>AgentReadyBot/0.1</code>. It reads robots.txt first and stops when the file disallows the path.",
      "A second run of the same engine in our workspace recorded every request, so each page can show the URL, the HTTP status and the deciding header.",
      "No JavaScript was executed, no login was used and no cookie was sent. The service keeps no visitor data.",
    ],
    evidenceH2: "Where the numbers come from",
    evidenceP:
      "Each case page links two JSON files: the exact response of the live audit service, and the request log of the second run. Both carry a SHA-256 hash, so you can compare the file with the bytes we published.",
    limitsH2: "What these checks cannot see",
    limits: [
      "JavaScript-only content. No headless browser ran, so the engine read the HTML the server sent and can only flag an app shell.",
      "More than one page. Each check reads one URL. A paid audit covers up to ten pages, and another page can lose points the home page keeps.",
      "Content quality, design, traffic and rankings. The score says nothing about whether the writing is good, the design works or the site ranks.",
      "What an AI answer will do. No check here can promise a citation or a mention in an AI answer.",
      "Bot protection beyond robots.txt. The engine reads robots.txt for <code>AgentReadyBot</code>; it does not test a CDN's bot management, a login or a CAPTCHA.",
      "Child sitemaps. It reads the first sitemap or sitemap index it finds, not every child file.",
      "A performance score. The time to first byte is one sample from one network, not a field measurement.",
    ],
    removal:
      "These are public, non-client checks. If a site owner asks us to remove a page, we remove it.",
    contact: "Write through the Fiverr message page",
    faqH2: "Questions about these pages",
    runH2: "The run, in facts",
    facts: {
      url: "URL we asked for",
      finalUrl: "Final URL",
      status: "HTTP status",
      when: "Run (UTC)",
      engine: "Engine",
      requests: "Requests",
      html: "HTML received",
      title: "Page title",
    },
    scoreH2: "The score",
    scoreNote: (exact, score) =>
      `The eleven checks add to ${exact} points. The engine reports the total as a whole number: ${score} of 100.`,
    scoreTable: ["Check", "Points", "Of", "Result"],
    fullMarks: "full marks",
    partMarks: "part marks",
    zeroMarks: "no marks",
    checksH2: "What the checker found, check by check",
    checksNote:
      "Every row below is an evidence row from the JSON, unchanged. <strong>gap</strong> means the signal was not found at the path the checker asked for. It is not a claim that something is wrong with the site.",
    engineSummary: "Engine summary, unchanged",
    askedFor: "Requests that decided this check:",
    askedForNote: "from the workspace run, with the status it received",
    noPointsLost: "No points lost on this check.",
    pointsLost: (points) => `${points} ${points === "1" ? "point" : "points"} lost. What would gain them back:`,
    engineFix: "The engine's own fix text, as a buyer receives it.",
    sitemapIndex:
      "This file is a sitemap index. The engine counts the child sitemaps as entries; the number above is those children, not every page behind them.",
    llmsMissing:
      "The length row counts the body we received. For a 404 that body is the error page, not an llms.txt, so read the status row above it.",
    logH2: "Every request we sent",
    logNote: (study) =>
      `The report above is the live service's answer at ${clock(study.fetchedAt)} UTC. The table below is the second run in our workspace at ${clock(study.logStartedAt)} UTC, which recorded each request.`,
    logAgree: "The two runs gave every check the same score.",
    logDiffer: (study) =>
      `The second run scored ${study.logScore} instead of ${study.score}. The only check that moved was performance and safety: the page reached the workspace with <code>content-encoding: ${escapeHtml(study.differences[0].workspaceValue)}</code>, and the live worker recorded no <code>content-encoding</code> header. Every other check kept the same score.`,
    logHead: ["#", "URL", "HTTP", "Content-Type", "Encoding", "Time (UTC)", "ms"],
    headersH3: "The response headers behind two checks",
    headersNote: (study) =>
      `These values are from the workspace run at ${clock(study.logStartedAt)} UTC. The live service does not return raw headers, only the count in its evidence row.${headerCountNote(study, "en")}`,
    headersCut: "Values longer than 240 characters are cut here; the full value is in the request log JSON.",
    headersHead: ["Header", "Value we received"],
    notSent: "not sent",
    nonClient: (host) =>
      `This is an unsolicited, public check on a site we do not work for. ${host} is not a customer, did not pay for this check and did not ask for it.`,
    filesH2: "The evidence files",
    filesP: "These are the exact bytes we saved. The hash is of the file you download.",
    reportLabel: "Live report JSON",
    checkerLabel: "Request log JSON",
    sha: "sha256",
    faq: (study, kindLabel) => [
      {
        q: `Is ${study.domain} a customer?`,
        a: `No. ${study.domain} did not pay for this check and did not ask for it. We picked a public home page that anyone can open and compare with a fresh run.`,
      },
      {
        q: "Can I reproduce this run?",
        a: "Yes, within limits. The report JSON is linked on this page and the audit service is public. A new run measures the page as it is then, so the score and the checks can move.",
      },
      {
        q: "What does the score not measure?",
        a: "It does not measure content quality, design, traffic, rankings or safety. It measures whether one page carries the signals an AI crawler or agent can use, and this page lists what it could not see.",
      },
    ],
    cta: "Run the same audit on your own site",
    ctaNote: "The same eleven checks, on up to ten pages, with the files the site is missing.",
    indexFaq: [
      {
        q: "Who chose these sites?",
        a: "We did. None of them is a customer and none paid for the check. They cover a developer platform, a documentation site and a SaaS marketing site, and all three home pages are public.",
      },
      {
        q: "Is this fair to the sites?",
        a: "Each page prints the engine's own evidence, including what it could not see. Where a site loses points, the page lists the same fix a buyer receives. A site owner can ask us to remove a page.",
      },
      {
        q: "What do the scores compare?",
        a: "One home page per site, measured on the same day with the same eleven checks. The scores are not a ranking of the sites against each other; each number describes one page at one time.",
      },
    ],
  },
  de: {
    home: "Startseite",
    indexCrumb: "Fallstudien",
    indexTitle: "Fallstudien: drei öffentliche Websites, mit unserem Audit gemessen",
    indexDescription:
      "Unser eigenes Audit für supabase.com, linear.app und developer.mozilla.org. Jede Punktzahl, jeder Beleg, jede Anfrage und die UTC-Zeit des Laufs, vollständig veröffentlicht.",
    indexH1: "Drei öffentliche Websites, mit unserem eigenen Audit gemessen",
    indexLead:
      "Wir haben das Audit, das wir verkaufen, auf drei Websites angewendet, für die wir nicht arbeiten, in drei Formen: eine Entwicklerplattform, eine Dokumentationsseite und eine SaaS-Marketingseite. Jede Seite veröffentlicht das vollständige Ergebnis, auch die Prüfungen mit null Punkten.",
    indexNonClient:
      "Das sind unangeforderte, öffentliche Prüfungen von Websites, für die wir nicht arbeiten. Supabase, Cloudflare und Linear sind keine Kunden, haben nicht bezahlt und die Prüfung nicht angefordert.",
    tableHead: ["Website", "Form", "Punkte", "Note", "Prüfungen", "Lauf (UTC)"],
    noMarks: "0 Punkte",
    checksShort: (pass, partial, zero) => `${pass} mit voller Punktzahl · ${partial} mit Teilpunkten · ${zero} bei null`,
    methodH2: "So haben wir gemessen",
    method: [
      "Dieselbe Engine wie im bezahlten Audit: elf Prüfungen, 100 Punkte, Version 0.1.0.",
      "Der Live-Auditdienst hat je Website eine Startseite gemessen, mit dem User-Agent <code>AgentReadyBot/0.1</code>. Er liest zuerst robots.txt und hört auf, wenn die Datei den Pfad sperrt.",
      "Ein zweiter Lauf derselben Engine in unserem Arbeitsbereich hat jede Anfrage protokolliert, damit jede Seite URL, HTTP-Status und den entscheidenden Header zeigen kann.",
      "Es lief kein JavaScript, es gab keinen Login und kein Cookie. Der Dienst speichert keine Besucherdaten.",
    ],
    evidenceH2: "Woher die Zahlen kommen",
    evidenceP:
      "Jede Fallseite verlinkt zwei JSON-Dateien: die exakte Antwort des Live-Auditdienstes und das Anfrageprotokoll des zweiten Laufs. Beide tragen einen SHA-256-Hash, damit Sie die Datei mit den veröffentlichten Bytes vergleichen können.",
    limitsH2: "Was diese Prüfungen nicht sehen",
    limits: [
      "Inhalte, die nur JavaScript erzeugt. Es lief kein Headless-Browser; die Engine liest das HTML, das der Server sendet, und kann eine App-Hülle nur markieren.",
      "Mehr als eine Seite. Jede Prüfung liest eine URL. Ein bezahltes Audit deckt bis zu zehn Seiten ab, und eine andere Seite kann Punkte verlieren, die die Startseite hält.",
      "Inhaltsqualität, Design, Traffic und Rankings. Die Punktzahl sagt nichts darüber, ob die Texte gut sind, das Design funktioniert oder die Seite rankt.",
      "Was eine KI-Antwort tut. Keine Prüfung hier kann eine Nennung oder ein Zitat in einer KI-Antwort versprechen.",
      "Bot-Schutz jenseits von robots.txt. Die Engine liest robots.txt für <code>AgentReadyBot</code>; sie testet kein Bot-Management eines CDN, keinen Login und kein CAPTCHA.",
      "Untergeordnete Sitemaps. Sie liest die erste Sitemap oder den ersten Index, nicht jede untergeordnete Datei.",
      "Eine Leistungsnote. Die Zeit bis zum ersten Byte ist eine Stichprobe aus einem Netzwerk, keine Feldmessung.",
    ],
    removal:
      "Das sind öffentliche Prüfungen ohne Kundenauftrag. Bittet ein Website-Betreiber um Entfernung, nehmen wir die Seite heraus.",
    contact: "Schreiben Sie über die Nachrichten-Seite bei Fiverr",
    faqH2: "Fragen zu diesen Seiten",
    runH2: "Der Lauf, in Fakten",
    facts: {
      url: "Abgefragte URL",
      finalUrl: "Endgültige URL",
      status: "HTTP-Status",
      when: "Lauf (UTC)",
      engine: "Engine",
      requests: "Anfragen",
      html: "Empfangenes HTML",
      title: "Seitentitel",
    },
    scoreH2: "Die Punktzahl",
    scoreNote: (exact, score) =>
      `Die elf Prüfungen ergeben ${exact} Punkte. Die Engine meldet die Summe als ganze Zahl: ${score} von 100.`,
    scoreTable: ["Prüfung", "Punkte", "Von", "Ergebnis"],
    fullMarks: "volle Punktzahl",
    partMarks: "Teilpunkte",
    zeroMarks: "0 Punkte",
    checksH2: "Was die Prüfung gefunden hat, Prüfung für Prüfung",
    checksNote:
      "Jede Zeile ist ein Beleg aus dem JSON, unverändert. <strong>gap</strong> heißt: Das Signal wurde an der abgefragten Stelle nicht gefunden. Das ist kein Beleg dafür, dass mit der Website etwas nicht stimmt.",
    engineSummary: "Zusammenfassung der Engine, unverändert (englisch)",
    askedFor: "Entscheidende Anfragen:",
    askedForNote: "aus dem Lauf im Arbeitsbereich, mit dem erhaltenen Status",
    noPointsLost: "Keine Punkte verloren.",
    pointsLost: (points) => `${points} ${points === "1" ? "Punkt fehlt" : "Punkte fehlen"}. Das würde sie zurückbringen:`,
    engineFix: "Aus dem Fix-Text der Engine übersetzt.",
    sitemapIndex:
      "Diese Datei ist ein Sitemap-Index. Die Engine zählt die untergeordneten Sitemaps als Einträge; die Zahl oben sind diese Dateien, nicht jede Seite dahinter.",
    llmsMissing:
      "Die Zeile „Length“ zählt den Textkörper, den wir erhalten haben. Bei einem 404 ist das die Fehlerseite und keine llms.txt; entscheidend ist die Statuszeile darüber.",
    logH2: "Jede Anfrage, die wir gesendet haben",
    logNote: (study) =>
      `Der Bericht oben ist die Antwort des Live-Dienstes um ${clock(study.fetchedAt)} UTC. Die Tabelle unten stammt aus dem zweiten Lauf in unserem Arbeitsbereich um ${clock(study.logStartedAt)} UTC, der jede Anfrage protokolliert hat.`,
    logAgree: "Beide Läufe ergaben für jede Prüfung dieselbe Punktzahl.",
    logDiffer: (study) =>
      `Der zweite Lauf ergab ${study.logScore} statt ${study.score}. Nur die Prüfung für Leistung und Sicherheit bewegte sich: Die Seite kam im Arbeitsbereich mit <code>content-encoding: ${escapeHtml(study.differences[0].workspaceValue)}</code> an, der Live-Worker sah keinen <code>content-encoding</code>-Header. Alle anderen Prüfungen behielten dieselbe Punktzahl.`,
    logHead: ["#", "URL", "HTTP", "Content-Type", "Encoding", "Zeit (UTC)", "ms"],
    headersH3: "Die Antwort-Header hinter zwei Prüfungen",
    headersNote: (study) =>
      `Diese Werte stammen aus dem Lauf im Arbeitsbereich um ${clock(study.logStartedAt)} UTC. Der Live-Dienst gibt keine Rohheader zurück, nur die Zahl in seiner Belegzeile.${headerCountNote(study, "de")}`,
    headersCut: "Werte über 240 Zeichen sind hier gekürzt; der vollständige Wert steht im JSON des Anfrageprotokolls.",
    headersHead: ["Header", "Wert, den wir erhalten haben"],
    notSent: "nicht gesendet",
    nonClient: (host) =>
      `Dies ist eine unangeforderte, öffentliche Prüfung einer Website, für die wir nicht arbeiten. ${host} ist kein Kunde, hat nicht bezahlt und die Prüfung nicht angefordert.`,
    filesH2: "Die Belegdateien",
    filesP: "Das sind die exakten Bytes, die wir gespeichert haben. Der Hash gilt für die Datei, die Sie herunterladen.",
    reportLabel: "JSON des Live-Berichts",
    checkerLabel: "JSON des Anfrageprotokolls",
    sha: "sha256",
    faq: (study) => [
      {
        q: `Ist ${study.domain} ein Kunde?`,
        a: `Nein. ${study.domain} hat diese Prüfung nicht bezahlt und nicht angefordert. Wir haben eine öffentliche Startseite gewählt, die jeder öffnen und mit einem neuen Lauf vergleichen kann.`,
      },
      {
        q: "Kann ich diesen Lauf wiederholen?",
        a: "Ja, mit Einschränkungen. Das Bericht-JSON ist auf dieser Seite verlinkt und der Auditdienst ist öffentlich. Ein neuer Lauf misst die Seite so, wie sie dann ist; Punktzahl und Prüfungen können sich ändern.",
      },
      {
        q: "Was misst die Punktzahl nicht?",
        a: "Sie misst nicht Inhaltsqualität, Design, Traffic, Rankings oder Sicherheit. Sie misst, ob eine Seite die Signale trägt, die ein KI-Crawler oder Agent nutzen kann; was sie nicht sehen konnte, steht auf dieser Seite.",
      },
    ],
    cta: "Dasselbe Audit für Ihre eigene Website",
    ctaNote: "Dieselben elf Prüfungen, für bis zu zehn Seiten, mit den Dateien, die der Website fehlen.",
    indexFaq: [
      {
        q: "Wer hat diese Websites ausgewählt?",
        a: "Wir. Keine davon ist Kunde, keine hat die Prüfung bezahlt. Sie decken eine Entwicklerplattform, eine Dokumentationsseite und eine SaaS-Marketingseite ab, und alle drei Startseiten sind öffentlich.",
      },
      {
        q: "Ist das fair für die Websites?",
        a: "Jede Seite zeigt die Belege der Engine, auch das, was sie nicht sehen konnte. Wo eine Website Punkte verliert, nennt die Seite denselben Fix, den ein Kunde bekommt. Ein Website-Betreiber kann um Entfernung bitten.",
      },
      {
        q: "Was vergleichen die Punktzahlen?",
        a: "Je Website eine Startseite, am selben Tag mit denselben elf Prüfungen gemessen. Die Punktzahlen sind kein Ranking der Websites gegeneinander; jede Zahl beschreibt eine Seite zu einem Zeitpunkt.",
      },
    ],
  },
};

function clock(iso) {
  return String(iso).slice(11, 19);
}

function longDate(iso, lang) {
  return formatDate(String(iso).slice(0, 10), lang);
}

function when(iso, lang) {
  return `${longDate(iso, lang)}, ${clock(iso)} UTC`;
}

function tally(study) {
  return {
    pass: study.checks.filter((check) => check.status === "pass").length,
    partial: study.checks.filter((check) => check.status === "partial").length,
    zero: study.checks.filter((check) => check.status === "fail").length,
  };
}

function caseTitle(study, lang) {
  return lang === "de"
    ? `${study.host}: ${study.score} von 100 für Agent Readiness, mit Belegen`
    : `${study.host}: ${study.score} of 100 for AI agent readiness, with the evidence`;
}

function checkTitle(check, lang) {
  return lang === "de" ? CHECK_TITLE_DE[check.id] ?? check.title : check.title;
}

function statusLabel(status, lang, copy) {
  if (status === "pass") return copy.fullMarks;
  if (status === "partial") return copy.partMarks;
  return copy.zeroMarks;
}

function lostPoints(check) {
  const lost = Math.round((check.maxScore - check.score) * 10) / 10;
  return Number.isInteger(lost) ? String(lost) : lost.toFixed(1);
}

function fixLines(study, check, lang, copy) {
  const fix = study.fixes.find((item) => item.checkId === check.id);
  if (!fix) return [];
  if (lang === "de") return FIX_DE[check.id] ?? [];
  return fix.detail
    .split(/(?<=\.)\s+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function fileLine(study, copy, lang) {
  const report = study.report;
  const checker = study.checker;
  return `<table class="data-table">
<caption>${copy.filesP}</caption>
<thead><tr><th>${lang === "de" ? "Datei" : "File"}</th><th>Bytes</th><th>${copy.sha}</th></tr></thead>
<tbody>
<tr><td><a href="${caseReportPath(study)}">${copy.reportLabel}</a><br><code>${escapeHtml(report.file)}</code></td><td class="num">${report.bytes.toLocaleString(lang === "de" ? "de-DE" : "en-GB")}</td><td><code>${report.sha256}</code></td></tr>
<tr><td><a href="${caseCheckerPath(study)}">${copy.checkerLabel}</a><br><code>${escapeHtml(checker.file)}</code></td><td class="num">${checker.bytes.toLocaleString(lang === "de" ? "de-DE" : "en-GB")}</td><td><code>${checker.sha256}</code></td></tr>
</tbody>
</table>`;
}

const SECURITY_HEADERS = [
  "strict-transport-security",
  "content-security-policy",
  "x-content-type-options",
  "referrer-policy",
  "permissions-policy",
  "x-frame-options",
];

// The live service counts the six security headers in its evidence row; the
// workspace run can see a different count from a different network position.
// The page says so instead of letting the two numbers disagree in silence.
function headerCountNote(study, lang) {
  const row = study.checks
    .find((check) => check.id === "performance-safety")
    ?.evidence.find((item) => item.label === "Security headers");
  const liveCount = Number((row?.value ?? "").match(/^(\d) of 6/)?.[1]);
  const localCount = study.pageHeaders.filter((header) => SECURITY_HEADERS.includes(header.name) && header.value !== null).length;
  if (!Number.isFinite(liveCount) || liveCount === localCount) return "";
  return lang === "de"
    ? ` Die Belegzeile des Live-Berichts sagt „${escapeHtml(row.value)}“; dieser Lauf sah ${localCount} dieser sechs Header. Ab drei vorhandenen Headern gibt es denselben einen Punkt, deshalb blieb die Punktzahl der Prüfung gleich.`
    : ` The live evidence row says “${escapeHtml(row.value)}”; this run saw ${localCount} of those six. Three or more earn the same single point, so the check score did not move.`;
}

// The request rows that decided one check. The mapping is by path, so a row
// cannot be attached to a check it did not feed.
function requestsForCheck(study, checkId) {
  const page = study.finalUrl.replace(/\/$/, "");
  const isPage = (url) => String(url).replace(/\/$/, "") === page;
  return study.requests.filter((request) => {
    const url = String(request.url);
    const type = String(request.headers?.["content-type"] ?? "");
    switch (checkId) {
      case "robots-ai":
        return /\/robots\.txt$/.test(url);
      case "llms-txt":
        return /\/llms(-full)?\.txt$/.test(url);
      case "mcp":
        return url.includes("/.well-known/mcp");
      case "markdown-negotiation":
        return isPage(url) && type.includes("markdown");
      case "sitemap":
        return /sitemap/i.test(url);
      case "machine-interfaces":
        return /openapi/i.test(url) || /feed/i.test(url);
      default:
        return isPage(url) && type.includes("html");
    }
  });
}

function evidenceRows(check, lang) {
  return check.evidence
    .map((row) => {
      const flag = row.ok === true ? "ok" : row.ok === false ? "gap" : "—";
      const cls = row.ok === true ? "ok" : row.ok === false ? "gap" : "neutral";
      return `<li class="${cls}"><span class="flag">${flag}</span><span class="label">${escapeHtml(row.label)}</span><span class="value">${escapeHtml(row.value)}</span></li>`;
    })
    .join("\n");
}

function removalLine(copy) {
  return `<p class="case-note">${copy.removal} <a href="${SITE.contact}" rel="noopener">${copy.contact}</a>.</p>`;
}

function faqBlock(pairs, copy, headingId) {
  return `<section class="block" id="${headingId}">
<h2>${copy.faqH2}</h2>
${pairs
  .map(
    (pair) => `<h3>${escapeHtml(pair.q)}</h3>
<p>${escapeHtml(pair.a)}</p>`,
  )
  .join("\n")}
</section>`;
}

function faqJsonLd(pairs, url) {
  return {
    "@type": "FAQPage",
    "@id": `${url}#faq`,
    mainEntity: pairs.map((pair) => ({
      "@type": "Question",
      name: pair.q,
      acceptedAnswer: { "@type": "Answer", text: pair.a },
    })),
  };
}

function breadcrumb(items) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

const CSS = `<style>
.case-score{display:flex;flex-wrap:wrap;align-items:baseline;gap:.6rem 1rem;border:1px solid var(--line);border-radius:8px;padding:1rem 1.15rem;background:#fff;margin:1.4rem 0}
.case-score strong{font:700 2.3rem/1 ui-sans-serif,system-ui,sans-serif;letter-spacing:-.02em}
.case-score span{font:500 .9rem/1.4 ui-sans-serif,system-ui,sans-serif;color:var(--muted)}
.case-check{border-top:1px solid var(--line);padding-top:1.1rem;margin-top:1.4rem}
.case-check h3{margin-top:0}
.case-status{font:600 .78rem/1.4 ui-sans-serif,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.07em;color:var(--muted);margin:0 0 .4rem}
.case-summary{color:#2b2d33}
.case-summary .tag{text-transform:none;letter-spacing:0;font-weight:500}
.evidence{list-style:none;padding:0;margin:.6rem 0 1rem;font:0.86rem/1.5 ui-monospace,SFMono-Regular,Menlo,monospace}
.evidence li{display:flex;gap:.5rem;padding:.28rem 0;border-bottom:1px solid #f0f0ee;flex-wrap:wrap}
.evidence .flag{flex:0 0 3rem;color:var(--muted);font-weight:600}
.evidence .gap .flag{color:var(--warn)}
.evidence .label{flex:0 0 12rem;color:var(--muted)}
.evidence .value{flex:1 1 12rem;word-break:break-word}
.gain{background:var(--panel);border-radius:8px;padding:.85rem 1rem;margin:0}
.gain strong{font-family:ui-sans-serif,system-ui,sans-serif}
.gain ol{margin:.5rem 0 0;padding-left:1.2rem}
.gain li{margin:.25rem 0}
.fix-note{font:500 .78rem/1.5 ui-sans-serif,system-ui,sans-serif;color:var(--muted);margin:.4rem 0 0}
.case-note{font:500 .85rem/1.6 ui-sans-serif,system-ui,sans-serif;color:var(--muted);border-top:1px solid var(--line);margin-top:2.2rem;padding-top:1rem}
.case-cta{display:inline-block;font:600 .95rem/1.2 ui-sans-serif,system-ui,sans-serif;text-decoration:none;padding:.7rem 1rem;border:1px solid var(--accent);border-radius:6px;color:var(--accent);background:#fff;margin-top:.3rem}
.case-cta:hover{background:var(--accent);color:#fff}
.log-table{font-size:.82rem}
.log-table td code{background:none;padding:0;word-break:break-all}
.case-header-value{word-break:break-word}
.probe{font:0.82rem/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--muted);margin:.2rem 0 .5rem}
.probe code{background:none;padding:0;word-break:break-all}
.probe .tag{font-size:.66rem}
@media (max-width:520px){.evidence .label{flex:0 0 100%}}
</style>`;

function shellOptions(lang, title, description, canonical, content, jsonLd, alternates) {
  return {
    lang,
    title,
    description,
    canonical,
    content,
    jsonLd,
    alternates,
    extraHead: CSS,
  };
}

export function caseIndexPage(lang = "en") {
  const copy = T[lang];
  const isDe = lang === "de";
  const path = isDe ? CASE_INDEX_PATH_DE : CASE_INDEX_PATH;
  const otherPath = isDe ? CASE_INDEX_PATH : CASE_INDEX_PATH_DE;
  const canonical = `${ORIGIN}${path}`;
  const alternates = [
    { hreflang: "en", href: `${ORIGIN}${CASE_INDEX_PATH}` },
    { hreflang: "de", href: `${ORIGIN}${CASE_INDEX_PATH_DE}` },
    { hreflang: "x-default", href: `${ORIGIN}${CASE_INDEX_PATH}` },
  ];
  const rows = CASE_STUDIES.map((study) => {
    const counts = tally(study);
    const kind = KIND[study.key][lang];
    return `<tr>
<td><a href="${casePath(study.key, lang)}">${escapeHtml(study.host)}</a></td>
<td>${escapeHtml(kind)}</td>
<td class="num">${study.score}</td>
<td>${escapeHtml(study.grade)}</td>
<td>${copy.checksShort(counts.pass, counts.partial, counts.zero)}</td>
<td><time datetime="${study.fetchedAt}">${when(study.fetchedAt, lang)}</time></td>
</tr>`;
  }).join("\n");

  const content = `<p class="crumbs"><a href="${isDe ? "/de/" : "/"}">${copy.home}</a> / ${copy.indexCrumb}</p>
<h1>${copy.indexH1}</h1>
<p class="lead">${copy.indexLead}</p>
<p>${copy.indexNonClient}</p>
<table class="data-table">
<caption>${isDe ? `Gemessen am ${longDate(CASE_STUDIES_BUILT, "de")}. Jede Punktzahl steht mit Uhrzeit und Belegdatei auf der Fallseite.` : `Measured on ${longDate(CASE_STUDIES_BUILT, "en")}. Every score carries its UTC time and evidence files on the case page.`}</caption>
<thead><tr>${copy.tableHead.map((head) => `<th>${escapeHtml(head)}</th>`).join("")}</tr></thead>
<tbody>
${rows}
</tbody>
</table>
${CASE_STUDIES.map(
  (study) => `<section class="block">
<h2>${escapeHtml(study.host)}: ${study.score} ${isDe ? "von 100" : "of 100"} (${escapeHtml(study.grade)})</h2>
<p>${WHY[study.key][lang]}</p>
<p>${LOOK[study.key][lang]}</p>
<p><a href="${casePath(study.key, lang)}">${isDe ? "Die vollständige Prüfung mit allen Belegen" : "The full check, with every piece of evidence"}</a></p>
</section>`,
).join("\n")}
<section class="block">
<h2>${copy.methodH2}</h2>
<ul>${copy.method.map((line) => `<li>${line.replace("version 0.1.0", `version ${escapeHtml(CASE_STUDIES[0].engine)}`)}</li>`).join("")}</ul>
</section>
<section class="block">
<h2>${copy.evidenceH2}</h2>
<p>${copy.evidenceP}</p>
</section>
<section class="block">
<h2>${copy.limitsH2}</h2>
<ul>${copy.limits.map((line) => `<li>${line}</li>`).join("")}</ul>
</section>
${faqBlock(copy.indexFaq, copy, "faq")}
${hireBlock(lang, "case")}
${leaderboardLine(lang)}
${auditCta(lang)}
<p class="case-cta-line"><a class="case-cta" href="${isDe ? "/audit/de" : "/audit"}">${copy.cta}</a></p>
<p class="fix-note">${copy.ctaNote}</p>
${removalLine(copy)}
<p class="meta">${isDe ? "English" : "Deutsch"}: <a href="${otherPath}" hreflang="${isDe ? "en" : "de"}" lang="${isDe ? "en" : "de"}">${escapeHtml(T[isDe ? "en" : "de"].indexTitle)}</a></p>`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${canonical}#page`,
        name: copy.indexTitle,
        description: copy.indexDescription,
        url: canonical,
        inLanguage: lang,
        isPartOf: { "@type": "WebSite", name: SITE.title, url: ORIGIN },
      },
      {
        "@type": "ItemList",
        "@id": `${canonical}#list`,
        name: copy.indexTitle,
        numberOfItems: CASE_STUDIES.length,
        itemListElement: CASE_STUDIES.map((study, index) => ({
          "@type": "ListItem",
          position: index + 1,
          url: `${ORIGIN}${casePath(study.key, lang)}`,
          name: `${study.host}: ${study.score}/100`,
        })),
      },
      breadcrumb([
        { name: copy.home, url: isDe ? `${ORIGIN}/de/` : `${ORIGIN}/` },
        { name: copy.indexCrumb, url: canonical },
      ]),
      faqJsonLd(copy.indexFaq, canonical),
    ],
  };

  return {
    status: 200,
    type: "text/html; charset=utf-8",
    body: pageShell(shellOptions(lang, copy.indexTitle, copy.indexDescription, canonical, content, jsonLd, alternates)),
    cache: "public, max-age=300",
  };
}

export function caseStudyPage(lang, key) {
  const study = BY_KEY.get(key);
  if (!study) return null;
  const copy = T[lang];
  const isDe = lang === "de";
  const path = casePath(key, lang);
  const canonical = `${ORIGIN}${path}`;
  const counts = tally(study);
  const kind = KIND[key][lang];
  const title = caseTitle(study, lang);
  const otherTitle = caseTitle(study, isDe ? "en" : "de");
  const zeroText =
    counts.zero === 0
      ? isDe
        ? "keine Prüfung bei null Punkten"
        : "no check at zero"
      : isDe
        ? `${counts.zero} Prüfungen bei null Punkten`
        : `${counts.zero} checks at zero`;
  const description = isDe
    ? `Eine öffentliche Prüfung von ${study.host} am ${longDate(study.fetchedAt, "de")}: ${study.score} von 100, ${zeroText}, jeder Beleg, jede Anfrage und das rohe JSON.`
    : `A public check of ${study.host} on ${longDate(study.fetchedAt, "en")}: ${study.score} of 100, ${zeroText}, every evidence row, every request and the raw JSON.`;
  const alternates = [
    { hreflang: "en", href: `${ORIGIN}${casePath(key, "en")}` },
    { hreflang: "de", href: `${ORIGIN}${casePath(key, "de")}` },
    { hreflang: "x-default", href: `${ORIGIN}${casePath(key, "en")}` },
  ];

  const facts = `<table class="data-table">
<tbody>
<tr><th>${copy.facts.url}</th><td><code>${escapeHtml(study.url)}</code></td></tr>
<tr><th>${copy.facts.finalUrl}</th><td><code>${escapeHtml(study.finalUrl)}</code></td></tr>
<tr><th>${copy.facts.status}</th><td>${study.stats.statusCode}</td></tr>
<tr><th>${copy.facts.when}</th><td><time datetime="${study.fetchedAt}">${when(study.fetchedAt, lang)}</time></td></tr>
<tr><th>${copy.facts.engine}</th><td>AgentReady ${escapeHtml(study.engine)}, ${isDe ? "dieselbe Engine wie im bezahlten Audit" : "the same engine the paid audit uses"}</td></tr>
<tr><th>${copy.facts.requests}</th><td>${study.stats.requests}</td></tr>
<tr><th>${copy.facts.html}</th><td>${study.stats.htmlBytes.toLocaleString(isDe ? "de-DE" : "en-GB")} ${isDe ? "Bytes" : "bytes"}</td></tr>
<tr><th>${copy.facts.title}</th><td>${escapeHtml(study.pageTitle)}</td></tr>
</tbody>
</table>`;

  const scoreRows = study.checks
    .map(
      (check) => `<tr><td>${escapeHtml(checkTitle(check, lang))}</td><td class="num">${check.score}</td><td class="num">${check.maxScore}</td><td>${statusLabel(check.status, lang, copy)}</td></tr>`,
    )
    .join("\n");

  const checkBlocks = study.checks
    .map((check, index) => {
      const lost = Math.round((check.maxScore - check.score) * 10) / 10;
      const evidence = evidenceRows(check, lang);
      const probes = requestsForCheck(study, check.id);
      const probeLine = probes.length
        ? `<p class="probe">${copy.askedFor} ${probes
            .map((request) => `<code>${escapeHtml(request.url)}</code> → ${request.status}`)
            .join(" · ")} <span class="tag">${copy.askedForNote}</span></p>`
        : "";
      const formatRow = check.evidence.find((row) => row.label === "Format");
      const missingLlms = check.evidence.find((row) => row.label === "/llms.txt");
      const extraNote =
        check.id === "sitemap" && formatRow && /index/i.test(formatRow.value) && !/not a sitemap/i.test(formatRow.value)
          ? `<p class="fix-note">${copy.sitemapIndex}</p>`
          : check.id === "llms-txt" && missingLlms && /^not /.test(missingLlms.value)
            ? `<p class="fix-note">${copy.llmsMissing}</p>`
            : "";
      const gain =
        lost > 0
          ? `<div class="gain"><p style="margin:0"><strong>${copy.pointsLost(lostPoints(check))}</strong></p>
<ol>${fixLines(study, check, lang, copy)
              .map((line) => `<li>${escapeHtml(line)}</li>`)
              .join("")}</ol>
<p class="fix-note">${copy.engineFix}</p></div>`
          : `<p class="gain"><strong>${copy.noPointsLost}</strong></p>`;
      return `<section class="case-check">
<h3>${index + 1}. ${escapeHtml(checkTitle(check, lang))} — ${check.score} ${isDe ? "von" : "of"} ${check.maxScore}</h3>
<p class="case-status">${statusLabel(check.status, lang, copy)}</p>
<p class="case-summary">“${escapeHtml(check.summary)}” <span class="tag">${copy.engineSummary}</span></p>
${probeLine}
<ul class="evidence">
${evidence}
</ul>
${extraNote}
${gain}
</section>`;
    })
    .join("\n");

  const headerRows = study.pageHeaders
    .map(
      (header) => `<tr><td><code>${escapeHtml(header.name)}</code></td><td class="case-header-value">${header.value === null ? `<em>${copy.notSent}</em>` : `<code>${escapeHtml(header.value.length > 240 ? `${header.value.slice(0, 240)}…` : header.value)}</code>`}</td></tr>`,
    )
    .join("\n");

  const logRows = study.requests
    .map((request, index) => {
      const headers = request.headers || {};
      const type = headers["content-type"] ? escapeHtml(headers["content-type"]) : "—";
      const encoding = headers["content-encoding"] ? escapeHtml(headers["content-encoding"]) : "—";
      const location = headers.location ? `<br><span class="tag">→ ${escapeHtml(headers.location)}</span>` : "";
      return `<tr><td class="num">${index + 1}</td><td><code>${escapeHtml(request.url)}</code></td><td class="num">${request.status}${location}</td><td>${type}</td><td>${encoding}</td><td><time datetime="${request.at}">${clock(request.at)}</time></td><td class="num">${request.ms}</td></tr>`;
    })
    .join("\n");

  const logNote = study.differences.length === 0 ? copy.logAgree : copy.logDiffer(study);

  const content = `<p class="crumbs"><a href="${isDe ? "/de/" : "/"}">${copy.home}</a> / <a href="${isDe ? CASE_INDEX_PATH_DE : CASE_INDEX_PATH}">${copy.indexCrumb}</a> / ${escapeHtml(study.host)}</p>
<h1>${title}</h1>
<p class="meta">${escapeHtml(kind)} · <time datetime="${study.fetchedAt}">${when(study.fetchedAt, lang)}</time> · ${isDe ? "gemessen mit dem Live-Auditdienst" : "measured with the live audit service"}</p>
<p class="lead">${copy.nonClient(escapeHtml(study.host))}</p>
<div class="case-score"><strong>${study.score}</strong><span>${isDe ? "von 100 Punkten" : "of 100 points"} · ${isDe ? "Note" : "grade"} ${escapeHtml(study.grade)}</span><span>${copy.checksShort(counts.pass, counts.partial, counts.zero)}</span></div>
<p>${WHY[key][lang]}</p>
<p>${LOOK[key][lang]}</p>

<section class="block">
<h2>${copy.runH2}</h2>
${facts}
<h3>${copy.headersH3}</h3>
<p>${copy.headersNote(study)}</p>
<p class="fix-note">${copy.headersCut}</p>
<table class="data-table log-table">
<thead><tr>${copy.headersHead.map((head) => `<th>${escapeHtml(head)}</th>`).join("")}</tr></thead>
<tbody>
${headerRows}
</tbody>
</table>
</section>

<section class="block">
<h2>${copy.scoreH2}</h2>
<p>${copy.scoreNote(study.exactText, study.score)}</p>
<table class="data-table">
<thead><tr>${copy.scoreTable.map((head) => `<th>${escapeHtml(head)}</th>`).join("")}</tr></thead>
<tbody>
${scoreRows}
</tbody>
</table>
</section>

<section class="block">
<h2>${copy.checksH2}</h2>
<p>${copy.checksNote}</p>
${checkBlocks}
</section>

<section class="block">
<h2>${copy.logH2}</h2>
<p>${copy.logNote(study)} ${logNote}</p>
<table class="data-table log-table">
<thead><tr>${copy.logHead.map((head) => `<th>${escapeHtml(head)}</th>`).join("")}</tr></thead>
<tbody>
${logRows}
</tbody>
</table>
</section>

<section class="block">
<h2>${copy.filesH2}</h2>
${fileLine(study, copy, lang)}
</section>

<section class="block">
<h2>${copy.limitsH2}</h2>
<ul>${copy.limits.map((line) => `<li>${line}</li>`).join("")}</ul>
</section>

${faqBlock(copy.faq(study, kind), copy, "faq")}
${hireBlock(lang, "case")}
${caseLeaderboardLine(key, lang, study.score)}
${auditCta(lang)}
<p class="case-cta-line"><a class="case-cta" href="${isDe ? "/audit/de" : "/audit"}">${copy.cta}</a></p>
<p class="fix-note">${copy.ctaNote}</p>
${removalLine(copy)}
<p class="meta">${isDe ? "English" : "Deutsch"}: <a href="${casePath(key, isDe ? "en" : "de")}" hreflang="${isDe ? "en" : "de"}" lang="${isDe ? "en" : "de"}">${escapeHtml(otherTitle)}</a></p>`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        "@id": `${canonical}#article`,
        headline: title,
        name: title,
        description,
        datePublished: study.fetchedAt,
        dateModified: study.fetchedAt,
        inLanguage: lang,
        isAccessibleForFree: true,
        url: canonical,
        mainEntityOfPage: { "@type": "WebPage", "@id": canonical },
        author: { "@type": "Organization", name: SITE.author, url: ORIGIN },
        publisher: { "@type": "Organization", name: SITE.author, url: ORIGIN },
        about: { "@type": "WebSite", name: study.host, url: study.finalUrl },
      },
      breadcrumb([
        { name: copy.home, url: isDe ? `${ORIGIN}/de/` : `${ORIGIN}/` },
        { name: copy.indexCrumb, url: `${ORIGIN}${isDe ? CASE_INDEX_PATH_DE : CASE_INDEX_PATH}` },
        { name: study.host, url: canonical },
      ]),
      faqJsonLd(copy.faq(study, kind), canonical),
    ],
  };

  return {
    status: 200,
    type: "text/html; charset=utf-8",
    body: pageShell(shellOptions(lang, title, description, canonical, content, jsonLd, alternates)),
    cache: "public, max-age=300",
  };
}

export function caseStudyForPath(pathname) {
  const match = pathname.match(/^\/(case-studies|de\/fallstudien)\/([a-z0-9-]+)$/);
  if (!match) return null;
  const lang = match[1] === "de/fallstudien" ? "de" : "en";
  const key = match[2];
  if (!BY_KEY.has(key)) return null;
  return { lang, key };
}

export function caseEvidenceForPath(pathname) {
  const match = pathname.match(/^\/case-studies\/evidence\/([a-z0-9.-]+\.json)$/);
  if (!match) return null;
  const study = CASE_STUDIES.find((item) => item.report.file === match[1] || item.checker.file === match[1]);
  if (!study) return null;
  const file = study.checker.file === match[1] ? study.checker : study.report;
  const body = file.text;
  return {
    status: 200,
    type: "application/json; charset=utf-8",
    body,
    cache: "public, max-age=31536000, immutable",
    headers: {
      "content-length": String(new TextEncoder().encode(body).byteLength),
      etag: `"${file.sha256}"`,
      "content-disposition": `inline; filename="${file.file}"`,
    },
  };
}

export const CASE_STUDIES_META = CASE_STUDIES.map((study) => ({
  key: study.key,
  host: study.host,
  score: study.score,
  grade: study.grade,
  fetchedAt: study.fetchedAt,
  path: casePath(study.key, "en"),
  pathDe: casePath(study.key, "de"),
}));
