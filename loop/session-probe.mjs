/**
 * Read-only platform session probe for the publish window.
 *
 * It answers one question per platform: will the next real upload have a live
 * session? It uploads nothing, presses no submit or publish control, sends no
 * video bytes and never touches Dailymotion.
 *
 *   YouTube  refresh the stored OAuth token, call channels.list(mine=true),
 *            then start a resumable videos.insert session with
 *            uploadType=resumable and send NO bytes. The Location header is
 *            recorded only as a boolean; it is never followed or PUT.
 *   Rumble   load Studio home and the Studio upload address with the stored
 *            cookie session and record the signed-in account and status lines.
 *   TikTok   load the Studio upload page the uploader opens and record whether
 *            the Select video upload screen is present.
 *   Odysee   load $/upload and record whether the upload page shows the file
 *            field instead of a sign-in redirect.
 *
 * Cookie values, access tokens and client secrets are never written to the
 * report. The report goes to loop/shots/session-probe.json.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { ensureEpisodeMedia } from "../stream/fetch-media.mjs";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const OUT = join(ROOT, "loop/shots/session-probe.json");
const ARK = "clip-2026-12-16-ark-survival-ascended";

const YT_TOKEN_URL = "https://oauth2.googleapis.com/token";
const YT_CHANNELS_URL = "https://www.googleapis.com/youtube/v3/channels?part=snippet,contentDetails,status&mine=true";
const YT_UPLOAD_INIT_URL = "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status";
const RUMBLE_HOME = "https://studio.rumble.com/home";
const RUMBLE_UPLOAD = "https://studio.rumble.com/home/upload?ref=rumble";
const TIKTOK_STUDIO = "https://www.tiktok.com/tiktokstudio/upload?from=upload";
const ODYSEE_UPLOAD = "https://odysee.com/$/upload";

const BROWSER_UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const clean = (value, max = 4000) =>
  String(value ?? "").replace(/\r/g, "").replace(/[ \t]+/g, " ").trim().slice(0, max);

const oneLine = (value, max = 500) => clean(value, max).replace(/\s+/g, " ");

function jsonOrNull(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function responseErrorBody(text, parsed) {
  if (parsed && typeof parsed === "object") return clean(text, 4000);
  return clean(text, 4000);
}

/** Read the ARK YouTube Short metadata the real upload would use. */
export async function loadArkShortProbeMeta(root = ROOT) {
  const fallback = {
    title: "ARK: Survival Ascended Clips: 29 Quick Twitch Highlights #Shorts",
    description: "ARK: Survival Ascended clips: 29 fresh Twitch highlights. #Shorts #ark #arkclips",
    tags: ["ark", "arkclips", "twitch", "highlights", "gameplay", "gaming", "gamingclips", "codered"],
    categoryId: "20",
    bytes: 47_239_907,
  };
  try {
    const queue = JSON.parse(readFileSync(join(root, "loop/upload-queue.json"), "utf8"));
    const item = queue?.items?.[`${ARK}|youtube|short`];
    const meta = item?.metadata || {};
    const folder = join(root, "stream/episodes", ARK);
    const media = await ensureEpisodeMedia(folder, { root });
    const path = join(folder, `${ARK}-short.mp4`);
    const bytes = media.ok && existsSync(path) ? statSync(path).size : fallback.bytes;
    return {
      title: clean(meta.title || fallback.title, 100),
      description: clean(meta.description || fallback.description, 5000),
      tags: Array.isArray(meta.tags) ? meta.tags.map(String) : fallback.tags,
      categoryId: String(meta.categoryId || fallback.categoryId),
      bytes,
    };
  } catch {
    return fallback;
  }
}

