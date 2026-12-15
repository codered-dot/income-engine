/**
 * The metadata of one stream episode: title, description, tags.
 *
 * Master's rule of 15 December 2026 is enforced here, in the only module that
 * writes seo.json:
 *
 *   - Title: plain ASCII, at most 70 characters, no streamer handle, no pipe,
 *     no emoji, one idea: the game and a simple hook a human would click.
 *   - Description: one short paragraph on why the game is the trend today with
 *     the real numbers (Twitch viewers, Steam rank and the date read), then one
 *     plain credits line that names the streamers as text only. No CHAPTERS
 *     list, no timestamps, no per-clip view counts, no per-clip URL list: every
 *     licence and attribution fact lives in credits.txt. The description ends
 *     with one plain line for our own entry page (START_LINE), with no tracking
 *     parameter and no promise.
 *   - Nothing in title, description or tags may claim captions, subtitles,
 *     narration, voice-over or music, and nothing may state a view count.
 *
 * `checkSeoMeta` is the gate. `verify.mjs` runs it on every episode, and a
 * failure stops the episode before anything is published.
 */

export const TITLE_MAX = 70;

/** One plain line at the end of every future description. No tracking, no promise. */
export const START_LINE = "Start here: https://codered-dot.github.io/income-engine/start/ (German: https://codered-dot.github.io/income-engine/start/de/)";

// Printable ASCII on one line (title, tags) and printable ASCII text where a
// line break is allowed (description).
const NON_ASCII = /[^\x20-\x7E]/;
const NON_ASCII_TEXT = /[^\x09\x0A\x0D\x20-\x7E]/;
// Words for an audio-text layer that no longer exists. A description must not
// even say "no narration" or "no music": the word itself is the junk.
const BANNED = /\b(captions?|subtitled?|subtitles?|narration|narrated|narrator|voice[- ]?overs?|voiceovers?|tts|text[- ]?to[- ]?speech|music|musical|soundtrack|sound ?effects?|sfx)\b/i;
// "246 views", "11.2K views". "14,498 viewers" is a trend number and is allowed;
// "views" and "viewers" are different words.
const VIEW_COUNT = /\b\d[\d.,]*\s*[kKmM]?\s*views?\b/i;
const CHAPTERS = /\bchapters?\b/i;
const TIME_STAMP_LINE = /^\s*\d{1,2}:\d{2}\b/m;

/** Printable ASCII only, single spaces. */
export const ascii = (s) => String(s ?? "").replace(/[^\x20-\x7E]+/g, " ").replace(/\s+/g, " ").trim();

/** A readable name: ASCII only, no leading or trailing punctuation. */
const readableName = (s) => {
  const raw = String(s ?? "").trim();
  if (!raw || NON_ASCII.test(raw)) return null;
  const clean = ascii(raw);
  return /[A-Za-z]/.test(clean) ? clean : null;
};

export function buildTitle({ game, clipCount }) {
  const name = ascii(game);
  let title = `${name} - the ${clipCount} clips everyone watched today`;
  if (title.length > TITLE_MAX) title = `${name} - ${clipCount} clips everyone watched today`;
  if (title.length > TITLE_MAX) title = title.slice(0, TITLE_MAX).trim();
  return title;
}

export function buildDescription({ game, viewers, steam, checkedAt, clips }) {
  const name = ascii(game);
  const day = String(checkedAt ?? "").slice(0, 10);
  const twitch = Number(viewers || 0).toLocaleString("en-US");
  const trendLine = steam
    ? `${name} is the game of the day: ${twitch} viewers on Twitch now, and Steam rank ${steam.rank} this week (${steam.last_week_rank} last week), read ${day} at https://www.twitch.tv/directory and https://store.steampowered.com/charts/mostplayed.`
    : `${name} is the game of the day: ${twitch} viewers on Twitch now, read ${day} at https://www.twitch.tv/directory.`;

  // A credits line is text only: names a reader can read. Any handle with a
  // non-ASCII character is named in credits.txt and counted here.
  const creators = [...new Set((clips ?? []).map((c) => String(c.creator ?? "").trim()).filter(Boolean))];
  const named = creators.map(readableName).filter(Boolean);
  const hidden = creators.length - named.length;
  const names = named.length
    ? `${named.join(", ")}${hidden ? `, and ${hidden} more named in credits.txt` : ""}`
    : "named in credits.txt";
  const creditsLine = `Clips: ${(clips ?? []).length} Twitch highlights posted in the last 24 hours, used as credited highlights; every creator keeps the rights to their clip. Streamers: ${names}. Clip pages and full attribution: credits.txt. Raw gameplay only, and the sound is each clip's own game audio.`;

  return `${trendLine}\n\n${creditsLine}\n\n${START_LINE}`;
}

