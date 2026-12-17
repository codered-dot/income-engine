#!/usr/bin/env bash
# Gate B G3 re-fetch. Run on/after 24 h after the first fetch (last first-run fetch 2026-12-17T09:08:50Z).
# Usage: bash recheck.sh [YYYY-MM-DD]   (default: today's UTC date)
set -euo pipefail
cd "$(dirname "$0")"
DATE="${1:-$(date -u +%F)}"
node -e '
const r = require("./run.json");
const times = r.rows.map((x) => x.fetchedAt).filter(Boolean).sort();
const last = times[times.length - 1];
const h = (Date.now() - Date.parse(last)) / 3.6e6;
if (h < 24) { console.error(`too early: ${h.toFixed(2)} h since last first-run fetch (${last}); need >= 24 h`); process.exit(1); }
console.log(`recheck allowed: ${h.toFixed(2)} h after last first-run fetch (${last})`);
'
node fetch.mjs "raw-html-recheck-$DATE" "fetch-meta-recheck-$DATE.json"
node extract.mjs "raw-html-recheck-$DATE" "fetch-meta-recheck-$DATE.json" "recheck-$DATE.json"
node compare.mjs run.json "recheck-$DATE.json" "compare-$DATE.json"
