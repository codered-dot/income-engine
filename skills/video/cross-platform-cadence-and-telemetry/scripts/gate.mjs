#!/usr/bin/env node
/**
 * Skill 10 — cross-platform-cadence-and-telemetry.
 * Same-channel upload spacing >= 4 h; 48-hour telemetry holds:
 * 3 s hold >= 70% (Shorts/TikTok), AVD >= 45% (Long), CTR >= 5% (YouTube).
 * Ten consecutive misses per format trigger an automatic rule update.
 */
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fail, loadEpisode, readJson, result, runGate, SKILLS_ROOT } from "../../lib/gate.mjs";
import { QUALITY_GATES } from "../../../../stream/lib/law.mjs";

const SKILL = "cross-platform-cadence-and-telemetry";
const MIN_SPACING_MS = 4 * 60 * 60 * 1000;
const HOLD_MS = 48 * 60 * 60 * 1000;
const MISS_LIMIT = 10;
// Model answer 2026-12-17: sample >= 1,000 impressions uses normal bars
// (70% / 45% / 5%); below 1,000 impressions uses stop-loss bars (65% / 35% / 4.0%).
const MIN_IMPRESSIONS = QUALITY_GATES.telemetry.min_impressions;
const THRESHOLDS = { ...QUALITY_GATES.telemetry.normal };
const EARLY_STOP_THRESHOLDS = { ...QUALITY_GATES.telemetry.early_stop };

const timeOf = (v) => {
  const t = Date.parse(v || "");
  return Number.isFinite(t) ? t : null;
};
const isReal = (r) => r && r.ok === true && r.dryRun !== true && !r.skipped && timeOf(r.at) !== null;

