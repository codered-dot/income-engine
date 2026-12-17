/**
 * Metadata for one stream episode: title, description, tags.
 *
 * VIDEO-STUDIO-LAW 2026-12-17:
 *   - Title: plain ASCII, 70 characters or less, starts with the subject name,
 *     no streamer handle, no pipe, no emoji, no view count. The hook says what
 *     the viewer gets.
 *   - Description: real trend numbers with the evidence URLs and read date,
 *     one plain line of credits, one plain line that truthfully discloses the
 *     edit (tight cuts, 3 s hook, dynamic camera, colour grade, original sound
 *     design, burned beat-timed captions), then the entry-page line.
 *   - Tags: more specific tags (up to 20), no handles, no view counts.
 *   - No claim of narration, voice-over or TTS (we do not use them).
 */

export const TITLE_MAX = 70;

/** One plain line at the end of every future description. No tracking, no promise. */
export const START_LINE = "Start here: https://codered-dot.github.io/income-engine/start/ (German: https://codered-dot.github.io/income-engine/start/de/)";

const NON_ASCII = /[^\x20-\x7E]/;
const NON_ASCII_TEXT = /[^\x09\x0A\x0D\x20-\x7E]/;
// We do not use TTS, narration or voice-overs; metadata must never claim them.
const BANNED = /\b(narration|narrated|narrator|voice[- ]?overs?|voiceovers?|tts|text[- ]?to[- ]?speech)\b/i;
const VIEW_COUNT = /\b\d[\d.,]*\s*[kKmM]?\s*views?\b/i;
const CHAPTERS = /\bchapters?\b/i;
const TIME_STAMP_LINE = /^\s*\d{1,2}:\d{2}\b/m;

export const ascii = (s) => String(s ?? "").replace(/[^\x20-\x7E]+/g, " ").replace(/\s+/g, " ").trim();

const readableName = (s) => {
  const raw = String(s ?? "").trim();
  if (!raw || NON_ASCII.test(raw)) return null;
  const clean = ascii(raw);
  return /[A-Za-z]/.test(clean) ? clean : null;
};

export function buildTitle({ game, clipCount }) {
  const name = ascii(game);
  const count = Math.max(1, Number(clipCount) || 1);
  let title = `${name}: ${count} Clips Worth Watching Today`;
  if (title.length > TITLE_MAX) title = `${name}: ${count} Top Clips Today`;
  if (title.length > TITLE_MAX) title = title.slice(0, TITLE_MAX).trim();
  return title;
}

export function buildDescription({ game, viewers, steam, checkedAt, clips, category = "gaming", trend = null }) {
  const name = ascii(game);
  const day = String(checkedAt ?? "").slice(0, 10);
  const twitch = Number(viewers || 0).toLocaleString("en-US");
  const steamRank = steam && Number(steam.rank) > 0 ? Number(steam.rank) : 0;
  let trendLine;
  if (Number(viewers || 0) > 0 && category === "gaming") {
    trendLine = steamRank
      ? `${name} is trending today: ${twitch} viewers on Twitch now, and Steam rank ${steamRank} this week (${steam.last_week_rank} last week), read ${day} at https://www.twitch.tv/directory and https://store.steampowered.com/charts/mostplayed.`
      : `${name} is trending today: ${twitch} viewers on Twitch now, read ${day} at https://www.twitch.tv/directory.`;
  } else {
    const metric = ascii(trend?.metric || `${name} on the ${day} cross-platform trend radar`);
    const url = ascii(trend?.evidence_url || trend?.url || "");
    trendLine = `${metric} (${day} radar); source read ${day}${url ? ` at ${url}` : ""}.`;
  }

  const creators = [...new Set((clips ?? []).map((c) => String(c.creator ?? "").trim()).filter(Boolean))];
  const named = creators.map(readableName).filter(Boolean);
  const hidden = creators.length - named.length;
  const names = named.length
    ? `${named.join(", ")}${hidden ? `, and ${hidden} more named in credits.txt` : ""}`
    : "named in credits.txt";
  const creditsLine =
    `Clips: ${(clips ?? []).length} sourced highlights, each used once as a credited highlight; every creator keeps the rights to their clip. ` +
    `Streamers: ${names}. Clip pages, licences and full attribution: credits.txt. ` +
    "Edited with a 3-second hook, tight beat-aligned cuts, dynamic zoom/pan/speed, colour grade, original sound design and burned beat-timed captions.";
  return `${trendLine}\n\n${creditsLine}\n\n${START_LINE}`;
}

