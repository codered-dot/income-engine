/**
 * The browser every platform module shares: one Chromium, the account cookies
 * from the repository secret, and two kinds of failure.
 *
 *   Retry  slow page, late field, dropped connection. Try once more from a
 *          fresh load, but never after Submit was pressed.
 *   Stop   captcha, expired session, empty secret. That platform stops and the
 *          run goes on with the other four.
 *
 * Every failure carries a scene: a screenshot, the page address, the visible
 * text and an inventory of the fields and buttons on the page. The report shows
 * the picture path and what the page said, so the next attempt starts from
 * evidence instead of a code.
 *
 * Nothing here fabricates a session, solves a captcha or types a password.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { chromium } from "playwright";

/** Where the pictures and the page text go. Inside the repo, so a run keeps them. */
export const SHOT_DIR = resolve(process.env.BROADCAST_SHOTS || "loop/shots");

/** platform -> the exact repository secret that holds its cookies. */
export const COOKIE_SECRET = {
  rumble: "RUMBLE_COOKIES",
  dailymotion: "DAILYMOTION_COOKIES",
  tiktok: "TIKTOK_COOKIES",
  odysee: "ODYSEE_COOKIES",
};

export class Retry extends Error {
  constructor(reason, detail = "", extra = {}) {
    super(`${reason}${detail ? `: ${detail}` : ""}`);
    this.name = "Retry";
    this.reason = reason;
    this.detail = detail;
    if (extra && typeof extra === "object") Object.assign(this, extra);
  }
}

