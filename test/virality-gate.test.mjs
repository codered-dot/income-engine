import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkG1, checkG2, checkG3, checkG5, checkG6, runPipelineGate } from "../scripts/gates/verify-pipeline.mjs";

const NOW = Date.UTC(2026, 11, 17, 20, 0, 0);
const ISO = new Date(NOW - 600000).toISOString();
const CATEGORIES = ["games", "news", "sports", "entertainment", "tech", "viral_moments", "seasonal", "movies_tv", "music", "lifestyle", "weird_funny", "science", "animals"];
const PLATFORMS = ["youtube_shorts", "youtube_long", "tiktok", "rumble", "odysee", "dailymotion"];

function makeBriefing(overrides = {}) {
  const candidates = [
    {
      topic: "Winter storm rescue", slug: "winter-storm-rescue", category: "news", gaming: false, non_gaming: true,
      heat_score: 71.5, components: { S_twitch: 0, S_social: 40, S_search: 80, S_alt: 50, P_sat: 0, P_cool: 0 },
      evidence: [
        { source: "google_trends", evidence_url: "https://trends.google.com/trending/rss?geo=US", checked_at_utc: ISO, http_status: 200, score: 80 },
        { source: "hacker_news", evidence_url: "https://hn.algolia.com/api/v1/search_by_date", checked_at_utc: ISO, http_status: 200, score: 50 },
      ],
      accepted: true, rejection_reasons: [],
    },
    {
      topic: "Patch 2.4 bug", slug: "patch-bug", category: "games", gaming: true, non_gaming: false,
      heat_score: 64, components: { S_twitch: 50, S_social: 50, S_search: 50, S_alt: 30, P_sat: 0, P_cool: 0 },
      evidence: [
        { source: "virlo", evidence_url: "https://virlo.ai/trending", checked_at_utc: ISO, http_status: 200, score: 50 },
        { source: "youtube", evidence_url: "https://www.youtube.com/results?search_query=patch", checked_at_utc: ISO, http_status: 200, score: 40 },
      ],
      accepted: true, rejection_reasons: [],
    },
  ];
  const platforms = {};
  for (const platform of PLATFORMS) {
    platforms[platform] = {
      platform, format: platform.endsWith("_long") ? "long" : platform.endsWith("_shorts") ? "short" : "short_and_long",
      selected: { topic: "Winter storm rescue", slug: "winter-storm-rescue", category: "news", platform_score: 80, heat_score: 71.5 },
      candidates: candidates.map((c) => ({ ...c, eligible: true, heat_score: c.heat_score })),
      checked_at_utc: ISO,
    };
  }
  return {
    version: 1, generated_at_utc: ISO, checked_at_utc: ISO, day: "2026-12-17", ok: true,
    policy: { free_only: true, keyless: true, no_spend: true, stale_after_hours: 6, min_heat: 62, fallback_min_heat: 52, min_non_twitch_sources: 2, min_source_score: 25, all_categories: true },
    categories: CATEGORIES,
    source_weights: { twitch: 0.35, social: 0.3, search: 0.25, alt: 0.1 },
    sources: {
      google_trends: { source: "google_trends", url: "https://trends.google.com/trending/rss?geo=US", evidence_url: "https://trends.google.com/trending/rss?geo=US", http_status: 200, checked_at_utc: ISO, ok: true, reason: null, raw: {} },
    },
    candidates,
    platforms,
    ...overrides,
  };
}

const HASHES = ["0000000000000000", "ffff0000ffff0000", "0000ffff0000ffff", "ffffffff00000000", "00000000ffffffff", "ff00ff00ff00ff00", "00ff00ff00ff00ff", "aaaaaaaaaaaaaaaa"];

