import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  checkG1, checkG2, checkG3, checkG4, checkG5, checkG6, checkG9,
  runPipelineGate, deriveCropGeometry, watermarkMetadataViolations, assSafeZoneViolations,
  Q10_PLATFORM_FLOORS, Q5_LONG_RELEASE_ASSET_MAX_BYTES, Q5_SHORT_RELEASE_ASSET_MAX_BYTES,
  Q13_MIN_KEYFRAME_HAMMING, Q14_MAX_CLIPS_PER_BROADCASTER,
} from "../scripts/gates/verify-pipeline.mjs";
import {
  checkDailymotionUnpause, verifyDailymotionUnpauseProof, episodeStreakSha256,
  DM_ME_URL, DM_FILE_UPLOAD_URL, DM_TRENDING_URL, PROOF_RELATIVE_PATH,
} from "../scripts/gates/verify-dailymotion-unpause.mjs";

const NOW = Date.UTC(2026, 11, 17, 20, 0, 0);
const ISO = new Date(NOW - 600000).toISOString();
const PLATFORMS = ["youtube_shorts", "youtube_long", "tiktok", "rumble", "odysee", "dailymotion"];
const FLOORS = { youtube_shorts: 52, youtube_long: 52, tiktok: 52, rumble: 35, odysee: 32, dailymotion: 35 };

function evidence(source_name, source_url = "https://example.test/evidence") {
  return {
    source_name, evidence_url: source_url, checked_at_utc: ISO, http_status: 200, normalized_score: 60, raw_metrics: {},
  };
}

function makeQ1Briefing(overrides = {}) {
  const globalEvidence = [
    evidence("virlo", "https://virlo.ai/trending"),
    evidence("google_trends", "https://trends.google.com/trending"),
    evidence("wikipedia", "https://wikimedia.org/api/rest_v1/pageviews"),
    evidence("hacker_news", "https://hn.algolia.com/api/v1/search_by_date"),
  ];
  const platformBriefings = {};
  for (const platform of PLATFORMS) {
    const heat = platform === "dailymotion" ? 40 : 60;
    const ev = [evidence(["virlo", "tiktok_web", "rumble", "odysee", "dailymotion"][PLATFORMS.indexOf(platform) % 5], `https://example.test/${platform}`)];
    const candidate = {
      subject_id: "516575", subject_name: "VALORANT", subject_slug: "valorant", category: "games",
      heat_score: heat, sub_scores: { s_twitch: 60, s_social: 50, s_search: 55, s_alt: 40 },
      penalties: { p_saturation: 0, p_cooldown: 0 }, pool_clean_count: 88, accepted: true, rejection_reasons: [], evidence: ev,
    };
    platformBriefings[platform] = {
      platform,
      upload_enabled: platform !== "dailymotion",
      category: "Gaming",
      checked_at_utc: ISO,
      timestamps: { collected_at_utc: ISO, fresh_until_utc: new Date(NOW + 5 * 3600000).toISOString(), max_age_hours: 6 },
      http_status: 200,
      heat_score: heat,
      weights: { source_weights: { w_twitch: 0.35, w_social: 0.30, w_search: 0.25, w_alt: 0.10 }, signal_weights: {} },
      candidates: [candidate],
      evidence: ev,
      selected_subject: {
        subject_id: "516575", subject_name: "VALORANT", subject_slug: "valorant", heat_score: heat,
        platform_trend_supported: true,
      },
      playbook: {
        format: platform.endsWith("long") ? "long_16_9" : platform.endsWith("shorts") ? "short_9_16" : "dual",
        target_duration_s: platform.endsWith("long") ? 576 : 40,
        max_title_chars: 100, min_title_chars: 20, hashtag_min: 1, hashtag_max: 5, banned_tags: [],
        post_window_utc: "15:00-17:00",
        loops: { seamless_loop_enabled: true, loop_bridge_window_s: 0.45, target_rewatch_multiplier: 1.15, end_to_start_audio_crossfade_ms: 180 },
      },
    };
  }
  const shortClipIds = Array.from({ length: 22 }, (_, i) => `s${i + 1}`);
  const longClipIds = Array.from({ length: 54 }, (_, i) => `l${i + 1}`);
  return {
    schema_version: "2026.12.2",
    run_meta: {
      episode_id: "ep_20261217_2000_valorant", checked_at_utc: ISO,
      fresh_until_utc: new Date(NOW + 5 * 3600000).toISOString(), max_evidence_age_hours: 6,
      pipeline_mode: "standard", operating_model: "hybrid_platform_gated_master",
    },
    weights: { w_twitch: 0.35, w_social: 0.30, w_search: 0.25, w_alt: 0.10, updated_at_utc: ISO },
    global_evidence_sources: globalEvidence,
    platform_briefings: platformBriefings,
    master_broadcast_decision: {
      game_id: "516575", game_name: "VALORANT", game_slug: "valorant", genre: "Shooter",
      narrative_angle: "patch_meta_forensics", short_archetype: "patch_bug_expose", long_archetype: "4_act_meta_evolution",
      heat_score: 60, enabled_target_platforms: ["youtube_shorts", "youtube_long", "tiktok", "rumble", "odysee"],
      skipped_platforms: [{ platform: "dailymotion", reason: "paused until proof" }],
      pass_evidence_gate: true, rejection_reasons: [],
    },
    clip_allocation_plan: {
      pool_size: 88, distinct_broadcasters: 16, max_clips_per_broadcaster: 11, max_clip_age_hours: 48,
      short_clip_ids: shortClipIds, long_clip_ids: longClipIds, disjoint_verified: true, cc_by_sa_verified: true,
    },
    anti_template_fingerprint: {
      lut_id: "high_contrast_cobalt", caption_palette_id: "white_cyan_impact", synth_key: "F_minor", synth_bpm: 132,
      hook_cut_pattern_id: "countdown_flash_3cut", tuple_hash: "a".repeat(64), recent_5_hashes: [],
    },
    pre_publish_gates: {
      required_thresholds: {
        short_duration_min_s: 36.0, short_duration_max_s: 45.0, short_clip_count: 22, long_duration_min_s: 540.0,
        long_clip_count: 54, long_min_bitrate_bps: 8000000, short_min_bitrate_bps: 6000000,
        long_max_release_bytes: 1610612736, hook_window_s: 3.0, hook_min_cuts: 3, caption_min_words: 1,
        caption_max_words: 4, short_caption_y_min: 1080, short_caption_y_max: 1320, long_caption_y_min: 860,
        long_caption_y_max: 960, lufs_min: -15.5, lufs_max: -12.5, true_peak_max_db: -1.0,
        min_dhash_hamming: 8, min_crop_area_ratio: 0.65, webcam_crop_verified: true,
      },
    },
    ...overrides,
  };
}

