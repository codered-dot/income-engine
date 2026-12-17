/**
 * YouTube. The one platform with a real upload API and real OAuth secrets in
 * the repository, so it uses no cookies and needs no browser. It answers the
 * same question as the other four: is the video public, and at which address?
 */
import { readFile } from "node:fs/promises";
import { classifyThumbnailFailure, THUMBNAIL_PERMISSION_DENIED } from "../thumbnail-errors.mjs";

export const name = "youtube";
export const transport = "api";
export const needs = ["YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET", "YOUTUBE_REFRESH_TOKEN"];

async function accessToken() {
  const missing = needs.filter((key) => !process.env[key]);
  if (missing.length) throw new Error(`MISSING_SECRET: ${missing.join(", ")}`);
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.YOUTUBE_CLIENT_ID,
      client_secret: process.env.YOUTUBE_CLIENT_SECRET,
      refresh_token: process.env.YOUTUBE_REFRESH_TOKEN,
      grant_type: "refresh_token",
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) {
    throw new Error(`YOUTUBE_TOKEN_REJECTED ${res.status}: ${JSON.stringify(json).slice(0, 300)}`);
  }
  return json.access_token;
}

/** The title, description and tags a Short needs on YouTube. */
function youtubeMeta(video, meta) {
  const isShort = video.kind === "short";
  let description = String(meta.description || "");
  const tags = [...(meta.tags || [])];
  if (isShort) {
    if (!/#shorts/i.test(description)) description = `${description}\n\n#Shorts`.trim();
    if (!tags.some((tag) => /^shorts$/i.test(tag))) tags.push("Shorts");
  }
  // YouTube caps the tag field at 500 characters in total.
  const kept = [];
  let tagChars = 0;
  for (const tag of tags.map(String).map((t) => t.trim()).filter(Boolean)) {
    const cost = tag.length + (kept.length ? 1 : 0);
    if (tagChars + cost > 500 || kept.length >= 30) break;
    kept.push(tag);
    tagChars += cost;
  }
  const title = isShort && !/#shorts/i.test(meta.title) ? `${meta.title} #Shorts`.slice(0, 100) : String(meta.title || "").slice(0, 100);
  return { title, description: description.slice(0, 5000), tags: kept };
}

/** Custom Shorts thumbnails must be set after processing succeeded. */
async function waitForProcessing(token, id, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    try {
      const res = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=processingDetails&id=${encodeURIComponent(id)}`, {
        headers: { authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const json = await res.json().catch(() => ({}));
      const status = json?.items?.[0]?.processingDetails?.processingStatus;
      if (status === "succeeded") return;
      if (status === "failed" || status === "terminated") return;
    } catch {
      return;
    }
  }
}

/** Set the thumbnail when the channel is allowed to. A refusal is not a failure. */
async function setThumbnail(token, id, thumbPath) {
  if (!thumbPath) return { state: "none" };
  try {
    const buf = await readFile(thumbPath);
    const res = await fetch(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${id}`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "image/jpeg", "content-length": String(buf.length) },
      body: buf,
    });
    if (res.ok) return { state: "set", bytes: buf.length };
    const raw = (await res.text().catch(() => "")).slice(0, 2000);
    const detail = raw.slice(0, 300);
    const cls = classifyThumbnailFailure({ status: res.status, body: raw }, { platform: "youtube", failedCall: "thumbnails.set" });
    if (cls.kind === "permission") {
      return {
        state: "refused",
        status: res.status,
        code: THUMBNAIL_PERMISSION_DENIED,
        permission: cls,
        requiredScope: cls.requiredScope,
        errorClass: "permission",
        failedCall: "thumbnails.set",
        detail,
        body: raw,
      };
    }
    if (res.status === 403) {
      return {
        state: "refused",
        status: 403,
        code: "YOUTUBE_THUMBNAIL_403",
        knownLimit: true,
        errorClass: cls.kind,
        failedCall: "thumbnails.set",
        detail,
        body: raw,
      };
    }
    return {
      state: "refused",
      status: res.status,
      detail,
      body: raw,
      failedCall: "thumbnails.set",
      errorClass: cls.kind,
      transient: cls.kind === "transient",
    };
  } catch (err) {
    const cls = classifyThumbnailFailure(err, { platform: "youtube", failedCall: "thumbnails.set" });
    return {
      state: "error",
      detail: String(err.message || err).slice(0, 300),
      failedCall: "thumbnails.set",
      errorClass: cls.kind,
      transient: cls.kind === "transient",
      ...(cls.kind === "permission" ? {
        code: THUMBNAIL_PERMISSION_DENIED,
        permission: cls,
        requiredScope: cls.requiredScope,
      } : {}),
    };
  }
}

