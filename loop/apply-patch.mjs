import { readFileSync, writeFileSync } from "node:fs";

function rep(path, pairs) {
  let s = readFileSync(path, "utf8");
  for (const [a, b] of pairs) {
    if (!s.includes(a)) {
      console.error(`MISSING in ${path}: ${a.slice(0, 90)}`);
      process.exit(1);
    }
    s = s.replace(a, () => b);
  }
  writeFileSync(path, s);
}

rep("loop/broadcast.mjs", [
  [
    'import { IMAGE_EXT, alreadyThere, latestEpisode, mp4Duration, pickVideos, readSeo, sha256, walk } from "./episode.mjs";',
    'import { IMAGE_EXT, latestEpisode, mp4Duration, pickVideos, readSeo, sha256, walk } from "./episode.mjs";\nimport { alreadyPublished, appendCreatedRecord, sanitizeLedger } from "./ledger-guard.mjs";',
  ],
  [
    '  const out = { episode: "", latest: false, platforms: "all", dryRun: false, allowLongUnder8: false, allowMissingVerify: false, json: false };',
    '  const out = { episode: "", latest: false, platforms: "all", kinds: "", dryRun: false, allowLongUnder8: false, allowMissingVerify: false, json: false };',
  ],
  [
    '    else if (arg.startsWith("--platforms=")) out.platforms = arg.slice(12);\n    else if (arg === "--latest") out.latest = true;',
    '    else if (arg.startsWith("--platforms=")) out.platforms = arg.slice(12);\n    else if (arg === "--kinds") out.kinds = next() || "";\n    else if (arg.startsWith("--kinds=")) out.kinds = arg.slice(8);\n    else if (arg === "--latest") out.latest = true;',
  ],
  [
    '  const ledger = await readJson(LEDGER, { records: [] });\n  ledger.records = ledger.records || [];\n  const platforms = platformsFrom(args.platforms);',
    [
      '  const rawLedger = await readJson(LEDGER, { records: [] });',
      '  const cleaned = sanitizeLedger(rawLedger);',
      '  const ledger = cleaned.ledger;',
      '  ledger.records = ledger.records || [];',
      '  const ledgerNotes = [];',
      '  if (cleaned.dropped.length) {',
      '    ledger.updatedAt = new Date().toISOString();',
      '    await writeFile(LEDGER, `${JSON.stringify(ledger, null, 2)}\\n`);',
      '    ledgerNotes.push(',
      '      `LEDGER_PRUNED ${cleaned.dropped.length} untrusted row(s): ${cleaned.dropped',
      '        .map((row) => `${row.platform || "?"} ${row.id || "(no id)"} ${String(row.sha256 || "(no hash)").slice(0, 12)}`)',
      '        .join(", ")}`,',
      '    );',
      '  }',
      '  const platforms = platformsFrom(args.platforms);',
    ].join("\n"),
  ],
  [
    '  const videos = [];\n  for (const [kind, path] of [["short", short], ["long", long]]) {',
    '  let videos = [];\n  for (const [kind, path] of [["short", short], ["long", long]]) {',
  ],
  [
    '  const warnings = [];\n\n  // The render gate.',
    '  const warnings = [...ledgerNotes];\n\n  // The render gate.',
  ],
  [
    '  const results = [];\n  const saveLedger = async () => {',
    [
      '  if (args.kinds) {',
      '    const wanted = new Set(args.kinds.split(",").map((kind) => kind.trim().toLowerCase()).filter(Boolean));',
      '    const bad = [...wanted].filter((kind) => kind !== "short" && kind !== "long");',
      '    if (bad.length) {',
      '      console.error(`KINDS_BAD ${args.kinds}: use short, long or short,long. Nothing was uploaded.`);',
      '      process.exit(2);',
      '    }',
      '    videos = videos.filter((video) => wanted.has(video.kind));',
      '    if (!videos.length) {',
      '      console.error(`KINDS_EMPTY ${args.kinds}: this episode has no such file. Nothing was uploaded.`);',
      '      process.exit(2);',
      '    }',
      '  }',
      '',
      '  const results = [];',
      '  const saveLedger = async () => {',
    ].join("\n"),
  ],
  [
    '    for (const video of videos) {\n      if (alreadyThere(ledger, video.sha256, platform)) {\n        const prior = ledger.records.find((row) => row.sha256 === video.sha256 && row.platform === platform && row.ok);\n        rows.push({ platform, kind: video.kind, ok: true, skipped: "ALREADY_PUBLISHED", url: prior?.url, id: prior?.id });\n        continue;\n      }',
    [
      '    for (const video of videos) {',
      '      const prior = alreadyPublished(ledger, video.sha256, platform);',
      '      if (prior) {',
      '        rows.push({',
      '          platform, kind: video.kind, ok: true, skipped: "ALREADY_PUBLISHED", url: prior.url, id: prior.id,',
      '          detail: `ledger hash match: ${prior.id} was read back on an earlier run`,',
      '        });',
      '        continue;',
      '      }',
    ].join("\n"),
  ],
  [
    '        const out = mod.transport === "api"\n          ? await mod.upload({ video: { path: video.path, kind: video.kind, seconds: video.seconds }, meta, knownIds: knownIdsFor() })\n          : await withPlatform(platform, (page, ctx) => mod.upload({ page, video: { path: video.path, kind: video.kind, seconds: video.seconds }, meta, box: ctx.box, knownIds: knownIdsFor() }), { box: {} });\n        if (!out?.url) throw new Stop("NO_URL", `${platform} returned no address`);',
    [
      '        const out = mod.transport === "api"',
      '          ? await mod.upload({ video: { path: video.path, kind: video.kind, seconds: video.seconds, bytes: video.bytes }, meta, knownIds: knownIdsFor() })',
      '          : await withPlatform(platform, (page, ctx) => mod.upload({ page, video: { path: video.path, kind: video.kind, seconds: video.seconds, bytes: video.bytes }, meta, box: ctx.box, knownIds: knownIdsFor() }), { box: {} });',
      '        if (!out?.url) throw new Stop("NO_URL", `${platform} returned no address`);',
      '        if (!String(out?.id || "").trim()) throw new Stop("NO_NEW_ID", `${platform} returned an address but no id; nothing was written to the ledger`);',
      '        if (out.readBack !== true) throw new Stop("NO_READBACK", `${platform} returned a link without a same-run read-back; nothing was written to the ledger`);',
    ].join("\n"),
  ],
  [
    '        const at = new Date().toISOString();\n        const row = {\n          sha256: video.sha256, platform, item: `${episodeId}-${video.kind}`, kind: video.kind,\n          id: out.id || null, url: out.url, at, ok: true, dryRun: false, duration: Number(video.seconds.toFixed(2)),\n        };\n        ledger.records.push(row);\n        await saveLedger();',
    [
      '        const at = new Date().toISOString();',
      '        const row = {',
      '          sha256: video.sha256, platform, item: `${episodeId}-${video.kind}`, kind: video.kind,',
      '          id: out.id, url: out.url, at, ok: true, dryRun: false, readBack: true,',
      '          duration: Number(video.seconds.toFixed(2)),',
      '        };',
      '        try {',
      '          appendCreatedRecord(ledger, row);',
      '        } catch (err) {',
      '          throw new Stop("LEDGER_REFUSED", String(err?.message || err));',
      '        }',
      '        await saveLedger();',
    ].join("\n"),
  ],
  [
    '          attempts: out.attempts || 1, thumb: out.thumb || null,',
    '          attempts: out.attempts || 1, thumb: out.thumb || null, readBack: true,',
  ],
  [
    '    links: ok.filter((row) => row.url && !row.skipped).map((row) => ({ platform: row.platform, kind: row.kind, url: row.url, state: row.state })),',
    '    links: ok.filter((row) => row.id && row.url && !row.skipped).map((row) => ({ platform: row.platform, kind: row.kind, url: row.url, state: row.state })),',
  ],
]);

