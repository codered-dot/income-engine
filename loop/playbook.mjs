/**
 * The learning layer: one playbook per platform, seeded from loop/perf.json.
 *
 * Choice method (documented, deterministic):
 *   - Gamma-Poisson empirical Bayes over age-normalised views.
 *   - For each item with a real integer view count, exposure = max(age in
 *     hours, 1), measured from publishedAt to the check time. views ~ Poisson(rate * exposure).
 *   - Posterior rate for a variant: (1 + sum(views)) / (24 + sum(exposure hours)).
 *     The prior is Gamma(1, 24), i.e. 1 view per 24 h.
 *   - Preferred variant = highest posterior mean among MEASURED variants that
 *     the publisher can render. Ties break by more observations, then the
 *     default candidate order. If a platform has no measured views yet, keep
 *     the safe defaults (platform_hook, platform_default, best_score, no hour).
 *   - View/hour is printed for every variant so the one-line reason is auditable.
 *
 * The playbook chooses: title formula, hashtag set, thumbnail variant and
 * publish hour band (UTC). It never invents a number: only status "ok" with a
 * finite integer views count enters the statistics. Unknown/error rows are
 * counted as unmeasured and keep their exact reason in perf.json.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const PLAYBOOK_PLATFORMS = ["youtube", "odysee", "dailymotion", "tiktok", "rumble"];
export const PLAYBOOK_DIR = "loop/playbooks";
export const RULES_PATH = fileURLToPath(new URL("./platform-rules-2026.json", import.meta.url));

export const TITLE_GENERIC = [
  { id: "count_watched", template: "{game} - the {count} clips everyone watched today" },
  { id: "highlights_today", template: "{game} Highlights: {count} Twitch Clips From Today" },
  { id: "quick_highlights", template: "{game} Clips: {count} Quick Twitch Highlights Today" },
];

export const THUMBNAIL_VARIANTS = ["best_score", "first_bright", "mid_action"];
export const HOUR_BANDS = [
  { id: "00-05", start: 0, end: 5 },
  { id: "06-11", start: 6, end: 11 },
  { id: "12-17", start: 12, end: 17 },
  { id: "18-23", start: 18, end: 23 },
];

export const DEFAULT_PREFERENCES = Object.freeze({
  title: "platform_hook",
  hashtags: "platform_default",
  thumbnail: "best_score",
  publish_hour: null,
  publish_hour_utc: null,
});

export function loadRules() {
  try {
    return JSON.parse(readFileSync(RULES_PATH, "utf8"));
  } catch {
    return {};
  }
}

export function titleCandidates(platform, kind, rules = loadRules()) {
  const hook = rules?.trends?.title_hooks?.[`${platform}-${kind}`] || null;
  const out = [];
  const seen = new Set();
  const add = (id, template) => {
    if (!template || seen.has(template)) return;
    seen.add(template);
    out.push({ id, template });
  };
  if (hook) add("platform_hook", hook);
  for (const formula of TITLE_GENERIC) add(formula.id, formula.template);
  if (!out.length) add("platform_hook", "{game} Clips: {count} Twitch Highlights Today");
  return out;
}

export function titleTemplateFor(platform, kind, variantId, rules = loadRules()) {
  const list = titleCandidates(platform, kind, rules);
  return (list.find((item) => item.id === variantId) || list[0]).template;
}

export function hashtagCandidates(platform) {
  return platform === "rumble" || platform === "odysee"
    ? ["platform_default"]
    : ["platform_default", "keyword_legacy"];
}

export function hourBandFor(dateValue) {
  const ms = Date.parse(dateValue || "");
  if (!Number.isFinite(ms)) return null;
  const hour = new Date(ms).getUTCHours();
  return HOUR_BANDS.find((band) => hour >= band.start && hour <= band.end)?.id || null;
}

export function bandStart(bandId) {
  return HOUR_BANDS.find((band) => band.id === bandId)?.start ?? null;
}

const escapeRe = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function templateRegex(template) {
  const body = String(template).split(/(\{game\}|\{count\}|\{shorts\})/).map((part) => {
    if (part === "{game}") return "(.+?)";
    if (part === "{count}") return "(\\d+)";
    if (part === "{shorts}") return "Shorts";
    return escapeRe(part);
  }).join("");
  return new RegExp(`^${body}$`, "i");
}

export function classifyTitle(title, platform, kind, rules = loadRules()) {
  const text = String(title || "").trim();
  if (!text) return null;
  const plain = text.replace(/\s+#Shorts$/i, "").trim();
  for (const candidate of titleCandidates(platform, kind, rules)) {
    const re = templateRegex(candidate.template);
    if (re.test(text) || re.test(plain)) return candidate.id;
  }
  // Legacy titles from the older exporter can carry a suffix after the count.
  if (/clips everyone watched today/i.test(text)) return "count_watched";
  if (/quick twitch highlights today/i.test(text)) return "quick_highlights";
  if (/twitch clips from today/i.test(text)) return "highlights_today";
  return "other";
}

export function classifyHashtags(hashtags, platform) {
  if (platform === "rumble" || platform === "odysee") return "platform_default";
  const tokens = (Array.isArray(hashtags) ? hashtags : []).map((tag) => String(tag || "").replace(/^#+/, "").toLowerCase()).filter(Boolean);
  if (!tokens.length) return "platform_default";
  if (tokens.some((tag) => ["codered", "twitch", "gameplay", "highlights"].includes(tag))) return "keyword_legacy";
  return "platform_default";
}

export function classifyThumbnail(variant) {
  const text = String(variant || "").toLowerCase();
  if (!text) return "best_score";
  if (text.includes("first_bright") || text.includes("first-bright")) return "first_bright";
  if (text.includes("mid_action") || text.includes("mid-action")) return "mid_action";
  return "best_score";
}

function emptyStat() {
  return { n: 0, views: 0, hours: 0, views_per_hour: null, posterior_mean: null };
}

function updateStat(stat, views, hours) {
  stat.n += 1;
  stat.views += views;
  stat.hours = Number((stat.hours + hours).toFixed(4));
  stat.views_per_hour = stat.hours > 0 ? Number((stat.views / stat.hours).toFixed(6)) : null;
  // Gamma-Poisson posterior mean: Gamma(1 + views, 24 + exposure hours).
  stat.posterior_mean = Number(((1 + stat.views) / (24 + stat.hours)).toFixed(6));
  return stat;
}

function pickBest(stats, candidates, defaultId) {
  const list = candidates.filter((id) => stats[id] && stats[id].n > 0 && Number.isFinite(stats[id].posterior_mean));
  if (!list.length) return defaultId;
  const ordered = [...list].sort((a, b) => {
    const diff = stats[b].posterior_mean - stats[a].posterior_mean;
    if (Math.abs(diff) > 1e-12) return diff;
    const nDiff = stats[b].n - stats[a].n;
    if (nDiff) return nDiff;
    return candidates.indexOf(a) - candidates.indexOf(b);
  });
  return ordered[0];
}

function formatWhy(platform, preferred, stats, measured) {
  const bits = [];
  for (const dim of ["title", "hashtags", "thumbnail", "publish_hour"]) {
    const id = preferred[dim];
    if (!id) {
      bits.push(`${dim}=none (no measured views)`);
      continue;
    }
    const s = stats[dim]?.[id];
    if (s && s.n > 0) bits.push(`${dim}=${id} (${s.views_per_hour} views/h, n=${s.n})`);
    else bits.push(`${dim}=${id} (default; no measured views)`);
  }
  return `${platform}: ${bits.join("; ")}; measured=${measured.measured_items} item(s), views=${measured.total_views}, unmeasured=${measured.unmeasured_items} skipped`;
}

/** Compute one platform playbook from perf items. Pure apart from reading perf. */
export function buildPlaybook({ platform, perf, now = Date.now(), previous = null } = {}) {
  const rules = loadRules();
  const stats = {
    title: Object.fromEntries(titleCandidates(platform, "short", rules).map((c) => [c.id, emptyStat()])),
    hashtags: Object.fromEntries(hashtagCandidates(platform).map((id) => [id, emptyStat()])),
    thumbnail: Object.fromEntries(THUMBNAIL_VARIANTS.map((id) => [id, emptyStat()])),
    publish_hour: Object.fromEntries(HOUR_BANDS.map((band) => [band.id, emptyStat()])),
  };
  // Every title candidate is platform/kind specific; add other kind candidates for classification.
  for (const kind of ["short", "long"]) {
    for (const candidate of titleCandidates(platform, kind, rules)) {
      if (!stats.title[candidate.id]) stats.title[candidate.id] = emptyStat();
    }
  }
  stats.title.other = emptyStat();
  for (const dim of Object.keys(stats)) {
    for (const id of Object.keys(stats[dim])) stats[dim][id] = emptyStat();
  }

  let measuredItems = 0;
  let unmeasuredItems = 0;
  let totalViews = 0;
  const statusCounts = {};
  for (const item of Object.values(perf?.items || {})) {
    if (String(item?.platform || "").toLowerCase() !== platform) continue;
    const status = String(item?.metrics?.status || "missing");
    statusCounts[status] = (statusCounts[status] || 0) + 1;
    const viewsRaw = item?.metrics?.views;
    const views = viewsRaw === null || viewsRaw === undefined || viewsRaw === "" ? NaN : Number(viewsRaw);
    const ok = item?.metrics?.status === "ok" && Number.isFinite(views) && views >= 0;
    if (!ok) {
      unmeasuredItems += 1;
      continue;
    }
    const published = Date.parse(item?.publishedAt || "");
    const checks = Array.isArray(item?.checks) ? item.checks : [];
    const lastCheck = [...checks].reverse().find((check) => check?.metrics?.status === "ok" && Number.isFinite(Number(check?.metrics?.views)));
    const measuredAt = Date.parse(lastCheck?.at || item?.metrics?.measured_at || now) || now;
    const ageHours = Math.max((measuredAt - (Number.isFinite(published) ? published : measuredAt)) / 3_600_000, 1);
    measuredItems += 1;
    totalViews += views;

    const titleId = classifyTitle(item.title, platform, item.kind, rules);
    if (titleId) {
      if (!stats.title[titleId]) stats.title[titleId] = emptyStat();
      updateStat(stats.title[titleId], views, ageHours);
    }

    const hashId = classifyHashtags(item.hashtags, platform);
    if (!stats.hashtags[hashId]) stats.hashtags[hashId] = emptyStat();
    updateStat(stats.hashtags[hashId], views, ageHours);

    const thumbId = classifyThumbnail(item.thumbnailVariant);
    if (!stats.thumbnail[thumbId]) stats.thumbnail[thumbId] = emptyStat();
    updateStat(stats.thumbnail[thumbId], views, ageHours);

    const band = hourBandFor(item.publishedAt);
    if (band && stats.publish_hour[band]) updateStat(stats.publish_hour[band], views, ageHours);
  }

  const titleIds = ["platform_hook", ...titleCandidates(platform, "short", rules).map((c) => c.id), ...titleCandidates(platform, "long", rules).map((c) => c.id)]
    .filter((id, index, list) => list.indexOf(id) === index && stats.title[id]);
  const preferred = { ...DEFAULT_PREFERENCES };
  if (totalViews > 0 && measuredItems > 0) {
    preferred.title = pickBest(stats.title, titleIds, "platform_hook");
    preferred.hashtags = pickBest(stats.hashtags, hashtagCandidates(platform), "platform_default");
    preferred.thumbnail = pickBest(stats.thumbnail, THUMBNAIL_VARIANTS, "best_score");
    const band = pickBest(stats.publish_hour, HOUR_BANDS.map((b) => b.id), null);
    preferred.publish_hour = band;
    preferred.publish_hour_utc = band ? bandStart(band) : null;
  }
  const measured = {
    measured_items: measuredItems,
    unmeasured_items: unmeasuredItems,
    total_views: totalViews,
    status_counts: statusCounts,
  };
  const why = formatWhy(platform, preferred, stats, measured);
  const historyEntry = {
    at: new Date(now).toISOString(),
    measured_items: measuredItems,
    total_views: totalViews,
    preferred,
    why,
  };
  const history = [...(Array.isArray(previous?.history) ? previous.history : []), historyEntry].slice(-60);
  return {
    version: 1,
    platform,
    algorithm: "Gamma-Poisson empirical-Bayes bandit, posterior mean (1+views)/(24+exposure_hours), age-normalised views/hour; default kept when no measured views",
    updated_at: new Date(now).toISOString(),
    seeded_from: "loop/perf.json",
    measured,
    candidates: {
      title: titleIds.filter((id) => id !== "other"),
      hashtags: hashtagCandidates(platform),
      thumbnail: THUMBNAIL_VARIANTS,
      publish_hour: HOUR_BANDS.map((band) => band.id),
    },
    stats,
    preferred,
    why,
    history,
  };
}

