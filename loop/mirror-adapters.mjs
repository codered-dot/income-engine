/**
 * The four non-YouTube publish paths, and the numbers each platform accepts.
 *
 * Checked 2026-12-14:
 *   dailymotion  legacy Platform API: GET /file/upload, POST the file, POST
 *                /me/videos. Title 1-255, description 3000, 4 GB and 2 h per
 *                file, 15 videos per 24 h. Free. Reads the file from disk.
 *   rumble       POST rumble.com/api/simple-upload.php with a 40-character
 *                access token that Rumble issues by hand. Free. Reads the file
 *                from disk.
 *   odysee       LBRY proxy publish with remote_url only: the server fetches
 *                the file, so the master must already be on a public URL. A
 *                publish also stakes a bid in LBC, so it needs the owner's word.
 *   tiktok       Content Posting API pulls from a public URL too, and an
 *                unaudited app can only post SELF_ONLY. Not a public path yet.
 *
 * No token is ever printed or returned by this file.
 */
export const UA = "CodeRed-publish-loop/1.0 (+https://blog.codered-engine.workers.dev/)";

export const RULES = {
  dailymotion: { title: 255, description: 3000, tags: 10, maxBytes: 4 * 1024 ** 3, perDay: 12, fromDisk: true },
  rumble: { title: 100, description: 20000, tags: 8, maxBytes: 2 * 1024 ** 3, perDay: 4, fromDisk: true },
  odysee: { title: 255, description: 5000, tags: 10, perDay: 4, fromDisk: false },
  tiktok: { title: 2200, description: 2200, tags: 6, perDay: 4, fromDisk: false },
};

const envOf = (name) => String(process.env[name] || "").trim();
export const clamp = (s, n) => (String(s).length <= n ? String(s) : `${String(s).slice(0, n - 1).trimEnd()}…`);

/** A complete credential set, or the names that are missing. Never a partial call. */
export function credentials(platform) {
  const need = {
    dailymotion: ["DAILYMOTION_CLIENT_ID", "DAILYMOTION_CLIENT_SECRET"],
    rumble: ["RUMBLE_ACCESS_TOKEN"],
    odysee: ["ODYSEE_AUTH_TOKEN", "ODYSEE_CHANNEL_ID"],
    tiktok: ["TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_SECRET", "TIKTOK_ACCESS_TOKEN"],
  }[platform] || [];
  const missing = need.filter((n) => !envOf(n));
  let blocked = null;
  if (platform === "odysee" && envOf("LOOP_ALLOW_DEPOSIT") !== "1") {
    blocked = "NEEDS_CLAIM_DEPOSIT: a publish stakes LBC. Set LOOP_ALLOW_DEPOSIT=1 only if the owner agreed to that spend.";
  }
  if (platform === "tiktok" && envOf("TIKTOK_AUDITED") !== "true") {
    blocked = "NOT_AUDITED: an unaudited TikTok app can only post SELF_ONLY, so a public post is not possible yet.";
  }
  return { missing, blocked };
}

