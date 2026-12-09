import type { Routes } from '../mock.js';

const robots = `User-agent: GPTBot
Disallow: /

User-agent: ClaudeBot
Disallow: /

User-agent: PerplexityBot
Disallow: /

User-agent: Google-Extended
Disallow: /

User-agent: CCBot
Disallow: /

User-agent: AgentReadyBot
Allow: /
`;

const page = `<!doctype html>
<html>
<head>
  <title>Bad</title>
  <script type="application/ld+json">{ "broken": true, }</script>
</head>
<body>
  <div id="root"></div>
  <div class="cookie-banner" role="dialog" aria-modal="true">We use cookies. Accept to continue.</div>
  <h2>Shopping</h2>
  <h4>Deals today</h4>
  <p>Short text only.</p>
  <img src="/hero.png">
  <img src="/promo.png">
  <script>window.__DATA__ = { page: 'shop', items: [1,2,3,4,5,6,7,8,9,10] };</script>
  <script>console.log('hydrate');</script>
  <script>console.log('hydrate more');</script>
</body>
</html>`;

/** Routes for a site that should score badly on almost every check. */
export const badRoutes: Routes = {
  'http://bad.example/': { body: page, headers: { 'content-type': 'text/html; charset=utf-8' } },
  'http://bad.example/robots.txt': { body: robots, headers: { 'content-type': 'text/plain' } },
};