const MASK64 = (1n << 64n) - 1n;
function hammingBig(a, b) {
  let x = a ^ b; let c = 0;
  while (x) { x &= x - 1n; c += 1; }
  return c;
}
function hex64(n) { return n.toString(16).padStart(16, "0"); }
function makeHashSet(count) {
  let seed = 0x9e3779b97f4a7c15n;
  const next = () => {
    seed ^= (seed << 13n) & MASK64;
    seed ^= seed >> 7n;
    seed ^= (seed << 17n) & MASK64;
    seed &= MASK64;
    return seed;
  };
  const keyframes = [];
  while (keyframes.length < count) {
    const c = next();
    if (keyframes.every((k) => hammingBig(k, c) >= 12)) keyframes.push(c);
  }
  return keyframes.map((k) => ({
    keyframe: hex64(k), entry: hex64(next()), mid: hex64(next()), exit: hex64(next()),
    _keyframeBig: k,
  }));
}

function makePool(hashes = makeHashSet(88)) {
  const keys = [
    ...Array.from({ length: 22 }, (_, i) => `s${i + 1}`),
    ...Array.from({ length: 54 }, (_, i) => `l${i + 1}`),
    ...Array.from({ length: 12 }, (_, i) => `extra${i + 1}`),
  ];
  return {
    clips: keys.map((key, i) => {
      const b = i % 16;
      return {
        key, clip_id: key, title: `Clean gameplay clip ${i}`, creator: `creator_${b}`,
        broadcaster_id: `b${b}`, broadcaster_name: `creator_${b}`,
        width: 1920, height: 1080, vod_id: `vod-${i % 40}`, vod_offset_s: (i % 40) * 20,
        keyframe_dhash_hex: hashes[i].keyframe, entry_dhash_hex: hashes[i].entry,
        mid_dhash_hex: hashes[i].mid, exit_dhash_hex: hashes[i].exit,
        safe_crop_rect_16_9: { x: 0, y: 0, w: 1920, h: 1080 },
        safe_crop_rect_9_16: { x: 656, y: 0, w: 608, h: 1080 },
        crop_area_ratio_16_9: 1.0, crop_area_ratio_9_16: 1.0,
        static_corner_box_detected: false, watermark_suspect_corners: [],
      };
    }),
  };
}

