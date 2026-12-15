/**
 * TikTok. The studio serves a different upload page per session and it resumes
 * an unfinished draft: opening /tiktokstudio/upload can land straight in the
 * editor with the last file already uploaded ("Uploaded"). So this module
 * closes what is in front, waits for the upload address, clears a leftover
 * draft, then attaches the file: any file input in any frame (video accept or
 * not) or the drop zone that opens a file chooser. The input can vanish the
 * moment the page takes the file; attachAny counts that as taken.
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

/** Wait until the page is the upload page, not a login wall or a modal. */
async function waitUploadPage(page, { timeout = 45_000 } = {}) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (/\/login|signup|sign-up/i.test(page.url())) throw new Stop("SESSION_EXPIRED", `the studio sent the page to ${page.url()}`);
    await dismiss(page, 1);
    if (/tiktokstudio\/upload|\/upload(\?|$)/i.test(page.url())) {
      const ready = await page
        .locator('input[type="file"], [class*="upload"], [class*="Upload"], button')
        .first()
        .count()
        .catch(() => 0);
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

/** The caption box is a rich editor: a contenteditable, not always a textarea. */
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

export async function upload({ page, video, meta, box }) {
  await open(page, STUDIO, "tiktok studio");
  await dismiss(page, 4);
  if (!(await waitUploadPage(page))) {
    throw new Retry("UPLOAD_PAGE_NOT_READY", `the studio stayed at ${page.url()}; ${await fieldLine(page)}`);
  }

  // A previous run can leave a draft open in the editor. Clear it first.
  let draft = "none";
  if (!(await hasFileInput(page))) {
    draft = await clearDraft(page);
    await page.waitForTimeout(2500);
    await dismiss(page, 2);
    if (!(await waitFileInput(page, { timeout: 20_000 }))) {
      throw new Retry("FILE_INPUT_NOT_FOUND", `tiktok: no file input and the draft stayed (${draft}); ${await fieldLine(page)}`);
    }
  }

  const attached = await attachAny(page, video.path, {
    timeout: 90_000,
    selectors: ['input[type="file"][accept*="video"]', 'input[type="file"]', 'input[accept*="video"]'],
  });
  await dismiss(page, 3);
  await page.waitForTimeout(3000);

  // The editor arrives after the bytes. It is late, not missing, so wait for it.
  const editor = await page
    .locator('[contenteditable="true"], .public-DraftEditor-content, [data-contents="true"], textarea')
    .first()
    .waitFor({ state: "visible", timeout: 180_000 })
    .then(() => true)
    .catch(() => false);
  if (!editor) throw new Retry("EDITOR_LATE", `tiktok: the caption box never appeared after ${attached}; ${await fieldLine(page)}`);
  await dismiss(page, 2);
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

  // The studio does not show the address. The content manager lists it.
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
