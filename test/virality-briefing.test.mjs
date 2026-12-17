/**
 * Virality briefing heat formulas, keyless collectors, fail-closed freshness,
 * category coverage and per-platform subject picks. Fully offline.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  CATEGORIES,
  DEFAULT_SOURCE_WEIGHTS,
  altScore,
  broadcasterEntropy,
  classifyCategory,
  cooldownPenalty,
  evaluateAcceptance,
  freshnessProblems,
  loadSourceWeights,
  saturationPenalty,
  searchScore,
  socialScore,
  totalHeat,
  twitchScore,
  wikiZ,
} from "../scripts/briefing/heat.mjs";
import {
  PLATFORMS,
  SOURCE_URLS,
  buildPlatformPicks,
  collectBriefing,
  parseGoogleTrendsRss,
  parseHackerNews,
  parseRumbleHtml,
  parseTikTokTag,
  parseVirloHtml,
  parseWikipediaPageviews,
  parseYouTubeSearch,
  parseYouTubeSuggest,
  validateBriefing,
} from "../scripts/briefing/collect-briefing.mjs";

const NOW = Date.parse("2026-12-17T20:00:00.000Z");
const HOUR = 3_600_000;
const iso = (ms) => new Date(ms).toISOString();

function response(status, body, { json = undefined } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
    ...(json !== undefined ? { json: () => json } : {}),
  };
}

function candidate(partial) {
  return {
    topic: partial.topic,
    slug: partial.topic.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    category: partial.category,
    gaming: partial.category === "games",
    non_gaming: partial.category !== "games",
    accepted: partial.accepted ?? true,
    rejection_reasons: [],
    heat_score: 70,
    components: { S_twitch: 30, S_social: 30, S_search: 30, S_alt: 30, P_sat: 0, P_cool: 0, ...partial.components },
    evidence: partial.evidence || [],
  };
}

function validBriefing(overrides = {}) {
  const at = overrides.at || iso(NOW);
  const b = {
    version: 1,
    generated_at_utc: at,
    checked_at_utc: at,
    ok: true,
    policy: {
      free_only: true, keyless: true, no_spend: true, stale_after_hours: 6,
      min_heat: 62, fallback_min_heat: 52, min_non_twitch_sources: 2,
      min_source_score: 25, all_categories: true,
    },
    categories: [...CATEGORIES],
    source_weights: { ...DEFAULT_SOURCE_WEIGHTS },
    sources: {
      google_trends_US: {
        source: "google_trends", url: SOURCE_URLS.google_trends[0], evidence_url: SOURCE_URLS.google_trends[0],
        http_status: 200, checked_at_utc: at, ok: true, reason: null, raw: { items: 1 },
      },
    },
    candidates: [candidate({
      topic: "Chiefs vs Bills",
      category: "sports",
      evidence: [{ source: "google_trends", evidence_url: SOURCE_URLS.google_trends[0], checked_at_utc: at, http_status: 200, score: 35 }],
    })],
    platforms: Object.fromEntries(PLATFORMS.map((p) => [p, {
      platform: p.split("_")[0], format: "short", selected: null, candidates: [], checked_at_utc: at, reason: "none",
    }])),
  };
  b.platforms.youtube_shorts.selected = {
    topic: "Chiefs vs Bills", slug: "chiefs-vs-bills", category: "sports", gaming: false,
    platform_score: 60, heat_score: 70, evidence_urls: [SOURCE_URLS.google_trends[0]],
  };
  return { ...b, ...overrides };
}

test("heat formulas match briefing section 1.2 exactly", () => {
  // S_social: M_virlo = min(1, 25000/50000)*60 + 15 rising = 45; M_tt = min(25, 0.01*2500) = 25.
  const social = socialScore({
    virlo_views_per_hour: 25000, momentum_label: "rising",
    tiktok: { views: 1000, shares: 10 },
  });
  assert.equal(social.M_virlo, 45);
  assert.equal(social.M_tt, 25);
  assert.equal(social.S_social, 70);
  assert.equal(socialScore({ virlo_views_per_hour: 999999, momentum_label: "rising", tiktok: { views: 1, shares: 1 } }).S_social, 100);

  // S_search: 35 Google + 25 wiki(z=4) + 20 YT(8 hits) + 20 HN(250 pts) = 100.
  assert.equal(searchScore({ google_trends_hit: true, wiki_z: 4, yt_suggest_velocity_hits: 8, hn_points_48h: 250 }).S_search, 100);
  assert.equal(searchScore({ google_trends_hit: true }).S_search, 35);
  assert.equal(wikiZ({ views_last_24h: 600, baseline_7d_mean: 200, baseline_7d_std: 50 }), 4);

  // S_alt bands: Rumble 1M -> 40, Dailymotion 1000/h -> 30, Odysee gap -> 30.
  const alt = altScore({ rumble_views_24h: 1_000_000, dailymotion_views_last_hour: 1000, odysee_result_count_today: 3, s_twitch: 60 });
  assert.equal(alt.rumble_component, 40);
  assert.equal(alt.dailymotion_component, 30);
  assert.equal(alt.odysee_component, 30);
  assert.equal(alt.S_alt, 100);
  assert.equal(altScore({ odysee_result_count_today: 5, s_twitch: 60 }).odysee_component, 0, "5 results is not < 5");

  // H_total = max(0, 0.35*St + 0.30*Ss + 0.25*Se + 0.10*Sa - Psat - Pcool)
  const heat = totalHeat({ S_twitch: 80, S_social: 60, S_search: 40, S_alt: 20, P_sat: 7, P_cool: 0 });
  assert.equal(heat.raw, 51);
  assert.equal(heat.heat_score, 51);
  assert.equal(totalHeat({ S_twitch: 10, S_social: 10, S_search: 10, S_alt: 10, P_sat: 35 }).heat_score, 0);
  assert.equal(saturationPenalty(2), 14);
  assert.equal(saturationPenalty(9), 35);
  assert.equal(cooldownPenalty({ publishedAt: iso(NOW - 24 * HOUR), now: NOW }), 100);
  assert.equal(cooldownPenalty({ publishedAt: iso(NOW - 72 * HOUR), now: NOW }), 25);
  assert.equal(cooldownPenalty({ publishedAt: iso(NOW - 6 * 24 * HOUR), now: NOW }), 0);
});

test("S_twitch uses N48, Vp75 and broadcaster entropy; entropy is normalised", () => {
  const clips = Array.from({ length: 60 }, (_, i) => ({
    id: `c${i}`,
    broadcaster_id: `b${i % 10}`,
    views: 1000,
    duration: 30,
    width: 1920,
    height: 1080,
    created_at: iso(NOW - 10 * HOUR),
  }));
  const result = twitchScore({ clips, now: NOW });
  const expected = Math.min(100, 35 * 1 + 45 * Math.min(1, Math.log(101) / Math.log(5001)) + 20 * 1);
  assert.equal(result.N48, 60);
  assert.equal(result.Vp75, 100);
  assert.equal(result.H_b, 1);
  assert.ok(Math.abs(result.S_twitch - expected) < 0.001);
  assert.equal(broadcasterEntropy([{ broadcaster_id: "a" }, { broadcaster_id: "a" }, { broadcaster_id: "a" }, { broadcaster_id: "b" }]), 0.811278);
  assert.equal(broadcasterEntropy([{ broadcaster_id: "a" }]), 0);
  const stale = twitchScore({ clips: [{ ...clips[0], created_at: iso(NOW - 49 * HOUR), duration: 30, width: 1920, height: 1080 }], now: NOW });
  assert.equal(stale.N48, 0, "clips older than 48 h are excluded");
  const lowRes = twitchScore({ clips: [{ ...clips[0], width: 1280, height: 720 }], now: NOW });
  assert.equal(lowRes.N48, 0, "below 1080p is excluded");
});

test("weights load from state/algo-weights.json and fall back to defaults", () => {
  const root = mkdtempSync(join(tmpdir(), "heat-weights-"));
  assert.deepEqual(loadSourceWeights(root), DEFAULT_SOURCE_WEIGHTS);
  mkdirSync(join(root, "state"), { recursive: true });
  writeFileSync(join(root, "state/algo-weights.json"), JSON.stringify({ source_weights: { twitch: 0.4, social: 0.3, search: 0.2, alt: 0.1 } }));
  assert.deepEqual(loadSourceWeights(root), { twitch: 0.4, social: 0.3, search: 0.2, alt: 0.1 });
  const heat = totalHeat({ S_twitch: 100, S_social: 0, S_search: 0, S_alt: 0, weights: loadSourceWeights(root) });
  assert.equal(heat.heat_score, 40);
  writeFileSync(join(root, "state/algo-weights.json"), JSON.stringify({ source_weights: { twitch: 9, social: 0, search: 0, alt: 0 } }));
  assert.deepEqual(loadSourceWeights(root), DEFAULT_SOURCE_WEIGHTS, "invalid sum falls back");
});

test("minimum evidence gate fails closed on stale or weak evidence", () => {
  const fresh = { source: "virlo", evidence_url: "https://virlo.ai/trending", checked_at_utc: iso(NOW - HOUR), http_status: 200, score: 30 };
  const fresh2 = { source: "youtube", evidence_url: "https://www.youtube.com/results", checked_at_utc: iso(NOW - HOUR), http_status: 200, score: 25 };
  assert.equal(evaluateAcceptance({ heat_score: 62, P_sat: 0, non_twitch_sources: [fresh, fresh2], now: NOW }).accepted, true);
  assert.equal(evaluateAcceptance({ heat_score: 51.9, P_sat: 0, non_twitch_sources: [fresh, fresh2], now: NOW }).accepted, false);
  assert.equal(evaluateAcceptance({ heat_score: 52, P_sat: 7, non_twitch_sources: [fresh, fresh2], now: NOW }).accepted, true, "fallback 52 allowed at P_sat <= 7");
  assert.equal(evaluateAcceptance({ heat_score: 52, P_sat: 14, non_twitch_sources: [fresh, fresh2], now: NOW }).accepted, false);
  const stale = { ...fresh, checked_at_utc: iso(NOW - 7 * HOUR) };
  assert.equal(evaluateAcceptance({ heat_score: 65, P_sat: 0, non_twitch_sources: [stale, fresh2], now: NOW }).accepted, false);
  const non200 = { ...fresh, http_status: 403 };
  assert.equal(evaluateAcceptance({ heat_score: 65, P_sat: 0, non_twitch_sources: [non200, fresh2], now: NOW }).accepted, false);
  const lowScore = { ...fresh, score: 24 };
  assert.equal(evaluateAcceptance({ heat_score: 65, P_sat: 0, non_twitch_sources: [lowScore, fresh2], now: NOW }).accepted, false);
  const twitchOnly = [{ ...fresh, source: "twitch" }, fresh2];
  assert.equal(evaluateAcceptance({ heat_score: 65, P_sat: 0, non_twitch_sources: twitchOnly, now: NOW }).accepted, false);
  assert.match(freshnessProblems([stale], NOW)[0], /stale/);
});

test("stale briefing (> 6h) is rejected and valid briefing passes schema validation", () => {
  const good = validBriefing();
  const pass = validateBriefing(good, { now: NOW });
  assert.equal(pass.ok, true, pass.errors.map((e) => e.detail).join("; "));
  const old = validBriefing({ at: iso(NOW - 7 * HOUR) });
  const fail = validateBriefing(old, { now: NOW });
  assert.equal(fail.ok, false);
  assert.ok(fail.errors.some((e) => e.code === "STALE_SIGNAL" && /briefing is 7/.test(e.detail)));
  const bad = validBriefing({ version: 2 });
  bad.candidates[0].heat_score = 150;
  bad.platforms.youtube_shorts = null;
  const badResult = validateBriefing(bad, { now: NOW });
  assert.equal(badResult.ok, false);
  assert.ok(badResult.errors.some((e) => e.code === "SCHEMA" && /version/.test(e.detail)));
  assert.ok(badResult.errors.some((e) => /heat_score/.test(e.detail)));
  assert.ok(badResult.errors.some((e) => /platforms\.youtube_shorts/.test(e.detail)));
  const schema = JSON.parse(readFileSync(new URL("../schemas/virality-briefing.schema.json", import.meta.url), "utf8"));
  assert.equal(schema.$schema, "https://json-schema.org/draft/2020-12/schema");
  assert.match(schema.$comment, /Q1/);
  assert.ok(schema.required.includes("platforms"));
  assert.ok(schema.properties.platforms.required.includes("youtube_shorts"));
});

test("parsers keep real values and record blocked pages without inventing numbers", () => {
  const rss = `<rss><channel><item><title>Chiefs vs Bills</title><ht:approx_traffic>20,000+</ht:approx_traffic><pubDate>Wed, 17 Dec 2026 18:00:00 GMT</pubDate><ht:news_item_url>https://news.example/chiefs</ht:news_item_url></item></channel></rss>`;
  const gt = parseGoogleTrendsRss(rss, "US");
  assert.equal(gt.length, 1);
  assert.equal(gt[0].topic, "Chiefs vs Bills");
  assert.equal(gt[0].approx_traffic, 20000);
  assert.equal(gt[0].evidence_url, "https://news.example/chiefs");
  assert.equal(gt[0].pub_date_utc, "2026-12-17T18:00:00.000Z");

  const hns = parseHackerNews({ hits: [{ objectID: "42", title: "Open source AI", url: "https://example.com/ai", points: 125, num_comments: 80, created_at_i: Math.floor((NOW - 2 * HOUR) / 1000) }] }, { now: NOW });
  assert.equal(hns.length, 1);
  assert.equal(hns[0].points, 125);
  assert.equal(hns[0].points_per_hour, 62.5);
  assert.equal(parseHackerNews({ hits: [{ objectID: "x", title: "old", points: 999, created_at_i: Math.floor((NOW - 72 * HOUR) / 1000) }] }, { now: NOW }).length, 0);

  const suggest = parseYouTubeSuggest('window.google.ac(["val", [["val clips", 0], ["val update", 0]]])');
  assert.deepEqual(suggest, ["val clips", "val update"]);
  const ytHtml = `<html><script>var ytInitialData = {"contents":[{"videoRenderer":{"videoId":"abc","title":{"runs":[{"text":"Val clips"}]},"viewCountText":{"simpleText":"12,500 views"},"publishedTimeText":{"simpleText":"2 hours ago"},"lengthText":{"simpleText":"0:42"}}}]};</script></html>`;
  const yt = parseYouTubeSearch(ytHtml, { now: NOW, query: "val" });
  assert.equal(yt.ok, true);
  assert.equal(yt.items[0].video_id, "abc");
  assert.equal(yt.items[0].views, 12500);
  assert.equal(yt.items[0].is_shorts, true);

  const ttBlocked = parseTikTokTag("<html>Log in to TikTok</html>", "https://www.tiktok.com/tag/x", iso(NOW));
  assert.equal(ttBlocked.ok, false);
  assert.equal(ttBlocked.tag_view_count, null);
  assert.equal(ttBlocked.recent_video_play_counts.length, 0);
  const ttGood = parseTikTokTag('<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">{"x":{"stats":{"playCount":1000,"diggCount":10,"commentCount":5,"shareCount":10,"collectCount":2},"video":{"duration":30},"challengeInfo":{"stats":{"viewCount":50000}}}}</script>', "https://www.tiktok.com/tag/x", iso(NOW));
  assert.equal(ttGood.ok, true);
  assert.equal(ttGood.tag_view_count, 50000);
  assert.equal(ttGood.share_to_view_ratio, 0.01);
  assert.equal(ttGood.median_duration_sec, 30);

  const rumbleBlocked = parseRumbleHtml("<html><title>Just a moment...</title></html>", "https://rumble.com/browse/gaming", iso(NOW));
  assert.equal(rumbleBlocked.ok, false);
  assert.equal(rumbleBlocked.top_gaming_views_24h, null);

  const virlo = parseVirloHtml('<script id="__NEXT_DATA__" type="application/json">{"props":{"topics":[{"topic_name":"VALORANT","category":"Gaming","views_per_hour":52000,"momentum_label":"rising"}]}}</script>', "https://virlo.ai/trending", iso(NOW));
  assert.equal(virlo.length, 1);
  assert.equal(virlo[0].views_per_hour, 52000);

  const wiki = parseWikipediaPageviews({ items: [
    { timestamp: "20261209", views: 100 }, { timestamp: "20261210", views: 110 },
    { timestamp: "20261211", views: 90 }, { timestamp: "20261212", views: 105 },
    { timestamp: "20261213", views: 95 }, { timestamp: "20261214", views: 100 },
    { timestamp: "20261215", views: 100 }, { timestamp: "20261216", views: 800 },
  ] }, { now: Date.parse("2026-12-16T12:00:00Z") });
  assert.equal(wiki.ok, true);
  assert.equal(wiki.views_last_24h, 800);
  assert.ok(wiki.wiki_z > 0);
});

test("collector records blocked sources honestly and invents no metrics", async () => {
  const root = mkdtempSync(join(tmpdir(), "briefing-blocked-"));
  const fetchImpl = async () => response(403, "blocked / Cloudflare challenge / Log in");
  const briefing = await collectBriefing({ root, now: NOW, fetchImpl, write: false, timeoutMs: 500 });
  assert.equal(briefing.ok, false);
  assert.equal(briefing.accepted_candidates, 0);
  assert.equal(briefing.candidates.length, 0);
  const gt = briefing.sources.google_trends_US;
  assert.equal(gt.ok, false);
  assert.equal(gt.http_status, 403);
  assert.equal(gt.raw.items, 0);
  assert.equal(gt.raw.approx_traffic_total, 0);
  assert.match(gt.reason, /HTTP 403/);
  assert.ok(briefing.failures.some((f) => f.source === "google_trends" && f.http_status === 403));
  for (const [name, src] of Object.entries(briefing.sources)) {
    if (src.ok) continue;
    assert.ok(typeof src.reason === "string" && src.reason.length > 0, `${name} failed without reason`);
  }
  for (const platform of PLATFORMS) {
    assert.equal(briefing.platforms[platform].selected, null);
    assert.match(briefing.platforms[platform].reason, /no accepted candidate/);
  }
  assert.equal(briefing.validation.ok, true, "schema is still valid; the evidence gate, not the shape, failed");
});

test("collector covers non-gaming categories first and picks one subject per platform from own evidence", async () => {
  const root = mkdtempSync(join(tmpdir(), "briefing-all-cats-"));
  const rss = `<?xml version="1.0"?><rss><channel>
    <item><title>Chiefs vs Bills</title><ht:approx_traffic>20000+</ht:approx_traffic><pubDate>Wed, 17 Dec 2026 18:00:00 GMT</pubDate><ht:news_item_url>https://news.example/chiefs</ht:news_item_url></item>
    <item><title>Breaking news Senate election</title><ht:approx_traffic>10000+</ht:approx_traffic><pubDate>Wed, 17 Dec 2026 18:00:00 GMT</pubDate><ht:news_item_url>https://news.example/senate</ht:news_item_url></item>
    <item><title>Box office movie film</title><ht:approx_traffic>5000+</ht:approx_traffic><pubDate>Wed, 17 Dec 2026 18:00:00 GMT</pubDate><ht:news_item_url>https://news.example/movie</ht:news_item_url></item>
    <item><title>Billboard album song chart</title><ht:approx_traffic>5000+</ht:approx_traffic><pubDate>Wed, 17 Dec 2026 18:00:00 GMT</pubDate><ht:news_item_url>https://news.example/music</ht:news_item_url></item>
  </channel></rss>`;
  const virlo = '<script id="__NEXT_DATA__" type="application/json">{"props":{"topics":[{"topic_name":"VALORANT","category":"Gaming","views_per_hour":52000,"momentum_label":"rising"}]}}</script>';
  const hn = { hits: [{ objectID: "1", title: "Open source AI chip released", url: "https://example.com/ai", points: 300, num_comments: 100, created_at_i: Math.floor((NOW - 2 * HOUR) / 1000) }] };
  const fetchImpl = async (url) => {
    if (url.startsWith("https://trends.google.com/")) return response(200, rss);
    if (url.startsWith("https://virlo.ai/")) return response(200, virlo);
    if (url.startsWith("https://hn.algolia.com/")) return response(200, hn);
    return response(404, "not found");
  };
  const briefing = await collectBriefing({ root, now: NOW, fetchImpl, write: false, timeoutMs: 500 });
  const cats = new Set(briefing.candidates.map((c) => c.category));
  for (const cat of ["sports", "news", "movies_tv", "music", "games", "tech"]) {
    assert.equal(cats.has(cat), true, `missing category ${cat} in ${[...cats].join(", ")}`);
  }
  assert.ok(briefing.non_gaming_accepted > 0 || briefing.non_gaming_first === true);
  assert.ok(briefing.candidates.some((c) => c.category === "sports" && !c.gaming));
  assert.ok(briefing.candidates.some((c) => c.category === "games" && c.gaming));
  assert.deepEqual(briefing.categories, [...CATEGORIES]);
  assert.match(SOURCE_URLS.google_trends[0], /trends\.google\.com/);
  assert.ok(briefing.sources.virlo_0.ok, "Virlo SSR payload parsed");
  assert.equal(briefing.sources.hacker_news.ok, true);
  assert.ok(briefing.requests.length <= 40, "request count is bounded");
  assert.equal(briefing.platforms.tiktok.selected, null, "unaccepted candidates are never selected");

  // Per-platform own-evidence picks using a valid fresh fixture.
  const at = iso(NOW);
  const ev = (source, url) => ({ source, evidence_url: url, checked_at_utc: at, http_status: 200, score: 60 });
  const picks = buildPlatformPicks([
    candidate({
      topic: "Chiefs vs Bills", category: "sports",
      components: { S_search: 100, S_social: 20, S_twitch: 10, S_alt: 10 },
      evidence: [ev("google_trends", "https://news.example/chiefs"), ev("youtube", "https://www.youtube.com/results?search_query=chiefs")],
    }),
    candidate({
      topic: "Grammy winner album", category: "music",
      components: { S_search: 20, S_social: 100, S_twitch: 10, S_alt: 10 },
      evidence: [ev("tiktok", "https://www.tiktok.com/tag/grammy"), ev("virlo", "https://virlo.ai/trending")],
    }),
    candidate({
      topic: "VALORANT", category: "games",
      components: { S_search: 10, S_social: 10, S_twitch: 100, S_alt: 80 },
      evidence: [ev("rumble", "https://rumble.com/browse/gaming"), ev("odysee", "https://lighthouse.odysee.tv/search?s=valorant")],
    }),
    candidate({
      topic: "Deep sea discovery", category: "science",
      components: { S_search: 100, S_social: 10, S_twitch: 5, S_alt: 80 },
      evidence: [ev("odysee", "https://lighthouse.odysee.tv/search?s=deep+sea"), ev("dailymotion", "https://api.dailymotion.com/videos?search=deep+sea")],
    }),
    candidate({
      topic: "Rejected heat", category: "news", accepted: false,
      evidence: [ev("youtube", "https://www.youtube.com/results?search_query=rejected")],
    }),
  ], { now: NOW });
  assert.equal(picks.youtube_shorts.selected.topic, "Chiefs vs Bills");
  assert.equal(picks.youtube_long.selected.topic, "Chiefs vs Bills");
  assert.equal(picks.tiktok.selected.topic, "Grammy winner album", "TikTok picks its own social-leader, not gaming");
  assert.equal(picks.tiktok.gaming_leads, false);
  assert.equal(picks.rumble.selected.topic, "VALORANT", "Rumble gaming evidence leads Rumble");
  assert.equal(picks.rumble.gaming_leads, true);
  assert.equal(picks.odysee.selected.topic, "Deep sea discovery", "Odysee picks its own alt/search leader, not gaming");
  assert.equal(picks.dailymotion.selected.topic, "Deep sea discovery");
  assert.equal(picks.youtube_shorts.candidates.some((c) => c.topic === "Rejected heat"), false);
});
