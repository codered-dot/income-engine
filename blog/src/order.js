// The two pages that hold the deal together after the click:
//
//   /thanks        the page a buyer sees after paying (English)
//   /de/danke      the same page in German
//   /how-it-works  the six steps from payment to the delivered report
//
// No order numbers, no reference codes, no invented timelines. The only facts
// on these pages are the ones the audit page states: the $149 price, the email
// within one hour, the 24-hour clock that starts when the site is reachable,
// and the 7-day re-check.

import { SITE } from "./catalog.js";
import { pageShell } from "./site.js";
import { WHAT_YOU_GET_PATH_DE, WHAT_YOU_GET_PATH_EN } from "./what-you-get.js";
import { AUDIT_PATH_DE, AUDIT_PATH_EN, HOW_PATH_EN, THANKS_PATH_DE, THANKS_PATH_EN } from "./audit.js";

const ORIGIN = SITE.origin;
const CONTACT = SITE.contact;

function statusJsonLd(type, canonical, name, description, lang) {
  return {
    "@context": "https://schema.org",
    "@type": type,
    "@id": `${canonical}#page`,
    name,
    description,
    url: canonical,
    inLanguage: lang,
    provider: { "@type": "Organization", name: SITE.name, url: ORIGIN },
  };
}

// --- /thanks and /de/danke -------------------------------------------------

const THANKS = {
  en: {
    lang: "en",
    path: THANKS_PATH_EN,
    title: "Thank you. The audit is paid for.",
    description:
      "What happens after you pay for the audit: an email within one hour at the address you paid with, the 24-hour clock, the one thing we need from you, and how to reach us if nothing arrives.",
    h1: "Thank you. The audit is paid for.",
    lead: "What happens next is short. It needs one thing from you, and only if the payment did not carry it.",
    sections: [
      {
        h: "Within one hour",
        p: `You get an email at the address you paid with. It asks for your site URL if we do not have it already. One reply is enough.`,
      },
      {
        h: "The 24 hours",
        p: `The clock starts when your site is reachable, not when you pay. If your site blocks automated access, I tell you, and the clock waits until the site answers.`,
      },
    ],
    needHeading: "What I need from you",
    need: [
      "The URL of the site. One site, up to 10 pages.",
      "If your site needs it: the path or page you care about most, or a note that part of the site sits behind a login. Nothing else.",
    ],
    needNote: "No account, no password, no access to your server.",
    nothingHeading: "If nothing arrives",
    nothing: `Look in the spam folder for the address you paid with first. If there is still no email after one hour, write through the Fiverr message page and name the address you paid with. That page is the only channel I answer on.`,
    getHeading: "What you are waiting for",
    getText: `The report has five parts and every part is on one page you can read now: the score with the request facts, the eleven checks with their raw values, the <code>llms.txt</code> and <code>robots.txt</code> files, the re-check, and what could not be measured. <a href="${WHAT_YOU_GET_PATH_EN}/">What you get, piece by piece</a>.`,
    contactLabel: "Write through the Fiverr message page",
    recordHeading: "No order number",
    record: `There is no order number and no reference code. Your card receipt from Stripe is the record, and the email comes to the address on that receipt.`,
    meta: `<p class="meta">The six steps: <a href="${HOW_PATH_EN}/">how the audit works</a>. What the $149 buys: <a href="${AUDIT_PATH_EN}/">the audit page</a>.</p>`,
    otherLang: `<p class="meta" lang="de">Deutsch: <a href="${THANKS_PATH_DE}/" hreflang="de" lang="de">Danke. Das Audit ist bezahlt.</a></p>`,
  },
  de: {
    lang: "de",
    path: THANKS_PATH_DE,
    title: "Danke. Das Audit ist bezahlt.",
    description:
      "Was nach der Zahlung für das Audit passiert: eine E-Mail innerhalb einer Stunde an die Adresse, mit der Sie bezahlt haben, die 24 Stunden, das eine, was ich von Ihnen brauche, und der Weg zu mir, wenn nichts ankommt.",
    h1: "Danke. Das Audit ist bezahlt.",
    lead: "Was jetzt passiert, ist kurz. Es braucht eine Sache von Ihnen, und nur dann, wenn die Zahlung sie nicht mitgebracht hat.",
    sections: [
      {
        h: "Innerhalb einer Stunde",
        p: `Sie bekommen eine E-Mail an die Adresse, mit der Sie bezahlt haben. Darin frage ich nach der Adresse Ihrer Website, falls ich sie noch nicht habe. Eine Antwort genügt.`,
      },
      {
        h: "Die 24 Stunden",
        p: `Die Zeit beginnt, sobald Ihre Website erreichbar ist, nicht mit der Zahlung. Blockiert Ihre Website automatische Abrufe, sage ich Ihnen das, und die Zeit läuft erst, wenn die Website antwortet.`,
      },
    ],
    needHeading: "Was ich von Ihnen brauche",
    need: [
      "Die Adresse der Website. Eine Website, bis zu 10 Seiten.",
      "Falls nötig: die Seite oder den Pfad, der Ihnen am wichtigsten ist, oder den Hinweis, dass ein Teil der Website hinter einer Anmeldung liegt. Sonst nichts.",
    ],
    needNote: "Kein Konto, kein Passwort, kein Zugang zu Ihrem Server.",
    nothingHeading: "Wenn nichts ankommt",
    nothing: `Schauen Sie zuerst im Spam-Ordner der Adresse nach, mit der Sie bezahlt haben. Ist nach einer Stunde noch keine E-Mail da, schreiben Sie über die Nachrichten-Seite bei Fiverr und nennen Sie die Adresse, mit der Sie bezahlt haben. Diese Seite ist der einzige Kanal, auf dem ich antworte.`,
    getHeading: "Worauf Sie warten",
    getText: `Der Bericht hat fünf Teile, und jeden Teil können Sie jetzt lesen: die Punktzahl mit den Fakten der Anfrage, die elf Prüfungen mit ihren Rohwerten, die Dateien <code>llms.txt</code> und <code>robots.txt</code>, die Nachprüfung und das, was nicht messbar war. <a href="${WHAT_YOU_GET_PATH_DE}/">Was Sie bekommen, Stück für Stück</a>.`,
    contactLabel: "Über die Nachrichten-Seite bei Fiverr schreiben",
    recordHeading: "Keine Bestellnummer",
    record: `Es gibt keine Bestellnummer und keinen Referenzcode. Ihr Kartenbeleg von Stripe ist der Nachweis, und die E-Mail geht an die Adresse auf diesem Beleg.`,
    meta: `<p class="meta">Die sechs Schritte: <a href="${HOW_PATH_EN}/" lang="en" hreflang="en">so funktioniert das Audit</a>. Was die 149 US-Dollar kaufen: <a href="${AUDIT_PATH_DE}/">die Audit-Seite</a>.</p>`,
    otherLang: `<p class="meta" lang="en">English: <a href="${THANKS_PATH_EN}/" hreflang="en" lang="en">Thank you. The audit is paid for.</a></p>`,
  },
};

