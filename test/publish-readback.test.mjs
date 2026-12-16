import { test } from "node:test";
import assert from "node:assert/strict";

import {
  dailymotionApiBase,
  findDailymotionIdInJson,
  freshDailymotionVideo,
  isDailymotionVideoId,
  isPartnerMediaUrl,
  readBackPublished,
  readBackDailymotion,
  readBackOdysee,
  readBackRumble,
  readBackTiktok,
  readBackYoutube,
  resolveFreshDailymotionId,
  validateDailymotionPublicVideo,
  validatePublicUrl,
} from "../loop/publish-readback.mjs";

const response = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
});

const stopReason = (reason) => (err) => {
  assert.equal(err?.name, "Stop", `expected Stop, got ${err?.name}: ${err?.message}`);
  assert.equal(err?.reason, reason, `expected ${reason}, got ${err?.reason}: ${err?.message}`);
  return true;
};

test("partner/media URLs are rejected as NOT_A_PUBLIC_LINK on every platform", () => {
  const bad = [
    "https://www.dailymotion.com/partner/x6vvqeu/media/video/details",
    "https://www.dailymotion.com/partner/x6vvqeu/media/video/x8fresh1",
    "https://example.com/a/partner/x/media/y",
  ];
  for (const url of bad) assert.equal(isPartnerMediaUrl(url), true, url);
  assert.equal(isPartnerMediaUrl("https://www.dailymotion.com/video/x8fresh1"), false);

  for (const [platform, id, validUrl] of [
    ["dailymotion", "x8fresh1", "https://www.dailymotion.com/video/x8fresh1"],
    ["youtube", "dQw4w9WgXcQ", "https://www.youtube.com/watch?v=dQw4w9WgXcQ"],
    ["tiktok", "7719661786009537814", "https://www.tiktok.com/@coderedengine/video/7719661786009537814"],
    ["rumble", "v7jzfh2", "https://rumble.com/shorts/v7jzfh2"],
    ["odysee", "abc123def456", "https://odysee.com/@codered:1/test-clip:abc123def456"],
  ]) {
    assert.equal(validatePublicUrl(platform, id, validUrl), validUrl.replace(/\/+$/, ""));
    assert.throws(
      () => validatePublicUrl(platform, id, "https://www.dailymotion.com/partner/x6vvqeu/media/video/details"),
      stopReason("NOT_A_PUBLIC_LINK"),
    );
  }
});

test("Dailymotion read-back requires status published, private false and the public video URL shape", async () => {
  const good = {
    id: "x8fresh1",
    url: "https://www.dailymotion.com/video/x8fresh1",
    status: "published",
    private: false,
    created_time: 1797411600,
  };
  const ok = validateDailymotionPublicVideo(good, "x8fresh1");
  assert.equal(ok.id, "x8fresh1");
  assert.equal(ok.url, "https://www.dailymotion.com/video/x8fresh1");
  assert.equal(ok.status, "published");
  assert.equal(ok.private, false);

  assert.throws(
    () => validateDailymotionPublicVideo({ ...good, url: "https://www.dailymotion.com/partner/x6vvqeu/media/video/details" }, "x8fresh1"),
    stopReason("NOT_A_PUBLIC_LINK"),
  );
  assert.throws(
    () => validateDailymotionPublicVideo({ ...good, url: "https://www.dailymotion.com/video/x8fresh1/extra" }, "x8fresh1"),
    stopReason("NOT_A_PUBLIC_LINK"),
  );
  assert.throws(
    () => validateDailymotionPublicVideo({ ...good, status: "processing" }, "x8fresh1"),
    stopReason("READBACK_NOT_PUBLIC"),
  );
  assert.throws(
    () => validateDailymotionPublicVideo({ ...good, private: true }, "x8fresh1"),
    stopReason("READBACK_NOT_PUBLIC"),
  );
  assert.throws(
    () => validateDailymotionPublicVideo({ ...good, id: "x8other1" }, "x8fresh1"),
    stopReason("READBACK_MISMATCH"),
  );

  const seen = [];
  const rb = await readBackDailymotion("x8fresh1", {
    apiBase: "https://api.example.test",
    fetchImpl: async (url) => {
      seen.push(url);
      return response(200, good);
    },
  });
  assert.equal(rb.ok, true);
  assert.equal(rb.url, "https://www.dailymotion.com/video/x8fresh1");
  assert.equal(seen[0], "https://api.example.test/video/x8fresh1?fields=id,url,status,private,created_time");

  await assert.rejects(
    () => readBackDailymotion("x8missing", {
      fetchImpl: async () => response(404, { error: { message: "not found" } }),
    }),
    stopReason("READBACK_FAILED"),
  );
});

