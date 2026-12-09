import type { Routes } from '../mock.js';

const organization = {
  '@type': 'Organization',
  '@id': 'https://good.example/#org',
  name: 'Example Inc',
  url: 'https://good.example/',
  logo: 'https://good.example/logo.png',
};

const product = {
  '@type': 'Product',
  name: 'Example Inventory',
  description: 'Stock and order software for independent bike shops.',
  brand: { '@id': 'https://good.example/#org' },
  offers: { '@type': 'Offer', price: '49', priceCurrency: 'GBP' },
};

const faq = {
  '@type': 'FAQPage',
  mainEntity: [
    {
      '@type': 'Question',
      name: 'Does Example work offline?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Yes. The mobile app queues changes and syncs when the connection returns.',
      },
    },
    {
      '@type': 'Question',
      name: 'Can I import my current stock list?',
      acceptedAnswer: { '@type': 'Answer', text: 'Yes. Upload a CSV and Example matches SKUs in under a minute.' },
    },
  ],
};

const breadcrumb = {
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://good.example/' },
    { '@type': 'ListItem', position: 2, name: 'Inventory', item: 'https://good.example/inventory' },
  ],
};

const jsonLd = JSON.stringify(
  { '@context': 'https://schema.org', '@graph': [organization, product, faq, breadcrumb] },
  null,
  2,
);

export const goodPage = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Inventory software for independent bike shops | Example</title>
  <meta name="description" content="Track stock, orders and purchasing for independent bike shops. Works offline, syncs with your till, and starts at £49 a month.">
  <link rel="canonical" href="https://good.example/">
  <meta property="og:title" content="Inventory software for independent bike shops">
  <meta property="og:description" content="Stock, orders and purchasing in one place for bike shops.">
  <meta property="og:image" content="https://good.example/og.png">
  <link rel="alternate" type="application/rss+xml" title="Example updates" href="/feed.xml">
  <link rel="alternate" type="application/json" title="Example API" href="/api">
  <script type="application/ld+json">${jsonLd}</script>
</head>
<body>
  <header>
    <nav aria-label="Main"><a href="/">Home</a> <a href="/pricing">Pricing</a> <a href="/docs">Docs</a></nav>
  </header>
  <main>
    <h1>Inventory software for independent bike shops</h1>
    <p>Example keeps stock, orders and purchasing in one place, so a shop with two mechanics and one counter can stop guessing what is on the shelf. It works on a phone at the bench, on a laptop in the office and on the till at the front of the store.</p>
    <p>Every sale updates stock as it happens. When a part falls below the level you set, Example builds a purchase order for the supplier you already use, with the right part numbers and your negotiated price. You approve it with one tap, and the delivery lands against the same order when it arrives.</p>
    <h2>How it works</h2>
    <p>Connect your till or import a CSV. Example matches your SKUs, groups them by supplier and starts tracking movement. The mobile app queues changes when the connection drops, which matters in a workshop with thick walls and no reliable signal, then syncs without duplicates when you are back online.</p>
    <img src="/sync.png" alt="Stock levels syncing from the shop till to a phone">
    <h2>Built for the counter, not the boardroom</h2>
    <p>Most inventory tools are made for warehouses with a full-time stock controller. Example is made for the person who answers the phone, books the repair and orders the part. The screen shows what is low, what is due and what a customer is waiting for, in that order, with no dashboard to configure first.</p>
    <img src="/counter.jpg" alt="A bike shop counter with a tablet showing low stock items">
    <h2>Frequently asked questions</h2>
    <h3>Does Example work offline?</h3>
    <p>Yes. The mobile app queues changes and syncs when the connection returns.</p>
    <h3>Can I import my current stock list?</h3>
    <p>Yes. Upload a CSV and Example matches SKUs in under a minute.</p>
    <details><summary>Does Example work offline?</summary><p>Yes. Changes are queued on the device and synced when the connection returns.</p></details>
    <details><summary>Can I import my current stock list?</summary><p>Yes. A CSV import matches SKUs and supplier codes automatically.</p></details>
    <h3>Where does my data live?</h3>
    <p>Data is stored in the EU and backed up every hour. You can export everything as CSV at any time. <a href="/api">API documentation</a> is public.</p>
  </main>
  <footer><p>Example Inc, Leeds, UK. <a href="/privacy">Privacy</a></p></footer>
</body>
</html>`;

const llmsTxt = `# Example Inc

> Example Inc builds inventory software for independent bike shops. Track stock, orders and purchasing, online or offline.

