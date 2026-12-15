/**
 * Rumble. The signed-in browser at upload.php is the only path.
 *
 * Read from the page's own evidence: the identity boxes are input#crights and
 * input#cterms (hidden under labels at the bottom of the form); Submit is
 * input#submitForm (a type=button with no text); the category is a picker whose
 * real value sits in the hidden #category_primary and whose option list is drawn
 * outside the form (Select2/Chosen style).
 *
 * The labels are clicked, the hidden inputs are read back with the page's own
 * checked state, Submit is read before and after, both states are pictured, and
 * a refused Submit puts the page's own error text on the row.
 */
import { open, Retry, Stop, scene } from "./session.mjs";
import { attach, dismiss, fieldLine, fillFirstField, fillText, readBackUrl, waitFileInput } from "./forms.mjs";

export const name = "rumble";
export const transport = "browser";
export const needs = ["RUMBLE_COOKIES"];

const UPLOAD = "https://rumble.com/upload.php";
const VIDEO_URL = /https?:\/\/(?:www\.)?rumble\.com\/(?:shorts\/)?v[a-z0-9]{5,}-[a-z0-9-]+\.html/gi;
const CONSENT_WORDS = /exclusive agreement|agree to our terms|terms of service|own the rights|i own|licen[cs]e/i;

async function boxes(page) {
  return page
    .evaluate(() =>
      [...document.querySelectorAll('input[type="checkbox"]')].map((el, index) => {
        const flat = (node) => String(node.innerText || node.textContent || "").trim().replace(/\s+/g, " ");
        const label = el.labels && el.labels[0] ? flat(el.labels[0]) : el.closest("label") ? flat(el.closest("label")) : "";
        const rect = el.getBoundingClientRect();
        return { index, id: el.id || "", checked: Boolean(el.checked), label: label.slice(0, 140), visible: rect.width > 0 && rect.height > 0 };
      }),
    )
    .catch(() => []);
}

async function submitState(page) {
  const candidates = [
    page.locator("#submitForm"),
    page.locator("form input[type='submit'], form button[type='submit']"),
    page.locator("form").getByRole("button", { name: /^(upload|publish|submit|upload video|hochladen)$/i }),
  ];
  for (const group of candidates) {
    const count = Math.min(await group.count().catch(() => 0), 6);
    for (let i = 0; i < count; i += 1) {
      const candidate = group.nth(i);
      if (!(await candidate.isVisible().catch(() => false))) continue;
      const state = await candidate
        .evaluate((el) => ({
          id: el.id || "",
          value: String(el.value || el.innerText || "").trim().slice(0, 30),
          disabled: Boolean(el.disabled),
          aria: el.getAttribute("aria-disabled"),
          cls: String(el.className || "").slice(0, 80),
        }))
        .catch(() => null);
      if (!state) continue;
      return { locator: candidate, dead: state.disabled || state.aria === "true" || /disabled/i.test(state.cls), ...state };
    }
  }
  return null;
}

