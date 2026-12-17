/**
 * Randomised ten-run-per-day schedule.
 *
 * Master order (2026-12-17): TEN runs per day, each run = one Short + one Long
 * per platform, with random gaps spread over 24 hours and no fixed clock
 * points that a bot pattern would show.
 *
 * The 24-hour block is split into ten equal bands (2 h 24 min each). One slot
 * is drawn at random inside each band. The first slot of the first block is
 * the ARK window (2026-12-17T04:20:20.541Z) fixed by the earlier order; every
 * other slot is random. A 45-minute minimum gap is kept so two runs never
 * collide, and the largest gap is 4 h 3 min. The result is ten slots spread
 * over the full day with random gaps, never a fixed clock point.
 *
 * The schedule is persisted in loop/cadence-schedule.json and copied into the
 * durable upload queue (releaseSlotUtc / earliestAllowedUtc). The workflow
 * polls often; a run only publishes when its random slot is due.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { ORDER } from "./browser/index.mjs";
import { ensureEpisodeQueue } from "./upload-queue.mjs";

export const SCHEDULE_VERSION = 1;
export const RUNS_PER_DAY = 10;
export const SCHEDULE_FILE = "loop/cadence-schedule.json";
export const ARK_SLOT_UTC = "2026-12-17T04:20:20.541Z";
export const DAY_MS = 24 * 60 * 60 * 1000;
export const MIN_GAP_MS = 45 * 60 * 1000;
export const MAX_GAP_MS = 243 * 60 * 1000;

function berlinTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", timeZoneName: "short",
  }).formatToParts(date);
  const part = (type) => parts.find((item) => item.type === type)?.value || "";
  return `${part("year")}-${part("month")}-${part("day")} ${part("hour")}:${part("minute")}:${part("second")} ${part("timeZoneName") || "Berlin"}`;
}

const clampRandom = (value) => {
  const r = Number(value);
  if (!Number.isFinite(r)) return Math.random();
  return Math.min(0.999999, Math.max(0, r));
};

/**
 * Draw `count` random slots in a 24-hour block. Each slot is inside its own
 * equal band; the minimum gap keeps runs apart. `fixedFirst` pins only the
 * first slot (the ARK window); all other slots stay random.
 */
export function generateRandomSlots({
  startUtc,
  count = RUNS_PER_DAY,
  minGapMs = MIN_GAP_MS,
  random = Math.random,
  fixedFirst = null,
} = {}) {
  const startMs = Date.parse(startUtc || "");
  if (!Number.isFinite(startMs)) throw new Error("generateRandomSlots needs a valid startUtc");
  const n = Number(count);
  if (!Number.isInteger(n) || n < 1) throw new Error("generateRandomSlots needs a positive count");
  const bandMs = DAY_MS / n;
  const usableMs = bandMs - minGapMs;
  if (usableMs <= 0) throw new Error("minGapMs is too large for the number of runs");
  const fixedMs = fixedFirst ? Date.parse(fixedFirst) : NaN;
  if (fixedFirst && (!Number.isFinite(fixedMs) || fixedMs < startMs || fixedMs >= startMs + DAY_MS)) {
    throw new Error("fixedFirst must be inside the 24-hour block");
  }
  const slots = [];
  for (let i = 0; i < n; i += 1) {
    let atMs;
    if (i === 0 && Number.isFinite(fixedMs)) {
      atMs = fixedMs;
    } else {
      const offset = Math.floor(clampRandom(random()) * usableMs);
      atMs = startMs + i * bandMs + offset;
    }
    slots.push(new Date(atMs).toISOString());
  }
  return slots;
}

