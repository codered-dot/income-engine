/**
 * The Rumble handoff pack, proved without Rumble.
 *
 * Rumble issues no token to us and takes no upload from a runner, so the upload
 * is a browser step. These tests check the only part that can be checked here:
 * that a Short which passes the gate leaves a pack with every field the form
 * asks for, that the pack is refused when a field is missing, and that a later
 * browser upload is written into the same ledger, so the file is never sent
 * twice. Nothing here touches the network, YouTube or Rumble.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { buildRumblePack, fitTags, fitTitle, categoriesFor } from "../loop/rumble-pack.mjs";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const GATE = join(ROOT, "loop", "gate.mjs");
const RECORD = join(ROOT, "loop", "rumble-record.mjs");

const EPISODE = "2026-12-14-coral-reef";
const TITLE = "Coral reef: 5 facts in 30 seconds";
const QUERY = "Coral reef";
const CLIP = "https://commons.wikimedia.org/wiki/File:Coral_reef.webm";
const LICENCE_URL = "https://creativecommons.org/licenses/by/4.0/";

/** An episode folder the gate accepts, plus a poster for the cover. */
function episodeFolder() {
  const dir = mkdtempSync(join(tmpdir(), "rumble-test-"));
  const episode = join(dir, EPISODE);
  execFileSync("mkdir", ["-p", episode]);
  const clip = join(dir, "clip.mp4");
  writeFileSync(clip, Buffer.alloc(8192, 3));

  writeFileSync(
    join(episode, "credits.txt"),
    [
      "FOOTAGE - 1 clips",
      `Coral reef clip — Jane Doe — CC BY 4.0 — ${CLIP} — ${LICENCE_URL}`,
      "",
      'Fact text: Wikipedia, "Coral reef".',
      "Clips were trimmed, cropped to the frame and colour graded. No music.",
      "Licence for this video: CC BY-SA 4.0",
      "",
    ].join("\n"),
  );
  writeFileSync(
    join(episode, "description.txt"),
    [
      `TITLE: ${TITLE}`,
      "",
      "DESCRIPTION:",
      "A coral reef is a ridge of rock in the sea, built by colonies of tiny animals.",
      `Coral reef clip — Jane Doe — CC BY 4.0 — ${CLIP} — ${LICENCE_URL}`,
      "Clips trimmed and graded. Facts: Wikipedia. This video is CC BY-SA 4.0.",
      "",
      "#coral-reef #facts",
      "",
    ].join("\n"),
  );
  const poster = join(dir, "poster.jpg");
  writeFileSync(poster, Buffer.alloc(9000, 5));
  const shortFile = join(episode, "short.mp4");
  writeFileSync(shortFile, Buffer.alloc(16384, 9));
  return { dir, episode, poster, shortFile };
}

function gate(ctx, extra = []) {
  const buf = readFileSync(ctx.shortFile);
  const sha = createHash("sha256").update(buf).digest("hex");
  const args = [
    GATE,
    "--episode", ctx.episode,
    "--file", ctx.shortFile,
    "--sha", sha,
    "--kind", "short",
    "--query", QUERY,
    "--evidence", "https://www.youtube.com/results?search_query=coral+reef&sp=CAI%3D",
    "--duration", "24.5",
    "--queue", join(ctx.dir, "queue.json"),
    "--rumble", join(ctx.dir, "rumble"),
    "--poster", ctx.poster,
    ...extra,
  ];
  try {
    const stdout = execFileSync(process.execPath, args, { encoding: "utf8", env: { ...process.env, LOOP_ALLOW_LONG: "", FFPROBE: "/nonexistent/ffprobe" } });
    return { code: 0, out: JSON.parse(stdout) };
  } catch (err) {
    return { code: err.status ?? 1, stderr: String(err.stderr || ""), stdout: String(err.stdout || "") };
  }
}

test("a Short that passes the gate leaves a pack with every field the form asks for", () => {
  const ctx = episodeFolder();
  const run = gate(ctx);
  assert.equal(run.code, 0, run.stderr);
  assert.equal(run.out.gate, "PASS");
  assert.equal(run.out.rumblePack.ok, true, JSON.stringify(run.out.rumblePack));

  const file = join(ctx.dir, "rumble", `${EPISODE}.json`);
  assert.ok(existsSync(file), "the pack must be written next to the episode id");
  const pack = JSON.parse(readFileSync(file, "utf8"));

  assert.equal(pack.title, TITLE);
  assert.ok(pack.title.length <= 100);
  assert.equal(pack.kind, "short");
  assert.equal(pack.licence.option, "non-exclusive");
  assert.equal(pack.licence.keepsOtherPlatforms, true);
  assert.equal(pack.consent.length, 2);
  for (const box of pack.consent) assert.equal(box.input, "crights");

  // description: credits, licence names, clip link and the source page link
  assert.ok(pack.description.includes(CLIP), "the credit line must carry the clip link");
  assert.match(pack.description, /CC BY/);
  assert.ok(pack.description.includes("https://en.wikipedia.org/wiki/Coral_reef"), "the source page link must be in the description");

  assert.equal(pack.primaryCategory, "Travel");
  assert.equal(pack.secondaryCategory, "Viral");
  assert.ok(pack.tags.length >= 1 && pack.tags.length <= 10);
  assert.ok(pack.tags.includes("Coral reef"));

  assert.equal(pack.video.vertical, true, "a Short is vertical");
  assert.equal(pack.video.width, 1080);
  assert.equal(pack.video.height, 1920);
  assert.equal(pack.video.sha256, run.out.sha256);
  assert.equal(pack.video.duration, 24.5);
  assert.ok(pack.video.bytes > 0);

  const cover = join(ctx.dir, "rumble", `${EPISODE}-cover.jpg`);
  assert.ok(existsSync(cover), "the cover must sit next to the pack");
  assert.equal(pack.cover.path, join("rumble", `${EPISODE}-cover.jpg`), "the pack holds the repo path, not a runner path");
  assert.equal(pack.cover.file, cover);
  assert.equal(pack.cover.source, "poster from this run");
});