/** Click the visible label, then the input itself, and read the page's own state. */
async function tickBox(page, info) {
  const sel = info.id ? `#${info.id}` : null;
  const read = async () => (sel ? page.locator(sel).evaluate((el) => Boolean(el.checked)).catch(() => null) : null);
  const tries = [];
  if (info.id) tries.push(page.locator(`label[for="${info.id}"]`).first());
  if (info.label) tries.push(page.locator("label").filter({ hasText: info.label.slice(0, 40).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") }).first());
  for (const target of tries) {
    if (!(await target.count().catch(() => 0))) continue;
    if (!(await target.isVisible().catch(() => false))) continue;
    await target.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => {});
    await target.click({ timeout: 6000 }).catch(() => {});
    await page.waitForTimeout(300);
    if (await read()) return "label";
  }
  if (sel) {
    await page.locator(sel).evaluate((el) => el.click()).catch(() => {});
    await page.waitForTimeout(300);
    if (await read()) return "input";
    await page.locator(sel).evaluate((el) => (el.parentElement ? el.parentElement.click() : undefined)).catch(() => {});
    await page.waitForTimeout(300);
    if (await read()) return "parent";
  }
  return "none";
}

/** Pick a primary category from the page's own list, without leaving upload.php. */
async function setCategory(page, wanted) {
  const hidden = page.locator("#category_primary");
  const shown = page.locator('input[name="primary-category"], input[placeholder*="Primary category"]').first();
  if (!(await shown.count().catch(() => 0))) return "no category field";
  await shown.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => {});
  await shown.click({ timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(800);
  const listSelectors = [".select2-results__option", ".chosen-results li", "[role='option']", "ul li", "form li, form span, form div"];
  for (const selector of listSelectors) {
    const options = page.locator(selector).filter({ hasText: new RegExp(`^${wanted}$`, "i") });
    const count = Math.min(await options.count().catch(() => 0), 8);
    for (let i = 0; i < count; i += 1) {
      const option = options.nth(i);
      if (!(await option.isVisible().catch(() => false))) continue;
      if (await option.evaluate((el) => Boolean(el.closest("a"))).catch(() => true)) continue;
      await option.click({ timeout: 4000 }).catch(() => {});
      await page.waitForTimeout(500);
      const value = await hidden.inputValue().catch(() => "");
      if (value) return `category ${value}`;
    }
  }
  // Whatever the open list offers first, as long as it is a real choice.
  for (const selector of [".select2-results__option", ".chosen-results li", "[role='option']"]) {
    const first = page.locator(selector).filter({ visible: true }).first();
    if (!(await first.isVisible().catch(() => false))) continue;
    await first.click({ timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(500);
    const value = await hidden.inputValue().catch(() => "");
    if (value) return `category ${value} (first listed)`;
  }
  return "category not set";
}

/** The page's own complaint after a refused Submit. */
async function errorText(page) {
  return page
    .locator('[class*="error" i], [class*="invalid" i], .help-block, [role="alert"], .alert, [class*="required" i]')
    .evaluateAll((nodes) => nodes.map((node) => String(node.innerText || "").trim()).filter(Boolean).slice(0, 6))
    .catch(() => []);
}

export async function upload({ page, video, meta, box }) {
  await open(page, UPLOAD, "rumble upload");
  await dismiss(page, 3);
  if (!(await waitFileInput(page, { timeout: 30_000 }))) {
    throw new Stop("SESSION_EXPIRED", "upload.php shows no file field: the cookie is no longer signed in");
  }
  await attach(page, video.path);

  await fillText(page, ["Video Title", "Title", "title"], meta.title).catch(async () => {
    await fillFirstField(page, meta.title, { skip: ["tag"] });
  });
  const description = page.locator('textarea#description, textarea[name="description"], textarea').first();
  if (await description.count().catch(() => 0)) {
    await description.fill(String(meta.description || "").slice(0, 5000)).catch(() => {});
  }
  await fillText(page, ["Tags", "tags"], (meta.tags || []).slice(0, 12).join(", ")).catch(() => {});
  const category = await setCategory(page, meta.rumbleCategory || meta.category || "Gaming");

  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)).catch(() => {});
  await page.waitForTimeout(600);
  const before = await scene(page, "rumble-consent-before");
  const submitBefore = await submitState(page);

  for (let pass = 0; pass < 3; pass += 1) {
    const list = await boxes(page);
    const wanted = list.filter((info) => CONSENT_WORDS.test(info.label));
    const targets = (wanted.length ? wanted : list).filter((info) => !info.checked);
    if (!targets.length) break;
    for (const info of targets) await tickBox(page, info);
    const now = await submitState(page);
    if (now && !now.dead) break;
  }

  const after = await scene(page, "rumble-consent-after");
  const submitAfter = await submitState(page);
  const list = await boxes(page);
  const ticked = list.filter((info) => info.checked).map((info) => info.id || info.label.slice(0, 20));
  const marked = `consent checked [${ticked.join(", ")}] of ${list.length}; Submit#${submitAfter ? submitAfter.id || "?" : "none"} disabled ${submitBefore ? submitBefore.dead : "?"} -> ${submitAfter ? submitAfter.dead : "?"}; ${category}; shots ${before.shot} ${after.shot}`;

  if (!submitAfter) throw new Retry("SUBMIT_NOT_FOUND", `no Submit control; ${marked}; ${await fieldLine(page)}`);
  if (submitAfter.dead) {
    throw new Retry("CONSENT_BOXES", `Submit still disabled; ${marked}; boxes ${JSON.stringify(list.map((info) => ({ id: info.id, checked: info.checked, label: info.label.slice(0, 40) })))}`);
  }

  box.submitted = true;
  await submitAfter.locator.click({ timeout: 30_000 }).catch(async () => {
    await submitAfter.locator.click({ force: true, timeout: 10_000 }).catch(() => {});
  });

  const left = await page
    .waitForURL((url) => !/\/upload\.php/i.test(String(url)), { timeout: 120_000 })
    .then(() => true)
    .catch(() => false);
  if (!left) {
    const errors = await errorText(page);
    const body = (await page.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ");
    throw new Stop("SUBMIT_REFUSED", `upload.php kept the form after Submit; errors ${JSON.stringify(errors)}; ${marked}; page says: ${body.slice(0, 200)}`);
  }
  const url = await readBackUrl(page, [VIDEO_URL], { timeout: 5 * 60_000 });
  return {
    id: (url.match(/v[a-z0-9]{5,}/i) || [""])[0],
    url,
    state: "published",
    evidence: `upload.php went to ${url}; ${marked}`,
  };
}
