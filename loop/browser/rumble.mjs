/**
 * Rumble. Two ways in, in this order:
 *
 * 1. the legacy form at upload.php. Its identity boxes are input#crights and
 *    input#cterms, hidden under labels at the bottom; Submit is input#submitForm
 *    (a type=button with no text). Every enabled box is now ticked and read back
 *    (default_author, featuredForUser, sendPush, crights, cterms) and the form
 *    still stays after Submit with no error text, so the boxes were not the
 *    blocker.
 * 2. the Studio uploader the page itself advertises ("Try the new Rumble Studio
 *    video upload experience"). Its link lands on the Studio dashboard, which
 *    has no file input: its own "Upload video" button opens the uploader.
 *
 * A published address is the only proof. A filled form is not.
 */
import { open, Retry, Stop, scene } from "./session.mjs";
import { attach, attachAny, click, dismiss, fieldLine, fillFirstField, fillText, hasFileInput, readBackUrl, waitFileInput } from "./forms.mjs";

export const name = "rumble";
export const transport = "browser";
export const needs = ["RUMBLE_COOKIES"];

const UPLOAD = "https://rumble.com/upload.php";
const VIDEO_URL = /https?:\/\/(?:www\.)?rumble\.com\/(?:shorts\/)?v[a-z0-9]{5,}-[a-z0-9-]+\.html/gi;

async function boxes(page) {
  return page
    .evaluate(() =>
      [...document.querySelectorAll('input[type="checkbox"]')].map((el, index) => {
        const flat = (node) => String(node.innerText || node.textContent || "").trim().replace(/\s+/g, " ");
        const label = el.labels && el.labels[0] ? flat(el.labels[0]) : el.closest("label") ? flat(el.closest("label")) : "";
        return { index, id: el.id || "", checked: Boolean(el.checked), disabled: Boolean(el.disabled), label: label.slice(0, 120) };
      }),
    )
    .catch(() => []);
}

async function submitState(page) {
  const candidates = [page.locator("#submitForm"), page.locator("form input[type='submit'], form button[type='submit']")];
  for (const group of candidates) {
    const count = Math.min(await group.count().catch(() => 0), 6);
    for (let i = 0; i < count; i += 1) {
      const candidate = group.nth(i);
      if (!(await candidate.isVisible().catch(() => false))) continue;
      const state = await candidate
        .evaluate((el) => ({ id: el.id || "", disabled: Boolean(el.disabled), aria: el.getAttribute("aria-disabled"), cls: String(el.className || "").slice(0, 60) }))
        .catch(() => null);
      if (!state) continue;
      return { locator: candidate, dead: state.disabled || state.aria === "true" || /disabled/i.test(state.cls), ...state };
    }
  }
  return null;
}

/** Tick one box: its label first, then the input's own click, then its parent. */
async function tickBox(page, info) {
  const sel = info.id ? `#${info.id}` : null;
  const read = async () => (sel ? page.locator(sel).evaluate((el) => Boolean(el.checked)).catch(() => null) : null);
  if (info.id) {
    const label = page.locator(`label[for="${info.id}"]`).first();
    if ((await label.count().catch(() => 0)) && (await label.isVisible().catch(() => false))) {
      await label.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => {});
      await label.click({ timeout: 6000 }).catch(() => {});
      await page.waitForTimeout(250);
      if (await read()) return "label";
    }
  }
  if (sel) {
    await page.locator(sel).evaluate((el) => el.click()).catch(() => {});
    await page.waitForTimeout(250);
    if (await read()) return "input";
    await page.locator(sel).evaluate((el) => (el.parentElement ? el.parentElement.click() : undefined)).catch(() => {});
    await page.waitForTimeout(250);
    if (await read()) return "parent";
  }
  return "none";
}

/** Tick every enabled box on the form, not only the consent pair. */
async function tickAll(page) {
  for (let pass = 0; pass < 3; pass += 1) {
    const list = await boxes(page);
    const targets = list.filter((info) => !info.checked && !info.disabled);
    if (!targets.length) break;
    for (const info of targets) await tickBox(page, info);
  }
  return boxes(page);
}

async function facts(page, meta) {
  await fillText(page, ["Video Title", "Title", "title"], meta.title).catch(async () => {
    await fillFirstField(page, meta.title, { skip: ["tag", "search"] });
  });
  const description = page.locator('textarea#description, textarea[name="description"], textarea').first();
  if (await description.count().catch(() => 0)) {
    await description.fill(String(meta.description || "").slice(0, 5000)).catch(() => {});
  }
  await fillText(page, ["Tags", "tags"], (meta.tags || []).slice(0, 12).join(", ")).catch(() => {});
}

