/**
 * TikTok. The file step is the whole problem: the page never left "Select video
 * to upload", so the editor and its caption never existed.
 *
 * So: clear the unfinished drafts, put the real local path on the file input
 * that sits inside the "Select video" area (page.setInputFiles, not a synthetic
 * drop), then wait up to three minutes for the editor. Only then fill the
 * caption and press Post.
 */
import { open, Retry, Stop } from "./session.mjs";
import { click, dismiss, fieldLine, hasFileInput, readBackUrl, waitDone } from "./forms.mjs";

export const name = "tiktok";
export const transport = "browser";
export const needs = ["TIKTOK_COOKIES"];

const STUDIO = "https://www.tiktok.com/tiktokstudio/upload?from=upload";
const CONTENT = "https://www.tiktok.com/tiktokstudio/content";
const VIDEO_URL = /https?:\/\/(?:www\.)?tiktok\.com\/@[\w.-]+\/video\/\d{6,}/gi;
const EDITOR = '[contenteditable="true"], .public-DraftEditor-content, [data-contents="true"], textarea';

async function clearDrafts(page) {
  let cleared = 0;
  for (let round = 0; round < 3; round += 1) {
    const discard = page.getByRole("button", { name: /^Discard$/i }).first();
    if (!(await discard.count().catch(() => 0)) || !(await discard.isVisible().catch(() => false))) break;
    await discard.click({ timeout: 6000 }).catch(() => {});
    await page.waitForTimeout(1500);
    const again = page.getByRole("button", { name: /^Discard$/i }).last();
    if ((await again.count().catch(() => 0)) && (await again.isVisible().catch(() => false))) {
      await again.click({ timeout: 4000 }).catch(() => {});
      await page.waitForTimeout(1500);
    }
    cleared += 1;
  }
  return cleared;
}

/** The file input inside the "Select video" area, set with the real local path. */
async function setFileInSelectArea(page, filePath) {
  const areas = page.locator('div:has-text("Select video to upload"), div:has-text("Select video"), [class*="upload"]');
  const count = Math.min(await areas.count().catch(() => 0), 6);
  for (let i = 0; i < count; i += 1) {
    const area = areas.nth(i);
    if (!(await area.isVisible().catch(() => false))) continue;
    const inside = area.locator('input[type="file"]').first();
    if (!(await inside.count().catch(() => 0))) continue;
    const took = await inside.setInputFiles(filePath, { timeout: 30_000 }).then(() => true).catch(() => false);
    if (took) return "input inside the Select video area";
  }
  const any = page.locator('input[type="file"]').first();
  if (await any.count().catch(() => 0)) {
    const took = await any.setInputFiles(filePath, { timeout: 30_000 }).then(() => true).catch(() => false);
    if (took) return "first file input";
  }
  return null;
}

/** Wait for the editor: the caption box, or the "Uploaded"/"Replace" state. */
async function waitEditor(page, timeout) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const box = page.locator(EDITOR).first();
    if ((await box.count().catch(() => 0)) && (await box.isVisible().catch(() => false))) return "caption box";
    const uploaded = page.getByText(/Uploaded|Replace|Edit cover/i).first();
    if ((await uploaded.count().catch(() => 0)) && (await uploaded.isVisible().catch(() => false))) return "uploaded state";
    await page.waitForTimeout(2000);
  }
  return null;
}

async function fillCaption(page, text) {
  const box = page.locator(EDITOR).filter({ visible: true }).first();
  if (await box.count().catch(() => 0)) {
    await box.click({ timeout: 10_000 }).catch(() => {});
    await page.keyboard.press("Control+A").catch(() => {});
    await page.keyboard.press("Backspace").catch(() => {});
    await page.keyboard.type(text, { delay: 5 }).catch(() => {});
    return true;
  }
  return false;
}

export async function upload({ page, video, meta, box }) {
  await open(page, STUDIO, "tiktok studio");
  await dismiss(page, 4);
  if (/\/login|signup|sign-up/i.test(page.url())) throw new Stop("SESSION_EXPIRED", `the studio sent the page to ${page.url()}`);

  const drafts = await clearDrafts(page);
  await dismiss(page, 2);
  if (!(await hasFileInput(page))) {
    const body = (await page.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 160);
    throw new Retry("FILE_INPUT_NOT_FOUND", `tiktok: no file input after clearing ${drafts} draft(s); page says: ${body}`);
  }

  const attached = await setFileInSelectArea(page, video.path);
  if (!attached) throw new Retry("FILE_INPUT_NOT_FOUND", `tiktok: the file input took no file; ${await fieldLine(page)}`);

  const editor = await waitEditor(page, 180_000);
  if (!editor) {
    const body = (await page.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 200);
    throw new Retry("EDITOR_LATE", `tiktok: no editor 180 s after ${attached}; page says: ${body}`);
  }
  await dismiss(page, 2);
  await waitDone(page, { timeout: 10 * 60_000, quiet: 15_000 }).catch(() => {});

  const caption = [meta.title, meta.description, (meta.tags || []).map((tag) => `#${String(tag).replace(/^#/, "").replace(/\s+/g, "")}`).join(" ")]
    .filter(Boolean)
    .join("\n")
    .slice(0, 2100);
  const typed = await fillCaption(page, caption);
  if (!typed) throw new Retry("CAPTION_FIELD", `tiktok: no caption field took the text (${editor}); ${await fieldLine(page)}`);

  box.submitted = true;
  const posted = await click(page, ["Veröffentlichen", "Post", "Publish", "Beitrag veröffentlichen"], { timeout: 30_000 });
  if (!posted) throw new Retry("SUBMIT_NOT_FOUND", `tiktok: no publish control; ${await fieldLine(page)}`);

  const fromPage = await readBackUrl(page, [VIDEO_URL], { timeout: 45_000 }).catch(() => null);
  if (fromPage) return { id: fromPage.split("/").pop(), url: fromPage, state: "public", evidence: `the studio page linked ${fromPage} (${attached}; drafts cleared ${drafts})` };

  await open(page, CONTENT, "tiktok content manager");
  await dismiss(page, 2);
  const url = await readBackUrl(page, [VIDEO_URL], { timeout: 5 * 60_000 });
  const body = await page.locator("body").innerText().catch(() => "");
  const state = /review|überprüfung|prüfung|in bearbeitung/i.test(body) ? "in_review" : "public";
  return {
    id: url.split("/").pop(),
    url,
    state,
    evidence: `content manager lists ${url}${state === "in_review" ? " (account still shows it in review)" : ""}; ${attached}; drafts cleared ${drafts}`,
  };
}
