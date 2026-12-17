/**
 * Read-back before any link: prove the uploaded video the way a stranger sees it.
 *
 * An upload response is a claim, not a link. Every platform must pass one public
 * check before broadcast.mjs is allowed to write a ledger row, mark the queue
 * item uploaded, or print a link:
 *
 *   dailymotion  GET https://api.dailymotion.com/video/<id>?fields=id,url,status,private,created_time
 *                require status "published", private false, and url
 *                https://www.dailymotion.com/video/<id>
 *   youtube      public watch page playabilityStatus OK for this video id
 *                (oEmbed fallback when the watch page is not parseable)
 *   tiktok       public oEmbed for https://www.tiktok.com/@<user>/video/<id>
 *   odysee       public claim page returns a matching canonical claim URL
 *   rumble       the browser adapter already reads the public page as a
 *                stranger; its publicCheck is accepted only for the same id/url
 *
 * Any partner/.../media/... URL is NOT_A_PUBLIC_LINK. A disagreement or a
 * missing public proof stops the item with an exact reason. No number or link
 * is guessed.
 */
import { Stop } from "./browser/session.mjs";

const BROWSER_UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const STOPWORDS = new Set([
  "details", "video", "videos", "media", "upload", "uploads", "uploader", "draft", "drafts",
  "public", "private", "published", "publish", "unlisted", "partner", "channel", "playlist",
  "playlists", "thumbnail", "source", "status", "string", "number", "boolean", "object", "array",
  "default", "undefined", "null", "true", "false", "error", "result", "response", "data",
]);

const clean = (value) => String(value ?? "").trim();

