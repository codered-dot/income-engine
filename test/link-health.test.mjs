import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { LINK_HEALTH_FILE, runLinkHealth } from "../loop/link-health.mjs";
import { readUploadQueue, writeUploadQueue } from "../loop/upload-queue.mjs";

const response = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
});

function baseItem(overrides) {
  return {
    episode: "clip-health",
    platform: "youtube",
    kind: "short",
    scope: "video",
    sha256: "502c55a41ff833077dbf3f8867791bf36a5624007df359fce0ecb6cf1d175ca6",
    state: "uploaded",
    reason: null,
    detail: "uploaded",
    attempts: 1,
    uploadedAt: "2026-12-16T04:20:32.169Z",
    id: "dQw4w9WgXcQ",
    url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    readBack: true,
    verified: true,
    updatedAt: "2026-12-16T04:20:32.169Z",
    ...overrides,
  };
}

test("link health marks a dead link DEAD_LINK with the platform answer and keeps its identity", async () => {
  const root = await mkdtemp(join(tmpdir(), "link-health-"));
  try {
    const tiktokUrl = "https://www.tiktok.com/@coderedengine/video/7719661786009537814";
    await writeUploadQueue(root, {
      version: 1,
      updated_at: "2026-12-16T04:20:32.169Z",
      items: {
        "clip-health|youtube|short": baseItem({}),
        "clip-health|rumble|short": baseItem({
          platform: "rumble",
          id: "v7jzfh2",
          url: "https://rumble.com/shorts/v7jzfh2",
        }),
        "clip-health|tiktok|short": baseItem({
          platform: "tiktok",
          id: "7719661786009537814",
          url: tiktokUrl,
          uploadedAt: "2026-12-15T22:30:39.396Z",
        }),
        "clip-health|dailymotion|short": {
          episode: "clip-health",
          platform: "dailymotion",
          kind: "short",
          scope: "video",
          state: "withheld",
          reason: "DAILYMOTION_APPEAL_PAUSED",
          id: null,
          url: null,
          neverReupload: false,
        },
      },
    });
    const seen = [];
    const fetchImpl = async (url) => {
      seen.push(url);
      if (url.includes("youtube.com/watch")) {
        return response(200, '<html><script>{"playabilityStatus":{"status":"LOGIN_REQUIRED"},"videoDetails":{"videoId":"dQw4w9WgXcQ"}}</script></html>');
      }
      if (url.includes("youtube.com/oembed")) {
        return response(200, { title: "VALORANT Clips #Shorts", author_name: "Codered", type: "video" });
      }
      if (url.includes("rumble.com/api/Media/oembed")) {
        return response(200, { provider_name: "Rumble.com", title: "VALORANT Clips", author_name: "Codered", type: "video" });
      }
      if (url.includes("tiktok.com/oembed")) {
        return response(404, "not found");
      }
      throw new Error(`unexpected URL ${url}`);
    };

    const now = Date.parse("2026-12-16T06:00:00Z");
    const summary = await runLinkHealth({ root, now, fetchImpl });
    assert.equal(summary.skipped, false);
    assert.equal(summary.lastRunDate, "2026-12-16");
    assert.equal(summary.total, 3);
    assert.equal(summary.live, 2);
    assert.equal(summary.dead, 1);

    const queue = await readUploadQueue(root);
    assert.equal(queue.items["clip-health|youtube|short"].state, "uploaded");
    assert.equal(queue.items["clip-health|youtube|short"].linkHealth.state, "LIVE");
    assert.match(queue.items["clip-health|youtube|short"].linkHealth.source, /oEmbed/);
    assert.equal(queue.items["clip-health|rumble|short"].state, "uploaded");
    assert.equal(queue.items["clip-health|rumble|short"].linkHealth.state, "LIVE");

    const dead = queue.items["clip-health|tiktok|short"];
    assert.equal(dead.state, "failed");
    assert.equal(dead.reason, "DEAD_LINK");
    assert.match(dead.detail, /DEAD_LINK/);
    assert.match(dead.detail, /HTTP 404/);
    assert.match(dead.detail, /not found/);
    assert.equal(dead.needsHuman, true);
    assert.equal(dead.id, "7719661786009537814");
    assert.equal(dead.url, tiktokUrl);
    assert.equal(dead.uploadedAt, "2026-12-15T22:30:39.396Z");
    assert.equal(dead.sha256, "502c55a41ff833077dbf3f8867791bf36a5624007df359fce0ecb6cf1d175ca6");
    assert.equal(dead.linkHealth.state, "DEAD_LINK");

    const dm = queue.items["clip-health|dailymotion|short"];
    assert.equal(dm.state, "withheld");
    assert.equal(dm.id, null);
    assert.equal(dm.url, null);
    assert.equal(dm.linkHealth || null, null);
    assert.equal(seen.some((url) => /dailymotion/.test(url)), false);

    const state = JSON.parse(await readFile(join(root, LINK_HEALTH_FILE), "utf8"));
    assert.equal(state.lastRunDate, "2026-12-16");
    assert.equal(state.live, 2);
    assert.equal(state.dead, 1);

    const calls = seen.length;
    const second = await runLinkHealth({ root, now: now + 60_000, fetchImpl });
    assert.equal(second.skipped, true);
    assert.equal(second.reason, "ALREADY_CHECKED_TODAY");
    assert.equal(seen.length, calls);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("link health dry-run reports results without changing the queue or state file", async () => {
  const root = await mkdtemp(join(tmpdir(), "link-health-dry-"));
  try {
    await writeUploadQueue(root, {
      version: 1,
      updated_at: "2026-12-16T04:20:32.169Z",
      items: { "clip-dry|tiktok|short": baseItem({ platform: "tiktok", id: "1", url: "https://www.tiktok.com/@a/video/1" }) },
    });
    const fetchImpl = async () => response(404, "gone");
    const now = Date.parse("2026-12-16T06:00:00Z");
    const summary = await runLinkHealth({ root, now, fetchImpl, dryRun: true });
    assert.equal(summary.dryRun, true);
    assert.equal(summary.dead, 1);
    const queue = await readUploadQueue(root);
    assert.equal(queue.items["clip-dry|tiktok|short"].state, "uploaded");
    await assert.rejects(() => readFile(join(root, LINK_HEALTH_FILE), "utf8"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
