/**
 * Post-window readback: all eight non-Dailymotion rows must expose a public
 * link; a missing link or invalid URL is flagged, and Dailymotion is ignored.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { buildWindowReadback, mergeWindowReadback, windowReadbackExitCode } from "../loop/window-readback.mjs";
import { emptyQueue, ensureEpisodeQueue, queueKey } from "../loop/upload-queue.mjs";
import { ensureWindowRecord, setWindowRow } from "../loop/window-record.mjs";
import { ORDER } from "../loop/browser/index.mjs";

const ARK = "clip-2026-12-16-ark-survival-ascended";
const NOW = Date.parse("2026-12-17T04:41:00.000Z");

const URLS = {
  youtube: (kind) => `https://www.youtube.com/watch?v=yt-${kind}`,
  rumble: (kind) => (kind === "short" ? "https://rumble.com/shorts/v123456" : "https://rumble.com/v123457-ark.html"),
  tiktok: (kind) => `https://www.tiktok.com/@coderedengine/video/${kind === "short" ? "1234567890123456789" : "1234567890123456790"}`,
  odysee: (kind) => `https://odysee.com/@coderedengine:9/clip-ark-${kind}:abc`,
};
const IDS = {
  youtube: (kind) => `yt-${kind}`,
  rumble: (kind) => (kind === "short" ? "v123456" : "v123457"),
  tiktok: (kind) => (kind === "short" ? "1234567890123456789" : "1234567890123456790"),
  odysee: (kind) => `clip-ark-${kind}:abc`,
};

function writeQueue(root, queue) {
  mkdirSync(join(root, "loop"), { recursive: true });
  writeFileSync(join(root, "loop/upload-queue.json"), `${JSON.stringify(queue, null, 2)}\n`);
}

async function fixture({ uploaded = true, windowRows = null } = {}) {
  const root = mkdtempSync(join(tmpdir(), "window-readback-"));
  const queue = emptyQueue();
  ensureEpisodeQueue(queue, {
    episode: ARK,
    platforms: ORDER,
    videos: [{ kind: "short", sha256: "a".repeat(64) }, { kind: "long", sha256: "b".repeat(64) }],
    thumbnails: false,
  });
  for (const platform of ORDER) {
    for (const kind of ["short", "long"]) {
      const item = queue.items[queueKey(ARK, platform, kind)];
      if (platform === "dailymotion") {
        item.state = "withheld";
        item.reason = "DAILYMOTION_PAUSED";
        item.needsHuman = true;
        continue;
      }
      if (uploaded) {
        item.state = "uploaded";
        item.id = IDS[platform](kind);
        item.url = URLS[platform](kind);
        item.readBack = true;
        item.verified = true;
        item.uploadedAt = new Date(NOW).toISOString();
      }
    }
  }
  writeQueue(root, queue);
  if (uploaded || windowRows) {
    ensureWindowRecord({
      root, episode: ARK, startedAt: "2026-12-17T04:20:20.541Z",
      nextAllowedUtc: "2026-12-18T04:20:20.541Z", queue, platforms: ORDER,
      videos: [{ kind: "short" }, { kind: "long" }], now: NOW,
    });
    if (uploaded) {
      for (const platform of ["youtube", "rumble", "tiktok", "odysee"]) {
        for (const kind of ["short", "long"]) {
          setWindowRow({
            root, episode: ARK, platform, kind, state: "uploaded",
            id: IDS[platform](kind), url: URLS[platform](kind), now: NOW + 1000,
          });
        }
      }
    }
    for (const row of windowRows || []) {
      setWindowRow({ root, episode: ARK, now: NOW + 1000, ...row });
    }
  }
  return { root, queue };
}

test("all 8 non-Dailymotion rows with a public link pass; Dailymotion is not checked", async () => {
  const { root } = await fixture({ uploaded: true });
  const out = await buildWindowReadback({ root, episodes: [ARK], now: NOW + 2000 });
  const win = out.windows[ARK];
  assert.equal(win.expectedRows, 8);
  assert.equal(win.linksBack, 8);
  assert.equal(win.missingLinks, 0);
  assert.equal(win.complete, true);
  assert.deepEqual(win.misses, []);
  assert.equal(Object.keys(win.rows).length, 8);
  assert.equal("dailymotion|short" in win.rows, false, "Dailymotion stays paused and untouched");
  assert.equal(win.rows["youtube|short"].publicLink, true);
  assert.equal(win.rows["rumble|long"].url, URLS.rumble("long"));
  assert.equal(win.rows["tiktok|short"].linkCameBack, true);
  assert.equal(win.rows["odysee|long"].linkSource, "queue+window-record");
});

test("missing uploads are listed as misses and make the window incomplete", async () => {
  const rows = [];
  for (const platform of ["youtube", "rumble", "tiktok", "odysee"]) {
    for (const kind of ["short", "long"]) {
      if (platform === "tiktok" && kind === "long") {
        rows.push({ platform, kind, state: "failed", reason: "CAPTION_FIELD", detail: "caption field stayed empty" });
      } else {
        rows.push({ platform, kind, state: "uploaded", id: IDS[platform](kind), url: URLS[platform](kind) });
      }
    }
  }
  const { root } = await fixture({ uploaded: false, windowRows: rows });
  // A failed row without a public link is recorded as a miss.
  const out = await buildWindowReadback({ root, episodes: [ARK], now: NOW + 4000 });
  const win = out.windows[ARK];
  assert.equal(win.linksBack, 7);
  assert.equal(win.missingLinks, 1);
  assert.equal(win.complete, false);
  assert.deepEqual(win.misses, ["tiktok|long"]);
  assert.equal(win.rows["tiktok|long"].publicLink, false);
  assert.equal(win.rows["tiktok|long"].reason, "CAPTION_FIELD");
});

test("a partner/media URL or a row with no URL is not a public link", async () => {
  const rows = [];
  for (const platform of ["youtube", "rumble", "tiktok", "odysee"]) {
    for (const kind of ["short", "long"]) {
      if (platform === "youtube" && kind === "short") {
        rows.push({ platform, kind, state: "uploaded", id: IDS.youtube(kind), url: "https://www.youtube.com/partner/x/media/video/abc" });
      } else if (platform === "rumble" && kind === "long") {
        rows.push({ platform, kind, state: "uploaded", id: IDS.rumble(kind), url: null });
      } else {
        rows.push({ platform, kind, state: "uploaded", id: IDS[platform](kind), url: URLS[platform](kind) });
      }
    }
  }
  const { root } = await fixture({ uploaded: false, windowRows: rows });
  const out = await buildWindowReadback({ root, episodes: [ARK], now: NOW + 5000 });
  const win = out.windows[ARK];
  assert.equal(win.linksBack, 6);
  assert.equal(win.missingLinks, 2);
  assert.match(win.rows["youtube|short"].reason, /INVALID_PUBLIC_URL|not shaped|partner/i);
  assert.equal(win.rows["rumble|long"].reason, "NO_PUBLIC_URL");
});

test("a partial success exits 0; an uploaded row without a good link or zero links exits 1", async () => {
  const rowsWithOneFailure = [];
  for (const platform of ["youtube", "rumble", "tiktok", "odysee"]) {
    for (const kind of ["short", "long"]) {
      if (platform === "odysee" && kind === "short") {
        rowsWithOneFailure.push({ platform, kind, state: "failed", reason: "CLAIM_IDENTITY_MISSING", detail: "no claim id" });
      } else {
        rowsWithOneFailure.push({ platform, kind, state: "uploaded", id: IDS[platform](kind), url: URLS[platform](kind) });
      }
    }
  }
  const partialFixture = await fixture({ uploaded: false, windowRows: rowsWithOneFailure });
  const partial = await buildWindowReadback({ root: partialFixture.root, episodes: [ARK], now: NOW + 6000 });
  assert.equal(partial.windows[ARK].linksBack, 7);
  assert.deepEqual(partial.windows[ARK].unverifiedUploads, []);
  assert.equal(windowReadbackExitCode(partial.windows), 0, "a failed row that never uploaded stays reported but does not fail the partial run");

  const badRows = rowsWithOneFailure.map((row) => (row.platform === "youtube" && row.kind === "short"
    ? { ...row, url: "https://www.youtube.com/partner/x/media/video/abc" }
    : row));
  const badFixture = await fixture({ uploaded: false, windowRows: badRows });
  const bad = await buildWindowReadback({ root: badFixture.root, episodes: [ARK], now: NOW + 7000 });
  assert.deepEqual(bad.windows[ARK].unverifiedUploads, ["youtube|short"]);
  assert.equal(windowReadbackExitCode(bad.windows), 1, "an uploaded row with an invalid public link is a read-back failure");

  const noneRows = rowsWithOneFailure.map((row) => ({ platform: row.platform, kind: row.kind, state: "failed", reason: "FAILED" }));
  const noneFixture = await fixture({ uploaded: false, windowRows: noneRows });
  const none = await buildWindowReadback({ root: noneFixture.root, episodes: [ARK], now: NOW + 8000 });
  assert.equal(none.windows[ARK].linksBack, 0);
  assert.equal(windowReadbackExitCode(none.windows), 1, "zero links back with misses is a failure");
});

test("merge keeps an earlier window's readback while updating the new one", () => {
  const existing = { version: 1, updatedAt: "old", windows: { old: { episode: "old", linksBack: 8 } } };
  const fresh = { version: 1, updatedAt: "new", windows: { [ARK]: { episode: ARK, linksBack: 8 } } };
  const merged = mergeWindowReadback(existing, fresh);
  assert.equal(merged.windows.old.linksBack, 8);
  assert.equal(merged.windows[ARK].linksBack, 8);
  assert.equal(merged.updatedAt, "new");
});