export const THANKS_TITLES = { en: THANKS.en.title, de: THANKS.de.title };

export function thanksPage(lang) {
  const copy = THANKS[lang] || THANKS.en;
  const canonical = `${ORIGIN}${copy.path}`;
  const alternates = [
    { hreflang: "en", href: `${ORIGIN}${THANKS_PATH_EN}` },
    { hreflang: "de", href: `${ORIGIN}${THANKS_PATH_DE}` },
    { hreflang: "x-default", href: `${ORIGIN}${THANKS_PATH_EN}` },
  ];
  const content = `<p class="crumbs"><a href="${copy.lang === "de" ? "/de/" : "/"}">${copy.lang === "de" ? "Startseite" : "Home"}</a> / ${copy.lang === "de" ? "Danke" : "Thank you"}</p>
<h1>${copy.h1}</h1>
<p class="lead">${copy.lead}</p>
${copy.sections.map((section) => `<h2>${section.h}</h2>\n<p>${section.p}</p>`).join("\n")}
<h2>${copy.needHeading}</h2>
<ul>
${copy.need.map((item) => `<li>${item}</li>`).join("\n")}
</ul>
<p>${copy.needNote}</p>
<h2>${copy.nothingHeading}</h2>
<p>${copy.nothing}</p>
<p><a href="${CONTACT}" rel="noopener">${copy.contactLabel}</a></p>
<h2>${copy.getHeading}</h2>
<p>${copy.getText}</p>
<h2>${copy.recordHeading}</h2>
<p>${copy.record}</p>
${copy.meta}
${copy.otherLang}`;

  return {
    status: 200,
    type: "text/html; charset=utf-8",
    body: pageShell({
      lang: copy.lang,
      title: copy.title,
      description: copy.description,
      canonical,
      content,
      alternates,
      jsonLd: statusJsonLd("WebPage", canonical, copy.title, copy.description, copy.lang),
    }),
    cache: "public, max-age=300",
  };
}

// --- /how-it-works ---------------------------------------------------------

export const HOW_TITLE = "How the $149 audit works, in six steps";
const HOW_DESCRIPTION =
  "From card payment to the delivered PDF: the six steps of the audit, what you get at each one, where it can stop, and the free 7-day re-check with both scores.";

