// Whole-site link check for the built blog. Internal links must resolve in the
// router; external links must answer with a non-error status. Read-only.
import { resolve, sitemapEntries } from "../src/pages.js";

const entries = sitemapEntries();
const pages = entries.map((entry) => new URL(entry.loc).pathname);
const internal = new Set();
const external = new Set();
const broken = [];
const pageLinks = new Map();
const origin = "https://blog.codered-engine.workers.dev";

for (const path of pages) {
  const html = resolve(path).body;
  const hrefs = [...html.matchAll(/href="([^"#]+)"/g)].map((match) => match[1].replace(/&amp;/g, "&"));
  pageLinks.set(path, new Set(hrefs));
  for (const href of hrefs) {
    if (href.startsWith("/go/")) continue;
    if (href.startsWith("/")) {
      internal.add(href.split("#")[0] || "/");
      continue;
    }
    if (/^https?:\/\//.test(href)) {
      if (href.startsWith(origin)) internal.add(new URL(href).pathname);
      else if (!/^https?:\/\/(www\.)?example\.(com|org|net)\//.test(href)) external.add(href.split("#")[0]);
    }
  }
}

for (const href of internal) {
  const target = resolve(href);
  if (target.status !== 200) broken.push(`${href} -> HTTP ${target.status}`);
}

async function check(url) {
  for (const method of ["HEAD", "GET"]) {
    try {
      const res = await fetch(url, {
        method,
        redirect: "follow",
        headers: { "user-agent": "codered-link-check/1.0" },
        signal: AbortSignal.timeout(15000),
      });
      await res.body?.cancel();
      if (res.ok || (res.status >= 300 && res.status < 400)) return { url, status: res.status };
      if (method === "GET") return { url, status: res.status };
    } catch (error) {
      if (method === "GET") return { url, status: `error: ${error.message}` };
    }
  }
  return { url, status: "unknown" };
}

const externalResults = [];
for (let i = 0; i < [...external].length; i += 8) {
  const batch = [...external].slice(i, i + 8);
  externalResults.push(...(await Promise.all(batch.map(check))));
}
// The MCP endpoint is a JSON-RPC transport: GET answers 405 by design.
const EXPECTED = new Set(["https://agentready-mcp.codered-engine.workers.dev/mcp"]);
for (const result of externalResults) {
  if (typeof result.status === "number" && result.status < 400) continue;
  if (EXPECTED.has(result.url) && result.status === 405) continue;
  broken.push(`${result.url} -> ${result.status}`);
}

console.log(`pages checked: ${pages.length}`);
console.log(`internal links checked: ${internal.size}`);
console.log(`external links checked: ${external.size}`);
console.log(`broken links: ${broken.length}`);
for (const line of broken) console.log(`  BROKEN ${line}`);
process.exitCode = broken.length ? 1 : 0;