function writeEpisode({ shortKeys = ["s1", "s2", "s3", "s4"], longKeys = ["l1", "l2", "l3", "l4"], poolClips = null } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "vgate-"));
  const mk = (kind, keys) => ({
    version: 1, episodeId: "ep", kind, aspect: kind === "short" ? "9:16" : "16:9",
    segments: keys.map((key, i) => ({
      index: i + 1, start: i, seconds: 1, clip: key, clipsUsed: [key],
      left: { clipKey: key, key, start: i * 10, end: i * 10 + 1, creator: `creator_${key}` },
      source_start: i * 10, source_span: 1, source_end: i * 10 + 1,
    })),
  });
  writeFileSync(join(dir, "cut-short.json"), JSON.stringify(mk("short", shortKeys)));
  writeFileSync(join(dir, "cut-long.json"), JSON.stringify(mk("long", longKeys)));
  writeFileSync(join(dir, "seo.json"), JSON.stringify({ slug: "ep", game: "Test", chapters: [1, 2, 3, 4].map((i) => ({ start: (i - 1) * 100, title: `Ch ${i}` })) }));
  const cards = (n) => Array.from({ length: n }, (_, i) => ({ text: i === 0 ? "BIG REVEAL" : "CLIP " + (i + 1), start: i, end: i + 1 }));
  writeFileSync(join(dir, "report.json"), JSON.stringify({
    text: { short: { caption_cards: cards(4) }, long: { caption_cards: cards(4) } },
    audio: { score_short: { rms: 0.2 }, score_long: { rms: 0.2 } },
  }));
  writeFileSync(join(dir, "record.json"), JSON.stringify({ files: { short: join(dir, "ep-short.mp4"), long: join(dir, "ep-long.mp4") } }));
  const clips = poolClips || Array.from({ length: 12 }, (_, i) => ({
    key: i < 4 ? `s${i + 1}` : i < 8 ? `l${i - 3}` : `extra${i}`,
    creator: `creator_${i}`, title: `Clip ${i}`, width: 1920, height: 1080,
    safe_crop_rect: { area_ratio: 0.8 },
  }));
  const poolPath = join(dir, "pool.json");
  writeFileSync(poolPath, JSON.stringify({ clips }));
  const briefingPath = join(dir, "briefing.json");
  writeFileSync(briefingPath, JSON.stringify(makeBriefing()));
  return { dir, poolPath, briefingPath };
}

test("G1 accepts fresh non-gaming briefing with evidence quorum", () => {
  const g = checkG1({ briefing: makeBriefing(), now: NOW, root: process.cwd() });
  assert.equal(g.ok, true, g.failures.join("; "));
});

test("G1 rejects stale briefing and gaming-only briefing", () => {
  const stale = makeBriefing({ checked_at_utc: new Date(NOW - 7 * 3600000).toISOString() });
  assert.equal(checkG1({ briefing: stale, now: NOW, root: process.cwd() }).ok, false);
  const onlyGaming = makeBriefing();
  onlyGaming.candidates = [onlyGaming.candidates[1]];
  assert.equal(checkG1({ briefing: onlyGaming, now: NOW, root: process.cwd() }).ok, false);
});

test("G2 rejects shared clip keys and overlapping VOD intervals", () => {
  const { dir } = writeEpisode({ longKeys: ["s4", "l2", "l3", "l4"] });
  const briefing = makeBriefing();
  const g = checkG2({ episodeDir: dir, pool: { clips: [] }, options: { dhashFor: () => "0" } });
  assert.equal(g.ok, false);
  assert.match(g.failures.join("; "), /shared clip ids|repeated clip id/);
  const { dir: dir2 } = writeEpisode();
  const cl = JSON.parse(JSON.stringify({ segments: [{ source_start: 5, source_end: 8 }] }));
  // same key overlapping source window
  const cs = JSON.parse(JSON.stringify({ segments: [{ clip: "x", source_start: 0, source_end: 6, left: { clipKey: "x", start: 0, end: 6 } }] }));
  const cl2 = JSON.parse(JSON.stringify({ segments: [{ clip: "x", source_start: 5, source_end: 8, left: { clipKey: "x", start: 5, end: 8 } }] }));
  writeFileSync(join(dir2, "cut-short.json"), JSON.stringify(cs));
  writeFileSync(join(dir2, "cut-long.json"), JSON.stringify(cl2));
  const g2 = checkG2({ episodeDir: dir2, pool: { clips: [] }, options: { dhashFor: () => "0" } });
  assert.equal(g2.ok, false);
  assert.match(g2.failures.join("; "), /vod interval overlap/);
});

