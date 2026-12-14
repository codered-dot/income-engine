#!/usr/bin/env node
// Deploy the blog worker. The Cloudflare token comes from the environment.
// No file outside this pack is read, and the token is never printed.

import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const token = process.env.CLOUDFLARE_API_TOKEN || "";
const account = process.env.CLOUDFLARE_ACCOUNT_ID || "";

if (!token) {
  console.error("No Cloudflare token. Set CLOUDFLARE_API_TOKEN in the environment. CLOUDFLARE_ACCOUNT_ID is optional.");
  process.exit(1);
}

const env = { ...process.env, CLOUDFLARE_API_TOKEN: token };
if (account) env.CLOUDFLARE_ACCOUNT_ID = account;

const result = spawnSync("npx", ["--yes", "wrangler", "deploy"], {
  cwd: root,
  env,
  stdio: "inherit",
});

if (result.error) {
  console.error(`wrangler did not start: ${result.error.message}`);
  process.exit(1);
}
process.exit(result.status ?? 1);
