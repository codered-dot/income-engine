/**
 * Read one published video back through the YouTube Data API and write the
 * answer to loop/readback.json. It uploads nothing. The only write it can make
 * is an optional custom thumbnail, and it reports the exact refusal if YouTube
 * rejects it.
 *
 *   node loop/readback.mjs <videoId> [thumbUrl]
 *
 * With no videoId it reads the newest real record in loop/ledger.json.
 *
 * The record is written even when the read fails, so the reason is kept in the
 * repo. A token without the read scope is a known gap, not a failed run: the
 * script records it and exits 0.
 */
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";

const LEDGER = new URL("./ledger.json", import.meta.url);
const OUT = new URL("./readback.json", import.meta.url);

const argId = (process.argv[2] || "").trim();
const thumbUrl = (process.argv[3] || "").trim();

async function youtubeAccessToken() {
  const { YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, YOUTUBE_REFRESH_TOKEN } = process.env;
  if (!YOUTUBE_CLIENT_ID || !YOUTUBE_CLIENT_SECRET || !YOUTUBE_REFRESH_TOKEN) {
    throw new Error("MISSING_SECRET:YOUTUBE_CLIENT_ID|YOUTUBE_CLIENT_SECRET|YOUTUBE_REFRESH_TOKEN");
  }
  const body = new URLSearchParams({
    client_id: YOUTUBE_CLIENT_ID,
    client_secret: YOUTUBE_CLIENT_SECRET,
    refresh_token: YOUTUBE_REFRESH_TOKEN,
    grant_type: "refresh_token",
  });
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  const json = await res.json();
  if (!res.ok || !json.access_token) {
    throw new Error(`youtube token: ${JSON.stringify(json).slice(0, 200)}`);
  }
  return json.access_token;
}

async function newestLedgerId() {
  if (!existsSync(LEDGER)) return "";
  const ledger = JSON.parse(await readFile(LEDGER, "utf8"));
  const rows = (ledger.records || []).filter((r) => r.ok && !r.dryRun && r.id && r.id !== "DRY_RUN");
  rows.sort((a, b) => String(a.at).localeCompare(String(b.at)));
  return rows.length ? rows[rows.length - 1].id : "";
}

function secondsOf(iso) {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso || "");
  if (!m) return null;
  return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
}

async function tryThumbnail(token, videoId) {
  if (!thumbUrl) return { attempted: false, note: "no thumbnail URL given" };
  const image = await fetch(thumbUrl, { headers: { "user-agent": "CodeRed-publish-loop/1.0" } });
  if (!image.ok) {
    return { attempted: true, ok: false, note: `thumbnail download ${image.status}` };
  }
  const bytes = Buffer.from(await image.arrayBuffer());
  const res = await fetch(
    `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(videoId)}`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": image.headers.get("content-type") || "image/jpeg",
        "content-length": String(bytes.length),
      },
      body: bytes,
    },
  );
  const text = await res.text();
  return {
    attempted: true,
    ok: res.ok,
    status: res.status,
    bytes: bytes.length,
    note: res.ok ? "thumbnail set" : text.slice(0, 400),
  };
}

