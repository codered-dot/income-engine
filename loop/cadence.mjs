/**
 * Publish cadence policy for the automatic loop.
 *
 * Master order (2026-12-17): raise the rhythm a lot, inside each platform's
 * real daily limits and terms of service. Never risk a ban.
 *
 * One episode still means one Short and one Long on every platform = ten
 * links. The schedule now has TEN randomised runs per rolling 24 hours
 * (loop/cadence-schedule.mjs). Each platform publishes up to its own checked
 * ceiling; a platform that cannot take ten episodes waits while the others
 * keep going. Dailymotion keeps its observed account limit of one file per
 * 24 hours and stays paused until the appeal is answered.
 *
 * Every limit below was checked on 2026-12-17 against a free, public source
 * and the durable ledger. We do not use a paid API and we do not invent a
 * number for a blocked page.
 *
 *   youtube     14 videos/24h = 7 x (Short + Long). The ledger shows 16
 *               successful uploads in the rolling 24h before the channel's
 *               2026-12-15T03:53:57.923Z uploadLimitExceeded (the 17th
 *               attempt failed). 10 episodes = 20 videos would exceed it;
 *               7 episodes = 14 videos keeps a 2-video margin below 16.
 *               The API project bucket is 100 videos.insert calls/day.
 *   tiktok      14 videos/24h = 7 x (Short + Long). Official Content Sharing
 *               Guidelines (updated 2026-08-04): Direct Post API cap is
 *               typically around 15 posts per day per creator, shared across
 *               apps. 10 episodes = 20 posts would exceed it; 7 episodes = 14
 *               posts stays below 15. Browser posts have no published cap.
 *   rumble      20 videos/24h = 10 x (Short + Long). No numeric daily cap is
 *               published; the terms forbid spam. The ledger shows 7 uploads
 *               on 2026-12-15 and 3 on 2026-12-16 with no limit incident, so
 *               ten varied episodes (20 videos) is supported by the evidence.
 *   odysee      20 videos/24h = 10 x (Short + Long). No numeric daily cap is
 *               published; the community guidelines (updated 2025-09-22) only
 *               forbid repeated spam messages/links. The ledger shows 14
 *               uploads on 2026-12-15 with no limit incident, so ten varied
 *               episodes (20 videos) is supported by the evidence.
 *   dailymotion 1 file/24h on this account (observed platform rule). The
 *               official standard-account page allows 15 videos / 10 hours per
 *               24h; the appeal pause holds every upload until answered.
 */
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

export const CADENCE_VERSION = 2;
export const CADENCE_CHECKED_AT = "2026-12-17";
export const CADENCE_WINDOW_MS = 24 * 60 * 60 * 1000;
export const CADENCE_SLOT_MS = Math.floor((24 * 60 * 60 * 1000) / 10); // 24h / 10 runs
export const CADENCE_LIMIT = "PLATFORM_DAILY_CADENCE_LIMIT";

export const PLATFORM_CADENCE = {
  youtube: {
    videosPer24h: 14,
    episodesPer24h: 7,
    source: "https://developers.google.com/youtube/data/determine_quota_cost",
    checked_at: "2026-12-17",
    note: "Ledger: 16 successful uploads in the rolling 24h before uploadLimitExceeded at 2026-12-15T03:53:57.923Z (17th attempt failed). 10 episodes = 20 videos would exceed it; 7 episodes = 14 videos keeps a 2-video margin below 16. API project bucket: 100 videos.insert calls/day.",
  },
  tiktok: {
    videosPer24h: 14,
    episodesPer24h: 7,
    source: "https://developers.tiktok.com/docs/en/content-sharing-guidelines",
    checked_at: "2026-12-17",
    note: "Official Content Sharing Guidelines (updated 2026-08-04): Direct Post API cap is typically around 15 posts per day per creator, shared across apps. 10 episodes = 20 posts would exceed it; 7 episodes = 14 posts stays below 15. Browser posts have no published cap.",
  },
  rumble: {
    videosPer24h: 20,
    episodesPer24h: 10,
    source: "https://rumble.com/terms",
    checked_at: "2026-12-17",
    note: "No numeric daily upload cap is published; the terms forbid spam. Ledger: 7 uploads on 2026-12-15 and 3 on 2026-12-16, no limit incident. Ten varied episodes = 20 videos/24h is supported by the evidence.",
  },
  odysee: {
    videosPer24h: 20,
    episodesPer24h: 10,
    source: "https://odysee.com/@OdyseeHelp:9/Community-Guidelines:c",
    checked_at: "2026-12-17",
    note: "No numeric daily upload cap is published; the community guidelines (updated 2025-09-22) only forbid repeated spam messages/links. Ledger: 14 uploads on 2026-12-15, no limit incident. Ten varied episodes = 20 videos/24h is supported by the evidence.",
  },
  dailymotion: {
    videosPer24h: 1,
    episodesPer24h: 1,
    source: "https://faq.dailymotion.com/hc/en-us/articles/115009030568-Upload-policies-technical-specifications",
    checked_at: "2026-12-13",
    note: "This account takes one file per 24h (observed rule). Official standard accounts allow 15 videos / 10 hours per 24h. All uploads stay paused while the appeal is open.",
  },
};