const HOW_STEPS = [
  {
    h: "You pay $149 on the audit page",
    p: `Stripe takes the card and sends a receipt to the address you pay with. The price is $149, charged once. There is no subscription and no second charge.`,
  },
  {
    h: "Within one hour you get an email from me",
    p: `It goes to that same address and asks for your site URL if the payment did not carry it. One reply is enough. If you paid with a site already noted, the email may only confirm it.`,
  },
  {
    h: "I open the site and check that it answers",
    p: `The home page, <code>robots.txt</code>, <code>sitemap.xml</code> and <code>llms.txt</code>. If the site blocks a script with a 403, a JavaScript challenge or a login, you hear it before the work starts, and the 24 hours wait until the site is reachable.`,
  },
  {
    h: "I run the eleven checks on up to ten pages",
    p: `Each check records its points and the raw value behind them: the status code, the header, the exact file, the URL. Nothing in the report is a guess about a page I could not fetch.`,
  },
  {
    h: "I write the files and order the fixes",
    p: `The <code>llms.txt</code> for your site, the <code>robots.txt</code> lines it needs, and the fix list from the cheapest points to the ones that need a change. The PDF is built from the same run, so the numbers in it match its own evidence.`,
  },
  {
    h: "You get the report, then the free re-check",
    p: `The PDF is emailed within 24 hours of your site being reachable. Within 7 days I run the same eleven checks again and send both scores and what moved. The re-check costs nothing.`,
  },
];

const HOW_CHECKABLE = [
  `<a href="/sample-report/">The sample report</a>: a complete run on netlify.com, 95 of 100, with every raw value and the fix order.`,
  `<a href="/llms.txt">This blog's own llms.txt</a>: the same kind of file the audit writes for your site.`,
  `<a href="/llms-txt-checker/">The free llms.txt checker</a>: it runs part of the same check in your browser, with no account.`,
];

const HOW_LIMITS = [
  "<strong>A login or a hard block can stop the run.</strong> If a site answers no script at all, I say so before the clock starts. I do not report on a page I could not fetch.",
  "<strong>The score is not a ranking.</strong> It says how readable the site is to an agent. It is not a position in Google and not a promise of a mention in an AI answer.",
  "<strong>The fixes are yours to apply.</strong> The report gives the exact lines and where they go. Applying them is a separate job, and it is not in the $149.",
];

export function howItWorksPage() {
  const canonical = `${ORIGIN}${HOW_PATH_EN}`;
  const content = `<p class="crumbs"><a href="/">Home</a> / <a href="${AUDIT_PATH_EN}/">Audit</a> / How it works</p>
<h1>${HOW_TITLE}</h1>
<p class="lead">Six steps, no hidden ones. Payment, the email, the check, the run, the files, the re-check. Each step says what you get and what could stop it.</p>
<ol class="steps">
${HOW_STEPS.map((step) => `<li><h2>${step.h}</h2><p>${step.p}</p></li>`).join("\n")}
</ol>
<h2>What you can check before you pay</h2>
<p>Three things on this site are already public. They are the same engine and the same checks the audit runs on your site.</p>
<ul>
${HOW_CHECKABLE.map((item) => `<li>${item}</li>`).join("\n")}
</ul>
<h2>Where it can stop</h2>
<ul>
${HOW_LIMITS.map((item) => `<li>${item}</li>`).join("\n")}
</ul>
<h2>Who does the work</h2>
<p>One person. I wrote the eleven checks and measured the sample report. The run comes from the same engine; I read it, write the <code>llms.txt</code> and put the fix list in order myself. There is no team and no hand-off.</p>
<p><a href="${AUDIT_PATH_EN}/">The audit page: what the $149 buys</a> · <a href="/sample-report/">the sample report</a> · <a href="${THANKS_PATH_EN}/">what happens after you pay</a></p>`;

  return {
    status: 200,
    type: "text/html; charset=utf-8",
    body: pageShell({
      lang: "en",
      title: HOW_TITLE,
      description: HOW_DESCRIPTION,
      canonical,
      content,
      extraHead: `<style>.steps{padding-left:0;list-style:none;counter-reset:step}.steps>li{counter-increment:step;border-top:1px solid var(--line);padding-top:1rem;margin:1.4rem 0 0}.steps>li>h2{font-size:1.15rem;margin:0 0 .4rem}.steps>li>h2:before{content:counter(step) ". ";color:var(--muted)}.steps>li>p{margin:0}</style>`,
      jsonLd: {
        "@context": "https://schema.org",
        "@type": "HowTo",
        "@id": `${canonical}#howto`,
        name: HOW_TITLE,
        description: HOW_DESCRIPTION,
        url: canonical,
        inLanguage: "en",
        totalTime: "PT24H",
        step: HOW_STEPS.map((step, index) => ({
          "@type": "HowToStep",
          position: index + 1,
          name: step.h,
          text: step.p.replace(/<[^>]+>/g, ""),
        })),
      },
    }),
    cache: "public, max-age=300",
  };
}
