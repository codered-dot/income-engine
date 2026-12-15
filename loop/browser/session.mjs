/**
 * The browser every platform module shares: one Chromium, the account cookies
 * from the repository secret, and the two kinds of failure.
 *
 *   Retry  slow page, late field, dropped connection. Try once more from a
 *          fresh load, but never after Submit was pressed.
 *   Stop   captcha, expired session, empty secret. That platform stops and the
 *          run goes on with the other four.
 *
 * The form helpers live in forms.mjs. Nothing here fabricates a session,
 * solves a captcha or hides a refusal.
 */
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

export const SHOT_DIR = resolve(process.env.BROADCAST_SHOTS || "loop/.shots");

/** platform -> the exact repository secret that holds its cookies. */
export const COOKIE_SECRET = {
  rumble: "RUMBLE_COOKIES",
  dailymotion: "DAILYMOTION_COOKIES",
  tiktok: "TIKTOK_COOKIES",
  odysee: "ODYSEE_COOKIES",
};

export class Retry extends Error {
  constructor(reason, detail = "") {
    super(`${reason}${detail ? `: ${detail}` : ""}`);
    this.name = "Retry";
    this.reason = reason;
    this.detail = detail;
  }
}

export class Stop extends Error {
  constructor(reason, detail = "") {
    super(`${reason}${detail ? `: ${detail}` : ""}`);
    this.name = "Stop";
    this.reason = reason;
    this.detail = detail;
  }
}

const SAME_SITE = { no_restriction: "None", unspecified: "Lax", lax: "Lax", strict: "Strict", none: "None", "": "Lax" };

/** A Playwright cookie from whatever shape the export had. */
export function normalizeCookie(raw) {
  if (!raw || typeof raw !== "object" || !raw.name || raw.domain === undefined) return null;
  const sameSite = SAME_SITE[String(raw.sameSite ?? "").toLowerCase()] ?? "Lax";
  let expires = Number(raw.expires ?? raw.expirationDate ?? -1);
  if (!Number.isFinite(expires) || expires <= 0) expires = -1;
  return {
    name: String(raw.name),
    value: String(raw.value ?? ""),
    domain: String(raw.domain),
    path: String(raw.path || "/"),
    // Chromium rejects a None cookie that is not secure.
    secure: Boolean(raw.secure) || sameSite === "None",
    httpOnly: Boolean(raw.httpOnly),
    sameSite,
    expires,
  };
}

/** Parse the JSON array in the platform's cookie secret. Empty when unset. */
export function cookiesFromEnv(platform, env = process.env) {
  const name = COOKIE_SECRET[platform];
  if (!name) return { name: null, cookies: [] };
  const raw = env[name];
  if (!raw || !String(raw).trim()) return { name, cookies: [], missing: name };
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { name, cookies: [], badJson: true };
  }
  const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.cookies) ? parsed.cookies : [];
  return { name, cookies: list.map(normalizeCookie).filter(Boolean) };
}

/** Chromium, a normal window, with no automation fingerprint flag. */
export async function launch() {
  return chromium.launch({
    headless: process.env.BROADCAST_HEADLESS !== "0",
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-blink-features=AutomationControlled", "--lang=en-US"],
  });
}

async function newSession(browser, platform) {
  const { name, cookies, missing, badJson } = cookiesFromEnv(platform);
  if (missing) throw new Stop("COOKIE_SECRET_MISSING", `${name} is not set`);
  if (badJson) throw new Stop("COOKIE_SECRET_NOT_JSON", `${name} is not a JSON array`);
  if (!cookies.length) throw new Stop("COOKIE_SECRET_EMPTY", `${name} holds no cookies`);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "en-US",
    timezoneId: "UTC",
    userAgent:
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    acceptDownloads: true,
  });
  context.setDefaultTimeout(45_000);
  context.setDefaultNavigationTimeout(60_000);
  await context.addCookies(cookies);
  return { context, cookieCount: cookies.length };
}

/** Screenshot a blocked page, so the report can say what the page said. */
export async function shot(page, label) {
  try {
    mkdirSync(SHOT_DIR, { recursive: true });
    const file = join(SHOT_DIR, `${label}-${new Date().toISOString().replace(/[:.]/g, "-")}.png`);
    await page.screenshot({ path: file });
    return file;
  } catch {
    return null;
  }
}

const CAPTCHA = /captcha|are you a robot|verify you are human|unusual traffic|cf-challenge|checking your browser/i;

/** True when this page is asking a person, not a script. */
export async function captchaPage(page) {
  if (page.frames().some((frame) => /recaptcha|hcaptcha|challenges\.cloudflare\.com|turnstile/i.test(frame.url()))) return true;
  const body = await page.locator("body").innerText().catch(() => "");
  return CAPTCHA.test(String(body).slice(0, 20_000));
}

/** Load a page and stop if it lands on a captcha or a sign-in wall. */
export async function open(page, url, label) {
  await page.goto(url, { waitUntil: "domcontentloaded" }).catch((err) => {
    throw new Retry("NAVIGATION_FAILED", `${label}: ${err.message}`);
  });
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
  if (await captchaPage(page)) throw new Stop("CAPTCHA", `${label} served a captcha`);
  const body = (await page.locator("body").innerText().catch(() => "")).slice(0, 4000);
  if (/sign in to continue|please sign in|log in to continue|session expired|anmelden, um fortzufahren/i.test(body)) {
    throw new Stop("SESSION_EXPIRED", `${label}: ${body.replace(/\s+/g, " ").slice(0, 160)}`);
  }
  return body;
}

/** The visible words on the page, for the report. Never guessed, never invented. */
export async function pageWords(page, max = 240) {
  const text = await page.locator("body").innerText().catch(() => "");
  return String(text ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

/**
 * Run one platform: a signed-in page, two attempts at most, and never a second
 * attempt after Submit was pressed, because that makes a second video.
 */
export async function withPlatform(platform, task, opts = {}) {
  const attempts = opts.attempts ?? 2;
  const box = opts.box || {};
  const browser = await launch();
  const notes = [];
  try {
    const { context, cookieCount } = await newSession(browser, platform);
    notes.push(`cookies ${cookieCount}`);
    try {
      const page = (await context.pages())[0] ?? (await context.newPage());
      page.setDefaultTimeout(opts.timeout ?? 45_000);
      let last;
      for (let attempt = 1; attempt <= attempts; attempt += 1) {
        try {
          if (attempt > 1) {
            if (box.submitted) throw new Stop("SUBMITTED_UNCONFIRMED", `submit was pressed, then: ${last?.message || "unknown"}`);
            notes.push(`attempt ${attempt} after ${last?.reason || last?.name}`);
            await page.goto("about:blank").catch(() => {});
          }
          const value = await task(page, { attempt, notes, box });
          return { ok: true, attempts: attempt, notes, ...value };
        } catch (err) {
          last = err;
          if (err?.name === "Stop") {
            // Keep the page's own words in the report, so a refusal can be read
            // and quoted instead of guessed at.
            const said = await pageWords(page);
            if (said && !String(err.detail || "").includes(said.slice(0, 40))) {
              err.detail = `${err.detail ? `${err.detail} | ` : ""}page said: ${said}`;
            }
            throw err;
          }
          await shot(page, `${platform}-fail-${attempt}`);
        }
      }
      throw last;
    } finally {
      await context.close().catch(() => {});
    }
  } finally {
    await browser.close().catch(() => {});
  }
}
