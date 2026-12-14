/**
 * The Rumble handoff pack: everything the browser upload form asks for, written
 * when a Short passes the gate.
 *
 *   Written by loop/gate.mjs on PASS, for a short only:
 *     rumble/<episode-id>.json        the form, field by field
 *     rumble/<episode-id>-cover.jpg   the cover, taken from the run's own picture
 *
 *   Run alone, on a finished episode:
 *     node loop/rumble-pack.mjs --episode <dir> --file <mp4> --query "<phrase>" \
 *          [--evidence <url>] [--poster <jpg>] [--duration 24.5]
 *
 * Why a pack and not an upload: Rumble issues no token to us, and its upload
 * path is the browser. The pack carries no decision for a person to make. It
 * holds the exact title, description with the clip credits and the source page
 * link, the two categories, the tags, the file, the vertical flag and the
 * licence option.
 *
 * Rules it cannot break:
 *   - it uploads nothing, calls no API and needs no token;
 *   - it never replaces a published video and never touches YouTube;
 *   - the title is cut to the form limit on a word boundary, never mid-word;
 *   - a pack without credits, a source link, a category, a file hash or a
 *     duration is refused by name, so a broken pack cannot be used by mistake.
 */
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { basename, join, resolve } from "node:path";

const FFMPEG = process.env.FFMPEG || "ffmpeg";
const FFPROBE = process.env.FFPROBE || "ffprobe";

export const MAX_TITLE = 100;
export const MAX_TAGS = 10;
export const MAX_TAG_CHARS = 30;
export const FORM_URL = "https://rumble.com/upload.php";
export const ACCOUNT = "coderedengine";

// The two checkboxes at the bottom of the form share the input name "crights".
// The submit button stays dead until both are ticked.
export const CONSENT = [
  {
    input: "crights",
    tick: "no exclusive third-party deal",
    label: "You have not signed an exclusive agreement with any other party",
  },
  {
    input: "crights",
    tick: "accept the terms",
    label: "Accept the Rumble terms",
  },
];

// Non-exclusive, so the same Short stays on YouTube. Never an exclusive option.
export const LICENCE = {
  option: "non-exclusive",
  formLabel: "Rumble Only (non-exclusive, similar to YouTube)",
  keepsOtherPlatforms: true,
  note: "Non-exclusive: this Short stays on YouTube. Never pick an exclusive option.",
};

// A Short is vertical or square and 180 seconds or less. Our short is 1080x1920.
const SHORT_SPEC = { width: 1080, height: 1920, vertical: true };
const LONG_SPEC = { width: 1920, height: 1080, vertical: false };

/**
 * The two categories, from the topic. Rumble's dropdown changes, so each slot
 * also carries the next label to use when the first is not in the list.
 */
const CATEGORY_RULES = [
  {
    re: /\b(octopus|penguin|jellyfish|crab|seahorse|turtle|starfish|bee|hummingbird|shark|whale|bird|fish|cat|dog|insect|spider|frog|snake|lizard|monkey|bear|wolf|deer|horse|elephant|lion|tiger|cheetah|leopard|leopards|cheetahs|animal|animals|wildlife|pet|pets)\b/i,
    primary: "Animals",
    secondary: "Viral",
    alternates: { primary: ["Entertainment"], secondary: ["Travel"] },
  },
  {
    re: /\b(volcano|glacier|coral|cave|aurora|waterfall|desert|iceberg|tornado|geyser|bamboo|mangrove|salt flat|canyon|fjord|lightning|hot spring|tide pool|seaweed|kelp|mushroom|moss|fern|baobab|cactus|nature|ocean|sea|river|forest|mountain|reef)\b/i,
    primary: "Travel",
    secondary: "Viral",
    alternates: { primary: ["Entertainment"], secondary: ["Nature"] },
  },
];

const FALLBACK_CATEGORY = {
  primary: "Entertainment",
  secondary: "Viral",
  alternates: { primary: ["News"], secondary: ["Travel"] },
};

