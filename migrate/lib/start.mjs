/**
 * The video entry page: /start/ and /start/de/.
 *
 * One honest page for a stranger arriving from a short video: what CodeRed
 * Engine does, the free checker first, then the two paid offers clearly marked
 * as paid. Static HTML, inline CSS, no scripts, no images, no tracking, and it
 * reads in both light and dark mode.
 */

import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export const START_PATHS = { en: "/start/", de: "/start/de/" };

const COPY = {
  en: {
    lang: "en",
    locale: "en_US",
    otherLocale: "de_DE",
    otherHref: "../de/",
    otherLabel: "Deutsch",
    otherLang: "de",
    brandHref: "../",
    title: "Start here: check your site free — CodeRed Engine",
    description:
      "Run five free checks on your site with no signup. Paid options: the $149 AI-readiness audit and Codered Watch at $9 per month.",
    kicker: "Start here",
    h1: "Find out what AI crawlers see on your site.",
    lead:
      "CodeRed Engine makes free checks and paid reports that show whether AI crawlers and agents can read a website.",
    freeTag: "Free",
    freeTitle: "Check your site now. One click, no signup.",
    freeText:
      "Five checks in your browser: <code>llms.txt</code>, <code>robots.txt</code> rules for AI crawlers, security headers, JSON-LD and the sitemap.",
    freeCta: "Check your site free — no signup",
    freeNote: "No account, no email, no key. This page loads no tracking script.",
    paidTag: "Paid",
    paidTitle: "Paid options",
    paidNote: "Both are optional. The free check stays free.",
    auditName: "AI-readiness audit of one site",
    auditPrice: "$149",
    auditPer: "one-time, USD",
    auditText:
      "Eleven checks on one site of up to ten pages, a score out of 100, and a PDF report with the raw values and fixes in order. A written <code>llms.txt</code>, the exact <code>robots.txt</code> lines and the report are emailed within 24 hours of the site being reachable. The re-check within 7 days is free.",
    auditCta: "See the audit order page — $149",
    auditHref: "/blog/audit/",
    watchName: "Codered Watch",
    watchPrice: "$9",
    watchPer: "per month, Pro",
    watchText:
      "Fifty website monitors checked every 5 minutes, with 1 year of history and a comment on your GitHub issue when a site goes down or comes back.",
    watchCta: "See the Codered Watch page — $9/month",
    watchHref: "/watch/",
    foot:
      "Both paid links go to pages on this site, where the full scope and price are shown. No cookies, no tracking scripts, no email capture.",
  },
  de: {
    lang: "de",
    locale: "de_DE",
    otherLocale: "en_US",
    otherHref: "../",
    otherLabel: "English",
    otherLang: "en",
    brandHref: "../../",
    title: "Startseite: Website kostenlos prüfen — CodeRed Engine",
    description:
      "Fünf kostenlose Prüfungen für Ihre Website, ohne Anmeldung. Bezahlt: das Audit zur KI-Lesbarkeit für 149 US-Dollar und Codered Watch für 9 US-Dollar pro Monat.",
    kicker: "Startseite",
    h1: "Finden Sie heraus, was KI-Crawler auf Ihrer Website sehen.",
    lead:
      "CodeRed Engine baut kostenlose Prüfungen und bezahlte Berichte, die zeigen, ob KI-Crawler und Agenten eine Website lesen können.",
    freeTag: "Kostenlos",
    freeTitle: "Prüfen Sie Ihre Website jetzt. Ein Klick, keine Anmeldung.",
    freeText:
      "Fünf Prüfungen in Ihrem Browser: <code>llms.txt</code>, <code>robots.txt</code>-Regeln für KI-Crawler, Security-Header, JSON-LD und die Sitemap.",
    freeCta: "Website kostenlos prüfen — ohne Anmeldung",
    freeNote: "Kein Konto, keine E-Mail, kein Schlüssel. Die Prüfseite ist auf Englisch. Diese Seite lädt kein Tracking-Skript.",
    paidTag: "Kostenpflichtig",
    paidTitle: "Bezahlte Angebote",
    paidNote: "Beides ist optional. Die kostenlose Prüfung bleibt kostenlos.",
    auditName: "Audit zur KI-Lesbarkeit einer Website",
    auditPrice: "149 US-Dollar",
    auditPer: "einmalig, USD",
    auditText:
      "Elf Prüfungen an einer Website mit bis zu zehn Seiten, eine Punktzahl von 100 und ein PDF-Bericht mit den Rohwerten und den Korrekturen in der Reihenfolge der Arbeit. Eine geschriebene <code>llms.txt</code>, die genauen <code>robots.txt</code>-Zeilen und der Bericht kommen per E-Mail innerhalb von 24 Stunden, sobald die Website erreichbar ist. Die Nachprüfung innerhalb von 7 Tagen ist kostenlos.",
    auditCta: "Zur Bestellseite des Audits — 149 US-Dollar",
    auditHref: "/blog/audit/de/",
    watchName: "Codered Watch",
    watchPrice: "9 US-Dollar",
    watchPer: "pro Monat, Pro",
    watchText:
      "Fünfzig Website-Monitore, jeder alle 5 Minuten geprüft, mit einem Jahr Verlauf und einem Kommentar in Ihrem GitHub-Issue, wenn eine Website ausfällt oder wieder erreichbar ist.",
    watchCta: "Zur Codered-Watch-Seite — 9 US-Dollar pro Monat",
    watchHref: "/watch/de/",
    foot:
      "Beide bezahlten Links führen zu Seiten auf dieser Website, auf denen der volle Umfang und der Preis stehen. Keine Cookies, keine Tracking-Skripte, keine E-Mail-Erfassung.",
  },
};

