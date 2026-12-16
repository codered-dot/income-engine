// The machine files this site serves, in one place.
//
// robots.txt is built here and nowhere else, so the page that shows a buyer the
// exact lines (/what-you-get/) prints the same bytes the site serves at
// /robots.txt. If an agent is added or removed, both files change together.

// The named AI crawlers. Each group is an explicit allow: a crawler that is
// named and allowed is not caught by a later wildcard rule, and a reader of the
// file can see which agents were considered.
export const AI_CRAWLERS = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-User",
  "anthropic-ai",
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended",
  "Applebot-Extended",
  "CCBot",
  "Bytespider",
  "Amazonbot",
  "cohere-ai",
  "Diffbot",
  "Meta-ExternalAgent",
  "YouBot",
];

/**
 * The body of robots.txt for one origin: every crawler welcome, each AI agent
 * named, and the four sitemaps. No Disallow line: the site has nothing to
 * hide from a crawler.
 */
export function robotsTxtBody(origin) {
  const groups = AI_CRAWLERS.map((agent) => `User-agent: ${agent}\nAllow: /\n`).join("\n");
  return `# All crawlers are welcome, including AI crawlers.
User-agent: *
Allow: /

${groups}Sitemap: ${origin}/sitemap.xml
Sitemap: ${origin}/sitemap-en.xml
Sitemap: ${origin}/sitemap-de.xml
Sitemap: ${origin}/tools/sitemap.xml
`;
}
