// Zwei deutsche Einstiegsseiten, geschrieben und nicht übersetzt.
//
// Warum nur zwei: für "website überwachen" und "website check kostenlos" gibt
// es in der Google-Vervollständigung echte deutsche Eingaben. Für
// "ki sichtbarkeit api" und "eu ausschreibungen api" kam eine leere Liste
// zurück, also gibt es dafür keine deutsche Zwillingsseite. Der Nachweis steht
// in DEMAND-BUYERS.md.
//
// Preise, Grenzen und das echte Beispiel kommen aus denselben Konstanten und
// derselben gebauten Datendatei wie die englischen Seiten.

import { PRODUCT_BY_KEY, SITE } from "./catalog.js";
import { escapeHtml } from "./markdown.js";
import { pageShell } from "./site.js";
import { auditCta } from "./audit-cta.js";
import { leaderboardLine } from "./leaderboard.js";
import { hireBlock } from "./hire.js";
import {
  DATA_API,
  HUBS,
  TOOLS,
  WATCH,
  clamp,
  codeBlock,
  dataTable,
  exampleStamp,
  faqBlock,
  hubJsonLd,
  priceCard,
  sourcesBlock,
  unavailable,
} from "./buyers-core.js";
import { BUYER_DATA } from "./buyers.generated.js";

const ORIGIN = SITE.origin;
const WATCH_DE = HUBS.watch.de;
const TOOLS_DE = HUBS.tools.de;

// German money text. The number is the number on the pricing page: only the
// currency wording differs from the English pages.
const PREIS = {
  data: "19 US-Dollar pro Monat",
  watch: "9 US-Dollar pro Monat",
  team: "29 US-Dollar pro Monat",
};

// Nur die Werkzeugseite bekommt den Block für das bezahlte Audit: Sie handelt
// von denselben elf Prüfungen. Die Überwachungsseite verkauft ein anderes
// Produkt, dort wäre der Block ein zweites, unpassendes Angebot.
function page(options) {
  const hire = String(options.canonical || "").replace(ORIGIN, "") === TOOLS_DE ? hireBlock("de", "page") : "";
  return {
    status: 200,
    type: "text/html; charset=utf-8",
    body: pageShell({ ...options, lang: "de", content: `${options.content || ""}${hire}${leaderboardLine("de")}${auditCta("de")}` }),
    cache: "public, max-age=600",
  };
}

function link(key) {
  const item = PRODUCT_BY_KEY[key];
  if (!item) return "";
  const href = item.urlDe || item.url;
  return `<a href="${escapeHtml(href)}" rel="noopener">${escapeHtml(item.name)}</a>`;
}

function nextSteps(keys) {
  return `<ul class="product-list">${keys
    .map((key) => {
      const item = PRODUCT_BY_KEY[key];
      if (!item) return "";
      return `<li>${link(key)}<p>${escapeHtml(item.summary)}</p></li>`;
    })
    .join("")}</ul>`;
}