export function playbookPath(root, platform) {
  return join(root, PLAYBOOK_DIR, `${platform}.json`);
}

export function loadPlaybook(root, platform) {
  if (!root) return null;
  const file = playbookPath(root, platform);
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

export function loadPlaybooks(root) {
  return Object.fromEntries(PLAYBOOK_PLATFORMS.map((platform) => [platform, loadPlaybook(root, platform)]));
}

export function preferredForPlatform(root, platform) {
  const book = loadPlaybook(root, platform);
  const pref = book?.preferred || {};
  return {
    ...DEFAULT_PREFERENCES,
    ...Object.fromEntries(Object.entries(pref).filter(([, value]) => value !== undefined)),
    ...(book ? { source: "playbook" } : { source: "default" }),
  };
}

/** Recompute all five playbooks from loop/perf.json and write them. */
export function updatePlaybooksFromPerf({ root, perf = null, now = Date.now() } = {}) {
  let data = perf;
  if (!data) {
    const file = join(root, "loop/perf.json");
    data = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { items: {} };
  }
  const dir = join(root, PLAYBOOK_DIR);
  mkdirSync(dir, { recursive: true });
  const written = {};
  for (const platform of PLAYBOOK_PLATFORMS) {
    const previous = loadPlaybook(root, platform);
    const book = buildPlaybook({ platform, perf: data, now, previous });
    const file = playbookPath(root, platform);
    writeFileSync(file, `${JSON.stringify(book, null, 2)}\n`);
    written[platform] = { file: playbookPath(".", platform), preferred: book.preferred, why: book.why };
  }
  return written;
}

/** Next preferred UTC slot for a new episode: band start + deterministic random minute 0..45. */
export function publishSlotFor({ episode, platform, kind, bandId, now = Date.now() }) {
  const startHour = bandStart(bandId);
  if (startHour === null) return null;
  const band = HOUR_BANDS.find((b) => b.id === bandId);
  let hash = 2166136261;
  for (const ch of `${episode}|${platform}|${kind}|${bandId}`) {
    hash ^= ch.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  const minute = Math.abs(hash) % 46;
  const d = new Date(now);
  const midnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const slotToday = midnight + startHour * 3_600_000 + minute * 60_000;
  const bandEndToday = midnight + (band.end + 1) * 3_600_000;
  if (now >= slotToday && now < bandEndToday) return now;
  if (now < slotToday) return slotToday;
  return slotToday + 24 * 3_600_000;
}

const isMain = process.argv[1] && new URL(import.meta.url).pathname === process.argv[1];
if (isMain) {
  const root = process.cwd();
  const written = updatePlaybooksFromPerf({ root });
  for (const [platform, info] of Object.entries(written)) {
    console.log(`PLAYBOOK ${platform}: ${info.why}`);
  }
}
