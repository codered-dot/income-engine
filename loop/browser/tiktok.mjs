/**
 * TikTok. The studio serves a different upload page per session: a "Continue
 * as ..." dialog or a cookie banner can sit in front of it, and the file input
 * can be behind a drop zone that opens a file chooser. So this module closes
 * what is in front, waits for the upload address, then attaches through any
 * file input on the page (any frame, video accept or not) or through the drop
 * zone itself.
 *
 * A new account often answers "in review": the video is real and its address
 * is real, but it shows as private for a few minutes. The address is read from
 * the content manager, because the studio does not put it on screen itself.
 */
import { open, Retry, Stop } from "./session.mjs";
import { attachAny, click, dismiss, fieldLine, readBackUrl, waitDone } from "./forms.mjs";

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
        .locator('input[type="file"], [class*="upload"], [class*="Upload"]')
        .first()
        .count()
        .catch(() => 0);
      if (ready) return true;
    }
    await page.waitForTimeout(900);
  }
  return /tiktokstudio\/upload|\/upload/i.test(page.url());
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

  // Input first (any frame, video accept or not), then the drop zone and its file chooser.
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
    .waitFor({ state: "visible", timeout: 120_000 })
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
  if (fromPage) return { id: fromPage.split("/").pop(), url: fromPage, state: "public", evidence: `the studio page linked ${fromPage} (attached by ${attached})` };

  await open(page, CONTENT, "tiktok content manager");
  await dismiss(page, 2);
  const url = await readBackUrl(page, [VIDEO_URL], { timeout: 5 * 60_000 });
  const body = await page.locator("body").innerText().catch(() => "");
  const state = /review|überprüfung|prüfung|in bearbeitung/i.test(body) ? "in_review" : "public";
  return {
    id: url.split("/").pop(),
    url,
    state,
    evidence: `content manager lists ${url}${state === "in_review" ? " (account still shows it in review)" : ""}; attached by ${attached}`,
  };
}
