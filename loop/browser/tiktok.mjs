/**
 * TikTok. The file step is the whole problem: the page never left "Select video
 * to upload", so the editor and its caption never existed.
 *
 * The evidence from run 49447861664: after the local file is read into a buffer
 * and given to the file input behind the page's own "Select video" button, the
 * editor loads IN PLACE and the address stays on /tiktokstudio/upload. The page
 * then says "short.mp4 1080P Uploaded（13.33KB） Replace Details Description".
 * So the wait is for that Uploaded state (or for the address to leave), not for
 * the address alone. Only then the caption and Post. The drafts are cleared
 * first.
 */
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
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

/** Press the page's own "Select video" button, then give the input a buffer. */
async function putFile(page, filePath) {
  const buffer = await readFile(filePath);
  const name = basename(filePath);
  const button = page.getByRole("button", { name: /^Select video$/i }).first();
  let pressed = false;
  if ((await button.count().catch(() => 0)) && (await button.isVisible().catch(() => false))) {
    // No filechooser listener: Playwright dismisses the dialog, and the input
    // the page keeps behind the button is the one that takes the buffer.
    await button.click({ timeout: 10_000 }).catch(() => {});
    pressed = true;
    await page.waitForTimeout(1500);
  }
  const inputs = page.locator('input[type="file"]');
  const count = Math.min(await inputs.count().catch(() => 0), 6);
  for (let i = 0; i < count; i += 1) {
    const input = inputs.nth(i);
    const took = await input
      .setInputFiles({ name, mimeType: "video/mp4", buffer }, { timeout: 60_000 })
      .then(() => true)
      .catch(() => false);
    if (took) return { how: `${pressed ? "Select video pressed, then " : ""}input ${i + 1} took ${name} (${buffer.length} bytes)`, bytes: buffer.length };
  }
  return null;
}

/** The editor is there when the page says Uploaded, or the address left the upload screen. */
async function waitEditor(page, timeout) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const uploaded = await page.getByText(/Uploaded|Hochgeladen|Téléversé|Replace|Remplacer/i).count().catch(() => 0);
    const left = !/\/tiktokstudio\/upload/i.test(page.url());
    if (uploaded || left) {
      const boxes = page.locator(EDITOR);
      const count = Math.min(await boxes.count().catch(() => 0), 12);
      for (let i = 0; i < count; i += 1) {
        if (await boxes.nth(i).isVisible().catch(() => false)) return `editor at ${page.url()}`;
      }
      if (uploaded) return `uploaded state at ${page.url()}, no caption box yet`;
    }
    await page.waitForTimeout(2000);
  }
  return null;
}

async function fillCaption(page, text) {
  const boxes = page.locator(EDITOR);
  const count = Math.min(await boxes.count().catch(() => 0), 12);
  for (let i = 0; i < count; i += 1) {
    const box = boxes.nth(i);
    if (!(await box.isVisible().catch(() => false))) continue;
    await box.click({ timeout: 10_000 }).catch(() => {});
    await page.keyboard.press("Control+A").catch(() => {});
    await page.keyboard.press("Backspace").catch(() => {});
    await page.keyboard.type(text, { delay: 5 }).catch(() => {});
    const typed = await box.innerText().catch(() => "");
    if (String(typed).includes(text.slice(0, 20))) return true;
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

  const attached = await putFile(page, video.path);
  if (!attached) throw new Retry("FILE_INPUT_NOT_FOUND", `tiktok: no file input took the buffer; ${await fieldLine(page)}`);

  const editor = await waitEditor(page, 180_000);
  if (!editor) {
    const body = (await page.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 240);
    throw new Retry("EDITOR_LATE", `tiktok: no Uploaded state and no editor 180 s after ${attached.how}; page says: ${body}`);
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
  if (fromPage) return { id: fromPage.split("/").pop(), url: fromPage, state: "public", evidence: `the studio page linked ${fromPage} (${attached.how}; drafts cleared ${drafts})` };

  await open(page, CONTENT, "tiktok content manager");
  await dismiss(page, 2);
  const url = await readBackUrl(page, [VIDEO_URL], { timeout: 5 * 60_000 });
  const body = await page.locator("body").innerText().catch(() => "");
  const state = /review|überprüfung|prüfung|in bearbeitung/i.test(body) ? "in_review" : "public";
  return {
    id: url.split("/").pop(),
    url,
    state,
    evidence: `content manager lists ${url}${state === "in_review" ? " (account still shows it in review)" : ""}; ${attached.how}; drafts cleared ${drafts}`,
  };
}
