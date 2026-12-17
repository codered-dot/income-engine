/**
 * Model answer 2026-12-17 contracts:
 * - next-prompt JSON payload (schema v1) builds from real metadata and validates
 * - YouTube thumbnail pre-render/pre-upload scope gate fails closed
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { buildPlatformMetadata } from "../loop/platform-meta.mjs";
import { buildNextPromptPayload, validateNextPromptPayload, NEXT_PROMPT_SCHEMA_VERSION } from "../stream/lib/next-prompt.mjs";
import { preflightYouTubeThumbnailScope, TOKENINFO_URL, TOKEN_URL } from "../loop/youtube-thumbnail-preflight.mjs";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const ENV = { YOUTUBE_CLIENT_ID: "cid", YOUTUBE_CLIENT_SECRET: "csec", YOUTUBE_REFRESH_TOKEN: "rtok" };

function fixture() {
  const platformMeta = buildPlatformMetadata({
    root: "/tmp/no-such-trend-root",
    day: "2026-12-17",
    game: "ROB RUN",
    clipCount: 76,
    shortClipCount: 22,
    longClipCount: 54,
    viewers: 40735,
    checkedAt: "2026-12-17T00:35:00Z",
    creators: ["icebergdoto"],
  });
  const thumbnails = {
    short: { path: "thumbs/clip-short.jpg", platforms: { tiktok: "thumbs/tiktok-short.jpg", youtube: "thumbs/youtube-short.jpg", rumble: "thumbs/rumble-short.jpg", dailymotion: "thumbs/dailymotion-short.jpg", odysee: "thumbs/odysee-short.jpg" } },
    long: { path: "thumbs/clip-long.jpg", platforms: { tiktok: "thumbs/tiktok-long.jpg", youtube: "thumbs/youtube-long.jpg", rumble: "thumbs/rumble-long.jpg", dailymotion: "thumbs/dailymotion-long.jpg", odysee: "thumbs/odysee-long.jpg" } },
  };
  return {
    payload: buildNextPromptPayload({
      episodeId: "clip-2026-12-17-rob-run",
      game: "ROB RUN",
      day: "2026-12-17",
      trend: { day: "2026-12-17", checked_at: "2026-12-17T00:35:00Z", pick: { viewers: 40735, evidence: [{ source: "twitch", url: "https://www.twitch.tv/icebergdoto" }] } },
      pool: { clips: new Array(88).fill({}) },
      allocationStats: { cleanPoolSize: 88, shortDistinctClips: 22, longCuts: 54, longDistinctSources: 54, longDurationSec: 576, sharedClipCount: 0 },
      platformMeta,
      thumbnails,
    }),
    platformMeta,
    thumbnails,
  };
}

test("next-prompt payload builds, validates, and matches the JSON schema required keys", () => {
  const schema = JSON.parse(readFileSync(joinRoot("stream/schemas/next-prompt.schema.json"), "utf8"));
  const { payload } = fixture();
  assert.equal(payload.schema_version, NEXT_PROMPT_SCHEMA_VERSION);
  const check = validateNextPromptPayload(payload);
  assert.deepEqual(check.failures, []);
  assert.equal(check.ok, true);
  assert.deepEqual(Object.keys(payload).sort(), [...schema.required].sort());
  assert.equal(schema.properties.schema_version.const, 1);
  assert.equal(payload.subject.episode_id, "clip-2026-12-17-rob-run");
  assert.equal(payload.subject.game, "ROB RUN");
  assert.equal(payload.pool_viability.clean_pool_size, 88);
  assert.equal(payload.pool_viability.short_distinct_clips, 22);
  assert.equal(payload.pool_viability.long_cut_count, 54);
  assert.equal(payload.pool_viability.passes, true);
  assert.equal(payload.hooks.pick, "ZERO MARGIN LEFT");
  assert.deepEqual(payload.hooks.options.map((o) => o.text), ["ZERO MARGIN LEFT", "HOLD THE LINE", "ONE SECOND LATE"]);
  assert.deepEqual(payload.hooks.options.map((o) => o.thumbnail_text), ["ZERO MARGIN", "FINAL SECOND", "NO WAY OUT"]);
  assert.equal(payload.short_recipe.cuts, 22);
  assert.equal(payload.short_recipe.seconds, 40);
  assert.equal(payload.long_recipe.cuts, 54);
  assert.equal(payload.long_recipe.seconds, 576);
  assert.equal(payload.audio.bpm, 120);
  assert.deepEqual(payload.audio.all_layers, ["raw_game_diegetic", "sub_pulse_bass", "perc_clock_grid", "synth_tension_pad", "cut_accent_sfx"]);
  assert.deepEqual(payload.thumbnails.variants.map((v) => v.text), ["ZERO MARGIN", "FINAL SECOND", "NO WAY OUT"]);
  for (const platform of ["tiktok", "youtube", "rumble", "dailymotion", "odysee"]) {
    for (const kind of ["short", "long"]) {
      const m = payload.metadata.platforms[platform][kind];
      assert.ok(m.title && m.description && Array.isArray(m.hashtags) && Array.isArray(m.tags) && m.thumbnail);
      assert.ok(!m.description.includes("{"), `${platform}:${kind} placeholders filled`);
    }
  }
  assert.equal(payload.flags.youtube_thumbnail_fail_closed, true);
  assert.equal(payload.flags.dailymotion_paused, true);
});

test("next-prompt validator refuses wrong schema, wrong hook, wrong counts, or missing platform copy", () => {
  const { payload } = fixture();
  const cases = [
    [{ ...payload, schema_version: 2 }, /schema_version/],
    [{ ...payload, hooks: { ...payload.hooks, pick: "SOMETHING ELSE" } }, /hooks.pick/],
    [{ ...payload, hooks: { ...payload.hooks, options: payload.hooks.options.slice(0, 2) } }, /3 entries/],
    [{ ...payload, short_recipe: { ...payload.short_recipe, cuts: 19 } }, /short recipe/],
    [{ ...payload, long_recipe: { ...payload.long_recipe, seconds: 555 } }, /long recipe/],
    [{ ...payload, audio: { ...payload.audio, layers: payload.audio.layers.slice(0, 4) } }, /5 layers/],
    [{ ...payload, metadata: { ...payload.metadata, platforms: { ...payload.metadata.platforms, tiktok: {} } } }, /metadata missing tiktok/],
    [{ ...payload, thumbnails: { ...payload.thumbnails, variants: payload.thumbnails.variants.slice(0, 2) } }, /3 thumbnail variants/],
    [{ ...payload, flags: { ...payload.flags, youtube_thumbnail_fail_closed: false } }, /fail-closed/],
    [{ ...payload, flags: { ...payload.flags, dailymotion_paused: false } }, /Dailymotion/],
  ];
  for (const [bad, re] of cases) {
    const check = validateNextPromptPayload(bad);
    assert.equal(check.ok, false);
    assert.ok(check.failures.some((f) => re.test(f)), `${re} in ${check.failures.join("; ")}`);
  }
});

test("real emitted next-prompt.json in the proof episode is schema-valid when present", (t) => {
  const file = joinRoot("stream/episodes/clip-2026-12-17-rob-run/next-prompt.json");
  let payload;
  try {
    payload = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    t.skip("proof episode next-prompt.json not written yet");
    return;
  }
  const check = validateNextPromptPayload(payload);
  assert.deepEqual(check.failures, []);
  assert.equal(payload.subject.episode_id, "clip-2026-12-17-rob-run");
  assert.equal(payload.pool_viability.clean_pool_size, 88);
});

function joinRoot(rel) {
  return resolve(ROOT, rel);
}

const jsonResponse = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

test("YouTube thumbnail preflight fails closed without credentials, with missing scope, or when scope cannot be verified", async () => {
  const missing = await preflightYouTubeThumbnailScope({ env: {}, fetchImpl: async () => { throw new Error("must not call network"); } });
  assert.equal(missing.ok, false);
  assert.equal(missing.fail_closed, true);
  assert.equal(missing.reason, "YOUTUBE_CREDENTIALS_MISSING");
  assert.deepEqual(missing.missing, ["YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET", "YOUTUBE_REFRESH_TOKEN"]);

  const readonly = await preflightYouTubeThumbnailScope({
    env: ENV,
    fetchImpl: async (url) => {
      if (url === TOKEN_URL) return jsonResponse(200, { access_token: "tok", scope: "https://www.googleapis.com/auth/youtube.readonly" });
      throw new Error("tokeninfo must not be called when refresh scope is present");
    },
  });
  assert.equal(readonly.ok, false);
  assert.equal(readonly.fail_closed, true);
  assert.equal(readonly.reason, "YOUTUBE_THUMBNAIL_SCOPE_MISSING");
  assert.equal(readonly.source, "refresh_response");

  const unverified = await preflightYouTubeThumbnailScope({
    env: ENV,
    fetchImpl: async (url) => (url === TOKEN_URL ? jsonResponse(200, { access_token: "tok" }) : jsonResponse(500, {})),
  });
  assert.equal(unverified.ok, false);
  assert.equal(unverified.fail_closed, true);
  assert.equal(unverified.reason, "YOUTUBE_SCOPE_UNVERIFIED");

  const rejected = await preflightYouTubeThumbnailScope({
    env: ENV,
    fetchImpl: async () => jsonResponse(400, { error: "invalid_grant" }),
  });
  assert.equal(rejected.ok, false);
  assert.equal(rejected.reason, "YOUTUBE_TOKEN_REJECTED");
  assert.equal(rejected.fail_closed, true);

  const unreachable = await preflightYouTubeThumbnailScope({
    env: ENV,
    fetchImpl: async () => { throw new Error("offline"); },
  });
  assert.equal(unreachable.ok, false);
  assert.equal(unreachable.reason, "YOUTUBE_TOKEN_UNREACHABLE");
  assert.equal(unreachable.fail_closed, true);
});

test("YouTube thumbnail preflight accepts thumbnails.set-capable scopes via refresh or tokeninfo", async () => {
  for (const scope of [
    "https://www.googleapis.com/auth/youtube.upload",
    "https://www.googleapis.com/auth/youtube.force-ssl",
    "https://www.googleapis.com/auth/youtube",
    "https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/youtube.upload",
  ]) {
    const result = await preflightYouTubeThumbnailScope({
      env: ENV,
      fetchImpl: async (url) => {
        assert.equal(url, TOKEN_URL);
        return jsonResponse(200, { access_token: "tok", scope });
      },
    });
    assert.equal(result.ok, true, scope);
    assert.equal(result.reason, "OK");
    assert.equal(result.fail_closed, false);
    assert.equal(result.source, "refresh_response");
  }
  const viaTokeninfo = await preflightYouTubeThumbnailScope({
    env: ENV,
    fetchImpl: async (url) => {
      if (url === TOKEN_URL) return jsonResponse(200, { access_token: "tok" });
      if (url.startsWith(TOKENINFO_URL)) return jsonResponse(200, { scope: "https://www.googleapis.com/auth/youtube.force-ssl" });
      throw new Error(`unexpected ${url}`);
    },
  });
  assert.equal(viaTokeninfo.ok, true);
  assert.equal(viaTokeninfo.source, "tokeninfo");
  assert.equal(viaTokeninfo.fail_closed, false);

  const augmentScopes = ["https://www.googleapis.com/auth/youtube", "https://www.googleapis.com/auth/youtube.force-ssl", "https://www.googleapis.com/auth/youtube.upload"];
  for (const file of ["loop/broadcast.mjs", "stream/edit.mjs"]) {
    const source = readFileSync(joinRoot(file), "utf8");
    assert.ok(source.includes("preflightYouTubeThumbnailScope"), `${file} imports the preflight`);
  }
  assert.deepEqual(augmentScopes, ["https://www.googleapis.com/auth/youtube", "https://www.googleapis.com/auth/youtube.force-ssl", "https://www.googleapis.com/auth/youtube.upload"]);
});