function youtubeSnippet(meta) {
  const tags = [];
  let chars = 0;
  for (const tag of (meta.tags || []).map(String).map((t) => t.trim()).filter(Boolean)) {
    const cost = tag.length + (tags.length ? 1 : 0);
    if (tags.length >= 30 || chars + cost > 500) break;
    tags.push(tag);
    chars += cost;
  }
  const title = String(meta.title || "").slice(0, 100);
  const description = String(meta.description || "").slice(0, 5000);
  return {
    snippet: {
      title,
      description,
      tags,
      categoryId: meta.categoryId || "20",
      defaultLanguage: "en",
    },
    status: { privacyStatus: "public", selfDeclaredMadeForKids: false, license: "youtube" },
  };
}

/**
 * YouTube probe with injectable fetch, for tests and for the live run.
 * It never follows the resumable Location header and never sends file bytes.
 */
export async function probeYoutube({
  env = process.env,
  fetchImpl = fetch,
  meta = null,
  now = Date.now(),
} = {}) {
  if (!meta) meta = await loadArkShortProbeMeta();
  const at = new Date(now).toISOString();
  const missing = ["YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET", "YOUTUBE_REFRESH_TOKEN"].filter(
    (name) => !env[name],
  );
  if (missing.length) {
    return {
      checkedAt: at,
      ok: false,
      missingSecrets: missing,
      error: `MISSING_SECRET: ${missing.join(", ")}`,
      token: { attempted: false, status: null },
      channels: { attempted: false, status: null },
      resumableInit: { attempted: false, status: null, bytesSent: 0 },
    };
  }

  const out = {
    checkedAt: at,
    ok: false,
    token: { attempted: true, status: null },
    channels: { attempted: false, status: null },
    resumableInit: { attempted: false, status: null, bytesSent: 0 },
  };

  // 1. Refresh the access token from the stored refresh token.
  let accessToken = "";
  try {
    const res = await fetchImpl(YT_TOKEN_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: env.YOUTUBE_CLIENT_ID,
        client_secret: env.YOUTUBE_CLIENT_SECRET,
        refresh_token: env.YOUTUBE_REFRESH_TOKEN,
        grant_type: "refresh_token",
      }),
    });
    const text = await res.text().catch(() => "");
    const parsed = jsonOrNull(text);
    accessToken = parsed?.access_token || "";
    out.token = {
      attempted: true,
      method: "POST",
      url: YT_TOKEN_URL,
      status: res.status,
      statusText: res.statusText || "",
      ok: res.ok,
      hasAccessToken: Boolean(accessToken),
      tokenType: parsed?.token_type || null,
      expiresIn: Number.isFinite(Number(parsed?.expires_in)) ? Number(parsed.expires_in) : null,
      scope: parsed?.scope || null,
      errorBody: res.ok ? null : responseErrorBody(text, parsed),
      error: res.ok ? null : parsed?.error || null,
      errorDescription: res.ok ? null : parsed?.error_description || null,
    };
  } catch (err) {
    out.token = {
      attempted: true,
      method: "POST",
      url: YT_TOKEN_URL,
      status: null,
      statusText: "",
      ok: false,
      hasAccessToken: false,
      errorBody: null,
      error: "NETWORK_ERROR",
      errorDescription: String(err?.message || err).slice(0, 500),
    };
  }

  if (!accessToken) {
    out.channels = { attempted: false, status: null, skipped: true, reason: "NO_ACCESS_TOKEN" };
    out.resumableInit = { attempted: false, status: null, skipped: true, reason: "NO_ACCESS_TOKEN", bytesSent: 0 };
    return out;
  }

  // 2. channels.list on the authenticated channel.
  try {
    const res = await fetchImpl(YT_CHANNELS_URL, {
      method: "GET",
      headers: { authorization: `Bearer ${accessToken}` },
    });
    const text = await res.text().catch(() => "");
    const parsed = jsonOrNull(text);
    const item = Array.isArray(parsed?.items) ? parsed.items[0] : null;
    out.channels = {
      attempted: true,
      method: "GET",
      url: YT_CHANNELS_URL,
      status: res.status,
      statusText: res.statusText || "",
      ok: res.ok,
      errorBody: res.ok ? null : responseErrorBody(text, parsed),
      errorReason: parsed?.error?.errors?.[0]?.reason || parsed?.error?.status || null,
      errorMessage: parsed?.error?.message || null,
      itemCount: Array.isArray(parsed?.items) ? parsed.items.length : null,
      channel: item
        ? {
            id: item.id || null,
            title: item.snippet?.title || null,
            customUrl: item.snippet?.customUrl || null,
            country: item.snippet?.country || null,
            uploadsPlaylistId: item.contentDetails?.relatedPlaylists?.uploads || null,
            privacyStatus: item.status?.privacyStatus || null,
            isLinked: item.status?.isLinked ?? null,
            madeForKids: item.status?.madeForKids ?? null,
          }
        : null,
    };
  } catch (err) {
    out.channels = {
      attempted: true,
      method: "GET",
      url: YT_CHANNELS_URL,
      status: null,
      statusText: "",
      ok: false,
      errorBody: null,
      errorReason: "NETWORK_ERROR",
      errorMessage: String(err?.message || err).slice(0, 500),
    };
  }

  // 3. Start a resumable videos.insert session. Send NO bytes. Never PUT the Location.
  try {
    const res = await fetchImpl(YT_UPLOAD_INIT_URL, {
      method: "POST",
      redirect: "manual",
      headers: {
        authorization: `Bearer ${accessToken}`,
        "content-type": "application/json; charset=utf-8",
        "x-upload-content-type": "video/mp4",
        "x-upload-content-length": String(meta.bytes || 0),
      },
      body: JSON.stringify(youtubeSnippet(meta)),
    });
    const text = await res.text().catch(() => "");
    const parsed = jsonOrNull(text);
    const location = res.headers?.get?.("location") || "";
    const apiReason = parsed?.error?.errors?.find?.((e) => e?.reason)?.reason || parsed?.error?.status || null;
    out.resumableInit = {
      attempted: true,
      method: "POST",
      url: YT_UPLOAD_INIT_URL,
      status: res.status,
      statusText: res.statusText || "",
      ok: res.ok && Boolean(location),
      httpOk: res.ok,
      locationHeaderPresent: Boolean(location),
      bytesSent: 0,
      declaredContentLength: Number(meta.bytes || 0),
      title: meta.title,
      errorBody: res.ok ? null : responseErrorBody(text, parsed),
      errorReason: apiReason,
      errorMessage: parsed?.error?.message || null,
      limitExceeded: /uploadLimitExceeded/i.test(text),
    };
    if (res.ok && !location) {
      out.resumableInit.errorReason = "NO_UPLOAD_LOCATION";
      out.resumableInit.errorMessage = "videos.insert resumable init returned no Location header";
    }
  } catch (err) {
    out.resumableInit = {
      attempted: true,
      method: "POST",
      url: YT_UPLOAD_INIT_URL,
      status: null,
      statusText: "",
      ok: false,
      bytesSent: 0,
      declaredContentLength: Number(meta.bytes || 0),
      errorBody: null,
      errorReason: "NETWORK_ERROR",
      errorMessage: String(err?.message || err).slice(0, 500),
    };
  }

  out.ok =
    out.token.ok &&
    out.resumableInit.httpOk === true &&
    out.resumableInit.locationHeaderPresent === true &&
    !out.resumableInit.limitExceeded;
  return out;
}