/** Read one video back from YouTube. Used to verify a thumbnail set. */
export async function readBackVideo(token, id) {
  try {
    const res = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet,status&id=${encodeURIComponent(id)}`, {
      headers: { authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      const raw = (await res.text().catch(() => "")).slice(0, 2000);
      return { ok: false, status: res.status, detail: raw.slice(0, 300), body: raw };
    }
    const json = await res.json().catch(() => ({}));
    const item = Array.isArray(json?.items) ? json.items[0] : null;
    if (!item || item.id !== id) {
      return { ok: false, detail: "videos.list returned no item with this id" };
    }
    const thumbnails = item.snippet?.thumbnails || {};
    const hasThumbnail = Boolean(thumbnails.maxres || thumbnails.standard || thumbnails.high || thumbnails.medium || thumbnails.default);
    return {
      ok: true,
      id: item.id,
      title: item.snippet?.title || "",
      privacyStatus: item.status?.privacyStatus || "",
      thumbnails,
      hasThumbnail,
      detail: `videos.list returned ${item.id} (${item.snippet?.title || "no title"})`,
    };
  } catch (err) {
    return { ok: false, detail: String(err?.message || err).slice(0, 300) };
  }
}

/**
 * Set a custom thumbnail through the queue retry path, then read the video back
 * from the YouTube Data API. Only a set call plus a matching videos.list item
 * with a thumbnail is marked verified.
 */
export async function setThumbnailAndVerify({ id, thumbPath, title = null, skipProcessingWait = false }) {
  if (!id) return { state: "error", detail: "video id is missing" };
  if (!thumbPath) return { state: "none" };
  const token = await accessToken();
  if (!skipProcessingWait) await waitForProcessing(token, id).catch(() => {});
  const thumb = await setThumbnail(token, id, thumbPath);
  if (thumb.state !== "set") return thumb;
  const rb = await readBackVideo(token, id);
  if (!rb.ok) {
    const cls = classifyThumbnailFailure({ status: rb.status, body: rb.body || rb.detail }, { platform: "youtube", failedCall: "videos.list" });
    return {
      ...thumb,
      verified: false,
      readBack: false,
      readBackStatus: rb.status,
      failedCall: "videos.list",
      errorClass: cls.kind,
      ...(cls.kind === "permission" ? {
        code: THUMBNAIL_PERMISSION_DENIED,
        permission: cls,
        requiredScope: cls.requiredScope,
      } : {}),
      detail: rb.detail || "videos.list read-back failed",
    };
  }
  const titleOk = !title || rb.title === title;
  const verified = rb.hasThumbnail && titleOk;
  return {
    ...thumb,
    verified,
    readBack: true,
    video: {
      id: rb.id,
      title: rb.title,
      privacyStatus: rb.privacyStatus,
      hasThumbnail: rb.hasThumbnail,
    },
    detail: verified
      ? `thumbnails.set ok; videos.list read-back ok for ${rb.id} with title "${rb.title}"`
      : `thumbnails.set ok but videos.list read-back did not confirm the thumbnail/title for ${rb.id}`,
  };
}

export async function upload({ video, meta }) {
  const token = await accessToken();
  const m = youtubeMeta(video, meta);
  const buf = await readFile(video.path);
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
      body: JSON.stringify({
        snippet: {
          title: m.title,
          description: m.description,
          tags: m.tags,
          categoryId: meta.categoryId || "20",
          defaultLanguage: "en",
        },
        status: { privacyStatus: "public", selfDeclaredMadeForKids: false, license: "youtube" },
      }),
    },
  );
  if (!init.ok) {
    const raw = await init.text().catch(() => "");
    let youtubeError = null;
    try {
      youtubeError = JSON.parse(raw);
    } catch {
      youtubeError = null;
    }
    const apiReason = youtubeError?.error?.errors?.find?.((item) => item?.reason)?.reason || "";
    const err = new Error(`YOUTUBE_INIT_${init.status}: ${raw.slice(0, 400)}`);
    err.status = init.status;
    err.body = raw.slice(0, 2000);
    err.youtubeError = youtubeError;
    err.apiReason = apiReason;
    err.failedCall = {
      method: "POST",
      url: "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
      status: init.status,
      statusText: init.statusText || null,
      body: raw.slice(0, 1200),
    };
    throw err;
  }
  const location = init.headers.get("location");
  if (!location) throw new Error("YOUTUBE_INIT: no upload location came back");
  const put = await fetch(location, {
    method: "PUT",
    headers: { "content-type": "video/mp4", "content-length": String(buf.length) },
    body: buf,
  });
  const out = await put.json().catch(() => ({}));
  if (!put.ok || !out.id) {
    if (put.ok && !out.id) {
      const err = new Error(`YOUTUBE_UPLOAD_${put.status}: response carried no video id: ${JSON.stringify(out).slice(0, 400)}`);
      err.name = "Stop";
      err.reason = "NO_VIDEO_ID_AFTER_UPLOAD";
      err.detail = `youtube upload response had no video id (HTTP ${put.status}): ${JSON.stringify(out).slice(0, 500)}`;
      throw err;
    }
    throw new Error(`YOUTUBE_UPLOAD_${put.status}: ${JSON.stringify(out).slice(0, 400)}`);
  }
  if (video.kind === "short") await waitForProcessing(token, out.id).catch(() => {});
  let thumb = await setThumbnail(token, out.id, meta.thumbnail);
  if (thumb.state === "set") {
    const rb = await readBackVideo(token, out.id);
    if (!rb.ok) {
      const cls = classifyThumbnailFailure({ status: rb.status, body: rb.body || rb.detail }, { platform: "youtube", failedCall: "videos.list" });
      thumb = {
        ...thumb,
        verified: false,
        readBack: false,
        readBackStatus: rb.status,
        failedCall: "videos.list",
        errorClass: cls.kind,
        ...(cls.kind === "permission" ? {
          code: THUMBNAIL_PERMISSION_DENIED,
          permission: cls,
          requiredScope: cls.requiredScope,
        } : {}),
        detail: rb.detail || "videos.list read-back failed",
      };
    } else {
      thumb = {
        ...thumb,
        verified: Boolean(rb.hasThumbnail && (!m.title || rb.title === m.title)),
        readBack: true,
        detail: rb.detail,
      };
    }
  }
  return {
    id: out.id,
    url: `https://www.youtube.com/watch?v=${out.id}`,
    state: "public",
    thumb,
    readBack: true,
    evidence: `videos.insert returned ${out.id}`,
  };
}
