# Publish the AgentReady Actor

This file is the full publish path for the Apify Actor. The Actor audits public sites in bulk with the shared AgentReady engine.

## Requirements

- Node.js 20 or newer
- An Apify account
- A Docker-compatible image builder for local image checks. The Apify platform builds the image again from `Dockerfile` on `push`.

## 1. Build and validate

```bash
cd agentready/actor
npm ci
npm run typecheck
npm test
npm run build
npx apify-cli validate-schema
```

`npm run build` writes `dist/main.js`. The Dockerfile copies this file, so run the build before every push.

## 2. Check the Docker image

Run this when Docker is installed:

```bash
docker build -t agentready-actor:local .
docker run --rm agentready-actor:local
```

`docker run` without an input must stop with an input error. Any other error means the image is not ready.

## 3. Push the Actor

```bash
npx apify-cli login
npx apify-cli push
```

The push uses the settings in `.actor/actor.json` and the `Dockerfile`. The Actor name is `agentready-audit`. If that name is taken, change `name` in `.actor/actor.json` before the push.

## 4. Set the price

1. Open the Actor in Apify Console.
2. Open **Monetization**.
3. Enable **Pay per event**.
4. Add the event name exactly as `site-audited`.
5. Set the price.

Event name:

```text
site-audited
```

Price placeholder: `$0.03 per audit`. Replace that number with your price in Apify Console. The code charges one `site-audited` event after each saved report. Filtered reports below `minScore` and failed audits are not charged.

## 5. Verify

1. Run the Actor with one URL.
2. Open the dataset and confirm one report item.
3. Confirm the run summary in the key-value store under `SUMMARY`.
4. Confirm the charge appears under the run's pay-per-event usage.

## Limits

- 1 to 500 URLs per run.
- Public pages only. `robots.txt` is respected.
- No login walls, no cookies, no personal data stored.
- The Actor never solves CAPTCHAs or evades bot protection.