function uniqLines(lines, max = 30) {
  const seen = new Set();
  const out = [];
  for (const line of lines) {
    const value = oneLine(line, 320);
    if (!value || seen.has(value)) continue;
    seen.add(value);
    out.push(value);
    if (out.length >= max) break;
  }
  return out;
}

function matchingSnippets(text, re, max = 12) {
  const source = String(text || "").replace(/\s+/g, " ").trim();
  if (!source) return [];
  const flags = re.flags.includes("g") ? re.flags : `${re.flags}g`;
  const matcher = new RegExp(re.source, flags);
  const out = [];
  let hit;
  while ((hit = matcher.exec(source)) && out.length < max) {
    const start = Math.max(0, hit.index - 100);
    const end = Math.min(source.length, matcher.lastIndex + 140);
    out.push(source.slice(start, end).trim());
    if (matcher.lastIndex === hit.index) matcher.lastIndex += 1;
  }
  return [...new Set(out)];
}

function pageSignals(bodyText) {
  const lines = String(bodyText || "")
    .split(/\r?\n/)
    .map((line) => oneLine(line, 500))
    .filter(Boolean);
  const statusLines = uniqLines(
    lines.filter((line) =>
      /\b(status|restriction|restricted|suspended|suspension|warning|violation|strike|probation|banned|standing|under review|account limit|upload limit)\b/i.test(
        line,
      ),
    ),
    30,
  );
  const restrictionSnippets = matchingSnippets(
    bodyText,
    /\b(restricted|restriction|suspended|suspension|banned|strike|probation|violation|good standing|under review|account status|account is|account has been|limited account)\b/i,
    12,
  );
  const explicitRestriction = Boolean(
    /(?:account|channel)\s*(?:status|standing)?\s*[:\-–]?\s*(?:is\s+)?(?:restricted|suspended|limited|under review|banned|probation|disabled|on hold)|your (?:account|channel) (?:is|has been) (?:restricted|suspended|limited|disabled|banned)|account status\s*[:\-–]?\s*(?:restricted|suspended|limited|warning|banned|probation)/i.test(
      String(bodyText || ""),
    ),
  );
  return { statusLines, restrictionSnippets, explicitRestriction };
}