function watchExample() {
  const data = BUYER_DATA.watch;
  if (!data) return unavailable("watch", "de");
  return `<p class="meta">Ein echter Abruf, den der Bau dieser Seite am ${exampleStamp(data.checked_at, "de")} gegen <code>${escapeHtml(data.url)}</code> ausgeführt hat. Dieselben Felder schreibt das Produkt bei jedem Lauf mit.</p>
${dataTable(
    `Der Datensatz für ${data.url}, mit den Werten, bei deren Änderung eine Meldung ausgelöst wird`,
    ["Feld", "Wert", "Meldung, wenn"],
    [
      ["HTTP-Status", String(data.status), "er nicht dem erwarteten Status entspricht"],
      ["Zeit bis zum ersten Byte", `${data.ttfb_ms} ms`, "er Ihre Schwelle überschreitet"],
      ["Seitentitel", data.title ? escapeHtml(data.title) : "nicht vorhanden", "er vom letzten Lauf abweicht"],
      ["Canonical", data.canonical ? escapeHtml(data.canonical) : "nicht vorhanden", "er erscheint, verschwindet oder woanders hinzeigt"],
      ["TLS-Zertifikat gültig bis", data.tls && data.tls.valid_to ? escapeHtml(data.tls.valid_to) : "nicht gelesen", "die Restlaufzeit unter Ihre Warnschwelle fällt"],
      [
        "DMARC-Eintrag",
        data.dmarc && data.dmarc.record ? `<code>${escapeHtml(data.dmarc.record)}</code>` : "nicht veröffentlicht",
        "der TXT-Eintrag sich ändert, entfernt wird oder nicht mehr lesbar ist",
      ],
    ],
  )}
<p class="meta">Der DMARC-Eintrag wurde über DNS-over-HTTPS für <code>${escapeHtml((data.dmarc && data.dmarc.name) || "_dmarc")}</code> am ${exampleStamp((data.dmarc && data.dmarc.queried_at) || data.checked_at, "de")} gelesen, das Zertifikat aus dem TLS-Handshake mit demselben Host. Eine Meldung nennt das Feld, den alten und den neuen Wert.</p>`;
}

const WATCH_FAQ_DE = [
  {
    q: "Was überwacht das Produkt genau?",
    a: "Den HTTP-Status, die Antwortzeit, den Seitentitel und die Restlaufzeit des TLS-Zertifikats. Dazu die Head-Werte, die eine Seite still kaputt machen: Canonical, noindex, hreflang und Statuscode. Außerdem die SPF- und DMARC-Einträge über DNS-over-HTTPS und die Incidents öffentlicher Statuspages.",
  },
  {
    q: "Wie oft wird geprüft?",
    a: `Das Intervall gehört zum Plan: kostenlos 2 Monitore alle 60 Minuten, Pro 20 Monitore alle 5 Minuten für ${PREIS.watch}, Team 100 Monitore pro Minute für ${PREIS.team}. Der Cron kann keine exakte Sekunde versprechen, und das steht auch auf der Produktseite.`,
  },
  {
    q: "Gibt es eine Verfügbarkeitsgarantie?",
    a: "Nein. Der Dienst läuft auf Cloudflare, best effort, ohne SLA. Wer eine vertragliche Zusage braucht, ist hier falsch.",
  },
  {
    q: "Bekomme ich einen Anruf oder eine SMS?",
    a: "Nein. Es geht eine kurze Nachricht an Slack, Discord oder einen eigenen Webhook. Für einen Anruf um drei Uhr nachts ist das nicht das richtige Produkt.",
  },
  {
    q: "Kann ich eine Seite überwachen, die mir nicht gehört?",
    a: "Ja. Das ist der häufigere Fall: die AGB eines Lieferanten, die Preisseite eines Wettbewerbers, die Statuspage eines Anbieters.",
  },
];