async function dailymotionToken() {
  const form = new URLSearchParams({
    client_id: envOf("DAILYMOTION_CLIENT_ID"),
    client_secret: envOf("DAILYMOTION_CLIENT_SECRET"),
  });
  if (envOf("DAILYMOTION_REFRESH_TOKEN")) {
    form.set("grant_type", "refresh_token");
    form.set("refresh_token", envOf("DAILYMOTION_REFRESH_TOKEN"));
  } else {
    // An app-only token can read; writing into a user's channel needs a user token.
    form.set("grant_type", "client_credentials");
    form.set("scope", "manage_videos userinfo");
  }
  const res = await fetch("https://oauth2.dailymotion.com/v2/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: form,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) throw new Error(`dailymotion token HTTP ${res.status}: ${JSON.stringify(json).slice(0, 200)}`);
  return json.access_token;
}

async function postDailymotion(item, buf) {
  const token = await dailymotionToken();
  const session = await fetch("https://api.dailymotion.com/file/upload", { headers: { authorization: `Bearer ${token}` } });
  if (!session.ok) throw new Error(`dailymotion file/upload HTTP ${session.status}: ${(await session.text()).slice(0, 200)}`);
  const { upload_url: uploadUrl } = await session.json().catch(() => ({}));
  if (!uploadUrl) throw new Error("dailymotion file/upload: no upload_url");

  const form = new FormData();
  form.append("file", new Blob([buf], { type: "video/mp4" }), item.fileName);
  const up = await fetch(uploadUrl, { method: "POST", body: form });
  if (!up.ok) throw new Error(`dailymotion upload HTTP ${up.status}: ${(await up.text()).slice(0, 200)}`);
  const fileUrl = (await up.json().catch(() => ({}))).url || uploadUrl;

  const body = new URLSearchParams({
    url: fileUrl,
    title: item.title,
    description: item.description,
    tags: item.tags.join(","),
    channel: "auto",
    published: "1",
    is_created_for_kids: "false",
  });
  const made = await fetch("https://api.dailymotion.com/me/videos", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  const text = await made.text();
  if (!made.ok) throw new Error(`dailymotion me/videos HTTP ${made.status}: ${text.slice(0, 300)}`);
  const video = JSON.parse(text);
  if (!video.id) throw new Error("dailymotion me/videos: no id in the reply");
  return { id: video.id, url: `https://www.dailymotion.com/video/${video.id}` };
}

async function postRumble(item, buf) {
  const form = new FormData();
  form.append("access_token", envOf("RUMBLE_ACCESS_TOKEN"));
  form.append("title", item.title);
  form.append("description", item.description);
  form.append("license_type", "0");
  form.append("video", new Blob([buf], { type: "video/mp4" }), item.fileName);
  const res = await fetch("https://rumble.com/api/simple-upload.php", { method: "POST", body: form });
  const text = await res.text();
  if (!res.ok) throw new Error(`rumble simple-upload HTTP ${res.status}: ${text.slice(0, 300)}`);
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`rumble simple-upload: reply was not JSON: ${text.slice(0, 200)}`);
  }
  const url = json.video_url || json.url;
  if (!url) throw new Error(`rumble simple-upload: accepted with no video URL: ${text.slice(0, 200)}`);
  return { id: String(json.video_id || url.split("/").pop()), url };
}

async function postOdysee(item) {
  const form = new FormData();
  form.append("remote_url", item.publicFileUrl);
  form.append("json_payload", JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "publish",
    params: {
      name: item.slug,
      bid: envOf("ODYSEE_BID") || "0.001",
      channel_id: envOf("ODYSEE_CHANNEL_ID"),
      title: item.title,
      description: item.description,
      tags: item.tags,
      languages: ["en"],
      fee_amount: "0",
    },
  }));
  const token = envOf("ODYSEE_AUTH_TOKEN");
  const auth = token.startsWith("eyJ") ? { authorization: `Bearer ${token}` } : { "x-lbry-auth-token": token };
  const base = (envOf("ODYSEE_API_BASE") || "https://api.na-backend.odysee.com").replace(/\/+$/, "");
  const res = await fetch(`${base}/api/v1/proxy`, { method: "POST", headers: { accept: "application/json", ...auth }, body: form });
  const text = await res.text();
  const reply = JSON.parse(text || "{}");
  if (reply.error) throw new Error(`odysee publish ${reply.error.code}: ${String(reply.error.message).slice(0, 200)}`);
  const claim = reply.result?.claim || reply.result || {};
  if (!claim.claim_id) throw new Error(`odysee publish: no claim id: ${text.slice(0, 200)}`);
  return { id: claim.claim_id, url: claim.canonical_url || `https://odysee.com/${item.slug}:${claim.claim_id}` };
}

/**
 * TikTok Content Posting API init body. video_cover_timestamp_ms is REQUIRED
 * here: TikTok falls back to the first frame when it is missing or invalid.
 * The value must be measured from the video file (firstBrightFrameMs), never
 * hardcoded to 1000.
 */
