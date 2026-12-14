// The public sample audit: /audit/sample and /audit/sample.pdf.
//
// The PDF is built by scripts/build-sample-audit.mjs from the engine JSON for
// netlify.com and embedded here byte for byte, the same way the December report
// is served. Nothing in this file changes the bytes: the decoded array is
// checked against the recorded size at load time.

import { SAMPLE_AUDIT, SAMPLE_AUDIT_BASE64 } from "./sample-audit.generated.js";
import { pageShell } from "./site.js";
import { auditCta } from "./audit-cta.js";
import { leaderboardLine } from "./leaderboard.js";
import { hireBlock } from "./hire.js";
import { SITE } from "./catalog.js";

const ORIGIN = SITE.origin;

export const SAMPLE_PATH = "/audit/sample";
export const SAMPLE_PDF_PATH = "/audit/sample.pdf";
export const SAMPLE_PDF_FILENAME = SAMPLE_AUDIT.filename;
export const SAMPLE_PDF_BYTES = SAMPLE_AUDIT.bytes;
export const SAMPLE_PDF_SHA256 = SAMPLE_AUDIT.sha256;
export const SAMPLE_PDF_PAGES = SAMPLE_AUDIT.pages;
export const SAMPLE_DOMAIN = SAMPLE_AUDIT.domain;
export const SAMPLE_SCORE = SAMPLE_AUDIT.score;

function decode(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

const FILE = decode(SAMPLE_AUDIT_BASE64);

if (FILE.byteLength !== SAMPLE_AUDIT.bytes) {
  throw new Error(`sample audit PDF: decoded ${FILE.byteLength} bytes, expected ${SAMPLE_AUDIT.bytes}`);
}

export function samplePdfResponse() {
  return {
    status: 200,
    type: "application/pdf",
    body: FILE,
    cache: "public, max-age=31536000, immutable",
    headers: {
      "content-disposition": `inline; filename="${SAMPLE_AUDIT.filename}"`,
      "content-length": String(SAMPLE_AUDIT.bytes),
      etag: `"${SAMPLE_AUDIT.sha256}"`,
    },
  };
}

const CSS = `<style>
.pdf-frame{width:100%;height:80vh;min-height:520px;border:1px solid var(--line);border-radius:8px;background:#fff}
.pdf-meta{font:400 .86rem/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--muted);word-break:break-all}
</style>`;

export function samplePage() {
  const kb = Math.round((SAMPLE_AUDIT.bytes / 1024) * 10) / 10;
  const title = `Sample audit report: ${SAMPLE_AUDIT.domain}`;
  const description = `A complete agent readiness audit of ${SAMPLE_AUDIT.domain}, built by our engine on 12 December 2026: ${SAMPLE_AUDIT.pages} pages, every check and every raw value. The site is not a customer and did not pay.`;
  const exactText = Number.isInteger(SAMPLE_AUDIT.exact) ? String(SAMPLE_AUDIT.exact) : SAMPLE_AUDIT.exact.toFixed(1);
  const canonical = `${ORIGIN}${SAMPLE_PATH}`;

  const content = `<p class="crumbs"><a href="/">Home</a> / <a href="/audit">Audit</a> / Sample</p>
<h1>${title}</h1>
<p>This sample audit is of ${SAMPLE_AUDIT.domain}, a public site we measured on 12 December 2026. Netlify is not a customer, did not pay for this audit, and did not ask for it. Look first at the sitemap check: it scores 0 because our crawler gave up, not because the site is broken.</p>
<p><a href="${SAMPLE_PDF_PATH}">Download the PDF (${SAMPLE_AUDIT.pages} pages, ${kb} KB)</a> or read it below.</p>
<object class="pdf-frame" data="${SAMPLE_PDF_PATH}#view=FitH" type="application/pdf" aria-label="Sample audit report for ${SAMPLE_AUDIT.domain}, ${SAMPLE_AUDIT.pages} pages">
<p>Your browser cannot show a PDF here. <a href="${SAMPLE_PDF_PATH}">Download the sample report instead.</a></p>
</object>
<p>This is the whole document, not an extract: ${SAMPLE_AUDIT.pages} pages, ${SAMPLE_AUDIT.bytes.toLocaleString("en-GB")} bytes, ${exactText} of 100 points before rounding, eleven checks with their raw values.</p>
<p class="pdf-meta">sha256 ${SAMPLE_AUDIT.sha256}</p>
<p>Want the same report for your own site? <a href="/audit">The audit is $149 for one site, up to ten pages, with a re-check within 7 days</a>.</p>`;

  return {
    status: 200,
    type: "text/html; charset=utf-8",
    body: pageShell({
      lang: "en",
      title,
      description,
      canonical,
      content: `${content}${hireBlock("en", "sample")}${leaderboardLine("en")}${auditCta("en")}`,
      extraHead: CSS,
      alternates: [{ hreflang: "en", href: canonical }],
      jsonLd: {
        "@context": "https://schema.org",
        "@type": "DigitalDocument",
        name: title,
        description,
        url: canonical,
        contentUrl: `${ORIGIN}${SAMPLE_PDF_PATH}`,
        encodingFormat: "application/pdf",
        datePublished: "2026-12-12",
        about: { "@type": "WebSite", name: SAMPLE_AUDIT.domain, url: `https://www.${SAMPLE_AUDIT.domain}/` },
        isPartOf: { "@type": "WebPage", url: `${ORIGIN}/audit` },
      },
    }),
    cache: "public, max-age=300",
  };
}