async function launchContext(platform, cookieLoader, launcher) {
  const cookieState = cookieLoader(platform);
  const base = {
    secretName: cookieState.name || null,
    cookieCount: Array.isArray(cookieState.cookies) ? cookieState.cookies.length : 0,
    cookieDomains: [
      ...new Set((cookieState.cookies || []).map((cookie) => String(cookie.domain || "")).filter(Boolean)),
    ].sort(),
    cookiesPresent: Boolean(cookieState.cookies?.length),
  };
  if (cookieState.missing) {
    return { ...base, ok: false, error: `COOKIE_SECRET_MISSING ${cookieState.name}` };
  }
  if (cookieState.badJson) {
    return { ...base, ok: false, error: `COOKIE_SECRET_NOT_JSON ${cookieState.name}` };
  }
  if (!base.cookiesPresent) {
    return { ...base, ok: false, error: `COOKIE_SECRET_EMPTY ${cookieState.name}` };
  }
  let browser;
  try {
    browser = await launcher();
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: "en-US",
      timezoneId: "UTC",
      userAgent: BROWSER_UA,
      acceptDownloads: true,
    });
    context.setDefaultTimeout(45_000);
    context.setDefaultNavigationTimeout(60_000);
    await context.addCookies(cookieState.cookies);
    const page = await context.newPage();
    return { ...base, ok: true, browser, context, page };
  } catch (err) {
    if (browser) await browser.close().catch(() => {});
    return { ...base, ok: false, error: `BROWSER_LAUNCH_FAILED ${String(err?.message || err).slice(0, 400)}` };
  }
}

async function readPage(page, url, { timeout = 60_000, settleMs = 5000 } = {}) {
  let response = null;
  let navigationError = null;
  try {
    response = await page.goto(url, { waitUntil: "domcontentloaded", timeout });
  } catch (err) {
    navigationError = String(err?.message || err).slice(0, 500);
  }
  await page.waitForLoadState("networkidle", { timeout: 12_000 }).catch(() => {});
  if (settleMs > 0) await page.waitForTimeout(settleMs).catch(() => {});
  let body = "";
  try {
    body = await page.locator("body").innerText().catch(() => "");
  } catch {
    body = "";
  }
  let title = "";
  try {
    title = await page.title().catch(() => "");
  } catch {
    title = "";
  }
  let finalUrl = "";
  try {
    finalUrl = page.url();
  } catch {
    finalUrl = "";
  }
  return {
    requestedUrl: url,
    response,
    navigationError,
    finalUrl,
    title: oneLine(title, 160),
    bodyText: String(body || ""),
    httpStatus: response ? response.status() : null,
    httpStatusText: response ? response.statusText() : "",
  };
}

