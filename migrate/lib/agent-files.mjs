// Machine-readable files for AI agents and crawlers, written on every build.
//
//   /.well-known/mcp/server-card.json  the live AgentReady MCP server card (same body as the Worker)
//   /llms-full.txt                     the full catalogue: site index, MCP tools, npm packages and the 18 public Apify Actors
//   /llms.txt                          gets the 8 Actors that were missing from "Product pages", the Store link,
//                                      and a "## Machine files" block that points at both files above
//
// Prices and charge events in APIFY_ACTORS were read from GET /v2/acts/{id} on 16 December 2026.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CARD_FILE = fileURLToPath(new URL("./agentready-mcp-card.json", import.meta.url));

/** The 18 public codered_engine Actors in the Apify Store. Keep sorted by slug. */
export const APIFY_ACTORS = [
  {
    slug: "accessibility-audit",
    title: "Accessibility Audit & WCAG 2.2 Checker",
    price: "$0.02",
    event: "per page audited",
    summary: "Checks a page against WCAG 2.2 A and AA without a browser: alt text, labels, heading order, ARIA and contrast, with a fix per issue.",
  },
  {
    slug: "accessibility-regression-monitor",
    title: "Accessibility Regression Monitor",
    price: "$0.004",
    event: "per page compared",
    summary: "Keeps a WCAG 2.2 baseline per page and reports only the checks that got worse, with the count before and after.",
  },
  {
    slug: "agent-readiness-monitor",
    title: "AI Readiness Monitor (robots.txt & llms.txt)",
    price: "$0.01",
    event: "per site monitored",
    summary: "Re-scores a site for robots.txt AI crawler rules, llms.txt, MCP, JSON-LD, Markdown and sitemaps, and reports each change.",
  },
  {
    slug: "agentready-audit",
    title: "AI Readiness Audit",
    price: "$0.03",
    event: "per site audited",
    summary: "Scores a page out of 100 on 11 AI-readiness checks and returns the failed checks with evidence and fixes.",
  },
  {
    slug: "api-contract-drift-monitor",
    title: "OpenAPI Monitor & API Contract Diff",
    price: "$0.002",
    event: "per target checked",
    summary: "Compares a live API response or OpenAPI file with the last run and reports removed fields, changed types and new fields.",
  },
  {
    slug: "email-auth-drift-monitor",
    title: "DMARC Monitor (SPF, DKIM & BIMI)",
    price: "$0.002",
    event: "per domain checked",
    summary: "Reads SPF, DKIM, DMARC, BIMI and MTA-STS records for each domain and reports every change since the last run.",
  },
  {
    slug: "eu-tender-notices",
    title: "EU Tender Notices (TED)",
    price: "$0.015",
    event: "per tender notice",
    summary: "Returns TED EU public-procurement notices as flat JSON for one CPV prefix and one buyer country.",
  },
  {
    slug: "feed-watch",
    title: "RSS Feed Monitor",
    price: "$0.01",
    event: "per new item",
    summary: "Reads RSS, Atom and RDF feeds and returns one JSON row per new item, with keyword and date filters.",
  },
  {
    slug: "mcp-validator",
    title: "MCP Server Validator & Inspector",
    price: "$0.02",
    event: "per MCP server checked",
    summary: "Runs the MCP handshake, lists every tool and grades each name, description and input schema.",
  },
  {
    slug: "policy-change-watch",
    title: "Privacy Policy Monitor",
    price: "$0.002",
    event: "per document checked",
    summary: "Compares a privacy policy, terms page or DPA with the last run and quotes the sentences added or removed, with a risk label.",
  },
  {
    slug: "security-headers-checker",
    title: "Security Headers Checker",
    price: "$0.01",
    event: "per domain checked",
    summary: "Grades HSTS, CSP, cookie flags, the HTTPS redirect and TLS for each domain and names each weak value.",
  },
  {
    slug: "seo-regression-watch",
    title: "SEO Regression Monitor",
    price: "$0.003",
    event: "per page checked",
    summary: "Compares the head of a page with the last run and reports losses in title, canonical, noindex, hreflang or JSON-LD.",
  },
  {
    slug: "site-health-audit",
    title: "Website Health Check",
    price: "$0.01",
    event: "per page checked",
    summary: "Checks status code, redirects, response time, title, meta description, alt text and broken links for each page.",
  },
  {
    slug: "sitemap-broken-link-checker",
    title: "Broken Link Checker for Sitemaps",
    price: "$0.005",
    event: "per link checked",
    summary: "Reads a sitemap, opens every page and reports each link that does not return 200, with its source page and a fix.",
  },
  {
    slug: "sitemap-diff-watcher",
    title: "Sitemap Diff Monitor",
    price: "$0.01",
    event: "per sitemap diff",
    summary: "Compares a sitemap and robots.txt with the last run and reports URLs added, removed and changed.",
  },
  {
    slug: "status-page-watch",
    title: "Status Page Monitor",
    price: "$0.015",
    event: "per incident detected",
    summary: "Reads Statuspage, Instatus and RSS status pages and reports new incidents, resolutions and component changes.",
  },
  {
    slug: "structured-data-validator",
    title: "JSON-LD Validator",
    price: "$0.01",
    event: "per page audited",
    summary: "Checks every JSON-LD, Microdata and RDFa item against schema.org and reports errors and missing fields.",
  },
  {
    slug: "website-uptime-monitor",
    title: "Website Uptime Monitor",
    price: "$0.01",
    event: "per URL checked",
    summary: "Checks URLs and reports status, response time, TLS days left and text or redirect changes.",
  },
];