export function categoriesFor(topic) {
  const text = String(topic ?? "");
  const rule = CATEGORY_RULES.find((r) => r.re.test(text)) || FALLBACK_CATEGORY;
  return { primary: rule.primary, secondary: rule.secondary, alternates: rule.alternates };
}

/** The title, cut to the form limit on a word boundary. */
export function fitTitle(title, limit = MAX_TITLE) {
  const plain = String(title ?? "").replace(/\s+/g, " ").trim();
  if (plain.length <= limit) return plain;
  const cut = plain.slice(0, limit);
  const space = cut.lastIndexOf(" ");
  return (space > 40 ? cut.slice(0, space) : cut).replace(/[\s:,.—–-]+$/, "").trim();
}

/** Ten tags at most, each 30 characters at most, no duplicates. */
export function fitTags(tags, topic) {
  const all = [String(topic ?? "").trim(), ...(tags || []).map((t) => String(t).trim()), "shorts"];
  const out = [];
  for (const tag of all) {
    const clean = tag.replace(/^#/, "").replace(/\s+/g, " ").slice(0, MAX_TAG_CHARS).trim();
    if (!clean) continue;
    if (out.some((t) => t.toLowerCase() === clean.toLowerCase())) continue;
    out.push(clean);
    if (out.length >= MAX_TAGS) break;
  }
  return out;
}

/** The facts page, for readers of the description. */
export function sourcePageFor(topic, evidence = "") {
  const known = String(evidence || "").trim();
  if (/^https:\/\/en\.wikipedia\.org\/wiki\/\S+/i.test(known)) return known;
  const name = String(topic ?? "").replace(/ /g, "_");
  return name ? `https://en.wikipedia.org/wiki/${encodeURIComponent(name)}` : "";
}

/** Put the source page link in the description when the credit block has none. */
export function withSourceLink(description, sourcePage) {
  const body = String(description ?? "").replace(/\s+$/, "");
  if (!sourcePage || body.includes(sourcePage)) return body;
  return `${body}\n\nSource page: ${sourcePage}`;
}

/**
 * Build the pack. Throws with `.missing` naming every field that is not usable,
 * so the gate can report why there is no pack instead of writing half of one.
 */
export function buildRumblePack(input) {
  const missing = [];
  const title = fitTitle(input.title);
  if (!title) missing.push("title");
  const description = String(input.description ?? "").trim();
  if (!description) missing.push("description");
  else {
    if (!/CC0|CC BY|Pixabay Content License|Public domain/i.test(description)) missing.push("description.credits");
    if (!/https:\/\/\S+/.test(description)) missing.push("description.links");
  }
  const query = String(input.query ?? "").trim();
  if (!query) missing.push("query");
  const categories = input.categories || categoriesFor(query);
  if (!categories.primary) missing.push("primaryCategory");
  if (!categories.secondary) missing.push("secondaryCategory");
  const tags = fitTags(input.tags, query);
  if (!tags.length) missing.push("tags");
  const video = input.video || {};
  if (!String(video.localPath ?? "").trim()) missing.push("video.path");
  if (!/^[a-f0-9]{64}$/i.test(String(video.sha256 ?? ""))) missing.push("video.sha256");
  if (!(Number(video.bytes) > 0)) missing.push("video.bytes");
  if (!(Number(video.duration) > 0)) missing.push("video.duration");
  if (missing.length) {
    const err = new Error(`RUMBLE_PACK_INCOMPLETE: ${missing.join(", ")}`);
    err.code = "RUMBLE_PACK_INCOMPLETE";
    err.missing = missing;
    throw err;
  }

  const short = (input.kind || "short") === "short";
  const spec = short ? SHORT_SPEC : LONG_SPEC;
  const width = Number(video.width) || spec.width;
  const height = Number(video.height) || spec.height;

  return {
    platform: "rumble",
    form: "browser upload (no API token exists for us)",
    formUrl: FORM_URL,
    account: ACCOUNT,
    episode: String(input.episode ?? ""),
    item: String(input.item ?? ""),
    kind: input.kind || "short",
    preparedAt: (input.now || new Date()).toISOString(),
    title,
    titleCut: title !== String(input.title ?? "").replace(/\s+/g, " ").trim(),
    description,
    primaryCategory: categories.primary,
    secondaryCategory: categories.secondary,
    categoryAlternates: categories.alternates || {},
    tags,
    video: {
      localPath: String(video.localPath),
      artifact: String(input.artifact || ""),
      pathInArtifact: String(input.pathInArtifact || ""),
      bytes: Number(video.bytes),
      sha256: String(video.sha256).toLowerCase(),
      duration: Number(Number(video.duration).toFixed(2)),
      width,
      height,
      vertical: height > width,
    },
    cover: input.cover || null,
    licence: { ...LICENCE },
    consent: CONSENT.map((c) => ({ ...c })),
    source: {
      query,
      evidence: String(input.evidence ?? "").trim() || null,
      demand: String(input.demand ?? "").trim() || null,
      page: String(input.sourcePage ?? "").trim() || sourcePageFor(query, input.evidence),
    },
    uploaded: null,
    note: "Nothing here uploads. Drive the form with loop/RUMBLE.md, then record the URL with loop/rumble-record.mjs.",
  };
}

/** File size of a path, or 0. */
async function bytesOf(path) {
  try {
    return (await stat(path)).size;
  } catch {
    return 0;
  }
}

/** Real pixels of the file when ffprobe is there; the render spec otherwise. */
export function probeSize(videoPath, kind = "short") {
  const spec = kind === "short" ? SHORT_SPEC : LONG_SPEC;
  if (!videoPath || !existsSync(videoPath)) return { ...spec };
  try {
    const out = execFileSync(
      FFPROBE,
      ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0:s=x", videoPath],
      { encoding: "utf8" },
    ).trim();
    const [w, h] = out.split("x").map(Number);
    if (w > 0 && h > 0) return { width: w, height: h, vertical: h > w };
  } catch {
    // no ffprobe here: the render spec is the answer
  }
  return { ...spec };
}

/**
 * The cover. It is the poster the run already made when one is given, copied
 * next to the pack so the upload needs no new picture; otherwise one frame of
 * the Short itself, cut the same way loop/thumb.mjs cuts the YouTube poster.
 * A missing cover never stops the pack: the form also offers frames.
 */
export async function makeCover({ videoPath, posterPath = "", outPath, duration = 0, kind = "short" }) {
  await mkdir(resolve(outPath, ".."), { recursive: true });
  if (posterPath && existsSync(posterPath)) {
    await copyFile(posterPath, outPath);
    return { path: outPath, bytes: await bytesOf(outPath), source: "poster from this run" };
  }
  if (!videoPath || !existsSync(videoPath)) return { path: null, missing: "no poster and no video" };
  const at = Math.max(1, Number(duration) * 0.32 || 1);
  const spec = kind === "short" ? SHORT_SPEC : LONG_SPEC;
  try {
    execFileSync(FFMPEG, [
      "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
      "-ss", at.toFixed(2), "-i", videoPath,
      "-frames:v", "1",
      "-vf", `scale=${spec.width}:${spec.height}:force_original_aspect_ratio=increase,crop=${spec.width}:${spec.height},eq=brightness=0.04:saturation=1.18`,
      "-q:v", "3", outPath,
    ], { encoding: "utf8" });
  } catch (err) {
    return { path: null, missing: "ffmpeg could not cut a frame", error: String(err?.stderr || err?.message || err).slice(-300) };
  }
  const bytes = await bytesOf(outPath);
  if (bytes < 8000) return { path: null, missing: "frame too small", bytes };
  return { path: outPath, bytes, source: "frame from the Short" };
}

/**
 * Write the pack and the cover for one gated episode.
 * Returns { file, cover, pack }. Throws when the pack fields are not usable.
 */
export async function prepareRumblePack({
  item,
  episodeDir,
  rumbleDir = "rumble",
  videoPath,
  posterPath = "",
  artifact = "",
  now = new Date(),
}) {
  const episode = basename(String(episodeDir || "").replace(/\/+$/, "")) || String(item?.id || "");
  if (!episode) throw new Error("RUMBLE_PACK_INCOMPLETE: episode");
  const dir = resolve(rumbleDir);
  await mkdir(dir, { recursive: true });

  const kind = item?.kind || "short";
  const localPath = String(videoPath || item?.localAsset || "");
  const size = probeSize(localPath, kind);
  const coverPath = join(dir, `${episode}-cover.jpg`);
  const cover = await makeCover({
    videoPath: localPath,
    posterPath,
    outPath: coverPath,
    duration: Number(item?.duration) || 0,
    kind,
  });

  const pack = buildRumblePack({
    episode,
    item: item?.id || "",
    kind,
    title: item?.title,
    query: item?.query,
    evidence: item?.evidence,
    demand: item?.demand,
    description: withSourceLink(item?.description, sourcePageFor(item?.query, item?.evidence)),
    tags: item?.tags,
    video: {
      localPath,
      sha256: item?.sha256,
      bytes: item?.bytes,
      duration: item?.duration,
      width: size.width,
      height: size.height,
    },
    // The repo path is what a person opens; the file path is where it sat on
    // the runner. Both are recorded so neither is guessed later.
    cover: cover.path
      ? { path: join(basename(dir), basename(coverPath)), file: cover.path, bytes: cover.bytes, source: cover.source, vertical: size.vertical }
      : { path: null, missing: cover.missing },
    artifact,
    pathInArtifact: artifact ? `${episode}.mp4` : "",
    sourcePage: sourcePageFor(item?.query, item?.evidence),
    now,
  });

  const file = join(dir, `${episode}.json`);
  await writeFile(file, `${JSON.stringify(pack, null, 2)}\n`);
  return { file, cover, pack };
}

// --- run alone ---------------------------------------------------------------
const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const arg = (name, fallback = "") => {
    const i = process.argv.indexOf(`--${name}`);
    return i > -1 ? String(process.argv[i + 1] || "") : fallback;
  };
  const episodeDir = arg("episode");
  const file = arg("file");
  if (!episodeDir || !file || !existsSync(file)) {
    console.error(JSON.stringify({ pack: "STOP", reason: "USAGE", detail: "pass --episode <dir> --file <mp4>" }, null, 2));
    process.exit(1);
  }
  const descriptionText = await readFile(join(episodeDir, "description.txt"), "utf8");
  const parsed = /^TITLE:[ \t]*(.+?)[ \t]*\r?\n\s*\r?\nDESCRIPTION:[ \t]*\r?\n([\s\S]*)$/.exec(descriptionText.trim());
  if (!parsed) {
    console.error(JSON.stringify({ pack: "STOP", reason: "DESCRIPTION_INCOMPLETE", detail: join(episodeDir, "description.txt") }, null, 2));
    process.exit(1);
  }
  const sha256 = (await import("node:crypto")).createHash("sha256").update(await readFile(file)).digest("hex");
  try {
    const out = await prepareRumblePack({
      item: {
        id: `${basename(episodeDir)}-short-1`,
        kind: "short",
        title: arg("title") || parsed[1].trim(),
        description: withSourceLink(parsed[2], sourcePageFor(arg("query"), arg("evidence"))),
        query: arg("query"),
        evidence: arg("evidence"),
        demand: arg("demand"),
        tags: ["documentary", "facts"],
        sha256,
        bytes: await bytesOf(file),
        duration: Number(arg("duration")),
        localAsset: file,
      },
      episodeDir,
      rumbleDir: arg("out", "rumble"),
      videoPath: file,
      posterPath: arg("poster"),
    });
    console.log(JSON.stringify({ pack: "WRITTEN", file: out.file, title: out.pack.title, cover: out.pack.cover, categories: [out.pack.primaryCategory, out.pack.secondaryCategory] }, null, 2));
  } catch (err) {
    console.error(JSON.stringify({ pack: "REFUSED", reason: err.code || "PACK_FAILED", missing: err.missing || [], detail: String(err?.message || err) }, null, 2));
    process.exit(1);
  }
}