test("G2 passes disjoint unique cuts with injected dHash values", () => {
  const { dir, poolPath } = writeEpisode();
  const pool = await_read(poolPath);
  let i = 0;
  const g = checkG2({ episodeDir: dir, pool, options: { dhashFor: () => HASHES[i++ % HASHES.length] } });
  assert.equal(g.failures.filter((f) => /dHash|shared|repeated|overlap/.test(f)).length, 0, g.failures.join("; "));
});

function await_read(path) {
  return JSON.parse(readFileSyncSync(path, "utf8"));
}
import { readFileSync as readFileSyncSync } from "node:fs";

test("G3 rejects fewer than 10 broadcasters and missing safe crop rects", () => {
  const { dir } = writeEpisode();
  const pool = { clips: Array.from({ length: 8 }, (_, i) => ({ key: `k${i}`, creator: "same", title: `t${i}`, width: 1920, height: 1080 })) };
  const g = checkG3({ episodeDir: dir, pool, briefing: makeBriefing() });
  assert.equal(g.ok, false);
  assert.match(g.failures.join("; "), /distinct broadcasters|clips > 6|safe_crop_rect/);
});

test("G5 rejects 5-word caption cue and passes clean cards", () => {
  const { dir } = writeEpisode();
  const ok = checkG5({ episodeDir: dir });
  assert.equal(ok.ok, true, ok.failures.join("; "));
  const rep = await_read(join(dir, "report.json"));
  rep.text.short.caption_cards[0].text = "THIS IS FIVE WORDS HERE";
  writeFileSync(join(dir, "report.json"), JSON.stringify(rep));
  const bad = checkG5({ episodeDir: dir });
  assert.equal(bad.ok, false);
  assert.match(bad.failures.join("; "), /words outside 1-4/);
});

test("G6 enforces long bitrate >= 8 Mbps and short duration 36-45s", () => {
  const { dir, poolPath } = writeEpisode();
  for (const f of ["ep-short.mp4", "ep-long.mp4"]) writeFileSync(join(dir, f), "x");
  const good = (file) => file.endsWith("short.mp4")
    ? { width: 1080, height: 1920, fps: 30, duration: 40, bitrateMbps: 8.5, freezeHits: 0 }
    : { width: 1920, height: 1080, fps: 30, duration: 576, bitrateMbps: 9, freezeHits: 0 };
  assert.equal(checkG6({ episodeDir: dir, slug: "ep", options: { mediaProbe: good } }).ok, true);
  const lowLong = (file) => file.endsWith("short.mp4")
    ? { width: 1080, height: 1920, fps: 30, duration: 40, bitrateMbps: 8.5, freezeHits: 0 }
    : { width: 1920, height: 1080, fps: 30, duration: 576, bitrateMbps: 1.3, freezeHits: 0 };
  const bad = checkG6({ episodeDir: dir, slug: "ep", options: { mediaProbe: lowLong } });
  assert.equal(bad.ok, false);
  assert.match(bad.failures.join("; "), /long bitrate 1.3 Mbps < 8 Mbps/);
});

test("pre-render stage passes G1-G5 on a complete compliant fixture", async () => {
  const { dir, poolPath, briefingPath } = writeEpisode();
  let i = 0;
  const result = await runPipelineGate({
    stage: "pre-render", root: process.cwd(), episodeDir: dir, briefingPath, poolPath, now: NOW,
    options: { dhashFor: () => HASHES[i++ % HASHES.length] },
    dhashFor: () => HASHES[i++ % HASHES.length],
  });
  assert.equal(result.gates_run, 5);
  assert.equal(result.ok, true, result.failures.join("; "));
});

test("pre-render stage fails closed when briefing is missing", async () => {
  const { dir, poolPath } = writeEpisode();
  const result = await runPipelineGate({ stage: "pre-render", root: process.cwd(), episodeDir: dir, briefingPath: join(dir, "missing.json"), poolPath, now: NOW, dhashFor: () => "0000000000000000" });
  assert.equal(result.ok, false);
  assert.match(result.failures[0], /^G1:/);
});
