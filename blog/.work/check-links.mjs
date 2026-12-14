import { resolve, sitemapEntries } from "../src/pages.js";

const BASE = "https://actorlanding.codered-engine.workers.dev/directory";
const PAGES = [
  ["/openapi-diff-breaking-changes/", `${BASE}#api-contract-drift-monitor`],
  ["/statuspage-api/", `${BASE}#status-page-watch`],
  ["/status-page-guide/", `${BASE}#status-page-watch`],
  ["/check-dmarc-record/", `${BASE}#email-auth-drift-monitor`],
  ["/de/dmarc-eintrag-pruefen/", `${BASE}#email-auth-drift-monitor`],
];

let fail = 0;
for (const [path, target] of PAGES) {
  const response = resolve(path);
  const count = response.body.split(target).length - 1;
  const ok = response.status === 200 && count === 1;
  if (!ok) fail += 1;
  console.log(
    `${ok ? "OK  " : "FAIL"} ${path} status=${response.status} bytes=${response.body.length} directoryLinks=${count}`,
  );
}
console.log(`sitemap URLs: ${sitemapEntries().length}`);
console.log(fail === 0 ? "PASS all five pages carry exactly one directory link" : `FAIL ${fail} page(s)`);
