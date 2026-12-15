/**
 * TikTok. The studio serves a different upload page per session and resumes an
 * unfinished draft. Read from the page's own evidence: the upload page shows a
 * "Videos | Photos" pair and a visible "Select video" button over a hidden file
 * input. So this module closes what is in front, waits for the upload address,
 * clears a leftover draft, then attaches through the visible "Select video"
 * button and its file chooser first, and through the file input second.
 *
 * The address is read from the content manager, because the studio does not
 * put it on screen itself.
 */
import { open, Retry, Stop } from "./session.mjs";
import { attachAny, click, dismiss, fieldLine, hasFileInput, readBackUrl, waitDone, waitFileInput } from "./forms.mjs";

export const name = "tiktok";
export const transport = "browser";
export const needs = ["TIKTOK_COOKIES"];

const STUDIO = "https://www.tiktok.com/tiktokstudio/upload?from=upload";
const CONTENT = "https://www.tiktok.com/tiktokstudio/content";
const VIDEO_URL = /https?:\/\/(?:www\.)?tiktok\.com\/@[\w.-]+\/video\/\d{6,}/gi;

async function waitUploadPage(page, { timeout = 45_000 } = {}) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (/\/login|signup|sign-up/i.test(page.url())) throw new Stop("SESSION_EXPIRED", `the studio sent the page to ${page.url()}`);
    await dismiss(page, 1);
    if (/tiktokstudio\/upload|\/upload(\?|$)/i.test(page.url())) {
      const ready = await page.locator('input[type="file"], button').first().count().catch(() => 0);
      if (ready) return true;
    }
    await page.waitForTimeout(900);
  }
  return /tiktokstudio\/upload|\/upload/i.test(page.url());
}

/** Clear an unfinished draft the studio resumed, so a fresh file can go in. */
async function clearDraft(page) {
  const discard = page.getByRole("button", { name: /^Discard$/i }).first();
  if (!(await discard.count().catch(() => 0))) return "no discard button";
  if (!(await discard.isVisible().catch(() => false))) return "discard hidden";
  await discard.click({ timeout: 6000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const again = page.getByRole("button", { name: /^Discard$/i }).last();
  if ((await again.count().catch(() => 0)) && (await again.isVisible().catch(() => false))) {
    await again.click({ timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(1500);
  }
  return "discarded";
}

/** The visible button over the file input: click it and drive the file chooser. */
async function attachByButton(page, filePath) {
  const videosTab = page.getByRole("button", { name: /^Videos$/i }).first();
  if ((await videosTab.count().catch(() => 0)) && (await videosTab.isVisible().catch(() => false))) {
    await videosTab.click({ timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(600);
  }
  const trigger = page.getByRole("button", { name: /^Select video$/i }).first();
  if (!(await trigger.count().catch(() => 0)) || !(await trigger.isVisible().catch(() => false))) return null;
  const waiting = page.waitForEvent("filechooser", { timeout: 25_000 }).catch(() => null);
  await trigger.click({ timeout: 8000 }).catch(() => {});
  const chooser = await waiting;
  if (!chooser) return null;
  const took = await chooser.setFiles(filePath).then(() => true).catch(() => false);
  return took ? "select-video chooser" : null;
}

async function fillCaption(page, text) {
  const box = page
    .locator('[contenteditable="true"], .public-DraftEditor-content, [data-contents="true"], .notranslate, [data-e2e="caption-input"]')
    .filter({ visible: true })
    .first();
  if (await box.count().catch(() => 0)) {
    await box.click({ timeout: 10_000 }).catch(() => {});
    await page.keyboard.press("Control+A").catch(() => {});
    await page.keyboard.press("Backspace").catch(() => {});
    await page.keyboard.type(text, { delay: 5 }).catch(() => {});
    return true;
  }
  const textarea = page.locator("textarea").filter({ visible: true }).first();
  if (await textarea.count().catch(() => 0)) {
    await textarea.fill(text).catch(() => {});
    return true;
  }
  return false;
}

async function waitEditor(page, timeout) {
  return page
    .locator('[contenteditable="true"], .public-DraftEditor-content, [data-contents="true"], textarea')
    .first()
    .waitFor({ state: "visible", timeout })
    .then(() => true)
    .catch(() => false);
}

export async function upload({ page, video, meta, box }) {
  await open(page, STUDIO, "tiktok studio");
  await dismiss(page, 4);
  if (!(await waitUploadPage(page))) {
    throw new Retry("UPLOAD_PAGE_NOT_READY", `the studio stayed at ${page.url()}; ${await fieldLine(page)}`);
  }

  let draft = "none";
  if (!(await hasFileInput(page))) {
    draft = await clearDraft(page);
    await page.waitForTimeout(2500);
    await dismiss(page, 2);
    if (!(await waitFileInput(page, { timeout: 20_000 }))) {
      throw new Retry("FILE_INPUT_NOT_FOUND", `tiktok: no file input and the draft stayed (${draft}); ${await fieldLine(page)}`);
    }
  }

  // The visible "Select video" button opens the chooser the page listens to.
  let attached = await attachByButton(page, video.path);
  let editor = await waitEditor(page, 30_000);
  if (!editor) {
    attached = attached || (await attachAny(page, video.path, { timeout: 30_000, selectors: ['input[type="file"][accept*="video"]', 'input[type="file"]'] }));
    editor = await waitEditor(page, 180_000);
  }
  await dismiss(page, 3);
  if (!editor) {
    const body = (await page.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 180);
    throw new Retry("EDITOR_LATE", `tiktok: the caption box never appeared after ${attached} (draft ${draft}); page says: ${body}`);
  }
  await waitDone(page, { timeout: 15 * 60_000, quiet: 20_000 });

  const caption = [meta.title, meta.description, (meta.tags || []).map((tag) => `#${String(tag).replace(/^#/, "").replace(/\s+/g, "")}`).join(" ")]
    .filter(Boolean)
    .join("\n")
    .slice(0, 2100);
  const typed = await fillCaption(page, caption);
  if (!typed) throw new Retry("CAPTION_FIELD", `tiktok: no caption field took the text; ${await fieldLine(page)}`);

  box.submitted = true;
  const posted = await click(page, ["Veröffentlichen", "Post", "Publish", "Beitrag veröffentlichen"], { timeout: 30_000 });
  if (!posted) throw new Retry("SUBMIT_NOT_FOUND", `tiktok: no publish control; ${await fieldLine(page)}`);

  const fromPage = await readBackUrl(page, [VIDEO_URL], { timeout: 45_000 }).catch(() => null);
  if (fromPage) return { id: fromPage.split("/").pop(), url: fromPage, state: "public", evidence: `the studio page linked ${fromPage} (attached by ${attached}; draft ${draft})` };

  await open(page, CONTENT, "tiktok content manager");
  await dismiss(page, 2);
  const url = await readBackUrl(page, [VIDEO_URL], { timeout: 5 * 60_000 });
  const body = await page.locator("body").innerText().catch(() => "");
  const state = /review|überprüfung|prüfung|in bearbeitung/i.test(body) ? "in_review" : "public";
  return {
    id: url.split("/").pop(),
    url,
    state,
    evidence: `content manager lists ${url}${state === "in_review" ? " (account still shows it in review)" : ""}; attached by ${attached}; draft ${draft}`,
  };
}