const CSS = `
:root{color-scheme:light dark;--bg:#f6f6f2;--panel:#fff;--ink:#15181c;--muted:#4b5563;--line:#d4d8de;--accent:#0f5b3e;--accent-strong:#0a442e;--accent-ink:#fff;--code-bg:#eef1f4;--paid-ink:#7a3a00;--paid-bg:#fff3df;--paid-line:#d9a35f}
@media (prefers-color-scheme:dark){:root{--bg:#0c1117;--panel:#131b24;--ink:#eef3f9;--muted:#b3bfce;--line:#2c394a;--accent:#7fe0b4;--accent-strong:#a6edcd;--accent-ink:#062116;--code-bg:#0c141e;--paid-ink:#ffd08a;--paid-bg:#24190a;--paid-line:#7d5720}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
.wrap{width:100%;max-width:44rem;margin:0 auto;padding:0 1rem}
a{color:var(--accent);text-underline-offset:3px}
header.site{border-bottom:1px solid var(--line)}
header.site .wrap{display:flex;align-items:center;justify-content:space-between;gap:1rem;min-height:52px;padding-top:.5rem;padding-bottom:.5rem}
.brand{font-weight:800;letter-spacing:-.01em;color:var(--ink);text-decoration:none}
.brand span{color:var(--accent)}
.lang{font-size:.9rem;font-weight:600;color:var(--muted)}
main{padding:1.15rem 0 2.5rem}
.eyebrow{margin:.25rem 0 0;font-size:.72rem;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:var(--muted)}
h1{font-size:clamp(1.75rem,6vw,2.35rem);line-height:1.12;letter-spacing:-.02em;margin:.35rem 0 .55rem}
.lead{font-size:1.04rem;line-height:1.5;max-width:60ch;margin:0 0 1.15rem}
p{margin:.45rem 0}
.tag{display:inline-block;font-size:.7rem;font-weight:800;letter-spacing:.09em;text-transform:uppercase;padding:.18rem .55rem;border-radius:999px;border:1px solid var(--line)}
.free-tag{color:var(--accent);border-color:var(--accent)}
.paid-tag{color:var(--paid-ink);background:var(--paid-bg);border-color:var(--paid-line)}
.free{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:1rem 1.05rem 1.1rem;margin:0 0 1.15rem}
.free h2{font-size:1.25rem;line-height:1.25;margin:.45rem 0 .35rem}
.btn{display:flex;align-items:center;justify-content:center;min-height:50px;padding:.7rem 1rem;margin:.65rem 0 .45rem;border-radius:10px;border:2px solid var(--accent);background:transparent;color:var(--accent);font-weight:750;line-height:1.25;text-align:center;text-decoration:none}
.btn:hover{text-decoration:underline}
.btn.primary{background:var(--accent);color:var(--accent-ink)}
.btn.primary:hover{background:var(--accent-strong);text-decoration:none}
.paid{border-top:2px solid var(--line);padding-top:1.1rem;margin-top:1.35rem}
.paid h2{font-size:1.2rem;margin:.45rem 0 .25rem}
.paid-note{font-size:.9rem;color:var(--muted);margin:.15rem 0 .9rem}
.card{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:1rem 1.05rem;margin:0 0 .8rem}
.card h3{font-size:1.08rem;line-height:1.3;margin:0 0 .15rem}
.price{font-size:1.65rem;font-weight:800;letter-spacing:-.02em;line-height:1.2;margin:.3rem 0 .35rem}
.price .per{font-size:.83rem;font-weight:500;letter-spacing:0;color:var(--muted)}
.card p:last-child{margin-bottom:0}
.small{font-size:.83rem;line-height:1.45;color:var(--muted)}
code{font:.9em/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:var(--code-bg);border:1px solid var(--line);border-radius:4px;padding:.05em .3em}
.foot{border-top:1px solid var(--line);margin-top:1.4rem;padding-top:.9rem}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
@media (min-width:560px){.btn{display:inline-flex;min-height:46px}}
`;