export async function writeAgentFiles({ outDir, origin }) {
  const base = String(origin).replace(/\/+$/, "");
  const card = JSON.parse(await readFile(CARD_FILE, "utf8"));

  // 1. The AgentReady MCP server card, at the path agents probe first.
  await mkdir(join(outDir, ".well-known", "mcp"), { recursive: true });
  await writeFile(join(outDir, ".well-known", "mcp", "server-card.json"), JSON.stringify(card, null, 2) + "\n");

  // 2. Complete the short index: 8 public Actors and the Store link, then the Machine files block.
  const llmsPath = join(outDir, "llms.txt");
  let llms = await readFile(llmsPath, "utf8");
  // The old Cloudflare Watch landing is no longer the product; the GitHub Pages
  // build at /watch/ is. Point the machine index at the live page.
  llms = llms.replace("https://codered-watch.codered-engine.workers.dev/", `${base}/watch/`);
  let linked = false;
  let actorsAdded = false;
  if (!llms.includes("https://apify.com/codered_engine/agent-readiness-monitor")) {
    const productHead = "## Product pages\n\n";
    const apiAnchor = "- [AgentReady Audit API]";
    if (!llms.includes(productHead) || !llms.includes(apiAnchor)) {
      throw new Error("agent-files: llms.txt is missing the Product pages anchor");
    }
    const storeLine = "- [Apify Store: codered_engine](https://apify.com/codered_engine): all 18 public Actors with pay-per-event prices and example output.";
    const missing = [
      "- [AI Readiness Monitor](https://apify.com/codered_engine/agent-readiness-monitor): Apify Actor that watches a site for changes in its AI-readiness signals: robots.txt AI crawler rules, llms.txt, MCP, JSON-LD and Markdown.",
      "- [MCP Validator](https://apify.com/codered_engine/mcp-validator): Apify Actor that connects to an MCP server, lists its tools and reports schema and description problems.",
      "- [Structured Data Validator](https://apify.com/codered_engine/structured-data-validator): Apify Actor that parses JSON-LD, Microdata and RDFa and reports invalid blocks and missing fields.",
      "- [Security Headers Checker](https://apify.com/codered_engine/security-headers-checker): Apify Actor that grades seven HTTP response headers and names each missing or weak value.",
      "- [Accessibility Audit](https://apify.com/codered_engine/accessibility-audit): Apify Actor that checks a page against WCAG 2.2 A and AA without a browser and returns a fix per issue.",
      "- [Accessibility Regression Monitor](https://apify.com/codered_engine/accessibility-regression-monitor): Apify Actor that compares a page with its WCAG 2.2 baseline and reports only the checks that got worse.",
      "- [Sitemap Diff Monitor](https://apify.com/codered_engine/sitemap-diff-watcher): Apify Actor that compares a sitemap and robots.txt with the previous run and reports new and removed URLs.",
      "- [EU Tender Notices](https://apify.com/codered_engine/eu-tender-notices): Apify Actor that returns TED EU public-procurement notices as flat JSON, filtered by CPV code and buyer country.",
    ];
    llms = llms.replace(productHead, `${productHead}${storeLine}\n`);
    llms = llms.replace(apiAnchor, `${missing.join("\n")}\n${apiAnchor}`);
    actorsAdded = true;
  }
  if (!llms.includes(`${base}/llms-full.txt`)) {
    const block = [
      "",
      "## Machine files",
      "",
      `- [llms.txt](${base}/llms.txt): the short index.`,
      `- [llms-full.txt](${base}/llms-full.txt): the full catalogue: free tools, AgentReady MCP tools, npm packages and the 18 public Apify Actors with prices.`,
      `- [MCP server card](${base}/.well-known/mcp/server-card.json): name, tools, endpoint, auth and pricing for the AgentReady MCP server.`,
      "",
    ].join("\n");
    llms = llms.replace(/\s*$/, "\n") + block;
    await writeFile(llmsPath, llms);
    linked = true;
  }

  // 3. The full machine index.
  const actorLines = APIFY_ACTORS.map(
    (a) => `- [${a.title}](https://apify.com/codered_engine/${a.slug}): ${a.price} ${a.event}. ${a.summary}`,
  );
  const full = [
    "# CodeRed Engine — full machine index",
    "",
    "> Free tools, an MCP server, an npm CLI, 18 public Apify Actors and the open MandateScope standard for AI-agent purchase disputes.",
    "",
    `Canonical short index: ${base}/llms.txt`,
    `Sitemap index: ${base}/sitemap-index.xml`,
    "",
    "## Site index (the content of llms.txt)",
    "",
    llms.trim(),
    "",
    "## MandateScope: AI-agent purchase disputes",
    "",
    `- Overview and CLI quickstart: ${base}/mandatescope/`,
    `- Who pays when an AI agent buys the wrong thing? (six rules, worked cap-split example, FAQ): ${base}/mandatescope/ai-agent-purchase-dispute/`,
    "- Spec MS/1: https://github.com/codered-dot/income-engine/blob/main/mandatescope/spec/mandate-scope-1.md",
    "- Release v1.0.0: https://github.com/codered-dot/income-engine/releases/tag/v1.0.0",
    "- Run from the release tag: git clone --depth 1 --branch v1.0.0 https://github.com/codered-dot/income-engine.git mandatescope-v1 && node mandatescope-v1/mandatescope/src/cli.js demo",
    "- Policy MS-POLICY-1: inside the mandate the principal bears the amount; outside it the merchant bears it; above a cap the amount splits at the cap; without a valid approval where required the merchant bears it; incomplete or tampered evidence goes to human review.",
    "- Licence MIT. Hosted API not open; self-host free. Not legal advice; card-network rules and applicable law prevail.",
    "",
    "## AgentReady MCP server",
    "",
    "- Endpoint (Streamable HTTP, no key, no account): https://agentready-mcp.codered-engine.workers.dev/mcp",
    `- Server card: ${base}/.well-known/mcp/server-card.json and https://agentready-mcp.codered-engine.workers.dev/.well-known/mcp/server-card.json`,
    "- Price: free to call. The endpoint is rate limited per IP.",
    "- Tools:",
    ...card.tools.map((t) => `  - \`${t.name}\` (${t.title}): ${t.description}`),
    "",
    "## AgentReady on npm",
    "",
    "- [agentready-audit](https://www.npmjs.com/package/agentready-audit): the CLI. Run `npx agentready-audit https://example.com`.",
    "- [agentready-core](https://www.npmjs.com/package/agentready-core): the audit engine.",
    "- Source: https://github.com/codered-dot/income-engine/tree/main/agentready. Licence: MIT.",
    "",
    "## Apify Actors (18 public, USD per event)",
    "",
    "- Store: https://apify.com/codered_engine",
    "- Prices and one real sample row per Actor: https://actorlanding.codered-engine.workers.dev/directory",
    "- Each run returns JSON rows in the run dataset. Check the Store page before a large run.",
    "",
    ...actorLines,
    "",
  ].join("\n");
  await writeFile(join(outDir, "llms-full.txt"), full);

  return { linked, actorsAdded, bytes: Buffer.byteLength(full), actors: APIFY_ACTORS.length };
}
