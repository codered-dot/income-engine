import fs from 'node:fs';

const COOKIE_ENV_MAP = {
  tiktok: 'TIKTOK_COOKIES',
  rumble: 'RUMBLE_COOKIES',
  odysee: 'ODYSEE_COOKIES'
};

export function hasBrowserPrerequisites(platform) {
  if (String(process.env.ENABLE_BROWSER_PUBLISH || '').toLowerCase() !== 'true') {
    return { ok: false, reason: 'api_upload_lock' };
  }
  const cookieKey = COOKIE_ENV_MAP[platform];
  if (!cookieKey || !process.env[cookieKey] || String(process.env[cookieKey]).trim().length < 10) {
    return { ok: false, reason: 'api_upload_lock' };
  }
  if (!fs.existsSync(`loop/browser/${platform}.mjs`)) {
    return { ok: false, reason: 'api_upload_lock' };
  }
  return { ok: true, cookieKey };
}

export async function tryBrowserUpload({ platform, filePath, thumbnailPath, metadata, knownIds = [] }) {
  const pre = hasBrowserPrerequisites(platform);
  if (!pre.ok) return { ok: false, triggerReason: pre.reason, error: 'browser_publish_not_enabled_or_no_cookies' };

  let pw;
  let sessionMod;
  let adapter;
  try {
    pw = await import('playwright');
    sessionMod = await import('../../loop/browser/session.mjs');
    adapter = await import(`../../loop/browser/${platform}.mjs`);
  } catch (err) {
    return { ok: false, triggerReason: 'api_upload_lock', error: `browser_module_unavailable: ${err.message}` };
  }

  const cookiesRaw = process.env[pre.cookieKey];
  let parsedCookies = [];
  try { parsedCookies = JSON.parse(cookiesRaw); } catch {
    return { ok: false, triggerReason: 'api_upload_lock', error: `invalid_json_${pre.cookieKey}` };
  }

  let browser;
  try {
    const chromium = pw.chromium || pw.default?.chromium;
    if (!chromium) return { ok: false, triggerReason: 'api_upload_lock', error: 'playwright_chromium_missing' };
    browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    if (Array.isArray(parsedCookies) && parsedCookies.length) {
      await context.addCookies(parsedCookies);
    }
    const page = await context.newPage();
    const box = { submitted: false };
    const meta = { ...metadata, thumbnail: thumbnailPath };
    const res = await adapter.upload({ page, video: { path: filePath }, meta, box, knownIds });
    return { ok: true, result: res };
  } catch (err) {
    const msg = String(err?.reason || err?.message || err);
    const triggerReason = /captcha|challenge|verify|slider/i.test(msg)
      ? 'captcha_required'
      : (/cloudflare|403|blocked/i.test(msg)
        ? 'cloudflare_challenge'
        : (/dns|enotfound|eai_again/i.test(msg) ? 'persistent_dns_failure' : 'api_upload_lock'));
    return { ok: false, triggerReason, error: msg, submitted: Boolean(err?.submitted) };
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}
