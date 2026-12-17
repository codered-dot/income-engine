#!/usr/bin/env node
/**
 * One run, end to end, in the order Master gave:
 *   trend game -> highlights of the last 24 h -> Short + Long -> verify gate
 *
 *   node stream/run.mjs --day 2026-12-14
 *
 * The three steps are separate programs on purpose: a small, readable script
 * per question, and one runner that stops at the first refusal. A skipped game
 * exits 3 from the step that refused it; this runner says which step and why,
 * and stops instead of padding the run.
 *
 * Run it hourly from the scheduler; it is safe at any minute because the trend
 * file is stamped with the time it was read.
 */

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { appendEpisodeHistory } from "./history.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const argv = process.argv.slice(2);
const flag = (n, d = null) => {
  const i = argv.indexOf(`--${n}`);
  return i >= 0 ? argv[i + 1] : d;
};
const day = flag("day", new Date().toISOString().slice(0, 10));
const gameOverride = flag("game-id", null);

const step = (name, file, args) => {
  console.log(`\n--- ${name}`);
  const res = spawnSync(process.execPath, [join(ROOT, file), ...args], { cwd: ROOT, stdio: "inherit" });
  if (res.status === 0) return 0;
  if (res.status === 3) {
    console.error(`\nrun stopped at ${name}: the game was skipped. The reason is in the skip log.`);
    return 3;
  }
  console.error(`\nrun stopped at ${name}: exit ${res.status}`);
  return res.status ?? 1;
};

let code = step("trend", "stream/trends.mjs", ["--day", day]);
if (code) process.exit(code);

// A nine minute Long needs far more footage than a Short, so the hunt asks for
// a full page of clips and keeps up to 40 of them.
code = step("clips", "stream/clips.mjs", ["--day", day, ...(gameOverride ? ["--game-id", gameOverride] : []), "--first", "100", "--max", "40"]);
if (code) process.exit(code);

const trend = JSON.parse(readFileSync(join(HERE, "trends", `${day}.json`), "utf8"));
const gameSlug = String(trend.pick?.name ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const pool = join(HERE, "pools", `${day}-${gameSlug}.json`);
if (!existsSync(pool)) {
  console.error(`no pool at ${pool}`);
  process.exit(1);
}

const slug = `clip-${day}-${gameSlug}`;
code = step("plan", "stream/plan.mjs", ["--episode", slug, "--pool", pool]);
if (code) process.exit(code);

code = step("edit", "stream/edit.mjs", ["--pool", pool]);
if (code) process.exit(code);

code = step("verify", "stream/verify.mjs", ["--episode", join("stream", "episodes", slug)]);
if (code === 4) {
  console.error("\nrun stopped at verify: a rule failed. Do not publish these files.");
}
if (code === 0) {
  try {
    const hist = appendEpisodeHistory(slug, {
      episodesDir: join(ROOT, "stream/episodes"),
      historyPath: join(ROOT, "stream/history/used-clips.json"),
    });
    console.log(`history: +${hist.added} clip-moment records for ${slug} (${hist.total} total)`);
  } catch (err) {
    console.error(`history append failed: ${String(err?.message || err).slice(0, 200)}`);
    process.exit(1);
  }
}
process.exit(code);