function pageBaseSnapshot(nav) {
  return {
    requestedUrl: nav.requestedUrl,
    finalUrl: nav.finalUrl,
    title: nav.title,
    httpStatus: nav.httpStatus,
    httpStatusText: nav.httpStatusText,
    navigationError: nav.navigationError,
    bodyExcerpt: oneLine(nav.bodyText, 500),
  };
}

async function probeRumble({ cookieLoader, launcher }) {
  const started = await launchContext("rumble", cookieLoader, launcher);
  if (!started.ok) return { platform: "rumble", checkedAt: new Date().toISOString(), ...started };
  const { browser, context, page } = started;
  try {
    const homeNav = await readPage(page, RUMBLE_HOME, { settleMs: 5000 });
    const homeAccount = page.getByRole("button", { name: /signed in as @/i }).first();
    const homeAccountPresent = (await homeAccount.count().catch(() => 0)) > 0;
    const homeAccountLabel = homeAccountPresent
      ? oneLine(
          (await homeAccount.getAttribute("aria-label").catch(() => "")) ||
            (await homeAccount.innerText().catch(() => "")),
          200,
        )
      : "";
    const homeCreate = (await page.getByRole("button", { name: "Create", exact: true }).count().catch(() => 0)) > 0;
    const homeHandle = /signed in as @([A-Za-z0-9_.-]+)/i.exec(homeAccountLabel)?.[1] || null;
    const homeSignals = pageSignals(homeNav.bodyText);

    const uploadNav = await readPage(page, RUMBLE_UPLOAD, { settleMs: 5000 });
    const uploadAccount = page.getByRole("button", { name: /signed in as @/i }).first();
    const uploadAccountPresent = (await uploadAccount.count().catch(() => 0)) > 0;
    const uploadAccountLabel = uploadAccountPresent
      ? oneLine(
          (await uploadAccount.getAttribute("aria-label").catch(() => "")) ||
            (await uploadAccount.innerText().catch(() => "")),
          200,
        )
      : "";
    const uploadCreate = (await page.getByRole("button", { name: "Create", exact: true }).count().catch(() => 0)) > 0;
    const uploadHandle = /signed in as @([A-Za-z0-9_.-]+)/i.exec(uploadAccountLabel)?.[1] || null;
    const uploadSignals = pageSignals(uploadNav.bodyText);
    const uploadInputs = await page.locator('input[type="file"]').count().catch(() => 0);

    const homeSignedIn = Boolean(homeAccountPresent && /@coderedengine\b/i.test(homeAccountLabel));
    const uploadSignedIn = Boolean(uploadAccountPresent && /@coderedengine\b/i.test(uploadAccountLabel));
    const valid = homeSignedIn && uploadSignedIn;
    return {
      platform: "rumble",
      checkedAt: new Date().toISOString(),
      secretName: started.secretName,
      cookieCount: started.cookieCount,
      cookieDomains: started.cookieDomains,
      cookiesPresent: started.cookiesPresent,
      valid,
      signedInAs: homeHandle || uploadHandle || null,
      expectedAccount: "coderedengine",
      home: {
        ...pageBaseSnapshot(homeNav),
        accountControlPresent: homeAccountPresent,
        accountLabel: homeAccountLabel || null,
        signedInAs: homeHandle,
        createButtonPresent: homeCreate,
        ...homeSignals,
      },
      uploadPage: {
        ...pageBaseSnapshot(uploadNav),
        accountControlPresent: uploadAccountPresent,
        accountLabel: uploadAccountLabel || null,
        signedInAs: uploadHandle,
        createButtonPresent: uploadCreate,
        fileInputCount: uploadInputs,
        ...uploadSignals,
      },
      restrictionFound:
        homeSignals.explicitRestriction ||
        uploadSignals.explicitRestriction ||
        homeSignals.restrictionSnippets.some((line) => /restricted|suspended|banned|strike|probation|violation|under review/i.test(line)) ||
        uploadSignals.restrictionSnippets.some((line) => /restricted|suspended|banned|strike|probation|violation|under review/i.test(line)),
      note: "Read-only navigation of Studio home and the upload address; no Create click, no file chooser, no publish.",
    };
  } catch (err) {
    return {
      platform: "rumble",
      checkedAt: new Date().toISOString(),
      secretName: started.secretName,
      cookieCount: started.cookieCount,
      cookieDomains: started.cookieDomains,
      cookiesPresent: started.cookiesPresent,
      valid: false,
      error: String(err?.message || err).slice(0, 600),
    };
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
  }
}