export function buildTags({ game, category = "gaming" }) {
  const name = ascii(game).toLowerCase();
  const compact = name.replace(/[^a-z0-9]+/g, "");
  const words = name.replace(/[^a-z0-9]+/g, " ").trim();
  const categoryTags = {
    gaming: ["gaming", "gaming clips", "gameplay", "twitch", "highlights"],
    news: ["news", "breaking news", "world news", "explained"],
    politics: ["politics", "news", "world news", "explained"],
    tech: ["tech", "technology", "tech news", "innovation"],
    sports: ["sports", "sports news", "highlights"],
    entertainment: ["entertainment", "movies", "pop culture", "trailer"],
    seasonal: ["seasonal", "holidays", "winter", "christmas"],
    viral: ["viral", "trending", "viral videos"],
  }[category] || ["trending", "highlights"];
  const tags = dedupePlain([
    name,
    words,
    compact,
    `${compact}clips`,
    ...categoryTags,
    "clips",
    "highlights",
    "trending today",
    "shorts",
    "codered",
  ]);
  return tags.slice(0, 20);
}

const dedupePlain = (list) => {
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const token = ascii(raw).toLowerCase();
    if (!token || token.length > 40 || seen.has(token)) continue;
    seen.add(token);
    out.push(token);
  }
  return out;
};

/** Build every metadata field of one episode. */
export function buildSeoMeta({ game, viewers, steam, checkedAt, clips, category = "gaming", trend = null }) {
  return {
    title: buildTitle({ game, clipCount: (clips ?? []).length }),
    description: buildDescription({ game, viewers, steam, checkedAt, clips, category, trend }),
    tags: buildTags({ game, category }),
  };
}

/** The gate on the metadata. Returns { ok, failures } with plain reasons. */
export function checkSeoMeta(seo) {
  const failures = [];
  if (!seo || typeof seo !== "object") return { ok: false, failures: ["seo.json is missing"] };
  const title = String(seo.title ?? "");
  const description = String(seo.description ?? "");
  const tags = Array.isArray(seo.tags) ? seo.tags.map(String) : [];
  const game = ascii(seo.game ?? "").toLowerCase();
  const streamers = (Array.isArray(seo.streamers) ? seo.streamers : []).map((s) => String(s).toLowerCase()).filter(Boolean);

  if (!title.trim()) failures.push("title is empty");
  if (title.length > TITLE_MAX) failures.push(`title is ${title.length} characters, over the ${TITLE_MAX} limit`);
  if (NON_ASCII.test(title)) failures.push("title has a non-ASCII character");
  if (title.includes("|")) failures.push("title has a pipe");
  const tBad = title.match(BANNED);
  if (tBad) failures.push(`title claims a voice/narration word: "${tBad[0]}"`);
  const tViews = title.match(VIEW_COUNT);
  if (tViews) failures.push(`title states a view count: "${tViews[0]}"`);
  const tWho = streamers.filter((s) => s && title.toLowerCase().includes(s));
  if (tWho.length) failures.push(`title names a streamer: ${tWho.join(", ")}`);
  if (game && !title.toLowerCase().startsWith(game)) failures.push(`title does not start with the subject name "${seo.game}"`);

  if (!description.trim()) failures.push("description is empty");
  if (NON_ASCII_TEXT.test(description)) failures.push("description has a non-ASCII character");
  const dBad = description.match(BANNED);
  if (dBad) failures.push(`description claims a voice/narration word: "${dBad[0]}"`);
  const dViews = description.match(VIEW_COUNT);
  if (dViews) failures.push(`description states a per-clip view count: "${dViews[0]}"`);
  if (CHAPTERS.test(description) || TIME_STAMP_LINE.test(description)) failures.push("description has a CHAPTERS block or timestamp lines");
  if (/\/clip\//i.test(description)) failures.push("description lists per-clip URLs");
  if (!/https?:\/\//.test(description)) failures.push("description has no evidence URL");
  if (!description.trimEnd().endsWith(START_LINE)) failures.push("description does not end with the entry-page line");
  if (game && !description.toLowerCase().includes(game)) failures.push("description does not name the subject");
  const category = String(seo.category || "gaming").toLowerCase();
  if (category === "gaming" && !/\bviewers\b/i.test(description)) failures.push("description has no Twitch viewer number");
  if (/\bsteam\b/i.test(description) && !/\brank \d+\b/i.test(description)) failures.push("description mentions Steam but no rank");

  if (tags.length === 0) failures.push("tags are empty");
  if (tags.length < 5) failures.push(`only ${tags.length} tags; use at least 5 specific tags`);
  if (tags.length > 20) failures.push(`${tags.length} tags; use at most 20`);
  for (const tag of tags) {
    if (!tag.trim()) failures.push("a tag is empty");
    if (NON_ASCII.test(tag)) failures.push(`tag has a non-ASCII character: "${tag}"`);
    const gBad = tag.match(BANNED);
    if (gBad) failures.push(`tag claims a voice/narration word: "${tag}"`);
    if (VIEW_COUNT.test(tag)) failures.push(`tag states a view count: "${tag}"`);
    if (streamers.includes(tag.toLowerCase())) failures.push(`tag is a streamer handle: "${tag}"`);
  }
  return { ok: failures.length === 0, failures };
}