function esc(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function renderStartPage({ lang = "en", origin }) {
  const c = COPY[lang] || COPY.en;
  const base = String(origin).replace(/\/+$/, "");
  const canonical = `${base}${START_PATHS[c.lang]}`;
  const schema = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    "@id": `${canonical}#page`,
    url: canonical,
    name: c.title,
    description: c.description,
    inLanguage: c.lang,
    isPartOf: { "@type": "WebSite", name: "CodeRed Engine", url: `${base}/` },
  };
  return `<!doctype html>
<html lang="${esc(c.lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(c.title)}</title>
<meta name="description" content="${esc(c.description)}">
<link rel="canonical" href="${esc(canonical)}">
<link rel="alternate" hreflang="en" href="${esc(`${base}${START_PATHS.en}`)}">
<link rel="alternate" hreflang="de" href="${esc(`${base}${START_PATHS.de}`)}">
<link rel="alternate" hreflang="x-default" href="${esc(`${base}${START_PATHS.en}`)}">
<meta name="robots" content="index,follow,max-snippet:-1,max-image-preview:large">
<meta property="og:type" content="website">
<meta property="og:site_name" content="CodeRed Engine">
<meta property="og:title" content="${esc(c.title)}">
<meta property="og:description" content="${esc(c.description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:locale" content="${esc(c.locale)}">
<meta property="og:locale:alternate" content="${esc(c.otherLocale)}">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="${esc(c.title)}">
<meta name="twitter:description" content="${esc(c.description)}">
<meta name="theme-color" content="#f6f6f2" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0c1117" media="(prefers-color-scheme: dark)">
<script type="application/ld+json">${JSON.stringify(schema)}</script>
<style>${CSS}</style>
</head>
<body>
<header class="site"><div class="wrap">
<a class="brand" href="${esc(c.brandHref)}">CodeRed <span>Engine</span></a>
<a class="lang" href="${esc(c.otherHref)}" hreflang="${esc(c.otherLang)}" lang="${esc(c.otherLang)}">${esc(c.otherLabel)}</a>
</div></header>
<main><div class="wrap">
<p class="eyebrow">${esc(c.kicker)}</p>
<h1>${esc(c.h1)}</h1>
<p class="lead">${esc(c.lead)}</p>

<section class="free" aria-labelledby="free-title">
<p class="tag free-tag">${esc(c.freeTag)}</p>
<h2 id="free-title">${esc(c.freeTitle)}</h2>
<p>${c.freeText}</p>
<p><a class="btn primary" href="${esc(`${base}/tools/check/`)}">${esc(c.freeCta)}</a></p>
<p class="small">${esc(c.freeNote)}</p>
</section>

<section class="paid" aria-labelledby="paid-title">
<p class="tag paid-tag">${esc(c.paidTag)}</p>
<h2 id="paid-title">${esc(c.paidTitle)}</h2>
<p class="paid-note">${esc(c.paidNote)}</p>

<article class="card">
<h3>${esc(c.auditName)}</h3>
<p class="price">${esc(c.auditPrice)} <span class="per">${esc(c.auditPer)}</span></p>
<p>${c.auditText}</p>
<p><a class="btn" href="${esc(`${base}${c.auditHref}`)}">${esc(c.auditCta)}</a></p>
</article>

<article class="card">
<h3>${esc(c.watchName)}</h3>
<p class="price">${esc(c.watchPrice)} <span class="per">${esc(c.watchPer)}</span></p>
<p>${c.watchText}</p>
<p><a class="btn" href="${esc(`${base}${c.watchHref}`)}">${esc(c.watchCta)}</a></p>
</article>
</section>

<p class="small foot">${esc(c.foot)}</p>
</div></main>
</body>
</html>
`;
}

