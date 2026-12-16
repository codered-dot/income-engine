import { PLATFORMS } from '../config/platforms.mjs';

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
const MONTH_MS = 30 * DAY_MS;

export function capWindows(now) {
  const t = new Date(now);
  const dayStart = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate())).toISOString();
  return {
    dayStart,
    weekStart: new Date(t.getTime() - WEEK_MS).toISOString(),
    monthStart: new Date(t.getTime() - MONTH_MS).toISOString()
  };
}

export function checkCaps({ platform, ledger, now = new Date().toISOString(), restrictions = {}, enforceMinInterval = true }) {
  const cfg = PLATFORMS[platform];
  if (!cfg) return { allowed: false, reason: 'platform_not_supported', platform };
  if (restrictions[platform]) return { allowed: false, reason: 'platform_restriction_active', platform, detail: restrictions[platform] };
  const { daily, weekly, monthly } = cfg.caps;
  if (daily === 0 || weekly === 0) return { allowed: false, reason: 'platform_skipped_no_free_proposals', platform };

  const w = capWindows(now);
  const counts = {
    daily: ledger.countActions({ platform, since: w.dayStart }),
    weekly: ledger.countActions({ platform, since: w.weekStart }),
    monthly: monthly ? ledger.countActions({ platform, since: w.monthStart }) : undefined
  };
  if (counts.daily >= daily) return { allowed: false, reason: 'daily_cap_reached', platform, counts, caps: cfg.caps };
  if (counts.weekly >= weekly) return { allowed: false, reason: 'weekly_cap_reached', platform, counts, caps: cfg.caps };
  if (monthly && counts.monthly >= monthly) return { allowed: false, reason: 'monthly_cap_reached', platform, counts, caps: cfg.caps };
  const last = ledger.lastActionAt({ platform });
  if (enforceMinInterval && cfg.minIntervalHours && last) {
    const elapsedHours = (new Date(now).getTime() - new Date(last).getTime()) / 3600000;
    if (elapsedHours < cfg.minIntervalHours) {
      return {
        allowed: false, reason: 'min_interval_active', platform, counts, caps: cfg.caps,
        detail: `last draft ${elapsedHours.toFixed(1)}h ago; minimum ${cfg.minIntervalHours}h`
      };
    }
  }
  return { allowed: true, platform, counts, caps: cfg.caps };
}