async function probeTiktok({ cookieLoader, launcher }) {
  const started = await launchContext("tiktok", cookieLoader, launcher);
  if (!started.ok) return { platform: "tiktok", checkedAt: new Date().toISOString(), ...started };
  const { browser, context, page } = started;
  try {
    const nav = await readPage(page, TIKTOK_STUDIO, { settleMs: 4000 });
    let uploadScreen = false;
    const deadline = Date.now() + 25_000;
    while (Date.now() < deadline) {
      if (/\/login|signup|sign-up/i.test(page.url())) break;
      const selectButton = page.getByRole("button", { name: /^Select video$/i }).first();
      const hasButton =
        (await selectButton.count().catch(() => 0)) > 0 && (await selectButton.isVisible().catch(() => false));
      const hasText = await page.getByText(/Select video to upload|Or drag and drop it here/i).count().catch(() => 0);
      const inputs = await page.locator('input[type="file"]').count().catch(() => 0);
      if (hasButton || hasText || inputs > 0) {
        uploadScreen = true;
        break;
      }
      await page.waitForTimeout(1500);
    }
    const finalUrl = page.url();
    const body = await page.locator("body").innerText().catch(() => "");
    const title = await page.title().catch(() => "");
    const loginUrl = /\/login|signup|sign-up/i.test(finalUrl);
    const loginWallText = /Log in to TikTok|Sign in to TikTok|Log in or sign up|Sign up to TikTok/i.test(body);
    const signals = pageSignals(body);
    const valid = !loginUrl && uploadScreen;
    return {
      platform: "tiktok",
      checkedAt: new Date().toISOString(),
      secretName: started.secretName,
      cookieCount: started.cookieCount,
      cookieDomains: started.cookieDomains,
      cookiesPresent: started.cookiesPresent,
      valid,
      expectedAccount: "coderedengine",
      requestedUrl: TIKTOK_STUDIO,
      finalUrl,
      title: oneLine(title, 160),
      httpStatus: nav.httpStatus,
      httpStatusText: nav.httpStatusText,
      navigationError: nav.navigationError,
      loginUrl,
      loginWallText,
      uploadScreenFound: uploadScreen,
      selectVideoMarkers: uploadScreen,
      fileInputCount: await page.locator('input[type="file"]').count().catch(() => 0),
      bodyExcerpt: oneLine(body, 500),
      ...signals,
      note: "Read-only load of the exact Studio upload page; no draft cleared, no file chosen, no Post click.",
    };
  } catch (err) {
    return {
      platform: "tiktok",
      checkedAt: new Date().toISOString(),
      secretName: started.secretName,
      cookieCount: started.cookieCount,
      cookieDomains: started.cookieDomains,
      cookiesPresent: started.cookiesPresent,
      valid: false,
      error: String(err?.message || err).slice(0, 600),
    };
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
  }
}