function writeEpisode({ shortKeys = null, longKeys = null, pool = null } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "vgate-"));
  const sk = shortKeys || Array.from({ length: 22 }, (_, i) => `s${i + 1}`);
  const lk = longKeys || Array.from({ length: 54 }, (_, i) => `l${i + 1}`);
  const mk = (kind, keys) => ({
    version: 1, episodeId: "ep", kind, aspect: kind === "short" ? "9:16" : "16:9",
    segments: keys.map((key, i) => ({
      index: i + 1, start: i, seconds: 1, clip: key, clipsUsed: [key],
      left: { clipKey: key, key, start: i * 10, end: i * 10 + 1, creator: `creator_${i % 16}` },
      source_start: i * 10, source_span: 1, source_end: i * 10 + 1,
    })),
  });
  writeFileSync(join(dir, "cut-short.json"), JSON.stringify(mk("short", sk)));
  writeFileSync(join(dir, "cut-long.json"), JSON.stringify(mk("long", lk)));
  writeFileSync(join(dir, "seo.json"), JSON.stringify({ slug: "ep", game: "Test", chapters: [1, 2, 3, 4, 5].map((i) => ({ start: (i - 1) * 100, title: `Ch ${i}` })) }));
  const cards = (n) => Array.from({ length: n }, (_, i) => ({ text: i === 0 ? "BIG REVEAL" : "CLIP " + (i + 1), start: i, end: i + 1 }));
  writeFileSync(join(dir, "report.json"), JSON.stringify({
    text: {
      short: { caption_cards: cards(4), layout: { caption_box: { x: 90, y: 1120, w: 790, h: 160 } } },
      long: { caption_cards: cards(4), layout: { caption_box: { x: 180, y: 860, w: 1560, h: 100 } } },
    },
    audio: { score_short: { rms: 0.2 }, score_long: { rms: 0.2 } },
  }));
  writeFileSync(join(dir, "record.json"), JSON.stringify({
    files: { short: join(dir, "ep-short.mp4"), long: join(dir, "ep-long.mp4") },
    anti_template_fingerprint: {
      lut_id: "high_contrast_cobalt", caption_palette_id: "white_cyan_impact", synth_key: "F_minor",
      synth_bpm: 132, hook_cut_pattern_id: "countdown_flash_3cut",
    },
  }));
  const poolObj = pool || makePool();
  const poolPath = join(dir, "pool.json");
  writeFileSync(poolPath, JSON.stringify(poolObj));
  const briefingPath = join(dir, "briefing.json");
  writeFileSync(briefingPath, JSON.stringify(makeQ1Briefing()));
  return { dir, poolPath, briefingPath, pool: poolObj };
}

test("G1 accepts fresh Q1 briefing and applies Q10 hybrid floors/dispatch", () => {
  const g = checkG1({ briefing: makeQ1Briefing(), now: NOW, root: process.cwd() });
  assert.equal(g.ok, true, g.failures.join("; "));
  assert.deepEqual(g.details.platforms_dispatch_enabled, ["youtube_shorts", "youtube_long", "tiktok", "rumble", "odysee"]);
  assert.deepEqual(Q10_PLATFORM_FLOORS, FLOORS);
});

test("G1 rejects stale briefing, missing global sources, and SKIP_NO_PLATFORM_TREND", () => {
  const stale = makeQ1Briefing();
  stale.run_meta.checked_at_utc = new Date(NOW - 7 * 3600000).toISOString();
  stale.global_evidence_sources = stale.global_evidence_sources.map((e) => ({ ...e, checked_at_utc: new Date(NOW - 7 * 3600000).toISOString() }));
  assert.equal(checkG1({ briefing: stale, now: NOW, root: process.cwd() }).ok, false);

  const fewSources = makeQ1Briefing();
  fewSources.global_evidence_sources = fewSources.global_evidence_sources.slice(0, 3);
  const few = checkG1({ briefing: fewSources, now: NOW, root: process.cwd() });
  assert.equal(few.ok, false);
  assert.match(few.failures.join("; "), /global_evidence_sources 3 < 4|fresh free global/);

  const noEnabled = makeQ1Briefing();
  for (const p of Object.values(noEnabled.platform_briefings)) p.upload_enabled = false;
  const skip = checkG1({ briefing: noEnabled, now: NOW, root: process.cwd() });
  assert.equal(skip.ok, false);
  assert.match(skip.failures.join("; "), /SKIP_NO_PLATFORM_TREND/);
});

