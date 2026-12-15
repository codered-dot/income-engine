// The audit page is rendered in audit-base.js. This module re-exports it and
// adds one offer pointer after the first buy note on /audit and /audit/de, so
// both order pages state the same scope, price and turnaround as the posts
// that link to them.
import { auditPage as renderAuditPage } from "./audit-base.js";

export * from "./audit-base.js";

const STYLE =
  "margin:.75rem 0 0;padding:.65rem .8rem;border-left:3px solid var(--accent);background:#f3f7f5;font:400 .9rem/1.55 ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif";

const OFFER = {
  en: `<p style="${STYLE}"><strong>The offer:</strong> one site, up to 10 pages, $149 paid once by card. The PDF report, a written <code>llms.txt</code>, the exact <code>robots.txt</code> lines and the fix list in order are emailed within 24 hours of your site being reachable. The re-check within 7 days is free.</p>`,
  de: `<p style="${STYLE}"><strong>Die Leistung:</strong> eine Website, bis zu 10 Seiten, 149 US-Dollar einmalig per Karte. Den PDF-Bericht, eine geschriebene <code>llms.txt</code>, die genauen <code>robots.txt</code>-Zeilen und die Reihenfolge der Korrekturen bekommen Sie innerhalb von 24 Stunden, sobald Ihre Website erreichbar ist. Die Nachprüfung innerhalb von 7 Tagen kostet nichts.</p>`,
};

export function auditPage(lang = "en", search = "") {
  const page = renderAuditPage(lang, search);
  const note = OFFER[lang === "de" ? "de" : "en"];
  const body = page.body.replace(/(<p class="buy-note">[\s\S]*?<\/p>)/, (match) => `${match}\n${note}`);
  return { ...page, body };
}
