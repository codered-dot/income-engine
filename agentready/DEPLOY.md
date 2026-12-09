# Deploy AgentReady

Three deploy paths. Each one needs one account. All three use the same audit engine, so the score is identical.

## 1. Cloudflare Worker

Account: Cloudflare. The free plan is enough and does not need a card.

Live now at **https://agentready.codered-engine.workers.dev** (account subdomain
`codered-engine.workers.dev`, Worker `agentready`, KV `REPORTS` =
`0f86eea13ebc43c3b00e313d2e71c253`). To redeploy after a code change:

```bash
cd agentready/web && npm run build
CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=d853d2a575048a7368b6cec70d062523 npx wrangler deploy
```

```bash
# 1. Install dependencies and build the engine and web app
cd agentready
npm ci
npm run build -w agentready-core

# 2. Sign in to Cloudflare
cd web
npx wrangler login

# 3. Create the KV namespace for reports
npx wrangler kv namespace create REPORTS

# 4. Open wrangler.toml and paste the printed id into the REPORTS binding.
#    Leave SITE_URL as it is for a workers.dev URL. The Worker then uses the
#    request origin. For a custom domain, set SITE_URL to that origin.

# 5. Build and deploy
npm run build
npx wrangler deploy
```

`wrangler deploy` prints the public `workers.dev` URL. Open it and run one audit.

If the KV id is not set, the app still runs, but reports live only in one Worker isolate. Set the id before you share the site.

## 2. npm CLI

Account: npm. Use an account with two-factor authentication.

```bash
# 1. Install and build
cd agentready
npm ci
npm run build -w agentready-core
npm run build -w agentready-audit

# 2. Sign in to npm
npm login

# 3. Publish the engine first
cd core
npm publish --access public

# 4. Publish the CLI
cd ../cli
npm publish

# 5. Verify the package and the command
npm view agentready-audit version
npx agentready-audit example.com
```

The CLI package is `agentready-audit` on npm. The npm name `agentready` is already owned by an unrelated package, and npm rejected `agentready-cli` as too similar to an existing package. The binary is still named `agentready`. A global install gives the short command:

```bash
npm install -g agentready-audit
agentready example.com
```

## 3. Apify Actor

Account: Apify. A free Apify account can build and run the Actor.

```bash
# 1. Install and build the bundle
cd agentready/actor
npm ci
npm run build

# 2. Validate the Actor schemas
npx apify-cli validate-schema

# 3. Sign in to Apify
npx apify-cli login

# 4. Push the Actor
npx apify-cli push

# 5. In Apify Console, open the Actor, then Monetization.
#    Enable pay per event and add the event site-audited. Set your price there.
```

The event name is `site-audited`. Pricing is set in Apify Console, not in the repository.

## Which path to use

| Path | Best for | Account |
| --- | --- | --- |
| Cloudflare Worker | The public free audit and shareable reports | Cloudflare |
| npm CLI | Local audits and pull request gates | npm |
| Apify Actor | Bulk audits, datasets and pay-per-event billing | Apify |

The GitHub Action needs no extra account beyond GitHub. It runs the npm package, so publish the CLI first, then copy `cli/.github/workflows/agentready-pr.yml` into the target repository.
