#!/usr/bin/env bash
# Build, gate and deploy the blog from inside this pack.
#
# The Cloudflare token is read from CLOUDFLARE_API_TOKEN by wrangler itself. It
# is never printed by this script. CLOUDFLARE_ACCOUNT_ID is optional; wrangler
# uses the account the token belongs to.
set -euo pipefail
cd "$(dirname "$0")"

if [ -z "${CLOUDFLARE_API_TOKEN:-}" ]; then
  echo "Set CLOUDFLARE_API_TOKEN first, then run this script again."
  echo "The token is a secret: do not put it in a file or a command line."
  exit 1
fi

echo "1/4 npm ci"
npm ci

echo "2/4 npm run build"
npm run build

echo "3/4 npm run gate"
npm run gate

echo "4/4 npx wrangler deploy"
npx wrangler deploy