test("G2 rejects shared clip keys and overlapping VOD intervals", () => {
  const longKeys = [...Array.from({ length: 53 }, (_, i) => `l${i + 1}`), "s4"];
  const { dir } = writeEpisode({ longKeys });
  const g = checkG2({ episodeDir: dir, pool: makePool(), options: {} });
  assert.equal(g.ok, false);
  assert.match(g.failures.join("; "), /shared clip ids|repeated clip id/);

  const { dir: dir2 } = writeEpisode();
  const cs = { segments: [{ clip: "x", source_start: 0, source_end: 6, left: { clipKey: "x", start: 0, end: 6 } }] };
  const cl = { segments: [{ clip: "x", source_start: 5, source_end: 8, left: { clipKey: "x", start: 5, end: 8 } }] };
  writeFileSync(join(dir2, "cut-short.json"), JSON.stringify(cs));
  writeFileSync(join(dir2, "cut-long.json"), JSON.stringify(cl));
  const g2 = checkG2({ episodeDir: dir2, pool: makePool(), options: {} });
  assert.equal(g2.ok, false);
  assert.match(g2.failures.join("; "), /vod interval overlap/);
});

test("G2 passes 76 disjoint cuts with 2850 keyframe pairs >= Hamming 8", () => {
  const { dir, pool } = writeEpisode();
  const g = checkG2({ episodeDir: dir, pool, options: {} });
  assert.equal(g.ok, true, g.failures.join("; "));
  assert.equal(g.details.dhash_pairs_checked, 2850);
  assert.equal(g.details.dhash_needed, 76);
  assert.ok(g.details.dhash_min_hamming >= Q13_MIN_KEYFRAME_HAMMING);
});

test("G2 enforces Q13 tiebreaker for Hamming 8..11 pairs (vod separation + entry/mid/exit mean >= 10)", () => {
  const hashes = makeHashSet(88);
  const pool = makePool(hashes);
  const a = pool.clips[0];
  const b = pool.clips[22]; // l1
  const aBig = BigInt(`0x${a.keyframe_dhash_hex}`);
  const others = pool.clips.filter((c) => c.key !== a.key && c.key !== b.key).map((c) => BigInt(`0x${c.keyframe_dhash_hex}`));
  let mask = null;
  let seed = 0xabcdef123456789n;
  for (let tries = 0; tries < 20000; tries += 1) {
    seed = (seed * 6364136223846793005n + 1442695040888963407n) & MASK64;
    let m = seed & 0x1ffn;
    if (m === 0n) m = 0x1ffn;
    if (hammingBig(aBig, aBig ^ m) !== 9) continue;
    const cand = aBig ^ m;
    if (others.every((o) => hammingBig(o, cand) >= 8 && hammingBig(o, o) === 0)) {
      const okAll = pool.clips.filter((c) => c.key !== a.key && c.key !== b.key).every((c) => {
        const v = BigInt(`0x${c.keyframe_dhash_hex}`);
        return hammingBig(v, cand) >= 8;
      });
      if (okAll) { mask = m; break; }
    }
  }
  assert.ok(mask !== null, "found a 9-bit mask keeping all other pairs >= 8");
  b.keyframe_dhash_hex = hex64(aBig ^ mask);
  // Same vod_id and offset < 15 s and identical 4-point hashes => tiebreaker fails.
  b.vod_id = a.vod_id;
  b.vod_offset_s = a.vod_offset_s + 5;
  b.entry_dhash_hex = a.entry_dhash_hex;
  b.mid_dhash_hex = a.mid_dhash_hex;
  b.exit_dhash_hex = a.exit_dhash_hex;
  const { dir } = writeEpisode({ pool });
  const bad = checkG2({ episodeDir: dir, pool, options: {} });
  assert.equal(bad.ok, false);
  assert.match(bad.failures.join("; "), /fails Q13 tiebreaker/);

  // Different vod_id and mean entry/mid/exit hamming >= 10 => tiebreaker passes.
  b.vod_id = "vod-separate";
  b.vod_offset_s = 9999;
  const flip = (hex) => hex64(BigInt(`0x${hex}`) ^ 0xffffffffffff0000n);
  b.entry_dhash_hex = flip(a.entry_dhash_hex);
  b.mid_dhash_hex = flip(a.mid_dhash_hex);
  b.exit_dhash_hex = flip(a.exit_dhash_hex);
  const good = checkG2({ episodeDir: dir, pool, options: {} });
  assert.equal(good.ok, true, good.failures.join("; "));
  assert.equal(good.details.tiebreak_pairs, 1);
});

