#!/usr/bin/env node
/**
 * Q11 Dailymotion unpause gate (fail-closed, three gates).
 *
 * AI Studio answer 2026-12-17 (Q11):
 *   proof_file_path: state/dailymotion-unpause-proof.json
 *   verification_command: node scripts/gates/verify-dailymotion-unpause.mjs --write-proof
 *   Gate 1: last 10 consecutive youtube_long episodes have mean
 *           averageViewPercentage >= 0.50 (AVD >= 288 s on 576 s) and
 *           reused_or_inauthentic_warnings === 0.
 *   Gate 2: OAuth GET https://api.dailymotion.com/me?fields=id,status,limits
 *           and GET https://api.dailymotion.com/file/upload return HTTP 200
 *           with valid upload_url and zero 401/403 partner lock.
 *   Gate 3: live GET https://api.dailymotion.com/videos?channel=videogames&sort=trending
 *           returns HTTP 200 with top-10 max views_last_hour >= 50.
 *
 * The proof file lets state/dailymotion-unpause-proof.json hold
 * unpause_approved === true only when all three gates pass. Any missing
 * credential, missing history or bad HTTP status keeps Dailymotion paused.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT_DEFAULT = resolve(HERE, "../..");
export const PROOF_RELATIVE_PATH = "state/dailymotion-unpause-proof.json";
export const EPISODE_HISTORY_RELATIVE_PATH = "state/episode-history.json";
export const CHANNEL_HEALTH_RELATIVE_PATH = "state/channel-health.json";
export const DM_ME_URL = "https://api.dailymotion.com/me?fields=id,status,limits";
export const DM_FILE_UPLOAD_URL = "https://api.dailymotion.com/file/upload";
export const DM_TRENDING_URL = "https://api.dailymotion.com/videos?channel=videogames&sort=trending";
export const PROOF_MAX_AGE_HOURS = 24;
export const GATE1_MIN_AVD_FRACTION = 0.50;
export const GATE3_MIN_TOP10_VIEWS_LAST_HOUR = 50;

const readJson = (file, fallback = null) => {
  try {
    return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : fallback;
  } catch {
    return fallback;
  }
};

const finite = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(String(value).replace(/%$/, "").trim());
  return Number.isFinite(n) ? n : null;
};

const asFraction = (value) => {
  const n = finite(value);
  if (n === null) return null;
  return n > 1 ? n / 100 : n;
};

function sortedCanonical(value) {
  if (Array.isArray(value)) return value.map(sortedCanonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortedCanonical(value[key])]));
  }
  return value;
}

function isYoutubeLongEpisode(ep) {
  if (!ep || typeof ep !== "object") return false;
  const platform = String(ep.platform || ep.health_key || "").toLowerCase();
  if (platform === "youtube_long" || (platform === "youtube" && String(ep.kind || "").toLowerCase() === "long")) return true;
  const platforms = Array.isArray(ep.platforms) ? ep.platforms : Array.isArray(ep.published_platforms) ? ep.published_platforms : [];
  return platforms.map((p) => String(p).toLowerCase()).includes("youtube_long");
}

function averageViewPercentageOf(ep) {
  const candidates = [
    ep.averageViewPercentage, ep.average_view_percentage, ep.avg_view_percentage, ep.avd_pct,
    ep.yt_long_avd_pct, ep.avd_fraction,
    ep.metrics?.averageViewPercentage, ep.metrics?.average_view_percentage, ep.metrics?.AVD,
    ep.metrics?.avd, ep.metrics?.avd_pct, ep.metrics?.AVP,
    ep.youtube_long?.averageViewPercentage, ep.youtube_long?.avg_view_percentage,
  ];
  for (const value of candidates) {
    const f = asFraction(value);
    if (f !== null) return f;
  }
  return null;
}

function warningsOf(ep, channelHealth) {
  const direct = [
    ep.reused_or_inauthentic_warnings, ep.reusedOrInauthenticWarnings,
    ep.metrics?.reused_or_inauthentic_warnings,
    ep.youtube_long?.reused_or_inauthentic_warnings,
  ].map(finite).find((n) => n !== null);
  if (direct !== undefined) return direct;
  const health = channelHealth?.platforms?.youtube_long;
  const fromHealth = finite(health?.reused_or_inauthentic_warnings);
  return fromHealth === null ? null : fromHealth;
}

/** Last 10 consecutive youtube_long episode records, oldest -> newest. */
export function lastTenYoutubeLongEpisodes({ episodeHistory = null, channelHealth = null } = {}) {
  const raw = Array.isArray(episodeHistory?.episodes) ? episodeHistory.episodes : Array.isArray(episodeHistory) ? episodeHistory : [];
  const rows = raw
    .map((ep, index) => ({ ep, index }))
    .filter(({ ep }) => isYoutubeLongEpisode(ep))
    .sort((a, b) => {
      const ta = Date.parse(a.ep.published_at_utc || a.ep.published_at || a.ep.at || "");
      const tb = Date.parse(b.ep.published_at_utc || b.ep.published_at || b.ep.at || "");
      if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return ta - tb;
      return a.index - b.index;
    });
  const last = rows.slice(-10);
  const channelWarnings = finite(channelHealth?.platforms?.youtube_long?.reused_or_inauthentic_warnings);
  return last.map(({ ep }) => {
    const avd = averageViewPercentageOf(ep);
    const warnings = warningsOf(ep, channelHealth);
    return {
      episode_id: String(ep.episode_id || ep.episode || ep.slug || ep.id || ""),
      published_at_utc: ep.published_at_utc || ep.published_at || ep.at || null,
      average_view_percentage: avd,
      reused_or_inauthentic_warnings: warnings === null && channelWarnings !== null ? channelWarnings : warnings,
    };
  });
}

