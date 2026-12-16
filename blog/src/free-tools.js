// The 16 free browser tools on the main site. The blog uses this list in
// llms.txt and ai.txt, and the content gate uses it to check the six articles
// that link a tool in context. The tool pages themselves live in
// migrate/lib/tool-pages.mjs; keep the paths and names in step.
export const FREE_TOOLS_ORIGIN = "https://codered-dot.github.io/income-engine";

export const FREE_TOOLS = [
  {
    name: "llms.txt checker",
    path: "/tools/llms-txt-checker/",
    summary: "Checks /llms.txt for the title, summary, sections and links a client needs.",
  },
  {
    name: "robots.txt AI crawler checker",
    path: "/tools/robots-ai-checker/",
    summary: "Shows which AI crawlers robots.txt allows, and the exact rule that blocks each one.",
  },
  {
    name: "Security headers grader",
    path: "/tools/security-headers-grader/",
    summary: "Grades seven response headers from A to F and names each missing or weak value.",
  },
  {
    name: "JSON-LD checker",
    path: "/tools/json-ld-checker/",
    summary: "Parses every JSON-LD block and names the missing Organization, WebSite, Article or FAQ fields.",
  },
  {
    name: "XML sitemap checker",
    path: "/tools/sitemap-checker/",
    summary: "Checks a sitemap for a valid root, URL count, lastmod dates and the robots.txt line.",
  },
  {
    name: "AI readiness check",
    path: "/tools/ai-readiness-check/",
    summary: "Gives a plain verdict and the three biggest fixes for one domain.",
  },
  {
    name: "AI readability checker",
    path: "/tools/ai-readability-checker/",
    summary: "Shows the text, headings, alt text and meta an AI reads on one page.",
  },
  {
    name: "ChatGPT visibility checker",
    path: "/tools/chatgpt-visibility-checker/",
    summary: "Tests the three OpenAI crawlers, the noindex tag, llms.txt and the visible text.",
  },
  {
    name: "Sitemap and schema checker for AI",
    path: "/tools/ai-sitemap-schema-checker/",
    summary: "Checks sitemap URLs and the JSON-LD an agent needs to understand a site.",
  },
  {
    name: "AI agent task checker",
    path: "/tools/ai-agent-task-checker/",
    summary: "Checks whether an agent can find and finish a task on the home page.",
  },
  {
    name: "Competitor AI readiness compare",
    path: "/tools/competitor-ai-compare/",
    summary: "Runs the same five checks on two domains and shows where one is ahead.",
  },
  {
    name: "AI crawler policy generator",
    path: "/tools/ai-crawler-policy-generator/",
    summary: "Writes robots.txt groups for the AI crawlers you allow, plus the start of an llms.txt.",
  },
  {
    name: "llms.txt generator",
    path: "/tools/llms-txt-generator/",
    summary: "Builds an llms.txt draft from a site's own titles and descriptions.",
  },
  {
    name: "llms.txt-Generator",
    path: "/tools/de/llms-txt-generator/",
    summary: "Builds the same llms.txt draft in German.",
  },
  {
    name: "AI readiness score",
    path: "/tools/score/",
    summary: "Scores one domain out of 100 with the eleven rows behind it.",
  },
  {
    name: "Check a site",
    path: "/tools/check/",
    summary: "Runs the five file checks on one domain and gives one score.",
  },
];
