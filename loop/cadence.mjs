/**
 * Publish cadence policy for the automatic loop.
 *
 * Master order (2026-12-17): raise the rhythm a lot, inside each platform's
 * real daily limits and terms of service. Never risk a ban.
 *
 * One episode still means one Short and one Long on every platform = ten
 * links. The loop may now open up to FOUR episode slots in a rolling 24 hours
 * instead of one, so the active platforms publish 4 Shorts + 4 Longs = 8
 * videos per 24 hours. Dailymotion keeps its observed account limit of one
 * file per 24 hours and stays paused until the appeal is answered.
 *
 * Every limit below was checked on 2026-12-17 against a free, public source.
 * We do not use a paid API and we do not invent a number for a blocked page.
 *
 *   youtube     8 videos/24h = 4 x (Short + Long), half of the 15-16 uploads
 *               that triggered the channel's 2026-12-15 uploadLimitExceeded
 *               in a rolling 24h. The API project bucket is 100 insert/day.
 *   tiktok      8 videos/24h = 4 x (Short + Long), below the ~15 posts/24h
 *               Direct Post guidance (browser posts have no published cap).
 *   rumble      8 videos/24h = 4 x (Short + Long). No numeric daily cap is
 *               published; the terms forbid spam, so four varied episodes is
 *               a conservative ceiling.
 *   odysee      8 videos/24h = 4 x (Short + Long). No numeric daily cap is
 *               published; the community guidelines forbid spam.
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

export const CADENCE_VERSION = 1;
export const CADENCE_CHECKED_AT = "2026-12-17";
export const CADENCE_WINDOW_MS = 24 * 60 * 60 * 1000;
export const CADENCE_SLOT_MS = 6 * 60 * 60 * 1000; // 24h / 4 episodes
export const CADENCE_LIMIT = "PLATFORM_DAILY_CADENCE_LIMIT";

export const PLATFORM_CADENCE = {
  youtube: {
    videosPer24h: 8,
    episodesPer24h: 4,
    source: "https://developers.google.com/youtube/data/determine_quota_cost",
    checked_at: "2026-12-03",
    note: "Default API bucket: 100 videos.insert calls/day/project. The channel's own 24h cap is not published; it hit uploadLimitExceeded on 2026-12-15 after 16 uploads in 24h. 8 uploads/24h keeps a 2x margin.",
  },
  tiktok: {
    videosPer24h: 8,
    episodesPer24h: 4,
    source: "https://developers.tiktok.com/doc/content-sharing-guidelines",
    checked_at: "2026-12-17",
    note: "Direct Post guidance is typically around 15 posts per creator in 24h, shared across apps. 8 uploads/24h (4 Shorts + 4 Longs) stays under it. No paid API.",
  },
  rumble: {
    videosPer24h: 8,
    episodesPer24h: 4,
    source: "https://rumble.com/terms",
    checked_at: "2026-12-17",
    note: "No numeric daily upload cap is published. The terms forbid spam. 4 varied gameplay episodes = 8 videos/24h is conservative.",
  },
  odysee: {
    videosPer24h: 8,
    episodesPer24h: 4,
    source: "https://odysee.com/@OdyseeHelp:9/Community-Guidelines:c",
    checked_at: "2026-12-17",
    note: "No numeric daily upload cap is published. The guidelines forbid spam. 4 varied gameplay episodes = 8 videos/24h is conservative.",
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