/** Write both start pages and add them to the root sitemaps and the inventory. */
export async function writeStartSite({ outDir, origin, rootDir, today = new Date().toISOString().slice(0, 10) }) {
  const base = String(origin).replace(/\/+$/, "");
  const pages = [
    [START_PATHS.en, "en"],
    [START_PATHS.de, "de"],
  ];
  for (const [sitePath, lang] of pages) {
    const file = join(outDir, sitePath, "index.html");
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, renderStartPage({ lang, origin: base }));
  }

  async function addSitemapEntry(name, sitePath) {
    const file = join(outDir, name);
    if (!existsSync(file)) return false;
    let xml = await readFile(file, "utf8");
    if (xml.includes(`<loc>${base}${sitePath}</loc>`)) return false;
    if (!xml.includes("</urlset>")) return false;
    const entry = `  <url>\n    <loc>${base}${sitePath}</loc>\n    <lastmod>${today}</lastmod>\n  </url>`;
    xml = xml.replace("</urlset>", `${entry}\n</urlset>`);
    await writeFile(file, xml);
    return true;
  }

  const enAdded = await addSitemapEntry("sitemap.xml", START_PATHS.en);
  const deAdded = await addSitemapEntry("sitemap-de.xml", START_PATHS.de);

  const invFile = join(outDir, "data/inventory.json");
  if (existsSync(invFile)) {
    const inv = JSON.parse(await readFile(invFile, "utf8"));
    const enCount = enAdded ? 1 : 0;
    const deCount = deAdded ? 1 : 0;
    if (inv.sections) {
      inv.sections.blogEn = (inv.sections.blogEn || 0) + enCount;
      inv.sections.blogDe = (inv.sections.blogDe || 0) + deCount;
    }
    if (inv.articles) {
      inv.articles.en = (inv.articles.en || 0) + enCount;
      inv.articles.de = (inv.articles.de || 0) + deCount;
    }
    inv.pages = (inv.pages || 0) + enCount + deCount;
    inv.generatedAt = new Date().toISOString();
    await writeFile(invFile, JSON.stringify(inv, null, 2) + "\n");

    const siteFile = join(outDir, "data/site.json");
    if (existsSync(siteFile)) {
      const site = JSON.parse(await readFile(siteFile, "utf8"));
      site.generatedAt = inv.generatedAt;
      site.sections = { ...inv.sections };
      site.pages = inv.pages;
      site.articles = { ...inv.articles };
      await writeFile(siteFile, JSON.stringify(site, null, 2) + "\n");
    }
  }

  if (rootDir) {
    const reportFile = join(rootDir, "migrate/build-report.json");
    if (existsSync(reportFile)) {
      const report = JSON.parse(await readFile(reportFile, "utf8"));
      report.pages = (report.pages || 0) + 2;
      report.pagesWritten = (report.pagesWritten || 0) + 2;
      if (report.sitemaps) {
        report.sitemaps.en = (report.sitemaps.en || 0) + (enAdded ? 1 : 0);
        report.sitemaps.de = (report.sitemaps.de || 0) + (deAdded ? 1 : 0);
      }
      await writeFile(reportFile, JSON.stringify(report, null, 2) + "\n");
    }
  }

  return { en: enAdded, de: deAdded };
}
