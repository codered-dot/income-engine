/**
 * Pre-render / pre-upload YouTube thumbnail OAuth scope gate (model answer
 * 2026-12-17, gate F): before any YouTube upload starts, verify the OAuth
 * token carries a scope that can call thumbnails.set. If the scope is withheld
 * or cannot be verified, fail closed: no video is uploaded and there is no
 * fallback to an auto-generated frame.
 *
 * Accepted scopes: youtube.upload, youtube.force-ssl, youtube (all allow
 * thumbnails.set for the channel). Refresh response scope is checked first;
 * if absent, Google's tokeninfo endpoint is queried with the fresh token.
 */
export const THUMBNAIL_CAPABLE_SCOPES = Object.freeze([
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.force-ssl",
  "https://www.googleapis.com/auth/youtube",
]);
export const TOKEN_URL = "https://oauth2.googleapis.com/token";
export const TOKENINFO_URL = "https://oauth2.googleapis.com/tokeninfo";

const parseScopes = (value) =>
  [...new Set(String(value || "").split(/\s+/).map((s) => s.trim()).filter(Boolean))];

export async function preflightYouTubeThumbnailScope({ env = process.env, fetchImpl = fetch } = {}) {
  const missing = ["YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET", "YOUTUBE_REFRESH_TOKEN"].filter((k) => !String(env[k] || "").trim());
  if (missing.length) {
    return {
      ok: false, fail_closed: true, reason: "YOUTUBE_CREDENTIALS_MISSING",
      missing, required_scopes: [...THUMBNAIL_CAPABLE_SCOPES],
      detail: `YouTube thumbnail scope cannot be verified; missing ${missing.join(", ")}`,
    };
  }
  let tokenRes;
  try {
    tokenRes = await fetchImpl(TOKEN_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: env.YOUTUBE_CLIENT_ID,
        client_secret: env.YOUTUBE_CLIENT_SECRET,
        refresh_token: env.YOUTUBE_REFRESH_TOKEN,
        grant_type: "refresh_token",
      }),
    });
  } catch (err) {
    return {
      ok: false, fail_closed: true, reason: "YOUTUBE_TOKEN_UNREACHABLE",
      required_scopes: [...THUMBNAIL_CAPABLE_SCOPES],
      detail: `OAuth token refresh failed: ${String(err?.message || err).slice(0, 200)}`,
    };
  }
  const tokenJson = await tokenRes.json().catch(() => ({}));
  const accessToken = tokenJson.access_token;
  if (!tokenRes.ok || !accessToken) {
    return {
      ok: false, fail_closed: true, reason: "YOUTUBE_TOKEN_REJECTED", status: tokenRes.status,
      required_scopes: [...THUMBNAIL_CAPABLE_SCOPES],
      detail: `OAuth token refresh rejected HTTP ${tokenRes.status}`,
    };
  }
  let scopes = parseScopes(tokenJson.scope);
  let source = "refresh_response";
  if (!scopes.length) {
    source = "tokeninfo";
    try {
      const infoRes = await fetchImpl(`${TOKENINFO_URL}?access_token=${encodeURIComponent(accessToken)}`, { method: "GET" });
      const info = await infoRes.json().catch(() => ({}));
      if (infoRes.ok && info.scope) scopes = parseScopes(info.scope);
    } catch {
      scopes = [];
    }
  }
  if (!scopes.length) {
    return {
      ok: false, fail_closed: true, reason: "YOUTUBE_SCOPE_UNVERIFIED", source,
      required_scopes: [...THUMBNAIL_CAPABLE_SCOPES],
      detail: "OAuth token did not report its granted scopes; failing closed before YouTube upload",
    };
  }
  const has = scopes.some((s) => THUMBNAIL_CAPABLE_SCOPES.includes(s));
  return {
    ok: has,
    fail_closed: !has,
    reason: has ? "OK" : "YOUTUBE_THUMBNAIL_SCOPE_MISSING",
    source,
    scopes,
    required_scopes: [...THUMBNAIL_CAPABLE_SCOPES],
    detail: has
      ? "OAuth token carries a thumbnails.set-capable scope"
      : `OAuth token lacks a thumbnails.set-capable scope (${THUMBNAIL_CAPABLE_SCOPES.join(" | ")}); YouTube upload refused before any video was sent`,
  };
}

export default preflightYouTubeThumbnailScope;