async function errorText(page) {
  return page
    .locator('[class*="error" i], [class*="invalid" i], .help-block, [role="alert"], .alert')
    .evaluateAll((nodes) => nodes.map((node) => String(node.innerText || "").trim()).filter(Boolean).slice(0, 6))
    .catch(() => []);
}

/** The legacy form. Returns { url } or { why }. */
async function tryLegacy(page, video, meta, box) {
  await attach(page, video.path);
  await facts(page, meta);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)).catch(() => {});
  await page.waitForTimeout(500);
  const before = await scene(page, "rumble-consent-before");
  const submitBefore = await submitState(page);
  const list = await tickAll(page);
  const after = await scene(page, "rumble-consent-after");
  const submitAfter = await submitState(page);
  const ticked = list.filter((info) => info.checked).map((info) => info.id || info.label.slice(0, 16));
  const marked = `boxes ticked [${ticked.join(", ")}] of ${list.length}; Submit#${submitAfter ? submitAfter.id || "?" : "none"} disabled ${submitBefore ? submitBefore.dead : "?"} -> ${submitAfter ? submitAfter.dead : "?"}; shots ${before.shot} ${after.shot}`;
  if (!submitAfter) return { why: `no Submit control; ${marked}` };
  if (submitAfter.dead) return { why: `Submit still disabled; ${marked}` };

  box.submitted = true;
  await submitAfter.locator.click({ timeout: 30_000 }).catch(async () => {
    await submitAfter.locator.click({ force: true, timeout: 10_000 }).catch(() => {});
  });
  const left = await page
    .waitForURL((url) => !/\/upload\.php/i.test(String(url)), { timeout: 90_000 })
    .then(() => true)
    .catch(() => false);
  if (!left) {
    const errors = await errorText(page);
    return { why: `form stayed after Submit; errors ${JSON.stringify(errors)}; ${marked}` };
  }
  const url = await readBackUrl(page, [VIDEO_URL], { timeout: 4 * 60_000 });
  return { url, evidence: `legacy upload.php went to ${url}; ${marked}` };
}

/** The Studio uploader the page advertises, through the page's own link. */
async function tryStudio(page, video, meta, box) {
  const link = page.locator('a[href*="studio" i], a:has-text("Studio")').first();
  let target = "https://rumble.com/studio";
  if ((await link.count().catch(() => 0)) && (await link.isVisible().catch(() => false))) {
    const href = await link.getAttribute("href").catch(() => null);
    if (href) target = new URL(href, "https://rumble.com").href;
  }
  await open(page, target, "rumble studio");
  await dismiss(page, 4);

  // The Studio link lands on the dashboard, which has no file input. Its own
  // "Upload video" button opens the uploader.
  if (!(await waitFileInput(page, { timeout: 20_000 }))) {
    const opened = await click(page, ["Upload video", "Upload a video", "Create", "Upload"], { timeout: 20_000 });
    if (opened) {
      await page.waitForTimeout(4000);
      await dismiss(page, 3);
      await waitFileInput(page, { timeout: 45_000 });
    }
  }
  if (!(await hasFileInput(page))) {
    return { why: `studio ${target} (now ${page.url()}) shows no file input; ${await fieldLine(page)}` };
  }

  const attached = await attachAny(page, video.path, { timeout: 90_000 });
  await dismiss(page, 3);
  await facts(page, meta);
  await page.waitForTimeout(3000);
  box.submitted = true;
  const pressed = await click(page, ["Publish", "Upload", "Post", "Submit", "Save", "Go live"], { timeout: 30_000 });
  if (!pressed) return { why: `studio ${target}: no publish control; ${await fieldLine(page)}` };
  const url = await readBackUrl(page, [VIDEO_URL], { timeout: 6 * 60_000 });
  return { url, evidence: `studio ${target} published ${url} (attached by ${attached})` };
}

export async function upload({ page, video, meta, box }) {
  await open(page, UPLOAD, "rumble upload");
  await dismiss(page, 3);
  if (!(await waitFileInput(page, { timeout: 30_000 }))) {
    throw new Stop("SESSION_EXPIRED", "upload.php shows no file field: the cookie is no longer signed in");
  }

  const legacy = await tryLegacy(page, video, meta, box);
  if (legacy.url) return { id: (legacy.url.match(/v[a-z0-9]{5,}/i) || [""])[0], url: legacy.url, state: "published", evidence: legacy.evidence };

  const studio = await tryStudio(page, video, meta, box);
  if (studio.url) return { id: (studio.url.match(/v[a-z0-9]{5,}/i) || [""])[0], url: studio.url, state: "published", evidence: studio.evidence };

  throw new Retry("SUBMIT_REFUSED", `legacy: ${legacy.why} | studio: ${studio.why}`);
}