test("real Dailymotion id comes from upload JSON or fresh channel media, never the page URL", async () => {
  assert.equal(isDailymotionVideoId("details"), false);
  assert.equal(isDailymotionVideoId("video"), false);
  assert.equal(isDailymotionVideoId("x8fresh1"), true);
  assert.equal(findDailymotionIdInJson({ id: "details", url: "https://www.dailymotion.com/partner/x6vvqeu/media/video/details" }), null);
  assert.equal(findDailymotionIdInJson({ id: "video", title: "payload" }), null);
  assert.equal(findDailymotionIdInJson({ data: { video: { id: "x8fresh1", title: "Clip" } } }), "x8fresh1");

  const startedAt = Date.parse("2026-12-16T09:00:00Z");
  const oldCheetah = { id: "xc5f7d2", title: "Cheetah vs Leopard", created_time: Math.floor(Date.parse("2026-12-14T10:00:00Z") / 1000), status: "published", private: false };
  const fresh = { id: "x8fresh1", title: "VALORANT", created_time: Math.floor(Date.parse("2026-12-16T08:59:30Z") / 1000), status: "published", private: false };
  assert.equal(freshDailymotionVideo([oldCheetah], { startedAtMs: startedAt })?.id || null, null);
  assert.equal(freshDailymotionVideo([oldCheetah, fresh], { startedAtMs: startedAt })?.id, "x8fresh1");

  const urls = [];
  const resolved = await resolveFreshDailymotionId({
    channel: "x6vvqeu",
    startedAtMs: startedAt,
    apiBase: "https://api.example.test",
    fetchImpl: async (url) => {
      urls.push(url);
      return response(200, { list: [oldCheetah, fresh] });
    },
  });
  assert.equal(resolved.id, "x8fresh1");
  assert.match(resolved.detail, /newest fresh channel media x8fresh1/);
  assert.match(urls[0], /^https:\/\/api\.example\.test\/user\/x6vvqeu\/videos\?fields=/);

  const none = await resolveFreshDailymotionId({
    channel: "x6vvqeu",
    startedAtMs: startedAt,
    fetchImpl: async () => response(200, { list: [oldCheetah] }),
  });
  assert.equal(none.id, null);
  assert.match(none.detail, /none with a fresh created_time/);
  assert.equal(dailymotionApiBase("https://api.example.test/"), "https://api.example.test");
});