test("a Long is refused by the gate and gets no pack", () => {
  const ctx = episodeFolder();
  const run = gate(ctx, ["--kind", "long"]);
  assert.notEqual(run.code, 0);
  assert.match(`${run.stderr}${run.stdout}`, /LONG_PAUSED/);
  assert.equal(existsSync(join(ctx.dir, "rumble", `${EPISODE}.json`)), false);
});

test("the title is cut to the form limit on a word boundary", () => {
  const long = `${"Coral reef ".repeat(12)}`;
  const cut = fitTitle(long);
  assert.ok(cut.length <= 100, `${cut.length} characters`);
  assert.ok(!cut.endsWith(" "));
  assert.equal(fitTitle("Coral reef: 5 facts"), "Coral reef: 5 facts");
});

test("tags stop at ten and each stays short", () => {
  const tags = fitTags(Array.from({ length: 20 }, (_, i) => `tag number ${i}`), "coral reef");
  assert.equal(tags.length, 10);
  for (const tag of tags) assert.ok(tag.length <= 30);
  assert.equal(tags[0], "coral reef");
});

test("a pack without credits or a source link is refused by name", () => {
  const bare = {
    title: TITLE,
    query: QUERY,
    description: "A coral reef is a ridge of rock in the sea.",
    tags: ["coral reef"],
    video: { localPath: "/tmp/x.mp4", sha256: "a".repeat(64), bytes: 10, duration: 20 },
  };
  assert.throws(() => buildRumblePack(bare), (err) => {
    assert.equal(err.code, "RUMBLE_PACK_INCOMPLETE");
    assert.ok(err.missing.includes("description.credits"));
    assert.ok(err.missing.includes("description.links"));
    return true;
  });
  const good = buildRumblePack({
    ...bare,
    description: `Coral reef clip — Jane Doe — CC BY 4.0 — ${CLIP}`,
    cover: null,
  });
  assert.equal(good.video.vertical, true);
  assert.equal(good.primaryCategory, "Travel");
  assert.equal(categoriesFor("cheetah").primary, "Animals");
  assert.equal(categoriesFor("coral reef").primary, "Travel");
});

test("a browser upload is recorded once, and a second record is refused", () => {
  const ctx = episodeFolder();
  gate(ctx);
  const packFile = join(ctx.dir, "rumble", `${EPISODE}.json`);
  const ledger = join(ctx.dir, "ledger.json");
  const log = join(ctx.dir, "publish-log.jsonl");
  writeFileSync(ledger, JSON.stringify({ records: [] }, null, 2));

  const url = "https://rumble.com/shorts/v7jx2v0";
  const args = [RECORD, "--pack", packFile, "--url", url, "--ledger", ledger, "--log", log];
  const first = JSON.parse(execFileSync(process.execPath, args, { encoding: "utf8" }));
  assert.equal(first.record, "OK");

  const rows = JSON.parse(readFileSync(ledger, "utf8")).records;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].platform, "rumble");
  assert.equal(rows[0].url, url);
  assert.equal(rows[0].via, "browser");
  assert.equal(rows[0].sha256, JSON.parse(readFileSync(packFile, "utf8")).video.sha256);

  const receipt = JSON.parse(readFileSync(log, "utf8").trim().split("\n").pop());
  assert.equal(receipt.platform, "rumble");
  assert.equal(receipt.url, url);
  assert.equal(receipt.query, QUERY);

  const stamped = JSON.parse(readFileSync(packFile, "utf8"));
  assert.equal(stamped.uploaded.url, url);

  let second = null;
  try {
    execFileSync(process.execPath, args, { encoding: "utf8" });
  } catch (err) {
    second = { code: err.status, stderr: String(err.stderr || "") };
  }
  assert.ok(second, "a second record must fail");
  assert.match(second.stderr, /ALREADY_RECORDED/);
  assert.equal(JSON.parse(readFileSync(ledger, "utf8")).records.length, 1, "the ledger keeps one row");
});