export function buildTags({ game }) {
  const name = ascii(game).toLowerCase();
  const tags = [...new Set([name, name.replace(/[^a-z0-9]+/g, " ").trim(), "gaming", "twitch", "gameplay", "highlights", "codered"])].filter(Boolean);
  return tags;
}

/** Build every metadata field of one episode. */
export function buildSeoMeta({ game, viewers, steam, checkedAt, clips }) {
  return {
    title: buildTitle({ game, clipCount: (clips ?? []).length }),
    description: buildDescription({ game, viewers, steam, checkedAt, clips }),
    tags: buildTags({ game }),
  };
}

/**
 * The gate on the metadata. Returns { ok, failures } — every failure is one
 * plain sentence, so a bad title or description is rejected by name.
 */
export function checkSeoMeta(seo) {
  const failures = [];
  if (!seo || typeof seo !== "object") return { ok: false, failures: ["seo.json is missing"] };
  const title = String(seo.title ?? "");
  const description = String(seo.description ?? "");
  const tags = Array.isArray(seo.tags) ? seo.tags.map(String) : [];
  const game = ascii(seo.game ?? "").toLowerCase();
  const streamers = (Array.isArray(seo.streamers) ? seo.streamers : []).map((s) => String(s).toLowerCase()).filter(Boolean);

  // ---- title -------------------------------------------------------------
  if (!title.trim()) failures.push("title is empty");
  if (title.length > TITLE_MAX) failures.push(`title is ${title.length} characters, over the ${TITLE_MAX} limit`);
  if (NON_ASCII.test(title)) failures.push("title has a non-ASCII character");
  if (title.includes("|")) failures.push("title has a pipe");
  const tBad = title.match(BANNED);
  if (tBad) failures.push(`title mentions a removed audio-text word: "${tBad[0]}"`);
  const tViews = title.match(VIEW_COUNT);
  if (tViews) failures.push(`title states a view count: "${tViews[0]}"`);
  const tWho = streamers.filter((s) => s && title.toLowerCase().includes(s));
  if (tWho.length) failures.push(`title names a streamer: ${tWho.join(", ")}`);
  if (game && !title.toLowerCase().startsWith(game)) failures.push(`title does not start with the game name "${seo.game}"`);

  // ---- description -------------------------------------------------------
  if (!description.trim()) failures.push("description is empty");
  if (NON_ASCII_TEXT.test(description)) failures.push("description has a non-ASCII character");
  const dBad = description.match(BANNED);
  if (dBad) failures.push(`description mentions a removed audio-text word: "${dBad[0]}"`);
  const dViews = description.match(VIEW_COUNT);
  if (dViews) failures.push(`description states a per-clip view count: "${dViews[0]}"`);
  if (CHAPTERS.test(description) || TIME_STAMP_LINE.test(description)) failures.push("description has a CHAPTERS block or timestamp lines");
  if (/\/clip\//i.test(description)) failures.push("description lists per-clip URLs");
  if (!/https?:\/\//.test(description)) failures.push("description has no evidence URL");
  if (!description.trimEnd().endsWith(START_LINE)) failures.push("description does not end with the entry-page line");
  if (game && !description.toLowerCase().includes(game)) failures.push("description does not name the game");
  if (!/\bviewers\b/i.test(description)) failures.push("description has no Twitch viewer number");
  if (/\bsteam\b/i.test(description) && !/\brank \d+\b/i.test(description)) failures.push("description mentions Steam but no rank");

  // ---- tags --------------------------------------------------------------
  if (tags.length === 0) failures.push("tags are empty");
  for (const tag of tags) {
    if (!tag.trim()) failures.push("a tag is empty");
    if (NON_ASCII.test(tag)) failures.push(`tag has a non-ASCII character: "${tag}"`);
    const gBad = tag.match(BANNED);
    if (gBad) failures.push(`tag mentions a removed audio-text word: "${tag}"`);
    if (VIEW_COUNT.test(tag)) failures.push(`tag states a view count: "${tag}"`);
    if (streamers.includes(tag.toLowerCase())) failures.push(`tag is a streamer handle: "${tag}"`);
  }

  return { ok: failures.length === 0, failures };
}