test("G3 enforces cap 11, >=12 broadcasters, aspect-normalized crop ratios, and geometry fallback", () => {
  const { dir, pool } = writeEpisode();
  const ok = checkG3({ episodeDir: dir, pool, briefing: makeQ1Briefing() });
  assert.equal(ok.ok, true, ok.failures.join("; "));
  assert.equal(ok.details.max_clips_per_broadcaster <= Q14_MAX_CLIPS_PER_BROADCASTER, true);

  const badPool = { clips: Array.from({ length: 8 }, (_, i) => ({ key: `k${i}`, creator: "same", title: `t${i}`, width: 1920, height: 1080 })) };
  const bad = checkG3({ episodeDir: dir, pool: badPool, briefing: makeQ1Briefing() });
  assert.equal(bad.ok, false);
  assert.match(bad.failures.join("; "), /distinct broadcasters|ERR_POOL_TOO_SMALL/);

  // Aspect-normalized 9:16 ratio: 608x1080 from 1920x1080 is 1.0 of max inscribed 9:16 rect, not 0.3167.
  const geom = deriveCropGeometry({ width: 1920, height: 1080, safe_crop_rect_16_9: { x: 0, y: 0, w: 1920, h: 1080 }, safe_crop_rect_9_16: { x: 656, y: 0, w: 608, h: 1080 } });
  assert.equal(geom.crop_area_ratio_16_9, 1);
  assert.equal(geom.crop_area_ratio_9_16, 1);
  const fallback = deriveCropGeometry({ width: 1920, height: 1080 });
  assert.equal(fallback.crop_area_ratio_16_9, 1);
  assert.equal(fallback.crop_area_ratio_9_16, 1);
  assert.equal(fallback.rect_9_16.w, 608);
  const tiny = deriveCropGeometry({ width: 1920, height: 1080, safe_crop_rect_9_16: { x: 0, y: 0, w: 300, h: 540 } });
  assert.equal(tiny.crop_area_ratio_9_16 < 0.65, true);
});

test("G4 enforces Q3 rotation: >=3 attrs + bpm diff >=6 vs t-1, >=2 vs t-2..5, tuple cooldown 10", () => {
  const root = mkdtempSync(join(tmpdir(), "vgate-g4-"));
  mkdirSync(join(root, "state"), { recursive: true });
  const dir = mkdtempSync(join(tmpdir(), "vgate-g4-ep-"));
  const attr = (lut_id, caption_palette_id, synth_key, hook_cut_pattern_id, synth_bpm) => ({ lut_id, caption_palette_id, synth_key, hook_cut_pattern_id, synth_bpm });
  const history = {
    version: 1,
    episodes: [{
      episode_id: "ep_prev", published_at_utc: new Date(NOW - 86400000).toISOString(),
      anti_template_fingerprint: attr("teal_amber_crisp", "yellow_red_alert", "A_minor", "split_compare_3cut", 144),
    }],
  };
  writeFileSync(join(root, "state/episode-history.json"), JSON.stringify(history));
  writeFileSync(join(dir, "seo.json"), JSON.stringify({ slug: "current", chapters: [1, 2, 3, 4, 5].map((i) => ({ start: i, title: `C${i}` })) }));
  writeFileSync(join(dir, "report.json"), JSON.stringify({}));
  writeFileSync(join(dir, "record.json"), JSON.stringify({
    anti_template_fingerprint: { ...attr("high_contrast_cobalt", "white_cyan_impact", "F_minor", "countdown_flash_3cut", 132), tuple_hash: "b".repeat(64) },
  }));
  const ok = checkG4({ root, episodeDir: dir, now: NOW });
  assert.equal(ok.ok, true, ok.failures.join("; "));
  assert.equal(ok.details.diff_from_last, 4);
  assert.equal(ok.details.bpm_diff_from_last, 12);

  history.episodes[0].anti_template_fingerprint = { ...attr("high_contrast_cobalt", "white_cyan_impact", "F_minor", "countdown_flash_3cut", 138), tuple_hash: "c".repeat(64) };
  writeFileSync(join(root, "state/episode-history.json"), JSON.stringify(history));
  const bad = checkG4({ root, episodeDir: dir, now: NOW });
  assert.equal(bad.ok, false);
  assert.match(bad.failures.join("; "), /differs in 0\/4 attrs|bpm diff|tuple/);
});

