/**
 * Shared helpers for the 10 VIDEO quality gates.
 *
 * Every gate is a deterministic script. It reads evidence from an episode
 * folder (and, where needed, measures the delivered media with ffmpeg), then
 * prints one JSON object:
 *
 *   { skill, ok, errors: [{ code, message, evidence }], evidence: {...} }
 *
 * Exit code 0 = pass, 1 = fail. A missing file, missing measurement or missing
 * proof is a failure, never a pass. No gate trusts a prose claim alone.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";

export const SKILLS_ROOT = resolve(new URL("..", import.meta.url).pathname);

export function parseArgs(argv = process.argv.slice(2)) {
  const out = { episode: null, json: true, now: null, write: false, noWrite: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--episode" || a === "-e") out.episode = argv[++i] || null;
    else if (a.startsWith("--episode=")) out.episode = a.slice(10);
    else if (a === "--now") out.now = argv[++i] || null;
    else if (a.startsWith("--now=")) out.now = a.slice(6);
    else if (a === "--write") out.write = true;
    else if (a === "--no-write") out.noWrite = true;
    else if (a === "--help" || a === "-h") out.help = true;
  }
  return out;
}

export function readJson(path, fallback = null) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return fallback;
  }
}

export function readText(path, fallback = null) {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return fallback;
  }
}

export function fileInfo(path) {
  try {
    const st = statSync(path);
    return { exists: true, bytes: st.size, path };
  } catch {
    return { exists: false, bytes: 0, path };
  }
}

export function mediaPath(episodeDir, cut) {
  const raw = cut?.file ? String(cut.file) : "";
  if (!raw) return null;
  if (existsSync(raw)) return raw;
  const local = join(resolve(episodeDir), basename(raw));
  return existsSync(local) ? local : raw;
}

export function loadEpisode(dir) {
  const root = resolve(dir);
  return {
    dir: root,
    cutShort: readJson(join(root, "cut-short.json")),
    cutLong: readJson(join(root, "cut-long.json")),
    seo: readJson(join(root, "seo.json")),
    record: readJson(join(root, "record.json")),
    verify: readJson(join(root, "verify.json")),
    report: readJson(join(root, "report.json")),
    credits: readText(join(root, "credits.txt")),
    qualityGates: readJson(join(root, "quality-gates.json")),
    media: {
      short: mediaPath(root, readJson(join(root, "cut-short.json"))),
      long: mediaPath(root, readJson(join(root, "cut-long.json"))),
    },
    thumbs: {
      short: join(root, "thumbs", "short-1080x1920.jpg"),
      long: join(root, "thumbs", "long-1280x720.jpg"),
      long1920: join(root, "thumbs", "long-1920x1080.jpg"),
    },
  };
}

export function fail(code, message, evidence = null) {
  return { code, message, ...(evidence !== null ? { evidence } : {}) };
}

export function result(skill, errors, evidence = {}) {
  return { skill, ok: errors.length === 0, errors, evidence };
}

export function emit(res, { exitCode = null } = {}) {
  process.stdout.write(`${JSON.stringify(res, null, 2)}\n`);
  if (exitCode !== null) process.exit(exitCode);
  process.exit(res.ok ? 0 : 1);
}

export function runGate(skill, check, { needsEpisode = true } = {}) {
  const args = parseArgs();
  if (args.help) {
    process.stdout.write(`${skill}: node skills/video/${skill}/scripts/gate.mjs --episode <episode-dir> [--now ISO]\n`);
    process.exit(0);
  }
  if (needsEpisode && !args.episode) {
    emit(result(skill, [fail("EPISODE_REQUIRED", "give --episode <stream/episodes/slug>")]), { exitCode: 1 });
  }
  let res;
  try {
    res = check(args);
  } catch (err) {
    res = result(skill, [fail("GATE_CRASHED", String(err?.message || err).slice(0, 500))]);
  }
  emit(res);
}

export function ffmpegBin() {
  if (process.env.FFMPEG) return process.env.FFMPEG;
  for (const p of ["/tmp/bin/ffmpeg", "/tmp/ff/bin/ffmpeg", "/usr/bin/ffmpeg", "/usr/local/bin/ffmpeg"]) {
    if (existsSync(p)) return p;
  }
  return "ffmpeg";
}

export function ffprobeBin() {
  if (process.env.FFPROBE) return process.env.FFPROBE;
  for (const p of ["/tmp/bin/ffprobe", "/tmp/ff/bin/ffprobe", "/usr/bin/ffprobe", "/usr/local/bin/ffprobe"]) {
    if (existsSync(p)) return p;
  }
  return "ffprobe";
}

export function run(bin, args, opts = {}) {
  return execFileSync(bin, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 1024 * 1024 * 1024,
    ...opts,
  });
}