Example Inc is based in Leeds, UK. Support: support@example.com. The product starts at £49 a month.

## Docs
- [Getting started](https://good.example/docs/start): install the app and run your first sync
- [API reference](https://good.example/api): REST endpoints and authentication
- [Pricing](https://good.example/pricing): plans, limits and what each one includes
- [Offline mode](https://good.example/docs/offline): how the sync queue works

## Company
- [About](https://good.example/about): the team and why the product exists
- [Contact](https://good.example/contact): sales and support channels
`;

const llmsFull = `# Example Inc — full context

Example Inc builds inventory software for independent bike shops. It was founded in Leeds in 2019 by two mechanics and one developer.

## Product

Example tracks stock, sales orders and purchase orders. It runs in a browser and as a mobile app. The mobile app keeps working when the network drops, then syncs changes without duplicates. Plans start at £49 a month for one shop, with unlimited staff accounts.

## Who it is for

Independent bike shops with one to three locations, a repair bench and a retail floor. The buyer is usually the owner or the workshop manager. They already pay for a till, an accounting package and a parts supplier account.

## Integrations

Example imports CSV files and connects to common till systems through a REST API. The OpenAPI description is public. An RSS feed publishes release notes. MCP tools expose stock levels and open orders to authorised agents.

## Support

Email support@example.com. Response time is under one business day. Documentation lives at https://good.example/docs.`;

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://good.example/</loc><lastmod>2026-12-01</lastmod></url>
  <url><loc>https://good.example/pricing</loc><lastmod>2026-11-28</lastmod></url>
  <url><loc>https://good.example/docs</loc><lastmod>2026-11-20</lastmod></url>
</urlset>`;

const mcpCard = JSON.stringify(
  {
    name: 'example-inventory',
    description: 'Read stock levels and open orders for Example Inc customers.',
    version: '1.0.0',
    url: 'https://good.example/mcp',
    transport: { type: 'streamable-http' },
    tools: [
      { name: 'get_stock', description: 'Return stock for one SKU.' },
      { name: 'get_order', description: 'Return one order by ID.' },
    ],
  },
  null,
  2,
);

const openapi = JSON.stringify(
  {
    openapi: '3.1.0',
    info: { title: 'Example Inventory API', version: '1.0.0' },
    paths: {
      '/products': {
        get: {
          summary: 'List products',
          responses: { '200': { description: 'A list of products' } },
        },
      },
    },
  },
  null,
  2,
);

const feed = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>Example updates</title><link>https://good.example/</link>
<item><title>Offline sync v2</title><link>https://good.example/blog/offline-sync</link></item>
</channel></rss>`;

const robots = `User-agent: *
Allow: /

User-agent: GPTBot
Allow: /

User-agent: ClaudeBot
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: Google-Extended
Allow: /

User-agent: CCBot
Allow: /

Sitemap: /sitemap.xml
`;

const securityHeaders = {
  'content-type': 'text/html; charset=utf-8',
  'content-encoding': 'gzip',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'content-security-policy': "default-src 'self'; img-src 'self' data:",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'x-frame-options': 'DENY',
};

/** Routes for a site that should score 100/100. */
export const goodRoutes: Routes = {
  'https://good.example/': (_url, accept) =>
    accept.includes('text/markdown')
      ? {
          body: '# Inventory software for independent bike shops\n\nTrack stock, orders and purchasing. [Pricing](https://good.example/pricing)\n\n## FAQ\n\nDoes Example work offline? Yes, changes sync when the connection returns.',
          headers: { 'content-type': 'text/markdown; charset=utf-8' },
        }
      : { body: goodPage, headers: securityHeaders },
  'https://good.example/robots.txt': { body: robots, headers: { 'content-type': 'text/plain' } },
  'https://good.example/llms.txt': { body: llmsTxt, headers: { 'content-type': 'text/plain; charset=utf-8' } },
  'https://good.example/llms-full.txt': {
    body: llmsFull,
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  },
  'https://good.example/.well-known/mcp.json': {
    body: mcpCard,
    headers: { 'content-type': 'application/json' },
  },
  'https://good.example/.well-known/mcp/server-card.json': {
    body: mcpCard,
    headers: { 'content-type': 'application/json' },
  },
  'https://good.example/sitemap.xml': {
    body: sitemap,
    headers: { 'content-type': 'application/xml' },
  },
  'https://good.example/openapi.json': {
    body: openapi,
    headers: { 'content-type': 'application/json' },
  },
  'https://good.example/feed.xml': { body: feed, headers: { 'content-type': 'application/rss+xml' } },
};