export class Stop extends Error {
  constructor(reason, detail = "", extra = {}) {
    super(`${reason}${detail ? `: ${detail}` : ""}`);
    this.name = "Stop";
    this.reason = reason;
    this.detail = detail;
    if (extra && typeof extra === "object") Object.assign(this, extra);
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

/**
 * Watch the calls a page sends and keep the platform's own answer: method,
 * address, status, status text and response body. Ordinary page loads are
 * ignored; data calls (POST/PUT/PATCH...) and failed requests are kept, with
 * page console errors. A refusal can then print the network answer, not a guess.
 */
export function watchNetwork(page, { limit = 80, bodyLimit = 2000 } = {}) {
  const entries = [];
  const byRequest = new Map();
  const consoleErrors = [];
  const pending = new Set();
  const keep = (req) => {
    const method = String(req.method() || "").toUpperCase();
    const url = String(req.url() || "");
    if (!/^https?:/i.test(url)) return false;
    if (!["GET", "HEAD", "OPTIONS"].includes(method)) return true;
    return /upload|publish|create|submit/i.test(url) && /dailymotion|tiktok/i.test(url);
  };
  const add = (req) => {
    const entry = {
      at: new Date().toISOString(),
      method: String(req.method() || "").toUpperCase(),
      url: req.url(),
      resourceType: req.resourceType ? req.resourceType() : "",
      status: null,
      statusText: "",
      contentType: "",
      body: null,
      bodyTruncated: false,
      failure: null,
    };
    entries.push(entry);
    byRequest.set(req, entry);
    return entry;
  };
  const onRequest = (req) => {
    if (entries.length >= limit) return;
    if (keep(req)) add(req);
  };
  const onResponse = (res) => {
    const req = res.request();
    let entry = byRequest.get(req);
    if (!entry) {
      if (entries.length >= limit || !keep(req)) return;
      entry = add(req);
    }
    entry.status = res.status();
    entry.statusText = res.statusText();
    const headers = res.headers ? res.headers() : {};
    entry.contentType = headers["content-type"] || "";
    const method = String(req.method() || "").toUpperCase();
    const textish = /json|text|xml|javascript|html/i.test(entry.contentType);
    if ((entry.status >= 300 || method !== "GET") && textish) {
      const job = (async () => {
        try {
          const body = await Promise.race([
            res.text(),
            new Promise((_, reject) => setTimeout(() => reject(new Error("body timeout")), 3000)),
          ]);
          const flat = String(body || "").replace(/\s+/g, " ").trim();
          entry.body = flat.slice(0, bodyLimit);
          entry.bodyTruncated = flat.length > bodyLimit;
        } catch (err) {
          entry.bodyError = String(err?.message || err).slice(0, 160);
        }
      })();
      pending.add(job);
      job.finally(() => pending.delete(job));
    }
  };
  const onFailed = (req) => {
    const entry = byRequest.get(req);
    if (entry) {
      entry.failure = String(req.failure()?.errorText || "request failed");
      return;
    }
    if (entries.length >= limit || !keep(req)) return;
    add(req).failure = String(req.failure()?.errorText || "request failed");
  };
  const onConsole = (msg) => {
    const type = msg.type();
    if (type !== "error" && type !== "warning") return;
    if (consoleErrors.length >= 20) return;
    consoleErrors.push({
      at: new Date().toISOString(),
      type,
      text: String(msg.text() || "").replace(/\s+/g, " ").slice(0, 500),
    });
  };
  const onPageError = (err) => {
    if (consoleErrors.length >= 20) return;
    consoleErrors.push({
      at: new Date().toISOString(),
      type: "pageerror",
      text: String(err?.message || err).replace(/\s+/g, " ").slice(0, 500),
    });
  };
  page.on("request", onRequest);
  page.on("response", onResponse);
  page.on("requestfailed", onFailed);
  page.on("console", onConsole);
  page.on("pageerror", onPageError);
  const dispose = () => {
    page.off("request", onRequest);
    page.off("response", onResponse);
    page.off("requestfailed", onFailed);
    page.off("console", onConsole);
    page.off("pageerror", onPageError);
  };
  const settle = async (ms = 1500) => {
    if (!pending.size) return;
    await Promise.race([
      Promise.allSettled([...pending]),
      new Promise((done) => setTimeout(done, ms)),
    ]);
  };
  const snapshot = () => ({
    requests: entries.map((entry) => ({ ...entry })),
    console: consoleErrors.map((entry) => ({ ...entry })),
  });
  return { snapshot, settle, dispose };
}

/** Short lines for the report: status and body of the failed calls first. */
export function networkLines(network, { max = 5, body = 500 } = {}) {
  const requests = Array.isArray(network?.requests) ? network.requests : [];
  const score = (entry) => {
    let value = 10;
    if (entry.failure) value = 100;
    else if (Number(entry.status) >= 400) value = 90;
    else if (Number(entry.status) >= 300) value = 50;
    if (/upload|video|media|publish|create|file|asset|content|post/i.test(String(entry.url || ""))) value += 20;
    return value;
  };
  return [...requests]
    .sort((a, b) => score(b) - score(a))
    .slice(0, max)
    .map((entry) => {
      const status =
        entry.status == null
          ? entry.failure
            ? `FAILED ${entry.failure}`
            : "NO RESPONSE"
          : `${entry.status}${entry.statusText ? ` ${entry.statusText}` : ""}`;
      const payload = entry.body ? ` body=${String(entry.body).slice(0, body)}` : "";
      return `${entry.method} ${String(entry.url || "").slice(0, 240)} -> ${status}${payload}`;
    })
    .join(" ; ");
}

/** Every field, button, label and dialog the page shows, as plain data. */
export async function inventory(page) {
  return page
    .evaluate(() => {
      const seen = (el) => {
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      };
      const flat = (el) => String(el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
      const labelOf = (el) => {
        const own = el.labels && el.labels[0] ? flat(el.labels[0]) : "";
        if (own) return own.slice(0, 80);
        const holder = el.closest("label");
        if (holder) return flat(holder).slice(0, 80);
        const near = el.parentElement ? flat(el.parentElement) : "";
        return near.slice(0, 80);
      };
      return {
        url: location.href,
        title: document.title.slice(0, 120),
        fields: [...document.querySelectorAll("input, textarea, select, [contenteditable='true']")]
          .slice(0, 60)
          .map((el) => ({
            tag: el.tagName.toLowerCase(),
            type: el.type || "",
            name: el.name || "",
            id: el.id || "",
            placeholder: el.placeholder || "",
            aria: el.getAttribute("aria-label") || "",
            label: labelOf(el),
            accept: el.accept || "",
            required: Boolean(el.required),
            checked: el.checked === undefined ? null : el.checked,
            disabled: Boolean(el.disabled),
            visible: seen(el),
          })),
        buttons: [...document.querySelectorAll("button, [role='button'], input[type='submit'], input[type='button']")]
          .slice(0, 40)
          .map((el) => ({
            text: flat(el).slice(0, 60),
            type: el.type || "",
            disabled: Boolean(el.disabled) || el.getAttribute("aria-disabled") === "true",
            visible: seen(el),
          })),
        labels: [...document.querySelectorAll("label")].slice(0, 40).map((el) => flat(el).slice(0, 100)),
        dialogs: [...document.querySelectorAll("[role='dialog'], dialog[open]")].map((el) => flat(el).slice(0, 200)),
      };
    })
    .catch(() => null);
}

/** Save a picture of the page. The path is reported relative to the repo. */
export async function shot(page, label) {
  try {
    mkdirSync(SHOT_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const safe = String(label).replace(/[^a-z0-9-_]+/gi, "-").slice(0, 60);
    const file = join(SHOT_DIR, `${safe}-${stamp}.png`);
    await page.screenshot({ path: file });
    return relative(process.cwd(), file);
  } catch {
    return null;
  }
}

/**
 * Everything a person needs to understand a refusal: the picture, the address,
 * the text on the page and the fields it really has.
 */
export async function scene(page, label, extra = {}) {
  const shotPath = await shot(page, label);
  const text = (await page.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 3000);
  const url = (() => {
    try {
      return page.url();
    } catch {
      return "";
    }
  })();
  const title = await page.title().catch(() => "");
  const controls = await inventory(page);
  const out = { at: new Date().toISOString(), label, url, title, text, shot: shotPath, controls, ...extra };
  try {
    mkdirSync(SHOT_DIR, { recursive: true });
    const side = join(SHOT_DIR, `${String(label).replace(/[^a-z0-9-_]+/gi, "-").slice(0, 60)}-${Date.now()}.json`);
    writeFileSync(side, `${JSON.stringify(out, null, 2)}\n`);
    out.dump = relative(process.cwd(), side);
  } catch {
    out.dump = null;
  }
  return out;
}

/** One line that fits the report: what was said, where the shot is, what the page showed. */
export function sceneLine(sceneData, extra = "") {
  const parts = [];
  if (extra) parts.push(extra);
  if (sceneData?.url) parts.push(`page ${sceneData.url}`);
  if (sceneData?.dump) parts.push(`evidence ${sceneData.dump}`);
  else if (sceneData?.shot) parts.push(`shot ${sceneData.shot}`);
  if (sceneData?.dialogs?.length || sceneData?.controls?.dialogs?.length) {
    const dialogs = sceneData.controls.dialogs;
    if (dialogs.length) parts.push(`dialog "${dialogs[0].slice(0, 80)}"`);
  }
  if (sceneData?.text) parts.push(`said "${sceneData.text.slice(0, 120)}"`);
  return parts.join(" | ").slice(0, 380);
}

const CAPTCHA = /captcha|are you a robot|verify you are human|unusual traffic|cf-challenge|checking your browser|just a moment/i;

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
  await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => {});
  if (await captchaPage(page)) throw new Stop("CAPTCHA", `${label} served a captcha`);
  const body = (await page.locator("body").innerText().catch(() => "")).slice(0, 4000);
  if (/sign in to continue|please sign in|log in to continue|session expired|anmelden, um fortzufahren/i.test(body)) {
    throw new Stop("SESSION_EXPIRED", `${label}: ${body.replace(/\s+/g, " ").slice(0, 160)}`);
  }
  return body;
}

/**
 * Run one platform: a signed-in page, two attempts at most, and never a second
 * attempt after Submit was pressed, because that makes a second video.
 */
export async function withPlatform(platform, task, opts = {}) {
  const attempts = Math.min(opts.attempts ?? 2, 2);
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
        const net = watchNetwork(page);
        try {
          if (attempt > 1) {
            if (box.submitted) throw new Stop("SUBMITTED_UNCONFIRMED", `submit was pressed, then: ${last?.message || "unknown"}`);
            notes.push(`attempt ${attempt} after ${last?.reason || last?.name}`);
            await page.goto("about:blank").catch(() => {});
          }
          const value = await task(page, { attempt, notes, box, net });
          return { ok: true, attempts: attempt, notes, ...value };
        } catch (err) {
          last = err;
          await net.settle(2000);
          const network = net.snapshot();
          // Evidence first: a picture, the network answer and the page's own words.
          const picture = await scene(page, `${platform}-${err?.reason || err?.name || "fail"}-${attempt}`, { network });
          last.scene = picture;
          if (!last.network) last.network = network;
          const head = String(last.detail || last.message || "").replace(/\s+/g, " ").trim();
          const netText = networkLines(network);
          const tailParts = [];
          if (netText) tailParts.push(`network: ${netText}`);
          if (network.console?.length) {
            tailParts.push(`console: ${network.console.slice(0, 3).map((item) => `${item.type}: ${String(item.text).slice(0, 180)}`).join(" ; ")}`);
          }
          if (picture.url) tailParts.push(`page ${picture.url}`);
          if (picture.dump) tailParts.push(`evidence ${picture.dump}`);
          else if (picture.shot) tailParts.push(`shot ${picture.shot}`);
          if (picture.text) tailParts.push(`said "${picture.text.replace(/\s+/g, " ").slice(0, 200)}"`);
          last.detail = `${head}${tailParts.length ? ` | ${tailParts.join(" | ")}` : ""}`;
          notes.push(`${err?.reason || err?.name}: ${picture.dump || picture.shot || "no evidence"}`);
          if (err?.name === "Stop") throw last;
        } finally {
          net.dispose();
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
