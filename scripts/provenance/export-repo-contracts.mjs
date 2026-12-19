#!/usr/bin/env node
/**
 * Read-only contract & pool-telemetry exporter for the Architect.
 * Writes tmp/architect-context-pack.txt (do not commit tmp/).
 */

import fs from "node:fs";
import path from "node:path";

const CONTRACT_FILES = [
  "os/visual_audit.py",
  "scripts/gates/topic-coherence.mjs",
  "scripts/provenance/download-and-verify.mjs",
  "scripts/provenance/collect-cc-clips.mjs",
  "scripts/provenance/audit-existing-pool.mjs",
  "stream/v3-edit-runner.mjs",
  "scripts/gates/verify-pipeline-v3.mjs",
  "tests/visual-audit-and-no-loop.test.mjs",
  ".github/workflows/harvest-cc-pool.yml",
  ".github/workflows/auto.yml"
];

function summarizePool(poolPath) {
  if (!fs.existsSync(poolPath)) return `MISSING: ${poolPath}`;
  const raw = JSON.parse(fs.readFileSync(poolPath, "utf8"));
  const clips = Array.isArray(raw) ? raw : raw.clips || raw.items || [];
  const topKeys = Array.isArray(raw) ? ["<root array>"] : Object.keys(raw);

  const byTopic = {};
  for (const c of clips) {
    const t = c.topic || c.topic_id || c.topicId || "unknown";
    const creator = c.creator || c.author || c.channel || "unknown";
    if (!byTopic[t]) byTopic[t] = { count: 0, creators: new Set() };
    byTopic[t].count += 1;
    byTopic[t].creators.add(creator);
  }
  const topicSummary = Object.fromEntries(
    Object.entries(byTopic).map(([k, v]) => [
      k,
      { count: v.count, creators: v.creators.size }
    ])
  );

  const samples = clips.slice(0, 2);
  return JSON.stringify(
    {
      topLevelKeys: topKeys,
      totalClips: clips.length,
      topicSummary,
      sampleClipKeys: samples[0] ? Object.keys(samples[0]) : [],
      sampleClips: samples
    },
    null,
    2
  );
}

const out = [];
out.push("=== POOL SCHEMA & TELEMETRY (stream/pools/cc-verified-pool.json) ===");
out.push(summarizePool("stream/pools/cc-verified-pool.json"));

if (fs.existsSync("stream/pools/candidates-v2.json")) {
  const cand = JSON.parse(fs.readFileSync("stream/pools/candidates-v2.json", "utf8"));
  out.push("\n=== LIVE SOURCE PROBE SUMMARY (stream/pools/candidates-v2.json) ===");
  out.push(JSON.stringify(cand.summary, null, 2));
}

for (const rel of CONTRACT_FILES) {
  out.push(`\n=== FILE: ${rel} ===`);
  if (!fs.existsSync(rel)) {
    out.push("<MISSING>");
  } else {
    out.push(fs.readFileSync(rel, "utf8"));
  }
}

fs.mkdirSync("tmp", { recursive: true });
const outPath = path.resolve("tmp/architect-context-pack.txt");
fs.writeFileSync(outPath, out.join("\n"));
console.log(`Wrote ${outPath} (${Buffer.byteLength(out.join("\n"))} bytes)`);
