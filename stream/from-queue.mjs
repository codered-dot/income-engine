#!/usr/bin/env node
/**
 * One episode from the head of the trend queue, end to end.
 *
 *   node stream/from-queue.mjs --day 2026-12-15
 *   node stream/from-queue.mjs --day 2026-12-15 --dry-run
 *
 * Real run:
 *   1. Refresh stream/trends/queue.json from the live free sources.
 *   2. Take the head subject and write its trend evidence next to the episode.
 *   3. Hunt the fresh Twitch clips, render the Short and the Long, verify all 17
 *      rules, write the web copies, then refresh the queue again: the new
 *      episode folder removes the used subject and a replacement is scouted,
 *      so the queue is five deep again.
 *   The ledger is read for duplicate checks and never written (--no-ledger).
 *
 * Dry run (--dry-run):
 *   Refreshes the queue, picks the head subject, reads the clip list without
 *   downloading or rendering, writes a metadata preview through stream/seo.mjs
 *   and its check, then runs the verify gate on the latest existing episode
 *   with --no-write. Nothing in an existing episode is touched.
 */

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { duplicateOf, loadLedger } from "../footage/ledger.mjs";
import { buildSeoMeta, checkSeoMeta } from "./seo.mjs";
import { twitchClips } from "./trends.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const argv = process.argv.slice(2);
const flag = (n, d = null) => {
  const i = argv.indexOf(`--${n}`);
  return i >= 0 ? argv[i + 1] : d;
};
const day = flag("day", new Date().toISOString().slice(0, 10));
const dryRun = argv.includes("--dry-run");
const log = (s) => console.log(s);

function run(script, args, { allow = [] } = {}) {
  const res = spawnSync(process.execPath, [join(ROOT, script), ...args], { cwd: ROOT, stdio: "inherit" });
  if (res.status === 0 || allow.includes(res.status)) return res.status ?? 0;
  console.error(`\nstopped at ${script}: exit ${res.status}`);
  process.exit(res.status ?? 1);
}

function latestEpisodeDir() {
  const dir = join(HERE, "episodes");
  if (!existsSync(dir)) return null;
  const rows = [];
  for (const name of readdirSync(dir)) {
    const recPath = join(dir, name, "record.json");
    if (!existsSync(recPath)) continue;
    try {
      const rec = JSON.parse(readFileSync(recPath, "utf8"));
      rows.push({ dir: join(dir, name), built_at: rec.built_at ?? rec.written_at ?? "", ok: null });
    } catch {
      // skip unreadable folders
    }
  }
  rows.sort((a, b) => String(b.built_at).localeCompare(String(a.built_at)));
  return rows[0]?.dir ?? null;
}

function headTrendFromQueue(queue, entry) {
  const readers = {};
  for (const e of entry.evidence) {
    if (e.source === "twitch") readers.twitch = { url: e.url, endpoint: e.endpoint, how: "public web client id, no key, no login" };
    if (e.source === "steam") readers.steam = { url: e.url, endpoint: e.endpoint, how: "keyless chart endpoint" };
    if (e.source === "youtube") readers.youtube = { url: e.url, how: "public results page, ytInitialData, no key", ok: true };
    if (e.source === "riot") readers.riot = { url: e.url, how: "Riot Data Dragon / public VALORANT version endpoint, keyless", ok: true };
    if (e.source === "hackernews") readers.hackernews = { url: e.url, how: "public Algolia search API, no key", ok: true };
  }
  if (!readers.twitch) readers.twitch = { url: "https://www.twitch.tv/directory", endpoint: "https://gql.twitch.tv/gql" };
  if (!readers.steam) readers.steam = { url: "https://store.steampowered.com/charts/mostplayed", endpoint: "https://api.steampowered.com/ISteamChartsService/GetMostPlayedGames/v1/" };
  for (const b of queue.blocked_sources ?? []) {
    readers[b.source] = { url: b.url, ok: false, note: b.reason };
  }
  return {
    day,
    checked_at: entry.checked_at,
    source: "stream/trends/queue.json",
    queue_position: entry.position,
    readers,
    top: queue.queue.map((e) => ({ id: e.id, name: e.game, viewers: e.viewers, steam: e.steam, score: e.score, why: e.why })),
    pick: {
      id: entry.id,
      name: entry.game,
      viewers: entry.viewers,
      steam: entry.steam,
      score: entry.score,
      why: entry.why,
      evidence: entry.evidence,
      source_mix: entry.source_mix,
    },
    evidence: entry.evidence,
    blocked_sources: queue.blocked_sources ?? [],
  };
}

function previewMetadata(entry, queue, checkedAt) {
  // Read the clip list only; nothing is downloaded and nothing is rendered.
  return twitchClips(entry.id, { first: 100 }).catch(() => []).then((listed) => {
    const ledger = loadLedger();
    const clips = [];
    for (const c of [...listed].filter((x) => x.download_url && x.seconds >= 5 && x.seconds <= 90 && String(x.quality ?? "").includes("1080")).sort((a, b) => b.views - a.views)) {
      if (clips.length >= 40) break;
      if (duplicateOf({ source: "twitch", file_id: c.file_id, sha256: null }, ledger)) continue;
      clips.push({ title: c.title, creator: c.broadcaster, page: c.page, views: c.views, posted_at: c.posted_at });
    }
    const meta = buildSeoMeta({ game: entry.game, viewers: entry.viewers, steam: entry.steam, checkedAt: entry.checked_at, clips });
    const check = checkSeoMeta({ ...meta, game: entry.game, streamers: [...new Set(clips.map((c) => c.creator))] });
    return { meta, check, clip_count: clips.length, checked_at: checkedAt };
  });
}