export function isPartnerMediaUrl(url) {
  const text = clean(url);
  if (!text) return false;
  return /\/partner\/[^?#]*\/media\//i.test(text);
}

export function isDailymotionVideoId(value) {
  const id = clean(value);
  return /^[A-Za-z0-9]{6,32}$/.test(id) && !STOPWORDS.has(id.toLowerCase());
}

export function isDailymotionFreshId(value) {
  return isDailymotionVideoId(value);
}

/** Search an upload response JSON for a real Dailymotion video id. */
export function findDailymotionIdInJson(value) {
  const seen = new Set();
  const walk = (node, depth = 0) => {
    if (!node || depth > 8) return null;
    if (typeof node !== "object") return null;
    if (seen.has(node)) return null;
    seen.add(node);
    if (Array.isArray(node)) {
      for (const item of node) {
        const hit = walk(item, depth + 1);
        if (hit) return hit;
      }
      return null;
    }
    const rawId = node.id ?? node.video_id ?? node.videoId;
    if (typeof rawId === "string" && isDailymotionVideoId(rawId)) {
      // A video object has at least one video-like field, or lives under a
      // key whose name names a video. Reject unrelated analytics ids.
      const keys = Object.keys(node).map((key) => key.toLowerCase());
      const videoLike = keys.some((key) =>
        ["title", "url", "created_time", "status", "private", "duration", "owner", "thumbnail_url", "thumbnail_360_url"].includes(key),
      );
      if (videoLike || depth > 0) return rawId.trim();
    }
    for (const child of Object.values(node)) {
      const hit = walk(child, depth + 1);
      if (hit) return hit;
    }
    return null;
  };
  return walk(value);
}

/** Newest channel media item with a fresh created_time, or null. */
export function freshDailymotionVideo(items, { startedAtMs = Date.now(), windowMs = 15 * 60_000 } = {}) {
  const list = Array.isArray(items) ? items : [];
  const start = Number(startedAtMs);
  const cutoffMs = (Number.isFinite(start) ? start : Date.now()) - Number(windowMs || 0);
  const fresh = list
    .filter((item) => item && isDailymotionVideoId(item.id) && Number.isFinite(Number(item.created_time)))
    .filter((item) => Number(item.created_time) * 1000 >= cutoffMs);
  fresh.sort((a, b) => Number(b.created_time) - Number(a.created_time));
  return fresh[0] || null;
}

export function dailymotionApiBase(explicit = null) {
  return clean(explicit || process.env.DAILYMOTION_API_BASE || "https://api.dailymotion.com").replace(/\/+$/, "");
}

/** Resolve a real Dailymotion id from the newest channel media with a fresh created_time. */
export async function resolveFreshDailymotionId({
  channel,
  startedAtMs = Date.now(),
  fetchImpl = fetch,
  apiBase = null,
  windowMs = 15 * 60_000,
} = {}) {
  const who = clean(channel);
  if (!who) return { id: null, item: null, detail: "no Dailymotion channel configured", error: "NO_CHANNEL" };
  const url = `${dailymotionApiBase(apiBase)}/user/${encodeURIComponent(who)}/videos?fields=id,title,created_time,status,private,url&limit=20&sort=recent`;
  try {
    const res = await fetchImpl(url, { headers: { accept: "application/json", "user-agent": BROWSER_UA } });
    const body = await res.text().catch(() => "");
    if (!res.ok) return { id: null, item: null, detail: `channel media HTTP ${res.status}: ${body.slice(0, 200)}`, error: `HTTP_${res.status}` };
    let json;
    try {
      json = JSON.parse(body);
    } catch {
      return { id: null, item: null, detail: `channel media returned non-JSON: ${body.slice(0, 160)}`, error: "BAD_JSON" };
    }
    const list = Array.isArray(json?.list) ? json.list : [];
    const item = freshDailymotionVideo(list, { startedAtMs, windowMs });
    return {
      id: item?.id ? String(item.id).trim() : null,
      item: item || null,
      detail: item
        ? `newest fresh channel media ${item.id} created_time ${item.created_time} title "${String(item.title || "").slice(0, 120)}"`
        : `channel media returned ${list.length} item(s), none with a fresh created_time`,
      error: null,
    };
  } catch (err) {
    return { id: null, item: null, detail: `channel media request failed: ${String(err?.message || err).slice(0, 200)}`, error: "FETCH_FAILED" };
  }
}

function assertHttpUrl(url, platform) {
  let parsed;
  try {
    parsed = new URL(clean(url));
  } catch {
    throw new Stop("NOT_A_PUBLIC_LINK", `${platform}: "${clean(url).slice(0, 200)}" is not an http(s) address`);
  }
  if (!/^https?:$/.test(parsed.protocol)) {
    throw new Stop("NOT_A_PUBLIC_LINK", `${platform}: "${clean(url).slice(0, 200)}" is not an http(s) address`);
  }
  return parsed;
}

/** Validate a public link shape and return its canonical address. */
export function validatePublicUrl(platform, id, url, { claimName = null, claimId = null } = {}) {
  const raw = clean(url);
  const videoId = clean(id);
  if (isPartnerMediaUrl(raw)) {
    throw new Stop("NOT_A_PUBLIC_LINK", `${platform}: ${raw.slice(0, 240)} is a partner/media page, not a public video link`);
  }
  if (!raw) throw new Stop("NOT_A_PUBLIC_LINK", `${platform}: no public address was returned`);
  const parsed = assertHttpUrl(raw, platform);
  const host = parsed.hostname.toLowerCase();

  if (platform === "dailymotion") {
    if (host !== "www.dailymotion.com" && host !== "dailymotion.com") {
      throw new Stop("NOT_A_PUBLIC_LINK", `dailymotion: host ${host} is not a public Dailymotion video address`);
    }
    const path = parsed.pathname.replace(/\/+$/, "");
    if (!videoId || path !== `/video/${videoId}` || parsed.search || parsed.hash) {
      throw new Stop("NOT_A_PUBLIC_LINK", `dailymotion: ${raw.slice(0, 240)} is not shaped https://www.dailymotion.com/video/${videoId || "<id>"}`);
    }
    return `https://www.dailymotion.com/video/${videoId}`;
  }

  if (platform === "youtube") {
    if (!["www.youtube.com", "youtube.com", "m.youtube.com"].includes(host)) {
      throw new Stop("NOT_A_PUBLIC_LINK", `youtube: host ${host} is not a public YouTube video address`);
    }
    if (parsed.pathname.replace(/\/+$/, "") !== "/watch" || parsed.searchParams.get("v") !== videoId) {
      throw new Stop("NOT_A_PUBLIC_LINK", `youtube: ${raw.slice(0, 240)} is not shaped https://www.youtube.com/watch?v=${videoId}`);
    }
    return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
  }

  if (platform === "tiktok") {
    if (!/(^|\.)tiktok\.com$/i.test(host)) {
      throw new Stop("NOT_A_PUBLIC_LINK", `tiktok: host ${host} is not a public TikTok video address`);
    }
    const path = parsed.pathname.replace(/\/+$/, "");
    if (!new RegExp(`^/@[^/]+/video/${videoId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`).test(path)) {
      throw new Stop("NOT_A_PUBLIC_LINK", `tiktok: ${raw.slice(0, 240)} is not shaped https://www.tiktok.com/@<user>/video/${videoId}`);
    }
    return `${parsed.origin}${path}`;
  }

  if (platform === "rumble") {
    if (host !== "rumble.com" && host !== "www.rumble.com") {
      throw new Stop("NOT_A_PUBLIC_LINK", `rumble: host ${host} is not a public Rumble video address`);
    }
    const path = parsed.pathname.replace(/\/+$/, "");
    const ok = Boolean(videoId) && (
      path === `/shorts/${videoId}` ||
      path === `/${videoId}` ||
      path.startsWith(`/${videoId}-`) ||
      path === `/${videoId}.html`
    );
    if (!ok) throw new Stop("NOT_A_PUBLIC_LINK", `rumble: ${raw.slice(0, 240)} does not carry video id ${videoId}`);
    return `${parsed.origin}${path}`;
  }

  if (platform === "odysee") {
    if (host !== "odysee.com" && host !== "www.odysee.com") {
      throw new Stop("NOT_A_PUBLIC_LINK", `odysee: host ${host} is not a public Odysee claim address`);
    }
    const path = parsed.pathname.replace(/\/+$/, "");
    const wantedName = clean(claimName);
    if (wantedName && !path.toLowerCase().includes(`/${wantedName.toLowerCase()}`)) {
      throw new Stop("NOT_A_PUBLIC_LINK", `odysee: ${raw.slice(0, 240)} does not carry claim name ${wantedName}`);
    }
    if (!path.startsWith("/@") || !path.split("/").filter(Boolean).length) {
      throw new Stop("NOT_A_PUBLIC_LINK", `odysee: ${raw.slice(0, 240)} is not a public claim address`);
    }
    return `${parsed.origin}${path}`;
  }

  throw new Stop("NOT_A_PUBLIC_LINK", `${platform}: no public link validator exists`);
}

/** Validate the Dailymotion public API payload. Pure function for tests. */
export function validateDailymotionPublicVideo(payload, id) {
  const videoId = clean(id);
  if (!videoId) throw new Stop("NO_VIDEO_ID_AFTER_UPLOAD", "dailymotion: no real video id to read back");
  if (!payload || typeof payload !== "object") {
    throw new Stop("READBACK_FAILED", `dailymotion: public API returned no object for video ${videoId}`);
  }
  const returnedId = clean(payload.id);
  if (returnedId !== videoId) {
    throw new Stop("READBACK_MISMATCH", `dailymotion: public API returned id "${returnedId || "(empty)"}" for requested id ${videoId}`);
  }
  if (isPartnerMediaUrl(payload.url)) {
    throw new Stop("NOT_A_PUBLIC_LINK", `dailymotion: public API returned ${String(payload.url).slice(0, 240)} — a partner/media page, not a public video link`);
  }
  const url = validatePublicUrl("dailymotion", videoId, payload.url);
  if (payload.status !== "published") {
    throw new Stop("READBACK_NOT_PUBLIC", `dailymotion: video ${videoId} status is ${JSON.stringify(payload.status)}; expected "published"`);
  }
  if (payload.private !== false) {
    throw new Stop("READBACK_NOT_PUBLIC", `dailymotion: video ${videoId} private is ${JSON.stringify(payload.private)}; expected false`);
  }
  const created = Number(payload.created_time);
  if (!Number.isFinite(created)) {
    throw new Stop("READBACK_FAILED", `dailymotion: video ${videoId} read-back has no created_time`);
  }
  return {
    ok: true,
    platform: "dailymotion",
    id: videoId,
    url,
    state: "published",
    status: payload.status,
    private: false,
    created_time: created,
    source: "dailymotion public API /video/<id>?fields=id,url,status,private,created_time",
  };
}

export async function readBackDailymotion(id, { fetchImpl = fetch, apiBase = null } = {}) {
  const videoId = clean(id);
  if (!videoId) throw new Stop("NO_VIDEO_ID_AFTER_UPLOAD", "dailymotion: no real video id to read back");
  const url = `${dailymotionApiBase(apiBase)}/video/${encodeURIComponent(videoId)}?fields=id,url,status,private,created_time`;
  let res;
  try {
    res = await fetchImpl(url, { headers: { accept: "application/json", "user-agent": BROWSER_UA } });
  } catch (err) {
    throw new Stop("READBACK_FAILED", `dailymotion: read-back request failed: ${String(err?.message || err).slice(0, 240)}`);
  }
  const body = await res.text().catch(() => "");
  if (!res.ok) {
    throw new Stop("READBACK_FAILED", `dailymotion: GET ${url} -> HTTP ${res.status}: ${body.slice(0, 240)}`);
  }
  let payload;
  try {
    payload = JSON.parse(body);
  } catch {
    throw new Stop("READBACK_FAILED", `dailymotion: read-back returned non-JSON: ${body.slice(0, 200)}`);
  }
  return validateDailymotionPublicVideo(payload, videoId);
}

function parsePlayability(html) {
  const text = String(html || "");
  const status = text.match(/"playabilityStatus"\s*:\s*\{\s*"status"\s*:\s*"([A-Z_]+)"/);
  const reason = text.match(/"playabilityStatus"\s*:\s*\{[\s\S]{0,900}?"reason"\s*:\s*"([^"]+)"/);
  const videoId = text.match(/"videoId"\s*:\s*"([^"]+)"/);
  return {
    status: status ? status[1] : null,
    reason: reason ? reason[1] : null,
    videoId: videoId ? videoId[1] : null,
  };
}

function parseYouTubeHit(html, id) {
  const parsed = parsePlayability(html);
  const match = parsed.videoId === id || String(html || "").includes(`"videoId":"${id}"`) || String(html || "").includes(`v=${id}`);
  if (!match) return { ok: false, status: parsed.status, reason: parsed.reason || "page did not carry this video id" };
  if (parsed.status !== "OK") {
    return { ok: false, status: parsed.status, reason: parsed.reason || `playabilityStatus is ${parsed.status || "missing"}` };
  }
  return { ok: true, status: parsed.status, reason: null };
}

export async function readBackYoutube(id, { fetchImpl = fetch, watchBase = null, oembedBase = null, title = null } = {}) {
  const videoId = clean(id);
  if (!videoId) throw new Stop("NO_VIDEO_ID_AFTER_UPLOAD", "youtube: no video id to read back");
  const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
  const watchEndpoint = clean(watchBase || process.env.YOUTUBE_WATCH_BASE || "https://www.youtube.com/watch");
  const oembedEndpoint = clean(oembedBase || process.env.YOUTUBE_OEMBED_BASE || "https://www.youtube.com/oembed");

  let watchNote = "";
  try {
    const res = await fetchImpl(`${watchEndpoint}?v=${encodeURIComponent(videoId)}`, {
      headers: { "user-agent": BROWSER_UA, "accept-language": "en-US,en;q=0.9" },
    });
    const html = await res.text().catch(() => "");
    if (res.ok) {
      const hit = parseYouTubeHit(html, videoId);
      if (hit.ok) {
        return {
          ok: true, platform: "youtube", id: videoId, url: watchUrl, state: "public",
          source: "youtube public watch page playabilityStatus OK", title: title || null,
        };
      }
      watchNote = `watch page said ${hit.status || "no playabilityStatus"} (${String(hit.reason || "").slice(0, 160)})`;
      // A watch page that explicitly says the video is unavailable is a
      // disagreement with a claimed successful upload. LOGIN_REQUIRED is
      // YouTube's datacenter bot wall, not proof that the video is private,
      // so it falls through to the public oEmbed view below.
      if (hit.status && hit.status !== "LOGIN_REQUIRED") {
        throw new Stop("READBACK_NOT_PUBLIC", `youtube: public watch page for ${videoId} is not playable: ${watchNote}`);
      }
    } else {
      watchNote = `watch page HTTP ${res.status}`;
    }
  } catch (err) {
    if (err?.name === "Stop") throw err;
    watchNote = `watch page request failed: ${String(err?.message || err).slice(0, 180)}`;
  }

  // oEmbed is a second public view when the watch HTML did not carry a
  // playabilityStatus (for example a consent page).
  try {
    const res = await fetchImpl(`${oembedEndpoint}?url=${encodeURIComponent(watchUrl)}&format=json`, {
      headers: { "user-agent": BROWSER_UA, accept: "application/json" },
    });
    const body = await res.text().catch(() => "");
    if (res.ok) {
      let json;
      try {
        json = JSON.parse(body);
      } catch {
        json = null;
      }
      if (json && (json.title || json.author_name) && (!title || !json.title || String(json.title).length > 0)) {
        return {
          ok: true, platform: "youtube", id: videoId, url: watchUrl, state: "public",
          source: "youtube public oEmbed",
          title: json.title || title || null,
          note: watchNote || null,
        };
      }
    }
    throw new Stop("READBACK_NOT_PUBLIC", `youtube: public read-back failed for ${videoId}; ${watchNote}; oEmbed HTTP ${res.status}: ${body.slice(0, 160)}`);
  } catch (err) {
    if (err?.name === "Stop") throw err;
    throw new Stop("READBACK_FAILED", `youtube: public read-back failed for ${videoId}; ${watchNote}; oEmbed request failed: ${String(err?.message || err).slice(0, 180)}`);
  }
}

export async function readBackTiktok(id, url, { fetchImpl = fetch, oembedBase = null } = {}) {
  const videoId = clean(id);
  if (!videoId) throw new Stop("NO_VIDEO_ID_AFTER_UPLOAD", "tiktok: no video id to read back");
  const publicUrl = validatePublicUrl("tiktok", videoId, url);
  const endpoint = clean(oembedBase || process.env.TIKTOK_OEMBED_BASE || "https://www.tiktok.com/oembed");
  let res;
  try {
    res = await fetchImpl(`${endpoint}?url=${encodeURIComponent(publicUrl)}`, {
      headers: { "user-agent": BROWSER_UA, accept: "application/json" },
    });
  } catch (err) {
    throw new Stop("READBACK_FAILED", `tiktok: public oEmbed request failed: ${String(err?.message || err).slice(0, 200)}`);
  }
  const body = await res.text().catch(() => "");
  if (!res.ok) {
    throw new Stop("READBACK_NOT_PUBLIC", `tiktok: public oEmbed for ${publicUrl} -> HTTP ${res.status}: ${body.slice(0, 200)}`);
  }
  let json;
  try {
    json = JSON.parse(body);
  } catch {
    throw new Stop("READBACK_FAILED", `tiktok: public oEmbed returned non-JSON: ${body.slice(0, 160)}`);
  }
  const provider = clean(json?.provider_name).toLowerCase();
  const embedded = clean(json?.embed_product_id);
  const html = String(json?.html || "");
  const idSeen = embedded === videoId || html.includes(`/player/v1/${videoId}`) || html.includes(videoId);
  if (provider && provider !== "tiktok") {
    throw new Stop("READBACK_MISMATCH", `tiktok: public oEmbed provider is "${json?.provider_name}", expected TikTok`);
  }
  if (embedded && embedded !== videoId) {
    throw new Stop("READBACK_MISMATCH", `tiktok: public oEmbed returned embed_product_id ${embedded}, expected ${videoId}`);
  }
  if (!idSeen) {
    throw new Stop("READBACK_MISMATCH", `tiktok: public oEmbed did not confirm video id ${videoId}`);
  }
  return {
    ok: true, platform: "tiktok", id: videoId, url: publicUrl, state: "public",
    source: "tiktok public oEmbed",
    title: json?.title || null,
  };
}

export async function readBackOdysee({ id, url, claimName = null, claimId = null }, { fetchImpl = fetch } = {}) {
  const videoId = clean(id);
  if (!videoId) throw new Stop("NO_VIDEO_ID_AFTER_UPLOAD", "odysee: no claim id to read back");
  const publicUrl = validatePublicUrl("odysee", videoId, url, { claimName, claimId });
  let res;
  try {
    res = await fetchImpl(publicUrl, { headers: { "user-agent": BROWSER_UA, accept: "text/html,application/xhtml+xml" } });
  } catch (err) {
    throw new Stop("READBACK_FAILED", `odysee: public claim page request failed: ${String(err?.message || err).slice(0, 200)}`);
  }
  const html = await res.text().catch(() => "");
  if (!res.ok) {
    throw new Stop("READBACK_FAILED", `odysee: GET ${publicUrl} -> HTTP ${res.status}: ${html.slice(0, 200)}`);
  }
  const canonicalMatch = html.match(/<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']+)["']/i);
  const canonical = canonicalMatch ? canonicalMatch[1] : "";
  let canonicalPath = "";
  if (canonical) {
    try {
      canonicalPath = new URL(canonical).pathname.replace(/\/+$/, "");
    } catch {
      canonicalPath = "";
    }
  }
  const expectedPath = new URL(publicUrl).pathname.replace(/\/+$/, "");
  const name = clean(claimName);
  const nameSeen = name ? html.toLowerCase().includes(name.toLowerCase()) : true;
  // Odysee canonical links use the shortest claim-id suffix (`:d`), while a
  // lighthouse answer carries the full 40-character id. Same name plus a
  // prefix match of the hex id is the same claim; another claim name is not.
  let canonicalMatches = false;
  if (canonicalPath) {
    const a = canonicalPath.toLowerCase();
    const b = expectedPath.toLowerCase();
    canonicalMatches = a === b;
    if (!canonicalMatches) {
      const ia = a.lastIndexOf(":");
      const ib = b.lastIndexOf(":");
      if (ia > 0 && ib > 0) {
        const baseA = a.slice(0, ia);
        const baseB = b.slice(0, ib);
        const idA = a.slice(ia + 1);
        const idB = b.slice(ib + 1);
        canonicalMatches = baseA === baseB && /^[a-f0-9]+$/.test(idA) && /^[a-f0-9]+$/.test(idB)
          && (idA.startsWith(idB) || idB.startsWith(idA));
      }
    }
  }
  if ((canonicalPath && !canonicalMatches) || !nameSeen) {
    throw new Stop(
      "READBACK_MISMATCH",
      `odysee: public claim page ${publicUrl} did not confirm the claim${canonicalPath ? ` (canonical ${canonicalPath})` : ""}${name && !nameSeen ? `; claim name ${name} not seen"` : ""}`,
    );
  }
  if (!canonicalPath && !nameSeen) {
    throw new Stop("READBACK_NOT_PUBLIC", `odysee: public claim page ${publicUrl} has no matching canonical claim`);
  }
  return {
    ok: true, platform: "odysee", id: videoId, url: publicUrl, state: "published",
    source: "odysee public claim page canonical link",
    claimName: name || null,
    claimId: claimId || null,
  };
}