rep("loop/browser/youtube.mjs", [
  ['    state: "public",\n    thumb,\n    evidence: `videos.insert returned ${out.id}`,', '    state: "public",\n    thumb,\n    readBack: true,\n    evidence: `videos.insert returned ${out.id}`,']
]);

rep("loop/browser/odysee.mjs", [
  ['  return {\n    id,\n    url,\n    state,\n    evidence: `new claim ${id} appeared after Publish', '  return {\n    id,\n    url,\n    state,\n    readBack: true,\n    evidence: `new claim ${id} appeared after Publish']
]);

rep("loop/browser/tiktok.mjs", [
  ['  return {\n    id,\n    url,\n    state,\n    evidence: `new video id ${id}', '  return {\n    id,\n    url,\n    state,\n    readBack: true,\n    evidence: `new video id ${id}']
]);

rep("loop/browser/rumble.mjs", [
  ['state: "published", evidence: studio.evidence };', 'state: "published", readBack: true, evidence: studio.evidence };'],
  ['state: "published", evidence: legacy.evidence };', 'state: "published", readBack: true, evidence: legacy.evidence };']
]);

rep(".github/workflows/broadcast.yml", [
  [
    '      allow_long_under_8:\n',
    '      kinds:\n        description: "empty = Short and Long; short or long to pick one"\n        default: ""\n      allow_long_under_8:\n'
  ],
  [
    '          PLATFORMS: ${{ inputs.platforms }}\n',
    '          PLATFORMS: ${{ inputs.platforms }}\n          KINDS: ${{ inputs.kinds }}\n'
  ],
  [
    '          if [ -n "$PLATFORMS" ] && [ "$PLATFORMS" != "all" ]; then ARGS="$ARGS --platforms $PLATFORMS"; fi\n',
    '          if [ -n "$PLATFORMS" ] && [ "$PLATFORMS" != "all" ]; then ARGS="$ARGS --platforms $PLATFORMS"; fi\n          if [ -n "$KINDS" ]; then ARGS="$ARGS --kinds $KINDS"; fi\n'
  ]
]);