async function main() {
  // 1. Refresh the queue from the live free sources.
  run("stream/queue.mjs", ["--day", day]);
  const queue = JSON.parse(readFileSync(join(HERE, "trends", "queue.json"), "utf8"));
  const head = queue.queue?.[0];
  const suffix = head?.slug_suffix ? String(head.slug_suffix).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") : "";
  const episodeSlug = `clip-${day}-${head?.slug ?? ""}${suffix ? `-${suffix}` : ""}`;
  if (!head) {
    console.error("the queue is empty; no episode can be built");
    process.exit(3);
  }
  log(`\nqueue head: #${head.position} ${head.game} (${head.id}) — ${head.viewers.toLocaleString("en-US")} Twitch viewers, checked ${head.checked_at}`);
  log(`source mix: ${head.source_mix.join(" + ")}`);

  if (dryRun) {
    const trend = headTrendFromQueue(queue, head);
    const previewPath = join(HERE, "trends", `${day}-${head.slug}${suffix ? `-${suffix}` : ""}-seo-preview.json`);
    mkdirSync(dirname(previewPath), { recursive: true });
    const preview = await previewMetadata(head, queue, new Date().toISOString());
    writeFileSync(
      previewPath,
      `${JSON.stringify(
        {
          dry_run: true,
          note: "Preview only. No clip was downloaded, no video was rendered, no ledger entry was written. The real run writes seo.json in the episode folder.",
          day,
          subject: { position: head.position, game: head.game, id: head.id, slug: head.slug, checked_at: head.checked_at },
          evidence: head.evidence,
          source_mix: head.source_mix,
          trend,
          metadata: preview.meta,
          metadata_check: preview.check,
          predicted_clips: preview.clip_count,
          at: preview.checked_at,
        },
        null,
        2,
      )}\n`,
    );
    log(`\nmetadata written: ${previewPath}`);
    log(`title: ${preview.meta.title}`);
    log(`description first line: ${preview.meta.description.split("\n")[0]}`);
    log(`metadata check: ${preview.check.ok ? "PASS" : "FAIL"} — ${preview.check.ok ? "clean ASCII, no handle, no CHAPTERS, no view count" : preview.check.failures.join("; ")}`);
    if (!preview.check.ok) process.exit(4);

    // The gate on the latest existing episode, read-only (--no-write).
    const existing = flag("episode") ? resolve(ROOT, flag("episode")) : latestEpisodeDir();
    if (!existing) {
      console.error("no existing episode to gate in dry-run");
      process.exit(5);
    }
    log(`\ndry-run gate on existing episode: ${existing}`);
    const code = run("stream/verify.mjs", ["--episode", existing, "--no-write"], { allow: [4] });
    if (code !== 0) {
      console.error("existing episode failed its gate; dry-run stops");
      process.exit(code);
    }
    log("\nDRY RUN PASS — subject picked, metadata written and checked, existing episode gated, nothing rendered, exited 0");
    return;
  }

  // 2. Write the head subject's evidence beside the episode.
  const trend = headTrendFromQueue(queue, head);
  const trendDir = join(HERE, "trends");
  mkdirSync(trendDir, { recursive: true });
  const trendPath = join(trendDir, `${day}-${head.slug}${suffix ? `-${suffix}` : ""}-queue-trend.json`);
  writeFileSync(trendPath, `${JSON.stringify(trend, null, 2)}\n`);
  const relTrend = trendPath.slice(ROOT.length + 1);

  // 3. Clips -> render -> gate -> web copies. The ledger is not written.
  const rebuild = Boolean(head.rebuild_of_refused || suffix);
  run("stream/clips.mjs", [
    "--day", day, "--trend", relTrend, "--game-id", head.id, "--first", "100", "--max", "40",
    ...(suffix ? ["--suffix", suffix] : []),
    ...(rebuild ? ["--rebuild"] : []),
  ]);
  const poolPath = join(HERE, "pools", `${day}-${head.slug}${suffix ? `-${suffix}` : ""}.json`);
  if (!existsSync(poolPath)) {
    console.error(`clips.mjs finished but ${poolPath} is missing`);
    process.exit(1);
  }
  const pool = JSON.parse(readFileSync(poolPath, "utf8"));
  if (!pool.ok) {
    console.error(`pool ${poolPath} did not pass the clip gate; nothing rendered`);
    process.exit(3);
  }
  run("stream/edit.mjs", [
    "--pool", poolPath.slice(ROOT.length + 1), "--trend", relTrend, "--no-ledger",
    ...(suffix ? ["--suffix", suffix] : []),
  ]);
  const slug = episodeSlug;
  const episodeDir = join(HERE, "episodes", slug);
  const verifyCode = run("stream/verify.mjs", ["--episode", episodeDir], { allow: [4] });
  if (verifyCode !== 0) {
    console.error("verify failed; do not publish these files");
    process.exit(verifyCode);
  }
  run("stream/web.mjs", ["--episode", episodeDir]);

  // 4. Refresh the queue: the new episode folder drops the used subject and a
  //    replacement is scouted, so the queue stays five deep.
  log("\nrefreshing the queue after the build (used subject dropped, replacement scouted)…");
  run("stream/queue.mjs", ["--day", day]);

  const files = [
    `${slug}-short.mp4`,
    `${slug}-long.mp4`,
  ].map((name) => ({ name, bytes: statSync(join(episodeDir, name)).size }));
  log(`\nEPISODE READY: ${episodeDir}`);
  for (const f of files) log(`  ${f.name}: ${f.bytes} bytes`);
  log(`  web/: ${readdirSync(join(episodeDir, "web")).length} files`);
}

main().catch((error) => {
  console.error(`from-queue failed: ${error.message}`);
  process.exit(1);
});
