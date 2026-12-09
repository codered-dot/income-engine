# AgentReady web

Cloudflare Worker app: one input, an instant shareable report, and a generated
1200×630 Open Graph image. No paid services.

## Local

```bash
npm run build -w @agentready/core
cd web
npm run dev        # http://localhost:3003, in-memory reports
npm run test
npm run build
```

## Deploy (free tier)

```bash
cd web
npm run build
npx wrangler login
npx wrangler kv namespace create REPORTS
# Copy the returned id into wrangler.toml, then:
npx wrangler deploy
```

Set `SITE_URL` in `wrangler.toml` to the final origin (for example
`https://agentready.<account>.workers.dev` or a custom domain). Until you do,
the app uses the request origin, so links still work.

The KV free tier covers 100,000 reads and 1,000 writes per day. Reports expire
after 30 days. Without a KV binding the app still runs with in-memory storage,
which is only meant for development.

## Routes

- `GET /` landing, or Markdown when `Accept: text/markdown`
- `POST /api/audit` JSON or form; JSON returns `{hash,url,score,grade}`, form redirects
- `GET /r/<hash>` report page
- `GET /r/<hash>/og.png` generated share card
- `GET /api/report/<hash>` stored report JSON
- `GET /api`, `/openapi.json`, `/llms.txt`, `/robots.txt`, `/sitemap.xml`, `/feed.xml`
- `GET /health`

Rate limit: 3 audits per minute and 25 per day per IP, held in memory and never
persisted. Audits respect robots.txt and never cross login walls.