function watchHub() {
  const title = "Website überwachen: Änderung und Ausfall melden";
  const description = clamp(
    "Prüft eine Seite nach Zeitplan und meldet sich, wenn Titel, Canonical, noindex, Status, Zertifikatsdatum oder DMARC-Eintrag sich ändern. Kostenlos, 9 oder 29 US-Dollar pro Monat.",
  );
  const content = `<p class="crumbs"><a href="/de/">Startseite</a> / Website überwachen</p>
<h1>Website überwachen heißt: Änderung und Ausfall getrennt sehen</h1>
<p class="lead">Der teure Schaden entsteht selten durch einen Ausfall. Ein CMS-Update verliert den Canonical, ein Plugin setzt noindex, ein Zertifikat läuft in zwanzig Tagen ab, jemand ändert einen DMARC-Eintrag. Die Seite bleibt erreichbar, und trotzdem kostet es später Geld. Codered Watch prüft diese Werte und schickt eine kurze Nachricht, wenn sich einer ändert.</p>

<section class="block"><h2>Was Sie bekommen</h2>
<ul>
<li><strong>Verfügbarkeit:</strong> Status, Antwortzeit, Seitentitel und Restlaufzeit des Zertifikats.</li>
<li><strong>Änderungserkennung:</strong> Titel, Canonical, noindex, hreflang und Statuscode gegen den letzten Lauf.</li>
<li><strong>Mail-Authentifizierung:</strong> SPF und DMARC über DNS-over-HTTPS, mit Änderung im Verlauf.</li>
<li><strong>Statuspages:</strong> Statuspage, Instatus, Better Stack oder ein RSS-Feed.</li>
<li><strong>Ein Weg nach draußen:</strong> Slack, Discord oder ein eigener Webhook.</li>
</ul>
<h3>Was es kostet</h3>
${priceCard(
    [
      { name: "Kostenlos", price: "$0", what: "2 Monitore, jeder alle 60 Minuten geprüft, ein Webhook, eine öffentliche Statusseite." },
      { name: "Pro", price: PREIS.watch, what: "20 Monitore, jeder alle 5 Minuten geprüft." },
      { name: "Team", price: PREIS.team, what: "100 Monitore, jeder pro Minute geprüft." },
    ],
    "Ein Preis pro Konto, keine Gebühr pro Person.",
    "de",
  )}</section>

<section class="block"><h2>Ein echter Abruf von heute</h2>
${watchExample()}
<p><a class="affiliate-cta" href="${WATCH.signup}" rel="noopener">Kostenlos starten, ohne Karte</a></p></section>

<section class="block"><h2>Was der bezahlte Plan hinzufügt, und was nicht</h2>
<p><strong>Er fügt Monitore und Tempo hinzu.</strong> Kostenlos sind es 2 Monitore im Stundentakt. Pro sind 20 Monitore im Fünf-Minuten-Takt für ${PREIS.watch}. Team sind 100 Monitore pro Minute für ${PREIS.team}. Die Prüfliste ist in allen drei Plänen dieselbe.</p>
<p><strong>Er fügt kein SLA hinzu.</strong> Es gibt keine Verfügbarkeitsgarantie und keine Seite, die eine verspricht.</p>
<p><strong>Er liest nicht die ganze Seite.</strong> Verglichen werden die Head-Werte, die eine Seite brechen. Steht die Pflicht in einem Satz im Text, brauchen Sie einen anderen Monitor: ${link("policy-change-watch")}.</p>
<p><strong>„Unbekannt“ ist nicht „ausgefallen“.</strong> Ein Zertifikatsdatum, das sich nicht aus Certificate Transparency lesen lässt, wird als unbekannt gemeldet und nicht als Ausfall.</p></section>

<section class="block"><h2>Der Vergleich, der zählt</h2>
<p>UptimeRobot hat einen kostenlosen Plan mit Fünf-Minuten-Prüfungen und deutlich mehr Monitoren umsonst. Wenn Sie das brauchen, ist das der bessere Kauf: <a href="https://uptimerobot.com/pricing/" rel="noopener">UptimeRobot, Preise</a>. Unsere Zahlen stehen daneben auf <a href="${HUBS.watch.path}">der englischen Seite mit dem vollständigen Vergleich</a>.</p>
<p>Sinnvoller nächster Schritt:</p>
${nextSteps(["codered-watch", "website-uptime-monitor", "status-page-monitor"])}</section>

${faqBlock(WATCH_FAQ_DE, "de")}
${sourcesBlock(
    [
      { name: "Codered Watch, Preise", url: WATCH.pricing, note: "Plangrenzen und Preise, wie sie dort stehen." },
      { name: "Codered Watch, Produktseite", url: WATCH.url, note: "Die vier Monitor-Typen und die Meldewege." },
    ],
    "de",
  )}`;

  return page({
    title,
    description,
    canonical: `${ORIGIN}${WATCH_DE}`,
    content,
    jsonLd: hubJsonLd({
      path: WATCH_DE,
      title,
      description,
      lang: "de",
      products: [
        {
          key: "codered-watch",
          name: "Codered Watch Pro",
          description: "Website-Überwachung mit Änderungserkennung, SPF- und DMARC-Drift und Statuspages.",
          offers: [
            { name: "Kostenlos", price: "0.00", url: WATCH.url },
            { name: "Pro", price: WATCH.priceNumber, url: WATCH.pricing },
            { name: "Team", price: WATCH.teamNumber, url: WATCH.pricing },
          ],
        },
      ],
      faq: WATCH_FAQ_DE,
      references: [{ name: "Codered Watch Preise", url: WATCH.pricing }],
    }),
    alternates: [
      { hreflang: "en", href: `${ORIGIN}${HUBS.watch.path}` },
      { hreflang: "de", href: `${ORIGIN}${WATCH_DE}` },
      { hreflang: "x-default", href: `${ORIGIN}${HUBS.watch.path}` },
    ],
  });
}