// The public watch page answers the one question the rail really needs - how many
// views - with no OAuth scope at all. The Data API read kept coming back 403
// "insufficient authentication scopes" because the token was consented for upload
// only, which left the rail blind to its own results. This is the fallback, and it
// needs nothing from anyone.
async function publicRead(videoId) {
  const url = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&hl=en&gl=US`;
  const res = await fetch(url, {
    headers: {
      "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
      "accept-language": "en-US,en",
    },
    signal: AbortSignal.timeout(25_000),
  }).catch(() => null);
  if (!res || !res.ok) return { ok: false, why: res ? `HTTP_${res.status}` : "FETCH_FAILED", url };
  const html = await res.text();
  const viewsMatch = html.match(/"viewCount":"(\d+)"/);
  const views = viewsMatch ? Number(viewsMatch[1]) : null;

  // The title and the channel come from oEmbed, which answers cleanly and never
  // needs a session; the watch page is only trusted for the view count.
  let meta = null;
  const oembed = await fetch(
    `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`,
    { signal: AbortSignal.timeout(20_000) },
  ).catch(() => null);
  if (oembed && oembed.ok) meta = await oembed.json().catch(() => null);

  return {
    ok: views !== null,
    why: views === null ? "NO_VIEW_COUNT_IN_PAGE" : "",
    url,
    views,
    title: meta?.title ?? null,
    channel: meta?.author_name ?? null,
    thumbnail: meta?.thumbnail_url ?? null,
  };
}

const videoId = argId || (await newestLedgerId());
if (!videoId) throw new Error("no video id: pass one, or publish first");

let token = "";
try {
  token = await youtubeAccessToken();
} catch (err) {
  const out = {
    checkedAt: new Date().toISOString(),
    videoId,
    url: `https://youtu.be/${videoId}`,
    watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
    ok: false,
    httpStatus: null,
    error: String(err?.message || err).slice(0, 600),
    note: "No usable YouTube token for a read-back. Upload scope is enough to publish, not to read.",
    publicPage: await publicRead(videoId).catch(() => ({ ok: false, why: "FETCH_FAILED" })),
  };
  await writeFile(OUT, `${JSON.stringify(out, null, 2)}\n`);
  console.log(JSON.stringify(out, null, 2));
  process.exit(0);
}

const res = await fetch(
  `https://www.googleapis.com/youtube/v3/videos?part=snippet,status,contentDetails,processingDetails&id=${encodeURIComponent(videoId)}`,
  { headers: { authorization: `Bearer ${token}` } },
);
const json = await res.json().catch(() => ({}));
const video = (json.items || [])[0];

if (!res.ok || !video) {
  const out = {
    checkedAt: new Date().toISOString(),
    videoId,
    url: `https://youtu.be/${videoId}`,
    watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
    ok: false,
    httpStatus: res.status,
    error: res.ok ? `videos.list returned no item for ${videoId}` : JSON.stringify(json).slice(0, 600),
    note: "videos.list needs an OAuth scope that can read a video back: youtube.readonly or youtube.force-ssl. The upload scope youtube.upload cannot read.",
    publicPage: await publicRead(videoId).catch(() => ({ ok: false, why: "FETCH_FAILED" })),
  };
  await writeFile(OUT, `${JSON.stringify(out, null, 2)}\n`);
  console.log(JSON.stringify(out, null, 2));
  // A token without the read scope is a known gap, not a failed run: record it
  // and exit clean so the upload that did work stays green.
  process.exit(0);
}

const publicPage = await publicRead(videoId).catch((err) => ({ ok: false, why: String(err?.message || err).slice(0, 200) }));

const thumbnail = await tryThumbnail(token, videoId).catch((err) => ({
  attempted: true,
  ok: false,
  note: String(err?.message || err).slice(0, 300),
}));

const out = {
  checkedAt: new Date().toISOString(),
  videoId,
  url: `https://youtu.be/${videoId}`,
  watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
  ok: true,
  title: video.snippet?.title ?? null,
  channelTitle: video.snippet?.channelTitle ?? null,
  publishedAt: video.snippet?.publishedAt ?? null,
  privacyStatus: video.status?.privacyStatus ?? null,
  uploadStatus: video.status?.uploadStatus ?? null,
  madeForKids: video.status?.madeForKids ?? null,
  selfDeclaredMadeForKids: video.status?.selfDeclaredMadeForKids ?? null,
  categoryId: video.snippet?.categoryId ?? null,
  defaultLanguage: video.snippet?.defaultLanguage ?? null,
  tags: video.snippet?.tags ?? [],
  durationIso: video.contentDetails?.duration ?? null,
  durationSeconds: secondsOf(video.contentDetails?.duration),
  processingStatus: video.processingDetails?.processingStatus ?? null,
  processingProgress: video.processingDetails?.processingProgress ?? null,
  descriptionLength: (video.snippet?.description || "").length,
  descriptionFirstLine: (video.snippet?.description || "").split("\n")[0] ?? "",
  thumbnail,
  publicPage,
};

await writeFile(OUT, `${JSON.stringify(out, null, 2)}\n`);
console.log(JSON.stringify(out, null, 2));