export const CADENCE_PLATFORMS = Object.keys(PLATFORM_CADENCE);

const timeOf = (value) => {
  const ms = Date.parse(value || "");
  return Number.isFinite(ms) ? ms : null;
};

const isRealUpload = (row) =>
  row && row.ok === true && row.dryRun !== true && !row.skipped && timeOf(row.at) !== null;

/** Successful real uploads for one platform inside the rolling 24-hour window. */
export function platformUploadsInWindow({ platform, ledger = null, now = Date.now() } = {}) {
  const rows = [];
  for (const row of ledger?.records || []) {
    if (!isRealUpload(row) || row.platform !== platform) continue;
    const at = timeOf(row.at);
    if (at === null || at > now || at <= now - CADENCE_WINDOW_MS) continue;
    rows.push({ at: row.at, atMs: at, id: row.id || null, url: row.url || null, kind: row.kind || null, episode: row.episode || null, item: row.item || null });
  }
  return rows.sort((a, b) => a.atMs - b.atMs);
}

/**
 * Can this platform take another video now? Capacity is read from the durable
 * ledger (real, read-back uploads only), never from an estimate. When the cap
 * is full, nextAllowedUtc is the moment the oldest counted upload leaves the
 * rolling 24-hour window.
 */
export function platformCapacity({ platform, ledger = null, now = Date.now() } = {}) {
  const policy = PLATFORM_CADENCE[platform];
  if (!policy) {
    return {
      platform,
      known: false,
      allowed: false,
      used: 0,
      cap: 0,
      remaining: 0,
      episodesPer24h: 0,
      nextAllowedUtc: null,
      nextAllowedBerlin: null,
      recent: [],
      source: null,
      reason: `PLATFORM_CADENCE_UNKNOWN: no checked limit for ${platform}`,
    };
  }
  const recent = platformUploadsInWindow({ platform, ledger, now });
  const used = recent.length;
  const cap = policy.videosPer24h;
  const allowed = used < cap;
  const nextMs = allowed ? null : recent[0].atMs + CADENCE_WINDOW_MS;
  return {
    platform,
    known: true,
    allowed,
    used,
    cap,
    remaining: Math.max(0, cap - used),
    episodesPer24h: policy.episodesPer24h,
    windowMs: CADENCE_WINDOW_MS,
    nextAllowedUtc: nextMs === null ? null : new Date(nextMs).toISOString(),
    nextAllowedBerlin: nextMs === null ? null : berlinTime(nextMs),
    oldestCountedAt: recent[0]?.at || null,
    recent,
    source: policy.source,
    checked_at: policy.checked_at,
    note: policy.note,
  };
}

/** Capacity for every platform, in the given order. */
export function allPlatformCapacity({ ledger = null, now = Date.now(), platforms = CADENCE_PLATFORMS } = {}) {
  return platforms.map((platform) => platformCapacity({ platform, ledger, now }));
}

/** Next moment any platform can take another upload (null when one is open now). */
export function nextCadenceOpening({ ledger = null, now = Date.now(), platforms = CADENCE_PLATFORMS } = {}) {
  const statuses = allPlatformCapacity({ ledger, now, platforms });
  const open = statuses.find((s) => s.allowed);
  if (open) return { allowed: true, platform: open.platform, nextAllowedUtc: null };
  const times = statuses.map((s) => timeOf(s.nextAllowedUtc)).filter((t) => t !== null);
  if (!times.length) return { allowed: false, platform: null, nextAllowedUtc: null };
  return { allowed: false, platform: null, nextAllowedUtc: new Date(Math.min(...times)).toISOString() };
}