function toolsExample() {
  const data = BUYER_DATA.tools;
  if (!data) return unavailable("tools", "de");
  const rows = data.checks.map((check) => [
    escapeHtml(check.label),
    String(check.score),
    escapeHtml(check.status),
    escapeHtml(check.summary),
  ]);
  return `<p class="meta">Ein Aufruf von <code>/api/check?url=${escapeHtml(data.domain)}</code>, ohne Schlüssel, beantwortet am ${exampleStamp(data.fetched_at, "de")}. Ergebnis: <strong>${data.score}</strong> von 100, Note <strong>${escapeHtml(data.grade)}</strong>.</p>
${dataTable(`Was die kostenlose Prüfung für ${data.domain} zurückgab. Die Befunde stehen so, wie die API sie liefert, auf Englisch.`, ["Prüfung", "Punkte", "Status", "Befund der API"], rows)}
${codeBlock(`curl "https://freetools.codered-engine.workers.dev/api/check?url=${data.domain}"`)}
<p><a class="affiliate-cta" href="${TOOLS.check(data.domain)}" rel="noopener">Dieselbe Prüfung mit einem Klick</a></p>`;
}

const TOOLS_FAQ_DE = [
  {
    q: "Sind die Werkzeuge wirklich kostenlos?",
    a: "Ja. Die Browser-Werkzeuge brauchen kein Konto, der JSON-Aufruf unter <code>/api/check</code> keinen Schlüssel. Es gibt kein Wasserzeichen und keine Karte. Bezahlt wird für Menge, Verlauf und Zeitplan, nicht für den Zugang zu den Prüfungen.",
  },
  {
    q: "Was prüfen die kostenlosen Werkzeuge?",
    a: "llms.txt, die KI-Crawler-Regeln in robots.txt, Security-Header, JSON-LD, die Sitemap sowie Titel und Überschriften. Jede Prüfung liefert Punkte, einen Status und einen Satz zum Befund.",
  },
  {
    q: "Wann brauche ich einen bezahlten Plan?",
    a: `Wenn eine URL pro Aufruf nicht mehr reicht. ${DATA_API.name} Pro kostet ${PREIS.data} und liefert 10.000 Aufrufe im Monat sowie den Verlauf über den ganzen Index. ${WATCH.name} Pro kostet ${PREIS.watch} und prüft nach Zeitplan. Für eine einzelne Seite brauchen Sie beides nicht.`,
  },
  {
    q: "Ersetzen die Werkzeuge Lighthouse oder die Search Console?",
    a: "Nein. Lighthouse bewertet Performance, Barrierefreiheit, Best Practices und SEO. Die Search Console zeigt, wie Google crawlt und indexiert. Keines von beiden sagt, ob ein KI-Crawler die Seite lesen darf.",
  },
  {
    q: "Kann ich die kostenlose Prüfung aus einem Skript aufrufen?",
    a: "Ja, es ist derselbe Endpunkt, den die Seite nutzt. Es gibt keinen Schlüssel und kein SLA: eine Prüfung für jetzt, kein Dienst, auf den Sie sich verlassen.",
  },
];

