# Deploy AgentReady

Three deploy paths. Each one needs one account. All three use the same audit engine, so the score is identical.

## 1. Cloudflare Worker

Account: Cloudflare. The free plan is enough and does not need a card.

```bash
# 1. Install dependencies and build the engine and web app
cd agentready
npm ci
npm run build -w @agentready/core

# 2. Sign in to Cloudflare
cd web
npx wrangler login

# 3. Create the KV namespace for reports
npx wrangler kv namespace create REPORTS

# 4. Copy the "id" printed by the command into wrangler.toml
#    Replace REPLACE_WITH_KV_NAMESPACE_ID with that id.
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
npm run build -w @agentready/core
npm run build -w agentready-cli

# 2. Sign in to npm
npm login

# 3. Publish the engine first
cd core
npm publish --access public

# 4. Publish the CLI
cd ../cli
npm publish

# 5. Verify the package and the command
npm view agentready-cli version
npx agentready-cli example.com
```

The CLI package name is `agentready-cli` because the name `agentready` is already owned by an unrelated package. The binary is still named `agentready`. A global install gives the short command:

```bash
npm install -g agentready-cli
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