async function probeOdysee({ cookieLoader, launcher }) {
  const started = await launchContext("odysee", cookieLoader, launcher);
  if (!started.ok) return { platform: "odysee", checkedAt: new Date().toISOString(), ...started };
  const { browser, context, page } = started;
  try {
    const nav = await readPage(page, ODYSEE_UPLOAD, { settleMs: 4000 });
    let fileInputFound = false;
    let inputFrames = [];
    const deadline = Date.now() + 25_000;
    while (Date.now() < deadline) {
      if (/\/signin|\/login/i.test(page.url())) break;
      inputFrames = [];
      for (const frame of page.frames()) {
        const n = await frame.locator('input[type="file"]').count().catch(() => 0);
        if (n > 0) inputFrames.push({ frameUrl: frame.url() || "(frame)", count: n });
      }
      if (inputFrames.length) {
        fileInputFound = true;
        break;
      }
      await page.waitForTimeout(1200);
    }
    const finalUrl = page.url();
    const body = await page.locator("body").innerText().catch(() => "");
    const title = await page.title().catch(() => "");
    const loginUrl = /\/signin|\/login/i.test(finalUrl);
    const signInWall = /sign in to (?:continue|upload)|please sign in|log in to continue|session expired/i.test(body);
    const signals = pageSignals(body);
    const valid = !loginUrl && !signInWall && fileInputFound;
    return {
      platform: "odysee",
      checkedAt: new Date().toISOString(),
      secretName: started.secretName,
      cookieCount: started.cookieCount,
      cookieDomains: started.cookieDomains,
      cookiesPresent: started.cookiesPresent,
      valid,
      expectedAccount: "coderedengine",
      requestedUrl: ODYSEE_UPLOAD,
      finalUrl,
      title: oneLine(title, 160),
      httpStatus: nav.httpStatus,
      httpStatusText: nav.httpStatusText,
      navigationError: nav.navigationError,
      loginUrl,
      signInWall,
      fileInputFound,
      inputFrames,
      bodyExcerpt: oneLine(body, 500),
      ...signals,
      note: "Read-only load of $/upload; no file chosen, no Publish click.",
    };
  } catch (err) {
    return {
      platform: "odysee",
      checkedAt: new Date().toISOString(),
      secretName: started.secretName,
      cookieCount: started.cookieCount,
      cookieDomains: started.cookieDomains,
      cookiesPresent: started.cookiesPresent,
      valid: false,
      error: String(err?.message || err).slice(0, 600),
    };
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
  }
}

/** Run the three browser probes with the same session setup the uploader uses. */
export async function probeBrowserSessions({
  cookieLoader,
  launcher,
  now = () => new Date().toISOString(),
} = {}) {
  if (!cookieLoader || !launcher) {
    const { cookiesFromEnv, launch } = await import("./browser/session.mjs");
    cookieLoader = cookieLoader || cookiesFromEnv;
    launcher = launcher || launch;
  }
  void now;
  const rumble = await probeRumble({ cookieLoader, launcher });
  const tiktok = await probeTiktok({ cookieLoader, launcher });
  const odysee = await probeOdysee({ cookieLoader, launcher });
  return { rumble, tiktok, odysee };
}

function summarize(report) {
  const yt = report.youtube || {};
  return {
    youtubeTokenOk: Boolean(yt.token?.ok),
    youtubeChannelsStatus: yt.channels?.status ?? null,
    youtubeResumableInitStatus: yt.resumableInit?.status ?? null,
    youtubeResumableLimitExceeded: Boolean(yt.resumableInit?.limitExceeded),
    youtubeReady: Boolean(yt.ok),
    rumbleReady: Boolean(report.browser?.rumble?.valid),
    rumbleRestricted: report.browser?.rumble?.restrictionFound ?? null,
    tiktokReady: Boolean(report.browser?.tiktok?.valid),
    odyseeReady: Boolean(report.browser?.odysee?.valid),
  };
}

async function main() {
  const now = Date.now();
  const youtube = await probeYoutube({ meta: await loadArkShortProbeMeta() });
  const browser = await probeBrowserSessions({});
  const report = {
    at: new Date(now).toISOString(),
    mode: "read-only session readiness probe; no upload bytes, no submit or publish control, no Dailymotion",
    youtube,
    browser,
    summary: summarize({ youtube, browser }),
  };
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({ out: OUT, at: report.at, summary: report.summary }, null, 2));
  process.exit(0);
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname);
if (isMain) {
  main().catch((err) => {
    console.error("SESSION_PROBE_FAILED", String(err?.message || err).slice(0, 500));
    process.exit(1);
  });
}