/** Deterministic SHA-256 over the last-10 youtube_long streak records. */
export function episodeStreakSha256({ episodeHistory = null, channelHealth = null } = {}) {
  const streak = lastTenYoutubeLongEpisodes({ episodeHistory, channelHealth });
  const canonical = JSON.stringify(sortedCanonical(streak));
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

export function checkGate1YoutubeRetentionAndCleanStreak({ root = ROOT_DEFAULT } = {}) {
  const episodeHistory = readJson(join(root, EPISODE_HISTORY_RELATIVE_PATH), null);
  const channelHealth = readJson(join(root, CHANNEL_HEALTH_RELATIVE_PATH), null);
  if (!episodeHistory || !Array.isArray(episodeHistory.episodes)) {
    return { ok: false, reason: "episode-history-unreadable-or-missing", episodes_checked: 0 };
  }
  const streak = lastTenYoutubeLongEpisodes({ episodeHistory, channelHealth });
  const failures = [];
  if (streak.length < 10) failures.push(`only ${streak.length} youtube_long episode(s), need last 10 consecutive`);
  const missingAvd = streak.filter((r) => r.average_view_percentage === null).length;
  if (missingAvd) failures.push(`${missingAvd} youtube_long episode(s) missing averageViewPercentage`);
  const missingWarnings = streak.filter((r) => r.reused_or_inauthentic_warnings === null).length;
  if (missingWarnings) failures.push(`${missingWarnings} youtube_long episode(s) missing reused_or_inauthentic_warnings`);
  const avds = streak.map((r) => r.average_view_percentage).filter((n) => n !== null);
  const meanAvd = avds.length === 10 ? avds.reduce((a, b) => a + b, 0) / 10 : null;
  if (meanAvd !== null && meanAvd < GATE1_MIN_AVD_FRACTION) failures.push(`mean averageViewPercentage ${meanAvd.toFixed(4)} < ${GATE1_MIN_AVD_FRACTION}`);
  const warningsTotal = streak.reduce((sum, r) => sum + (r.reused_or_inauthentic_warnings ?? 0), 0);
  if (warningsTotal !== 0) failures.push(`reused_or_inauthentic_warnings total ${warningsTotal} != 0`);
  return {
    ok: failures.length === 0,
    failures,
    episodes_checked: streak.length,
    mean_average_view_percentage: meanAvd === null ? null : Number(meanAvd.toFixed(6)),
    mean_avd_seconds_on_576: meanAvd === null ? null : Number((meanAvd * 576).toFixed(2)),
    reused_or_inauthentic_warnings: warningsTotal,
    episode_streak_sha256: episodeStreakSha256({ episodeHistory, channelHealth }),
  };
}

async function readResponse(res) {
  if (!res) return { ok: false, status: 0, body: null, error: "no response" };
  let body = null;
  try {
    if (typeof res.text === "function") {
      const text = await res.text();
      try { body = JSON.parse(text); } catch { body = text; }
    } else if (typeof res.json === "function") {
      body = await res.json();
    } else if (res.body !== undefined) {
      body = res.body;
    }
  } catch (err) {
    return { ok: Boolean(res.ok), status: Number(res.status || 0), body: null, error: String(err?.message || err) };
  }
  return { ok: Boolean(res.ok), status: Number(res.status || 0), body };
}

async function safeFetch(fetchImpl, url, options = {}) {
  try {
    const res = await fetchImpl(url, options);
    return await readResponse(res);
  } catch (err) {
    return { ok: false, status: 0, body: null, error: String(err?.message || err).slice(0, 300) };
  }
}

export async function checkGate2DailymotionApiUploadPreflight({ env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const token = String(env?.DAILYMOTION_ACCESS_TOKEN || env?.DAILYMOTION_TOKEN || "").trim();
  if (!token) return { ok: false, reason: "DAILYMOTION_ACCESS_TOKEN missing", me_status: null, upload_status: null };
  const headers = { authorization: `Bearer ${token}`, accept: "application/json" };
  const me = await safeFetch(fetchImpl, DM_ME_URL, { headers });
  const upload = await safeFetch(fetchImpl, DM_FILE_UPLOAD_URL, { headers });
  const failures = [];
  if (me.status === 401 || me.status === 403) failures.push(`/me partner lock HTTP ${me.status}`);
  if (me.status !== 200 || !me.ok) failures.push(`/me HTTP ${me.status || "error"}${me.error ? ` (${me.error})` : ""}`);
  if (me.status === 200 && (!me.body || typeof me.body !== "object" || !me.body.id)) failures.push("/me returned no id");
  if (upload.status === 401 || upload.status === 403) failures.push(`/file/upload partner lock HTTP ${upload.status}`);
  if (upload.status !== 200 || !upload.ok) failures.push(`/file/upload HTTP ${upload.status || "error"}${upload.error ? ` (${upload.error})` : ""}`);
  const uploadUrl = upload.body && typeof upload.body === "object" ? upload.body.upload_url : null;
  if (upload.status === 200 && !(typeof uploadUrl === "string" && /^https?:\/\//.test(uploadUrl))) failures.push("/file/upload returned no valid upload_url");
  return {
    ok: failures.length === 0,
    failures,
    me_status: me.status,
    upload_status: upload.status,
    upload_url_valid: typeof uploadUrl === "string" && /^https?:\/\//.test(uploadUrl),
    partner_locked: [401, 403].includes(me.status) || [401, 403].includes(upload.status),
  };
}

export async function checkGate3DailymotionTopicDemand({ fetchImpl = globalThis.fetch } = {}) {
  const res = await safeFetch(fetchImpl, DM_TRENDING_URL, { headers: { accept: "application/json" } });
  const failures = [];
  if (res.status !== 200 || !res.ok) failures.push(`trending HTTP ${res.status || "error"}${res.error ? ` (${res.error})` : ""}`);
  const list = Array.isArray(res.body?.list) ? res.body.list : Array.isArray(res.body) ? res.body : null;
  if (res.status === 200 && !list) failures.push("trending response has no list");
  const top10 = (list || []).slice(0, 10).map((row) => finite(row?.views_last_hour)).filter((n) => n !== null);
  const maxViewsLastHour = top10.length ? Math.max(...top10) : null;
  if (res.status === 200 && (maxViewsLastHour === null || maxViewsLastHour < GATE3_MIN_TOP10_VIEWS_LAST_HOUR)) {
    failures.push(`top-10 max views_last_hour ${maxViewsLastHour} < ${GATE3_MIN_TOP10_VIEWS_LAST_HOUR}`);
  }
  return {
    ok: failures.length === 0,
    failures,
    http_status: res.status,
    top10_count: (list || []).slice(0, 10).length,
    max_views_last_hour_top10: maxViewsLastHour,
    min_views_last_hour_top10: GATE3_MIN_TOP10_VIEWS_LAST_HOUR,
  };
}

/** Run all three Q11 gates. Any failure keeps unpause_approved false. */
export async function checkDailymotionUnpause({ root = ROOT_DEFAULT, env = process.env, fetchImpl = globalThis.fetch, now = Date.now() } = {}) {
  const nowMs = typeof now === "number" ? now : Date.parse(now);
  const nowIso = new Date(nowMs).toISOString();
  const gate1 = checkGate1YoutubeRetentionAndCleanStreak({ root });
  const gate2 = await checkGate2DailymotionApiUploadPreflight({ env, fetchImpl });
  const gate3 = await checkGate3DailymotionTopicDemand({ fetchImpl });
  const ok = Boolean(gate1.ok && gate2.ok && gate3.ok);
  const failures = [
    ...(gate1.failures || gate1.reason ? [gate1.reason, ...(gate1.failures || [])].filter(Boolean) : []),
    ...(gate2.failures || gate2.reason ? [gate2.reason, ...(gate2.failures || [])].filter(Boolean) : []),
    ...(gate3.failures || [] ),
  ];
  return {
    schema_version: "2026.12.1",
    ok,
    unpause_approved: ok,
    verified_at_utc: nowIso,
    episode_streak_sha256: gate1.episode_streak_sha256 || null,
    gates: {
      gate_1_yt_retention_and_clean_streak: gate1,
      gate_2_dm_api_upload_preflight: gate2,
      gate_3_dm_topic_demand: gate3,
    },
    failures,
  };
}

/**
 * Validate state/dailymotion-unpause-proof.json for gate G10.
 * Flag rule: upload_enabled stays false unless the proof exists, has
 * unpause_approved === true, verified_at_utc age <= 24 h, and
 * episode_streak_sha256 matches state/episode-history.json.
 */
export function verifyDailymotionUnpauseProof({ root = ROOT_DEFAULT, now = Date.now(), proofFile = null } = {}) {
  const path = proofFile || join(root, PROOF_RELATIVE_PATH);
  const failures = [];
  const proof = readJson(path, null);
  if (!proof || typeof proof !== "object") {
    return { ok: false, proof: null, failures: [`unpause proof missing or unreadable: ${path}`] };
  }
  if (proof.unpause_approved !== true) failures.push("unpause_approved is not true");
  const verifiedMs = Date.parse(proof.verified_at_utc || "");
  if (!Number.isFinite(verifiedMs)) failures.push("verified_at_utc missing/invalid");
  else {
    const ageHours = (Number(now) - verifiedMs) / 3_600_000;
    if (ageHours < 0) failures.push("verified_at_utc is in the future");
    else if (ageHours > PROOF_MAX_AGE_HOURS) failures.push(`verified_at_utc age ${ageHours.toFixed(2)}h > ${PROOF_MAX_AGE_HOURS}h`);
  }
  const episodeHistory = readJson(join(root, EPISODE_HISTORY_RELATIVE_PATH), null);
  const channelHealth = readJson(join(root, CHANNEL_HEALTH_RELATIVE_PATH), null);
  const expectedStreak = episodeStreakSha256({ episodeHistory, channelHealth });
  if (!proof.episode_streak_sha256 || proof.episode_streak_sha256 !== expectedStreak) {
    failures.push("episode_streak_sha256 does not match state/episode-history.json");
  }
  for (const key of ["gate_1_yt_retention_and_clean_streak", "gate_2_dm_api_upload_preflight", "gate_3_dm_topic_demand"]) {
    if (!proof.gates || proof.gates[key]?.ok !== true) failures.push(`${key} is not ok in proof`);
  }
  return { ok: failures.length === 0, proof, failures, episode_streak_sha256: expectedStreak };
}

function parseArgs(argv) {
  const out = { root: ROOT_DEFAULT, writeProof: false, now: Date.now() };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--write-proof") out.writeProof = true;
    else if (arg === "--root" && argv[i + 1]) out.root = resolve(argv[++i]);
    else if (arg === "--now" && argv[i + 1]) out.now = Date.parse(argv[++i]);
  }
  return out;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  const result = await checkDailymotionUnpause({ root: args.root, now: args.now });
  if (args.writeProof) {
    const proofPath = join(args.root, PROOF_RELATIVE_PATH);
    mkdirSync(dirname(proofPath), { recursive: true });
    const record = {
      schema_version: "2026.12.1",
      unpause_approved: result.unpause_approved,
      verified_at_utc: result.verified_at_utc,
      episode_streak_sha256: result.episode_streak_sha256,
      gates: result.gates,
    };
    writeFileSync(proofPath, `${JSON.stringify(record, null, 2)}\n`);
  }
  console.log(JSON.stringify({
    ok: result.ok,
    unpause_approved: result.unpause_approved,
    verified_at_utc: result.verified_at_utc,
    episode_streak_sha256: result.episode_streak_sha256,
    gates: Object.fromEntries(Object.entries(result.gates).map(([k, v]) => [k, { ok: v.ok, failures: v.failures || (v.reason ? [v.reason] : []) }])),
  }, null, 2));
  process.exit(result.ok ? 0 : 1);
}