export function buildTikTokInit(item) {
  const ts = Number(item?.coverTimestampMs);
  if (!Number.isFinite(ts) || ts < 0) {
    const err = new Error("TIKTOK_COVER_TIMESTAMP_REQUIRED: video_cover_timestamp_ms must be measured from the video file");
    err.code = "TIKTOK_COVER_TIMESTAMP_REQUIRED";
    throw err;
  }
  return {
    post_info: {
      title: item.description,
      privacy_level: "PUBLIC_TO_EVERYONE",
      disable_comment: false,
      video_cover_timestamp_ms: Math.round(ts),
    },
    source_info: { source: "PULL_FROM_URL", video_url: item.publicFileUrl },
  };
}

async function postTikTok(item) {
  const res = await fetch("https://open.tiktokapis.com/v2/post/publish/video/init/", {
    method: "POST",
    headers: { authorization: `Bearer ${envOf("TIKTOK_ACCESS_TOKEN")}`, "content-type": "application/json; charset=UTF-8" },
    body: JSON.stringify(buildTikTokInit(item)),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.data?.publish_id) throw new Error(`tiktok publish/init HTTP ${res.status}: ${JSON.stringify(json).slice(0, 250)}`);
  return { id: json.data.publish_id, url: "https://www.tiktok.com/@coderedengine" };
}

const POST = { dailymotion: postDailymotion, rumble: postRumble, odysee: postOdysee, tiktok: postTikTok };

/** One upload, one decision. Throws with the platform's own words on failure. */
export async function uploadTo(platform, item, buf) {
  const rule = RULES[platform];
  if (!rule.fromDisk && !item.publicFileUrl) {
    const err = new Error(`${platform} fetches the file from a public URL and the master is not hosted`);
    err.skipped = "NEEDS_PUBLIC_FILE_URL";
    throw err;
  }
  return POST[platform](item, buf);
}

/** Signed-out read-back: what a viewer sees at the public URL. */
export async function readBack(platform, url) {
  const out = { url, status: null, title: null, visibility: null };
  if (platform === "dailymotion") {
    const id = url.split("/").pop();
    const res = await fetch(
      `https://api.dailymotion.com/video/${encodeURIComponent(id)}?fields=id,title,visibility,created_time`,
      { headers: { "user-agent": UA } },
    );
    out.status = res.status;
    const json = await res.json().catch(() => ({}));
    out.title = json.title ?? null;
    out.visibility = json.visibility ?? null;
    return out;
  }
  const res = await fetch(url, { headers: { "user-agent": UA }, redirect: "follow" });
  out.status = res.status;
  const html = await res.text();
  const live = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] || /"title":"([^"]{1,200})"/.exec(html)?.[1] || null;
  out.title = live ? live.replace(/\s+/g, " ").trim().slice(0, 200) : null;
  return out;
}

/** The item as one platform sees it. The credit block and licence line are untouched. */
export function forPlatform(source, platform) {
  const rule = RULES[platform];
  return {
    ...source,
    title: clamp(source.title, rule.title),
    description: clamp(source.description, rule.description),
    tags: source.tags.slice(0, rule.tags),
    slug: source.slug.slice(0, 60),
  };
}

export function parseDescription(text) {
  const m = /^TITLE:[ \t]*(.+?)[ \t]*\r?\n\s*\r?\nDESCRIPTION:[ \t]*\r?\n([\s\S]*)$/.exec(String(text).replace(/^\uFEFF/, "").trim());
  if (!m) return null;
  const body = `${m[2].replace(/\s+$/, "")}\n`;
  const tags = [];
  for (const tag of body.match(/#[A-Za-z0-9_]+/g) || []) if (!tags.includes(tag.slice(1))) tags.push(tag.slice(1));
  return { title: m[1].trim(), description: body, tags: tags.slice(0, 30) };
}