test("G5 rejects 5-word caption cue; requires exactly 5 chapters and passes clean cards", () => {
  const { dir } = writeEpisode();
  const ok = checkG5({ episodeDir: dir });
  assert.equal(ok.ok, true, ok.failures.join("; "));
  const rep = JSON.parse(readFileSync(join(dir, "report.json"), "utf8"));
  rep.text.short.caption_cards[0].text = "THIS IS FIVE WORDS HERE";
  writeFileSync(join(dir, "report.json"), JSON.stringify(rep));
  const bad = checkG5({ episodeDir: dir });
  assert.equal(bad.ok, false);
  assert.match(bad.failures.join("; "), /words outside 1-4/);
  const seo = JSON.parse(readFileSync(join(dir, "seo.json"), "utf8"));
  seo.chapters = seo.chapters.slice(0, 4);
  writeFileSync(join(dir, "seo.json"), JSON.stringify(seo));
  const badChapters = checkG5({ episodeDir: dir });
  assert.match(badChapters.failures.join("; "), /long chapter markers 4 != 5/);
});

test("G6 enforces bitrate, Q5 release caps, and Q9 576 +/-2 s canonical Long (618 only with enabled arm)", () => {
  const { dir } = writeEpisode();
  for (const f of ["ep-short.mp4", "ep-long.mp4"]) writeFileSync(join(dir, f), "x");
  const probe = (durLong, durShort = 40, bitLong = 9, bitShort = 8.5) => (file) => file.endsWith("short.mp4")
    ? { width: 1080, height: 1920, fps: 30, duration: durShort, bitrateMbps: bitShort, freezeHits: 0 }
    : { width: 1920, height: 1080, fps: 30, duration: durLong, bitrateMbps: bitLong, freezeHits: 0 };
  assert.equal(checkG6({ episodeDir: dir, slug: "ep", options: { mediaProbe: probe(576) } }).ok, true);
  const lowLong = checkG6({ episodeDir: dir, slug: "ep", options: { mediaProbe: probe(576, 40, 1.3) } });
  assert.equal(lowLong.ok, false);
  assert.match(lowLong.failures.join("; "), /long bitrate 1.3 Mbps < 8 Mbps/);
  const badDur = checkG6({ episodeDir: dir, slug: "ep", options: { mediaProbe: probe(555) } });
  assert.equal(badDur.ok, false);
  assert.match(badDur.failures.join("; "), /long duration 555s outside canonical 576s/);
  const stretchOff = checkG6({ episodeDir: dir, slug: "ep", options: { mediaProbe: probe(618) } });
  assert.equal(stretchOff.ok, false);
  const stretchOn = checkG6({ episodeDir: dir, slug: "ep", options: { mediaProbe: probe(618), banditArm: "avd_stretch_618s" } });
  assert.equal(stretchOn.ok, true, stretchOn.failures.join("; "));
  assert.equal(Q5_LONG_RELEASE_ASSET_MAX_BYTES, 1610612736);
  assert.equal(Q5_SHORT_RELEASE_ASSET_MAX_BYTES, 64 * 1024 * 1024);
});