export async function readBackRumble({ id, url, publicCheck = null, title = null } = {}) {
  const videoId = clean(id);
  if (!videoId) throw new Stop("NO_VIDEO_ID_AFTER_UPLOAD", "rumble: upload returned no video id");
  const publicUrl = validatePublicUrl("rumble", videoId, url);
  const check = publicCheck && typeof publicCheck === "object" ? publicCheck : null;
  if (!check || check.ok !== true) {
    throw new Stop("READBACK_FAILED", `rumble: no public page read-back was supplied for ${videoId}`);
  }
  const checkedUrl = validatePublicUrl("rumble", videoId, check.url || publicUrl);
  if (clean(check.id) && clean(check.id) !== videoId) {
    throw new Stop("READBACK_MISMATCH", `rumble: public page read-back id ${check.id} does not match upload id ${videoId}`);
  }
  if (checkedUrl !== publicUrl) {
    throw new Stop("READBACK_MISMATCH", `rumble: public page read-back url ${checkedUrl} does not match upload url ${publicUrl}`);
  }
  return {
    ok: true, platform: "rumble", id: videoId, url: publicUrl, state: check.state || "published",
    source: check.source || "rumble public page",
    title: check.title || title || null,
  };
}

export async function readBackPublished(platform, opts = {}) {
  const id = clean(opts.id);
  const url = clean(opts.url);
  if (platform === "dailymotion") {
    if (!id) throw new Stop("NO_VIDEO_ID_AFTER_UPLOAD", "dailymotion: upload returned no video id");
    return readBackDailymotion(id, { fetchImpl: opts.fetchImpl, apiBase: opts.apiBase });
  }
  if (platform === "youtube") {
    if (!id) throw new Stop("NO_VIDEO_ID_AFTER_UPLOAD", "youtube: upload returned no video id");
    return readBackYoutube(id, {
      fetchImpl: opts.fetchImpl, watchBase: opts.watchBase, oembedBase: opts.oembedBase, title: opts.title,
    });
  }
  if (platform === "tiktok") {
    if (!id) throw new Stop("NO_VIDEO_ID_AFTER_UPLOAD", "tiktok: upload returned no video id");
    return readBackTiktok(id, url, { fetchImpl: opts.fetchImpl, oembedBase: opts.oembedBase });
  }
  if (platform === "odysee") {
    if (!id) throw new Stop("NO_VIDEO_ID_AFTER_UPLOAD", "odysee: upload returned no claim id");
    return readBackOdysee(
      { id, url, claimName: opts.claimName, claimId: opts.claimId },
      { fetchImpl: opts.fetchImpl },
    );
  }
  if (platform === "rumble") {
    return readBackRumble({ id, url, publicCheck: opts.publicCheck, title: opts.title });
  }
  throw new Stop("READBACK_FAILED", `${platform}: no read-back implementation exists`);
}