function toolsHub() {
  const title = "Website-Check kostenlos: was er prüft und was nicht";
  const description = clamp(
    "Website-Check im Browser, kostenlos und ohne Konto: llms.txt, KI-Crawler-Regeln, Security-Header, JSON-LD und Sitemap. Ein echtes Ergebnis und die ehrliche Grenze.",
  );
  const content = `<p class="crumbs"><a href="/de/">Startseite</a> / Website-Check kostenlos</p>
<h1>Website-Check kostenlos, und die Stelle, an der er aufhört</h1>
<p class="lead">Neun Werkzeuge im Browser und ein JSON-Endpunkt, ohne Konto, ohne Karte, ohne Wasserzeichen. Sie prüfen die Schicht, die die meisten Audit-Werkzeuge auslassen: ob ein KI-Crawler die Seite lesen darf und ob sie die Signale trägt, die ein Agent braucht. Diese Seite zeigt ein echtes Ergebnis, nennt die Grenze und den kleinsten bezahlten Schritt für alles, was darüber hinausgeht.</p>

<section class="block"><h2>Was Sie umsonst bekommen</h2>
<ul>
<li>${link("freetools-llms-txt-checker")}: eine llms.txt abrufen und jedes Problem einzeln nennen.</li>
<li>${link("freetools-robots-ai-checker")}: robots.txt auf die KI-Crawler anwenden, Erlaubnis pro Agent.</li>
<li>${link("freetools-security-headers-grader")}: die Antwort-Header einer URL bewerten, Feld für Feld.</li>
<li>${link("freetools-json-ld-checker")}: JSON-LD lesen und die ungültigen Felder benennen.</li>
<li>${link("freetools-sitemap-schema-checker")}: Sitemap und strukturierte Daten einer Startseite für Agenten prüfen.</li>
<li>${link("freetools-agent-task-checker")}: sehen, ob eine Startseite die Teile einer Aufgabe enthält, die ein Agent abschließen kann.</li>
<li>Der JSON-Aufruf <code>/api/check?url=…</code>, der fünf davon auf einmal ausführt.</li>
</ul>
<h3>Was es kostet</h3>
${priceCard(
    [
      { name: "Werkzeuge und JSON-API", price: "$0", what: "Kein Konto, kein Schlüssel, kein Wasserzeichen. Eine URL pro Prüfung." },
      { name: `${DATA_API.name} Pro`, price: PREIS.data, what: "10.000 Aufrufe im Monat und der vollständige Verlauf des Index." },
      { name: `${WATCH.name} Pro`, price: PREIS.watch, what: "20 Monitore alle 5 Minuten, mit Meldung bei Änderung." },
    ],
    "Zwei bezahlte Schritte, beide freiwillig. Keiner davon fügt eine Prüfung hinzu, die es kostenlos nicht gibt.",
    "de",
  )}</section>

<section class="block"><h2>Ein echtes Ergebnis von heute</h2>
${toolsExample()}</section>

<section class="block"><h2>Was der bezahlte Schritt hinzufügt, und was nicht</h2>
<p><strong>Er fügt Menge, Verlauf und Zeitplan hinzu.</strong> Kostenlos beantwortet die Werkzeuge: „Was ist jetzt für diese Seite wahr?“. Bezahlt beantwortet: „Was hat sich seit März über 300 Seiten geändert?“. Ein Monitor beantwortet: „Sag mir Bescheid, ohne dass ich frage.“</p>
<p><strong>Er verbessert die Prüfungen nicht.</strong> Dieselben Regeln laufen hier und dort. Eine Seite, die kostenlos durchfällt, fällt auch bezahlt durch.</p>
<p><strong>Er crawlt nicht Ihre ganze Website.</strong> Der Index liest eine Seite pro Domain, meist die Startseite. Eine saubere Startseite verdeckt einen kaputten Checkout, und die bezahlten Daten haben dieselbe Lücke.</p>
<p><strong>Es gibt kein SLA.</strong> Der kostenlose Endpunkt ist eine Prüfung für jetzt, kein Dienst mit Zusage. Keiner der Pläne verspricht eine.</p></section>

<section class="block"><h2>Der Vergleich, der zählt</h2>
<p>Lighthouse ist kostenlos, offiziell und besser als unsere Werkzeuge in dem, was es misst: Performance, Barrierefreiheit, Best Practices und SEO. Die KI-Crawler-Schicht misst es nicht. Welche Frage zu welchem Werkzeug gehört, steht auf der englischen Vergleichsseite: <a href="${HUBS.tools.path}/vs-lighthouse">our audit tools and Lighthouse</a>.</p>
<p>Sinnvoller nächster Schritt:</p>
${nextSteps(["freetools-ai-readability-checker", "freetools-competitor-compare", "agentready-audit"])}</section>

${faqBlock(TOOLS_FAQ_DE, "de")}
${sourcesBlock(
    [
      { name: "Kostenlose Werkzeuge, JSON-API", url: TOOLS.api, note: "Der Endpunkt, den das Beispiel oben aufruft." },
      { name: "Kostenlose Werkzeuge, Übersicht", url: TOOLS.url, note: "Die neun Browser-Werkzeuge, die oben stehen." },
      { name: "Codered Data API, Preise", url: DATA_API.pricing, note: "Die Grenzen und der Preis des Pro-Plans." },
    ],
    "de",
  )}`;

  return page({
    title,
    description,
    canonical: `${ORIGIN}${TOOLS_DE}`,
    content,
    jsonLd: hubJsonLd({
      path: TOOLS_DE,
      title,
      description,
      lang: "de",
      products: [
        {
          key: "free-audit-tools",
          name: "Kostenlose Website-Prüfwerkzeuge von Codered",
          description: "Werkzeuge und ein kostenloser JSON-Endpunkt für KI-Crawler-Zugriff, llms.txt, Security-Header, JSON-LD und Sitemap einer URL.",
          offers: [{ name: "Kostenlos", price: "0.00", url: TOOLS.url }],
        },
        {
          key: "codered-data-api-pro",
          name: "Codered Data API Pro",
          description: "Bezahlter Schritt für Menge und Verlauf über den ganzen Index.",
          offers: [{ name: "Pro, monatlich", price: DATA_API.priceNumber, url: DATA_API.pricing }],
        },
        {
          key: "codered-watch-pro",
          name: "Codered Watch Pro",
          description: "Bezahlter Schritt für Prüfungen nach Zeitplan und Meldungen.",
          offers: [{ name: "Pro, monatlich", price: WATCH.priceNumber, url: WATCH.pricing }],
        },
      ],
      faq: TOOLS_FAQ_DE,
      references: [
        { name: "Kostenlose Werkzeuge JSON-API", url: TOOLS.api },
        { name: "Codered Data API Preise", url: DATA_API.pricing },
      ],
    }),
    alternates: [
      { hreflang: "en", href: `${ORIGIN}${HUBS.tools.path}` },
      { hreflang: "de", href: `${ORIGIN}${TOOLS_DE}` },
      { hreflang: "x-default", href: `${ORIGIN}${HUBS.tools.path}` },
    ],
  });
}

const ROUTES = {
  [WATCH_DE]: watchHub,
  [TOOLS_DE]: toolsHub,
};

export function deBuyerPage(path) {
  const build = ROUTES[String(path || "").toLowerCase()];
  return build ? build() : null;
}
