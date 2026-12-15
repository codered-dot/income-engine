// Six buyer-question articles added on 15 December 2026.
// The rest of the catalogue stays in catalog-base.js; catalog.js merges both
// lists so every consumer sees one ARTICLES array.

export const NEW_ARTICLES = [
  {
    slug: "what-an-ai-crawler-sees",
    lang: "en",
    topic: "agent-readiness",
    title: "What an AI crawler actually sees when it fetches your page",
    description:
      "A crawler gets a status line, some headers and the raw HTML, not your browser view. Here is what one dated run received on 14 December 2026, and the three commands that show your own gaps.",
    date: "2026-12-15",
    product: "freetools-ai-readability-checker",
    related: ["make-site-readable-by-ai-agents", "why-ai-agent-sees-different-page"],
  },
  {
    slug: "does-llms-txt-matter",
    lang: "en",
    topic: "llms-txt",
    title: "Does llms.txt matter? What four production sites actually ship",
    description:
      "Four public sites measured on 13 and 14 December 2026: three ship llms.txt with the long companion, one does not. What the file buys you, what it does not, and the checks that separate a real file from a link dump.",
    date: "2026-12-15",
    product: "freetools-llms-txt-checker",
    related: ["llms-txt-guide", "llms-txt-needed"],
  },
  {
    slug: "what-a-scored-report-contains",
    lang: "en",
    topic: "agent-readiness",
    title: "What a scored website report contains, section by section",
    description:
      "A scored report is a dated measurement: a score out of 100, the raw value behind every check, and the fixes in order. Here is the anatomy, using the two netlify.com runs of 12 and 14 December 2026.",
    date: "2026-12-15",
    product: "freetools-score",
    related: ["site-health-audit-guide", "check-page-ai-readability-60-seconds"],
  },
  {
    slug: "test-a-page-without-javascript",
    lang: "en",
    topic: "agent-readiness",
    title: "How to test whether a page works without JavaScript",
    description:
      "Four curl commands show whether your words are in the HTML or only appear after hydration. With the measured values from a production page and the five failures that matter.",
    date: "2026-12-15",
    product: "freetools-ai-readability-checker",
    related: ["why-ai-agent-sees-different-page", "spa-readable-by-ai-crawlers"],
  },
  {
    slug: "structured-data-an-agent-needs",
    lang: "en",
    topic: "structured-data",
    title: "Which structured data an agent actually needs (four types, not forty)",
    description:
      "Organization, WebSite, Product or Service with an Offer, and FAQPage carry the facts an agent needs. Measured on four public sites in December 2026, with the graph to paste and the errors that make a block useless.",
    date: "2026-12-15",
    product: "freetools-json-ld-checker",
    related: ["json-ld-validation-errors", "structured-data-for-agent-discovery"],
  },
  {
    slug: "when-a-site-blocks-bots",
    lang: "en",
    topic: "agent-readiness",
    title: "When a site blocks bots: 133 of 300 sites we could not score",
    description:
      "On 11 December 2026 our engine could not score 133 of 300 listed home pages: 98 through robots.txt, 25 through HTTP 403. What each block means, how to test yours, and what the audit does before payment.",
    date: "2026-12-15",
    product: "freetools-robots-ai-checker",
    related: ["how-to-check-ai-crawler-access", "ai-crawler-access-checklist"],
  },
];