test("G9 enforces Q6 bounds, Q8 metadata regex, cropdetect tolerance, ASS AST and static watermark probe", () => {
  const { dir, pool } = writeEpisode();
  for (const f of ["ep-short.mp4", "ep-long.mp4"]) writeFileSync(join(dir, f), "x");
  const full = (file) => file.endsWith("short.mp4") ? { x: 0, y: 0, w: 1080, h: 1920 } : { x: 0, y: 0, w: 1920, h: 1080 };
  const mediaProbe = (file) => file.endsWith("short.mp4")
    ? { width: 1080, height: 1920, duration: 40 }
    : { width: 1920, height: 1080, duration: 576 };
  const ok = checkG9({ episodeDir: dir, slug: "ep", pool, options: { mediaProbe, cropProbe: full, watermarkProbe: () => false } });
  assert.equal(ok.ok, true, ok.failures.join("; "));

  const badMeta = makePool();
  badMeta.clips[0].title = "Best TikTok repost ever";
  const meta = checkG9({ episodeDir: dir, slug: "ep", pool: badMeta, options: { mediaProbe, cropProbe: full, watermarkProbe: () => false } });
  assert.equal(meta.ok, false);
  assert.match(meta.failures.join("; "), /metadata title matches banned watermark\/repost pattern/);

  const rep = JSON.parse(readFileSync(join(dir, "report.json"), "utf8"));
  rep.text.short.layout.caption_box = { x: 90, y: 1300, w: 790, h: 160 };
  writeFileSync(join(dir, "report.json"), JSON.stringify(rep));
  const badBox = checkG9({ episodeDir: dir, slug: "ep", pool, options: { mediaProbe, cropProbe: full, watermarkProbe: () => false } });
  assert.equal(badBox.ok, false);
  assert.match(badBox.failures.join("; "), /outside Q6 bounds/);

  const cropSmall = (file) => file.endsWith("short.mp4") ? { x: 0, y: 0, w: 1000, h: 1900 } : { x: 0, y: 0, w: 1920, h: 1080 };
  const badCrop = checkG9({ episodeDir: dir, slug: "ep", pool, options: { mediaProbe, cropProbe: cropSmall, watermarkProbe: () => false } });
  assert.equal(badCrop.ok, false);
  assert.match(badCrop.failures.join("; "), /black border|cropdetect/);

  const trig = checkG9({ episodeDir: dir, slug: "ep", pool, options: { mediaProbe, cropProbe: full, watermarkProbe: () => true } });
  assert.equal(trig.ok, false);
  assert.match(trig.failures.join("; "), /static corner watermark detected/);

  assert.ok(watermarkMetadataViolations([{ key: "c", title: "clip @someuser", tags: ["repost"] }]).length >= 2);
  assert.equal(watermarkMetadataViolations([{ key: "c", title: "Clean VALORANT clutch", url: "https://clips.twitch.tv/clean", broadcaster_name: "creator" }]).length, 0);
  const assGood = `[Script Info]\nPlayResX: 1080\nPlayResY: 1920\n[V4+ Styles]\nStyle: Body,DejaVu Sans,70,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,3,0,2,90,200,640,2\n[Events]\nDialogue: 0,0:00:00.00,0:00:01.00,Body,,0,0,0,,{\\an5\\pos(485,1200)}ZERO MARGIN`;
  assert.deepEqual(assSafeZoneViolations(assGood, "short"), []);
  const assBad = assGood.replace("\\pos(485,1200)", "\\pos(485,1500)");
  assert.ok(assSafeZoneViolations(assBad, "short").length >= 1);
});

test("pre-render stage passes G1-G5 on a complete compliant Q1 fixture", async () => {
  const { dir, poolPath, briefingPath } = writeEpisode();
  const result = await runPipelineGate({
    stage: "pre-render", root: process.cwd(), episodeDir: dir, briefingPath, poolPath, now: NOW,
  });
  assert.equal(result.gates_run, 5);
  assert.equal(result.ok, true, result.failures.join("; "));
});

test("pre-render stage fails closed when briefing is missing", async () => {
  const { dir, poolPath } = writeEpisode();
  const result = await runPipelineGate({ stage: "pre-render", root: process.cwd(), episodeDir: dir, briefingPath: join(dir, "missing.json"), poolPath, now: NOW });
  assert.equal(result.ok, false);
  assert.match(result.failures[0], /^G1:/);
});