rep("loop/browser/dailymotion.mjs", [
  [
    'import { mkdirSync, writeFileSync } from "node:fs";\nimport { join, relative } from "node:path";\nimport { SHOT_DIR, open, Retry, Stop } from "./session.mjs";\nimport { attachAny, click, dismiss, fieldLine, fillFirstField, fillText, hasFileInput, readBackUrl, waitDone, waitFileInput } from "./forms.mjs";',
    'import { mkdirSync, writeFileSync } from "node:fs";\nimport { stat } from "node:fs/promises";\nimport { basename, join, relative } from "node:path";\nimport { SHOT_DIR, open, Retry, Stop } from "./session.mjs";\nimport { attachAny, click, dismiss, fieldLine, hasFileInput, readBackUrl, waitFileInput } from "./forms.mjs";'
  ],
  [
    'const VIDEO_URL = new RegExp(`${BASE.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&")}/video/[a-zA-Z0-9]{6,}`, "g");',
    'const VIDEO_URL = new RegExp(`${BASE.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&")}/(?:partner/[^/\\\\s]+/media/)?video/[a-zA-Z0-9]{6,}`, "g");'
  ]
]);

{
  const path = "loop/browser/dailymotion.mjs";
  const s = readFileSync(path, "utf8");
  const marker = "export async function upload({ page, video, meta, box }) {";
  const i = s.indexOf(marker);
  if (i < 0) {
    console.error("dailymotion upload marker missing");
    process.exit(1);
  }
  const tail = readFileSync("loop/dm-tail.tmp", "utf8");
  writeFileSync(path, s.slice(0, i) + tail);
}

console.log("PATCH_APPLIED");