test("YouTube read-back fails an unavailable watch page and accepts an OK playable page", async () => {
  const okHtml = '<html><script>window["ytInitialPlayerResponse"] = {"playabilityStatus":{"status":"OK"},"videoDetails":{"videoId":"dQw4w9WgXcQ"}};</script></html>';
  const ok = await readBackYoutube("dQw4w9WgXcQ", {
    fetchImpl: async () => response(200, okHtml),
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.url, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  assert.equal(ok.source, "youtube public watch page playabilityStatus OK");

  const badHtml = '<html><script>{"playabilityStatus":{"status":"ERROR","reason":"Video unavailable"},"videoDetails":{"videoId":"dQw4w9WgXcQ"}}</script></html>';
  await assert.rejects(
    () => readBackYoutube("dQw4w9WgXcQ", { fetchImpl: async () => response(200, badHtml) }),
    stopReason("READBACK_NOT_PUBLIC"),
  );

  const fallback = await readBackYoutube("dQw4w9WgXcQ", {
    fetchImpl: async (url) => {
      if (url.includes("/watch")) return response(200, "<html><body>Before you continue to YouTube</body></html>");
      return response(200, { title: "Test video", author_name: "Channel" });
    },
  });
  assert.equal(fallback.ok, true);
  assert.equal(fallback.source, "youtube public oEmbed");

  const loginHtml = '<html><script>{"playabilityStatus":{"status":"LOGIN_REQUIRED"},"videoDetails":{"videoId":"dQw4w9WgXcQ"}}</script></html>';
  const loginFallback = await readBackYoutube("dQw4w9WgXcQ", {
    fetchImpl: async (url) => {
      if (url.includes("/watch")) return response(200, loginHtml);
      return response(200, { title: "Test video", author_name: "Channel", type: "video" });
    },
  });
  assert.equal(loginFallback.ok, true);
  assert.equal(loginFallback.source, "youtube public oEmbed");
  assert.match(loginFallback.note, /LOGIN_REQUIRED/);

  await assert.rejects(
    () => readBackYoutube("dQw4w9WgXcQ", {
      fetchImpl: async (url) => {
        if (url.includes("/watch")) return response(200, badHtml);
        return response(200, { title: "Test video", author_name: "Channel" });
      },
    }),
    stopReason("READBACK_NOT_PUBLIC"),
  );
});

test("TikTok read-back requires the public oEmbed to confirm the same video id", async () => {
  const url = "https://www.tiktok.com/@coderedengine/video/7719661786009537814";
  const good = { provider_name: "TikTok", embed_product_id: "7719661786009537814", title: "Clip", html: '<blockquote cite="https://www.tiktok.com/player/v1/7719661786009537814"></blockquote>' };
  const ok = await readBackTiktok("7719661786009537814", url, { fetchImpl: async () => response(200, good) });
  assert.equal(ok.ok, true);
  assert.equal(ok.id, "7719661786009537814");

  await assert.rejects(
    () => readBackTiktok("7719661786009537814", url, { fetchImpl: async () => response(200, { ...good, embed_product_id: "7719661786000000000" }) }),
    stopReason("READBACK_MISMATCH"),
  );
  await assert.rejects(
    () => readBackTiktok("7719661786009537814", url, { fetchImpl: async () => response(404, "not found") }),
    stopReason("READBACK_NOT_PUBLIC"),
  );
});

test("Odysee read-back requires the public claim page canonical to match", async () => {
  const url = "https://odysee.com/@codered:1/test-clip:abc123def456";
  const goodHtml = `<html><head><link rel="canonical" href="${url}" /></head><body>test-clip</body></html>`;
  const ok = await readBackOdysee({ id: "abc123def456", url, claimName: "test-clip" }, { fetchImpl: async () => response(200, goodHtml) });
  assert.equal(ok.ok, true);
  assert.equal(ok.url, url);

  const wrongHtml = '<html><head><link rel="canonical" href="https://odysee.com/@codered:1/other-clip:zzz999" /></head><body>test-clip</body></html>';
  await assert.rejects(
    () => readBackOdysee({ id: "abc123def456", url, claimName: "test-clip" }, { fetchImpl: async () => response(200, wrongHtml) }),
    stopReason("READBACK_MISMATCH"),
  );
});

test("Rumble read-back accepts only a publicCheck for the same id and url", async () => {
  const ok = await readBackPublished("rumble", {
    id: "v7jzfh2",
    url: "https://rumble.com/shorts/v7jzfh2",
    publicCheck: { ok: true, id: "v7jzfh2", url: "https://rumble.com/shorts/v7jzfh2", source: "public page" },
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.url, "https://rumble.com/shorts/v7jzfh2");

  await assert.rejects(
    () => readBackRumble({ id: "v7jzfh2", url: "https://rumble.com/shorts/v7jzfh2" }),
    stopReason("READBACK_FAILED"),
  );
  await assert.rejects(
    () => readBackRumble({
      id: "v7jzfh2",
      url: "https://rumble.com/shorts/v7jzfh2",
      publicCheck: { ok: true, id: "v7jzfh2", url: "https://rumble.com/v7jzfh2-other-title.html" },
    }),
    stopReason("READBACK_MISMATCH"),
  );
});

test("readBackPublished refuses an unknown platform and missing ids", async () => {
  await assert.rejects(() => readBackPublished("unknown", { id: "x" }), stopReason("READBACK_FAILED"));
  await assert.rejects(() => readBackPublished("dailymotion", { id: "" }), stopReason("NO_VIDEO_ID_AFTER_UPLOAD"));
  await assert.rejects(() => readBackPublished("tiktok", { id: "", url: "https://www.tiktok.com/@a/video/1" }), stopReason("NO_VIDEO_ID_AFTER_UPLOAD"));
});
