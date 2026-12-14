/**
 * TikTok. The studio takes a file, then a caption, then Post. A new account
 * often answers "in review": the video and its address are real, but it shows
 * as private for a few minutes. The address is read from the content manager,
 * because the studio does not put it on screen itself.
 */
import { open, Retry, Stop } from "./session.mjs";
import { attach, click, dismiss, readBackUrl, waitDone } from "./forms.mjs";

export const name = "tiktok";
export const transport = "browser";
export const needs = ["TIKTOK_COOKIES"];

const STUDIO = "https://www.tiktok.com/tiktokstudio/upload?from=upload";
const CONTENT = "https://www.tiktok.com/tiktokstudio/content";
const VIDEO_URL = /https?:\/\/(?:www\.)?tiktok\.com\/@[\w.-]+\/video\/\d{6,}/gi;

/** The caption box is a rich editor: a contenteditable, not a textarea. */
async function fillCaption(page, text) {
  const box = page.locator('[contenteditable="true"], .public-DraftEditor-content, .notranslate').first();
  if (await box.count().catch(() => 0)) {
    await box.click({ timeout: 10_000 }).catch(() => {});
    await page.keyboard.press("Control+A").catch(() => {});
    await page.keyboard.press("Backspace").catch(() => {});
    await page.keyboard.type(text, { delay: 5 }).catch(() => {});
    return true;
  }
  const textarea = page.locator("textarea").first();
  if (await textarea.count().catch(() => 0)) {
    await textarea.fill(text).catch(() => {});
    return true;
  }
  return false;
}

export async function upload({ page, video, meta, box }) {
  await open(page, STUDIO, "tiktok studio");
  await dismiss(page, 3);
  if (/login|sign up/i.test(page.url())) {
    throw new Stop("SESSION_EXPIRED", `the studio sent the page to ${page.url()}`);
  }
  if (!(await page.locator('input[type="file"]').count().catch(() => 0))) {
    throw new Stop("SESSION_EXPIRED", "the studio has no file field: the cookie is no longer signed in");
  }

  await attach(page, video.path);
  await dismiss(page, 3);
  await page.waitForTimeout(3000);

  // The editor arrives after the bytes. It is late, not missing.
  const editor = await page
    .locator('[contenteditable="true"], .public-DraftEditor-content, textarea')
    .first()
    .waitFor({ state: "visible", timeout: 90_000 })
    .then(() => true)
    .catch(() => false);
  if (!editor) throw new Retry("EDITOR_LATE", "tiktok: the caption box never appeared");
  await waitDone(page, { timeout: 15 * 60_000, quiet: 20_000 });

  const tags = (meta.tags || []).map((tag) => `#${String(tag).replace(/^#/, "").replace(/\s+/g, "")}`).join(" ");
  const caption = [meta.title, meta.description, tags].filter(Boolean).join("\n").slice(0, 2100);
  if (!(await fillCaption(page, caption))) throw new Retry("CAPTION_FIELD", "tiktok: no caption field took the text");

  box.submitted = true;
  const posted = await click(page, ["Veröffentlichen", "Post", "Publish", "Beitrag veröffentlichen"], { timeout: 30_000 });
  if (!posted) throw new Retry("SUBMIT_NOT_FOUND", "tiktok: no publish control");

  const fromPage = await readBackUrl(page, [VIDEO_URL], { timeout: 45_000 }).catch(() => null);
  if (fromPage) {
    return { id: fromPage.split("/").pop(), url: fromPage, state: "public", evidence: `the studio page linked ${fromPage}` };
  }

  await open(page, CONTENT, "tiktok content manager");
  await dismiss(page, 2);
  const url = await readBackUrl(page, [VIDEO_URL], { timeout: 5 * 60_000 });
  const body = await page.locator("body").innerText().catch(() => "");
  const state = /review|überprüfung|prüfung|in bearbeitung/i.test(body) ? "in_review" : "public";
  return {
    id: url.split("/").pop(),
    url,
    state,
    evidence: `content manager lists ${url}${state === "in_review" ? " (the account still shows it in review)" : ""}`,
  };
}