/** Build one persisted 24-hour block with ten random slots and episode ids. */
export function buildScheduleBlock({
  startUtc,
  episodes = [],
  fixedFirst = null,
  random = Math.random,
  generatedAt = new Date().toISOString(),
  minGapMs = MIN_GAP_MS,
} = {}) {
  const startMs = Date.parse(startUtc || "");
  if (!Number.isFinite(startMs)) throw new Error("buildScheduleBlock needs a valid startUtc");
  const count = episodes.length;
  if (count !== RUNS_PER_DAY) throw new Error(`buildScheduleBlock needs ${RUNS_PER_DAY} episodes, got ${count}`);
  const times = generateRandomSlots({ startUtc, count, minGapMs, random, fixedFirst });
  const slots = episodes.map((raw, index) => {
    const item = typeof raw === "string" ? { episode: raw } : raw || {};
    const episode = String(item.episode || "").trim();
    if (!episode) throw new Error(`slot ${index} has no episode`);
    return {
      index,
      at_utc: times[index],
      episode,
      game: item.game ? String(item.game) : null,
      ...(item.subject ? { subject: true } : {}),
      fixed: Boolean(index === 0 && fixedFirst),
    };
  });
  const gaps = [];
  for (let i = 1; i < slots.length; i += 1) {
    gaps.push(Number(((Date.parse(slots[i].at_utc) - Date.parse(slots[i - 1].at_utc)) / 60000).toFixed(2)));
  }
  const lastGap = Number(((startMs + DAY_MS - Date.parse(slots[slots.length - 1].at_utc)) / 60000).toFixed(2));
  return {
    version: SCHEDULE_VERSION,
    runs_per_day: count,
    block_start_utc: new Date(startMs).toISOString(),
    block_end_utc: new Date(startMs + DAY_MS).toISOString(),
    min_gap_minutes: Number((minGapMs / 60000).toFixed(2)),
    max_gap_minutes: Number(((2 * (DAY_MS / count) - minGapMs) / 60000).toFixed(2)),
    generated_at: generatedAt,
    anchor: fixedFirst
      ? `first slot fixed at ${fixedFirst}; the other ${count - 1} slots are random inside ten equal 24h bands`
      : `all ${count} slots are random inside ten equal 24h bands`,
    slots,
    gaps_minutes: gaps,
    last_gap_to_block_end_minutes: lastGap,
  };
}

/** Check the schedule shape: ten sorted slots, random gaps, inside 24 hours. */
export function validateSchedule(schedule) {
  const problems = [];
  if (!schedule || typeof schedule !== "object") return { ok: false, problems: ["schedule is not an object"] };
  if (schedule.version !== SCHEDULE_VERSION) problems.push(`version ${schedule.version} is not ${SCHEDULE_VERSION}`);
  if (schedule.runs_per_day !== RUNS_PER_DAY) problems.push(`runs_per_day ${schedule.runs_per_day} is not ${RUNS_PER_DAY}`);
  const slots = Array.isArray(schedule.slots) ? schedule.slots : [];
  if (slots.length !== RUNS_PER_DAY) problems.push(`slots ${slots.length} is not ${RUNS_PER_DAY}`);
  const startMs = Date.parse(schedule.block_start_utc || "");
  const endMs = Date.parse(schedule.block_end_utc || "");
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs - startMs !== DAY_MS) problems.push("block is not a 24-hour window");
  let prev = null;
  const episodes = new Set();
  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i] || {};
    const at = Date.parse(slot.at_utc || "");
    if (!Number.isFinite(at)) { problems.push(`slot ${i} has no valid at_utc`); continue; }
    if (Number.isFinite(startMs) && (at < startMs || at >= endMs)) problems.push(`slot ${i} is outside the 24-hour block`);
    if (prev !== null && at <= prev) problems.push(`slot ${i} is not after slot ${i - 1}`);
    if (prev !== null && at - prev < MIN_GAP_MS - 1000) problems.push(`slot ${i} gap is under ${MIN_GAP_MS / 60000} minutes`);
    if (slot.index !== i) problems.push(`slot ${i} has index ${slot.index}`);
    if (!slot.episode) problems.push(`slot ${i} has no episode`);
    if (episodes.has(slot.episode)) problems.push(`episode ${slot.episode} is scheduled twice`);
    episodes.add(slot.episode);
    prev = at;
  }
  const gaps = [];
  for (let i = 1; i < slots.length; i += 1) {
    const a = Date.parse(slots[i - 1]?.at_utc || "");
    const b = Date.parse(slots[i]?.at_utc || "");
    if (Number.isFinite(a) && Number.isFinite(b)) gaps.push(Math.round((b - a) / 60000));
  }
  if (gaps.length && new Set(gaps).size === 1) problems.push("all gaps are equal; the schedule is not randomised");
  const clockPoints = new Set(slots.map((slot) => String(slot.at_utc || "").slice(11, 16)));
  if (clockPoints.size === 1) problems.push("all slots share one clock point");
  return { ok: problems.length === 0, problems };
}