test("Q11 Dailymotion unpause proof: three gates pass only with clean 10-episode streak, API 200, and trending >= 50", async () => {
  const root = mkdtempSync(join(tmpdir(), "dm-unpause-"));
  mkdirSync(join(root, "state"), { recursive: true });
  const episodes = Array.from({ length: 10 }, (_, i) => ({
    episode_id: `ep_yt_long_${i}`, platform: "youtube", kind: "long",
    published_at_utc: new Date(NOW - (20 - i) * 86400000).toISOString(),
    averageViewPercentage: 0.55, reused_or_inauthentic_warnings: 0,
  }));
  writeFileSync(join(root, "state/episode-history.json"), JSON.stringify({ version: 1, episodes }));
  writeFileSync(join(root, "state/channel-health.json"), JSON.stringify({ platforms: { youtube_long: { reused_or_inauthentic_warnings: 0 } } }));
  const env = { DAILYMOTION_ACCESS_TOKEN: "test-token" };
  const fetchImpl = async (url) => {
    if (url === DM_ME_URL) return { ok: true, status: 200, text: async () => JSON.stringify({ id: "x6vvqeu", status: "ok", limits: {} }) };
    if (url === DM_FILE_UPLOAD_URL) return { ok: true, status: 200, text: async () => JSON.stringify({ upload_url: "https://upload.dm.test/file" }) };
    if (url === DM_TRENDING_URL) return { ok: true, status: 200, text: async () => JSON.stringify({ list: Array.from({ length: 10 }, (_, i) => ({ id: `v${i}`, views_last_hour: i === 3 ? 75 : 10 })) }) };
    return { ok: false, status: 404, text: async () => "{}" };
  };
  const res = await checkDailymotionUnpause({ root, env, fetchImpl, now: NOW });
  assert.equal(res.unpause_approved, true, res.failures.join("; "));
  assert.equal(res.gates.gate_1_yt_retention_and_clean_streak.episodes_checked, 10);
  assert.equal(res.gates.gate_2_dm_api_upload_preflight.upload_url_valid, true);
  assert.equal(res.gates.gate_3_dm_topic_demand.max_views_last_hour_top10, 75);

  const proofFile = join(root, PROOF_RELATIVE_PATH);
  writeFileSync(proofFile, JSON.stringify({
    schema_version: "2026.12.1", unpause_approved: true, verified_at_utc: new Date(NOW).toISOString(),
    episode_streak_sha256: res.episode_streak_sha256, gates: res.gates,
  }));
  const proof = verifyDailymotionUnpauseProof({ root, now: NOW + 3600000 });
  assert.equal(proof.ok, true, proof.failures.join("; "));
  assert.equal(proof.episode_streak_sha256, episodeStreakSha256({
    episodeHistory: { episodes }, channelHealth: { platforms: { youtube_long: { reused_or_inauthentic_warnings: 0 } } },
  }));
  // Stale proof (> 24 h) and mismatched streak fail closed.
  assert.equal(verifyDailymotionUnpauseProof({ root, now: NOW + 25 * 3600000 }).ok, false);
  writeFileSync(join(root, "state/episode-history.json"), JSON.stringify({ version: 1, episodes: episodes.slice(1) }));
  assert.equal(verifyDailymotionUnpauseProof({ root, now: NOW }).ok, false);

  // Gate failures: missing token, 403 partner lock, low trending views, warnings > 0.
  const noToken = await checkDailymotionUnpause({ root, env: {}, fetchImpl, now: NOW });
  assert.equal(noToken.unpause_approved, false);
  assert.match(noToken.failures.join("; "), /DAILYMOTION_ACCESS_TOKEN missing/);
  const lockedFetch = async (url) => {
    if (url === DM_ME_URL) return { ok: false, status: 403, text: async () => "{}" };
    if (url === DM_FILE_UPLOAD_URL) return { ok: false, status: 403, text: async () => "{}" };
    return { ok: true, status: 200, text: async () => JSON.stringify({ list: Array.from({ length: 10 }, () => ({ views_last_hour: 5 })) }) };
  };
  writeFileSync(join(root, "state/episode-history.json"), JSON.stringify({ version: 1, episodes }));
  const locked = await checkDailymotionUnpause({ root, env, fetchImpl: lockedFetch, now: NOW });
  assert.equal(locked.unpause_approved, false);
  assert.match(locked.failures.join("; "), /partner lock/);
  const warned = JSON.parse(JSON.stringify(episodes));
  warned[9].reused_or_inauthentic_warnings = 1;
  writeFileSync(join(root, "state/episode-history.json"), JSON.stringify({ version: 1, episodes: warned }));
  const gate1Fail = await checkDailymotionUnpause({ root, env, fetchImpl, now: NOW });
  assert.equal(gate1Fail.unpause_approved, false);
  assert.match(gate1Fail.failures.join("; "), /reused_or_inauthentic_warnings/);
});
