/**
 * CodeRed publish loop.
 * One run = one pass over queue.json. Publishes at most one asset per enabled
 * platform, records each success in ledger.json, prints a short report.
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";

const QUEUE = new URL("./queue.json", import.meta.url);
const LEDGER = new URL("./ledger.json", import.meta.url);

const platforms = (process.env.LOOP_PLATFORMS || "youtube")
  .split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
const dryRun = process.env.LOOP_DRY_RUN === "1";
const maxUploads = Number(process.env.LOOP_MAX_UPLOADS || "1") || 1;

const readJson = async (url, fallback) => (existsSync(url) ? JSON.parse(await readFile(url, "utf8")) : fallback);

const queue = await readJson(QUEUE, { items: [] });
const ledger = await readJson(LEDGER, { records: [] });

// Some asset hosts close the connection for the default undici user agent.
const UA = "CodeRed-publish-loop/1.0";

const hashOf = async (url) => {
  let res;
  try {
    res = await fetch(url, { headers: { "user-agent": UA } });
  } catch (err) {
    throw new Error(`fetch ${url} -> ${err.cause?.message || err.message}`);
  }
  if (!res.ok) throw new Error(`fetch ${url} -> ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  return { sha256: createHash("sha256").update(buf).digest("hex"), buf };
};

const alreadyPublished = (sha256, platform) =>
  ledger.records.some((r) => r.sha256 === sha256 && r.platform === platform && r.ok);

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
  if (!res.ok || !json.access_token) throw new Error(`youtube token: ${JSON.stringify(json).slice(0, 200)}`);
  return json.access_token;
}

async function publishYouTube(item, buf) {
  const token = await youtubeAccessToken();
  const meta = {
    snippet: {
      title: item.title.slice(0, 100),
      description: item.description.slice(0, 5000),
      tags: (item.tags || []).slice(0, 30),
      categoryId: item.categoryId || "28",
      defaultLanguage: item.language || "en",
    },
    status: {
      privacyStatus: item.privacy || "public",
      selfDeclaredMadeForKids: false,
      license: "youtube",
    },
  };
  const init = await fetch(
    "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json; charset=utf-8",
        "x-upload-content-type": "video/mp4",
        "x-upload-content-length": String(buf.length),
      },
      body: JSON.stringify(meta),
    },
  );
  if (!init.ok) throw new Error(`youtube init ${init.status}: ${(await init.text()).slice(0, 200)}`);
  const location = init.headers.get("location");
  if (!location) throw new Error("youtube init: no upload location");
  if (dryRun) return { id: "DRY_RUN", url: "DRY_RUN" };

  const put = await fetch(location, {
    method: "PUT",
    headers: { "content-type": "video/mp4", "content-length": String(buf.length) },
    body: buf,
  });
  const out = await put.json().catch(() => ({}));
  if (!put.ok) throw new Error(`youtube upload ${put.status}: ${JSON.stringify(out).slice(0, 200)}`);
  return { id: out.id, url: `https://www.youtube.com/watch?v=${out.id}` };
}

const adapters = { youtube: publishYouTube };
const report = [];
let uploads = 0;

for (const item of queue.items || []) {
  if (uploads >= maxUploads) break;
  if (item.status !== "ready") continue;
  if (item.licences !== "cleared") { report.push({ item: item.id, skipped: "LICENCES_PENDING" }); continue; }
  let file;
  try { file = await hashOf(item.assetUrl); }
  catch (err) { report.push({ item: item.id, error: String(err.message || err) }); continue; }
  for (const platform of platforms) {
    if (uploads >= maxUploads) break;
    const adapter = adapters[platform];
    if (!adapter) { report.push({ item: item.id, platform, skipped: "NO_ADAPTER" }); continue; }
    if (alreadyPublished(file.sha256, platform)) { report.push({ item: item.id, platform, skipped: "ALREADY_PUBLISHED" }); continue; }
    try {
      const res = await adapter(item, file.buf);
      ledger.records.push({ sha256: file.sha256, platform, item: item.id, id: res.id, url: res.url, at: new Date().toISOString(), ok: true, dryRun });
      report.push({ item: item.id, platform, ok: true, url: res.url });
      uploads += 1;
    } catch (err) {
      report.push({ item: item.id, platform, ok: false, error: String(err.message || err).slice(0, 300) });
    }
  }
}

ledger.updatedAt = new Date().toISOString();
await writeFile(LEDGER, JSON.stringify(ledger, null, 2) + "\n");
console.log(JSON.stringify({ at: ledger.updatedAt, platforms, dryRun, uploads, report }, null, 2));