export function readSchedule(root) {
  const path = join(root, SCHEDULE_FILE);
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

export function writeSchedule(root, schedule) {
  const path = join(root, SCHEDULE_FILE);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(schedule, null, 2)}\n`);
  return path;
}

/** First slot strictly after `now`, or null when the block is finished. */
export function nextScheduleSlot(schedule, now = Date.now()) {
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  const slots = Array.isArray(schedule?.slots) ? schedule.slots : [];
  for (const slot of slots) {
    const at = Date.parse(slot.at_utc || "");
    if (Number.isFinite(at) && at > nowMs) return slot;
  }
  return null;
}

/** Copy the schedule into the durable upload queue. Dailymotion stays paused. */
export function applyScheduleToQueue(queue, schedule, { platforms = ORDER } = {}) {
  if (!queue?.items) queue.items = {};
  for (const slot of schedule?.slots || []) {
    const episode = slot.episode;
    const hasRows = Object.values(queue.items).some((item) => item?.episode === episode && item?.scope === "video");
    if (!hasRows) {
      ensureEpisodeQueue(queue, { episode, platforms, videos: [], thumbnails: true });
    }
    for (const item of Object.values(queue.items)) {
      if (item?.episode !== episode) continue;
      if (item.state === "uploaded" || item.state === "uploading" || item.state === "failed" || item.neverReupload) continue;
      if (item.scope === "video") {
        if (item.platform === "dailymotion") {
          // Dailymotion stays paused (needsHuman may be true); keep its slot
          // metadata in step with the random schedule without waking it.
          item.releaseSlotUtc = slot.at_utc;
          item.state = "withheld";
          item.reason = "DAILYMOTION_PAUSED";
          item.earliestAllowedUtc = null;
          item.earliestAllowedBerlin = null;
          item.nextAction = "wait for the Dailymotion appeal answer";
          continue;
        }
        if (item.needsHuman) continue;
        item.releaseSlotUtc = slot.at_utc;
        item.state = "withheld";
        item.reason = "EPISODE_WINDOW";
        item.earliestAllowedUtc = slot.at_utc;
        item.earliestAllowedBerlin = berlinTime(slot.at_utc);
        item.detail = `scheduled run ${slot.index + 1}/${schedule.runs_per_day} at ${slot.at_utc}`;
        item.nextAction = `wait until ${slot.at_utc}`;
      } else if (item.scope === "thumbnail") {
        if (item.needsHuman) continue;
        item.state = "withheld";
        item.reason = "EPISODE_WINDOW";
        item.releaseSlotUtc = slot.at_utc;
        item.earliestAllowedUtc = slot.at_utc;
        item.earliestAllowedBerlin = berlinTime(slot.at_utc);
        item.waitingFor = null;
        item.waitingForVideo = false;
        item.detail = `thumbnail window for scheduled run ${slot.index + 1}/${schedule.runs_per_day}`;
        item.nextAction = `wait until ${slot.at_utc}`;
      }
    }
  }
  return queue;
}

export function scheduleSummary(schedule) {
  if (!schedule) return null;
  return {
    version: schedule.version,
    runs_per_day: schedule.runs_per_day,
    block_start_utc: schedule.block_start_utc,
    block_end_utc: schedule.block_end_utc,
    min_gap_minutes: schedule.min_gap_minutes,
    max_gap_minutes: schedule.max_gap_minutes,
    anchor: schedule.anchor,
    slots: (schedule.slots || []).map((slot) => ({
      index: slot.index,
      at_utc: slot.at_utc,
      episode: slot.episode,
      game: slot.game || null,
      subject: Boolean(slot.subject),
      fixed: Boolean(slot.fixed),
    })),
    gaps_minutes: schedule.gaps_minutes || [],
  };
}