runGate(SKILL, (args) => {
  const ep = loadEpisode(args.episode);
  const root = resolve(SKILLS_ROOT, "..", "..");
  const now = timeOf(args.now) ?? Date.now();
  const auditHistory = process.argv.includes("--audit-history");
  const errors = [];
  const ledger = readJson(join(root, "loop", "ledger.json"), { records: [] });
  const records = Array.isArray(ledger.records) ? ledger.records : [];
  const spacing = {};
  for (const platform of ["youtube", "tiktok", "rumble", "odysee", "dailymotion"]) {
    const rows = records.filter((r) => isReal(r) && r.platform === platform && timeOf(r.at) <= now).sort((a, b) => timeOf(a.at) - timeOf(b.at));
    let minGap = null;
    const gaps = [];
    for (let i = 1; i < rows.length; i += 1) {
      const gap = timeOf(rows[i].at) - timeOf(rows[i - 1].at);
      gaps.push({ from: rows[i - 1].at, to: rows[i].at, minutes: Number((gap / 60000).toFixed(1)) });
      if (minGap === null || gap < minGap) minGap = gap;
    }
    const last = rows[rows.length - 1] || null;
    const sinceLast = last ? now - timeOf(last.at) : null;
    spacing[platform] = {
      uploads: rows.length,
      min_gap_minutes: minGap === null ? null : Number((minGap / 60000).toFixed(1)),
      since_last_minutes: sinceLast === null ? null : Number((sinceLast / 60000).toFixed(1)),
      next_allowed_utc: last ? new Date(timeOf(last.at) + MIN_SPACING_MS).toISOString() : null,
      gaps: gaps.slice(-6),
    };
    if (auditHistory && minGap !== null && minGap < MIN_SPACING_MS) {
      errors.push(fail("CADENCE_SPACING_UNDER_4H", `${platform}: historical same-channel gap ${(minGap / 60000).toFixed(1)} min < 240 min`, spacing[platform]));
    }
    if (!auditHistory && sinceLast !== null && sinceLast < MIN_SPACING_MS) {
      errors.push(fail("CADENCE_SPACING_UNDER_4H", `${platform}: next upload is only ${(sinceLast / 60000).toFixed(1)} min after the last upload; wait until ${spacing[platform].next_allowed_utc}`, spacing[platform]));
    }
  }
  const schedule = readJson(join(root, "loop", "cadence-schedule.json"), null);
  if (schedule) {
    if (Number(schedule.runs_per_day || 0) > 6) errors.push(fail("SCHEDULE_TOO_MANY_RUNS", `schedule has ${schedule.runs_per_day} runs/day; >=4h spacing allows at most 6`));
    if (Number(schedule.min_gap_minutes || 0) < 240) errors.push(fail("SCHEDULE_MIN_GAP_UNDER_4H", `schedule min gap ${schedule.min_gap_minutes} min < 240 min`));
  } else {
    errors.push(fail("SCHEDULE_MISSING", "loop/cadence-schedule.json is missing"));
  }

  const telemetry = readJson(join(root, "loop", "telemetry.json"), null);
  const state = readJson(join(root, "loop", "telemetry-state.json"), { version: 1, consecutive_misses: {} });
  const allUploads = records.filter(isReal);
  const episodeId = ep.dir.split(/[\\/]/).pop();
  const uploads = auditHistory ? allUploads : allUploads.filter((u) => u.episode === episodeId);
  const pending = [];
  const misses = {};
  if (!telemetry) {
    for (const u of uploads) {
      const t = timeOf(u.at);
      if (t !== null && now - t >= HOLD_MS) errors.push(fail("TELEMETRY_MISSING", `${u.platform}:${u.kind} published ${u.at} is older than 48h and has no telemetry`));
      else if (t !== null) pending.push({ platform: u.platform, kind: u.kind, at: u.at, due_at: new Date(t + HOLD_MS).toISOString() });
    }
  } else {
    const rows = Array.isArray(telemetry.uploads) ? telemetry.uploads : Array.isArray(telemetry.rows) ? telemetry.rows : [];
    const byKey = new Map(rows.map((r) => [`${r.platform}|${r.kind}|${r.url || r.id || r.at}`, r]));
    for (const u of uploads) {
      const t = timeOf(u.at);
      if (t === null || now - t < HOLD_MS) {
        if (t !== null) pending.push({ platform: u.platform, kind: u.kind, at: u.at, due_at: new Date(t + HOLD_MS).toISOString() });
        continue;
      }
      const row = byKey.get(`${u.platform}|${u.kind}|${u.url || u.id || u.at}`) || rows.find((r) => r.platform === u.platform && r.kind === u.kind && (r.url === u.url || r.id === u.id));
      if (!row) {
        errors.push(fail("TELEMETRY_MISSING", `${u.platform}:${u.kind} published ${u.at} is older than 48h and has no telemetry row`));
        continue;
      }
      const format = `${u.platform}:${u.kind}`;
      const impressions = Number(row.impressions);
      const earlyStop = !(Number.isFinite(impressions) && impressions >= MIN_IMPRESSIONS);
      const bars = earlyStop ? EARLY_STOP_THRESHOLDS : THRESHOLDS;
      const checks = [];
      if ((u.kind === "short" || u.platform === "tiktok") && row.retention_3s !== undefined) checks.push({ metric: "3s_hold", value: Number(row.retention_3s), threshold: bars.short_3s_hold, impressions: Number.isFinite(impressions) ? impressions : null, stop_loss: earlyStop });
      if (u.kind === "long" && row.avd !== undefined) checks.push({ metric: "AVD", value: Number(row.avd), threshold: bars.long_avd, impressions: Number.isFinite(impressions) ? impressions : null, stop_loss: earlyStop });
      if (u.platform === "youtube" && row.ctr !== undefined) checks.push({ metric: "CTR", value: Number(row.ctr), threshold: bars.youtube_ctr, impressions: Number.isFinite(impressions) ? impressions : null, stop_loss: earlyStop });
      if (checks.some((c) => c.value < c.threshold)) misses[format] = (misses[format] || 0) + 1;
      else if (checks.length) misses[format] = 0;
      for (const c of checks) {
        if (c.value < c.threshold) errors.push(fail("RETENTION_BELOW_HOLD", `${format}: ${c.metric} ${(c.value * 100).toFixed(1)}% < ${(c.threshold * 100).toFixed(0)}% threshold`, c));
      }
    }
  }
  const consecutive = { ...(state.consecutive_misses || {}), ...misses };
  for (const [format, count] of Object.entries(consecutive)) {
    if (Number(count) >= MISS_LIMIT) {
      errors.push(fail("RULE_UPDATE_REQUIRED", `${format}: ${count} consecutive 48h misses; update the format rule instead of uploading more`, { format, consecutive_misses: count }));
    }
  }
  return result(SKILL, errors, {
    spacing,
    schedule: schedule ? { runs_per_day: schedule.runs_per_day, min_gap_minutes: schedule.min_gap_minutes } : null,
    telemetry: { file_present: Boolean(telemetry), pending_48h: pending.slice(0, 10), pending_count: pending.length, consecutive_misses: consecutive, thresholds: THRESHOLDS, early_stop_thresholds: EARLY_STOP_THRESHOLDS, min_impressions: MIN_IMPRESSIONS },
  });
});
