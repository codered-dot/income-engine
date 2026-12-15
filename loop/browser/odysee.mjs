/**
 * Odysee. One page, four steps: the file, the facts, the thumbnail, the
 * publish. The facts form appears only after the file is accepted, and its
 * labels are in the page's own words, so this module waits for the preview,
 * fills the title by placeholder first and by input order second, and puts the
 * labels the page really has on the error when nothing takes the text.
 *
 * The claim is ready at once, but the page says "waiting for confirmation"
 * while the network indexes it. The address is real before that message clears.
 */
import { open, Retry, Stop } from "./session.mjs";
import { attachAny, click, dismiss, fieldLine, fillFirstField, fillText, readBackUrl, waitDone } from "./forms.mjs";

export const name = "odysee";
export const transport = "browser";
export const needs = ["ODYSEE_COOKIES"];

const UPLOAD = "https://odysee.com/$/upload";
const VIDEO_URL = /https?:\/\/(?:www\.)?odysee\.com\/@[\w.:%-]+\/[^/\s"'<>]+(?::[\w]+)?/gi;

/** Wait for the file preview or the first fact field, which come after the bytes. */
async function waitPreview(page, { timeout = 180_000 } = {}) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    await dismiss(page, 1);
    const shown = await page
      .locator('video, [class*="preview"], [class*="Preview"], input[type="text"], input:not([type]), textarea')
      .filter({ visible: true })
      .count()
      .catch(() => 0);
    if (shown) return true;
    await page.waitForTimeout(1500);
  }
  return false;
}

export async function upload({ page, video, meta, box }) {
  await open(page, UPLOAD, "odysee upload");
  await dismiss(page, 3);
  if (/\/signin|\/login/i.test(page.url())) {
    throw new Stop("SESSION_EXPIRED", `the upload page sent the page to ${page.url()}`);
  }

  const attached = await attachAny(page, video.path, {
    timeout: 60_000,
    selectors: ['input[type="file"][accept*="video"]', 'input[type="file"]'],
  });
  await dismiss(page, 2);

  if (!(await waitPreview(page))) {
    throw new Retry("PREVIEW_NOT_SHOWN", `odysee: no preview and no fact field appeared after ${attached}; ${await fieldLine(page)}`);
  }

  // A channel picker can sit in front of the facts. Take the first real option.
  const channel = page.locator("select").filter({ visible: true }).first();
  if (await channel.count().catch(() => 0)) {
    const current = await channel.inputValue().catch(() => "");
    if (!current) {
      const options = await channel.locator("option").all().catch(() => []);
      for (const option of options) {
        const value = await option.getAttribute("value").catch(() => "");
        if (value) {
          await channel.selectOption(value).catch(() => {});
          break;
        }
      }
    }
  }

  // The title: placeholder or label when the page names it, then the first
  // visible text box, in page order. The page's own labels are read back on error.
  try {
    await fillText(page, ["Title", "Titel", "Name", "Video title", "Add a title"], meta.title, { timeout: 25_000 });
  } catch {
    try {
      await fillFirstField(page, meta.title, { timeout: 30_000, skip: ["tag", "search"] });
    } catch {
      throw new Retry("FIELD_NOT_FOUND", `no title field took the text; ${await fieldLine(page)}`);
    }
  }
  await waitDone(page, { timeout: 15 * 60_000, quiet: 20_000 }).catch(() => {});

  const description = page.locator('textarea, [contenteditable="true"]').filter({ visible: true }).first();
  if (await description.count().catch(() => 0)) {
    await description.fill(String(meta.description || "").slice(0, 5000)).catch(() => {});
  }
  await fillText(page, ["Tags"], (meta.tags || []).slice(0, 10).join(", "), { timeout: 6000 }).catch(() => {});

  // The thumbnail is its own step on this page.
  if (meta.thumbnail) {
    const thumbs = page.locator('input[type="file"][accept*="image"], input[type="file"][accept*=".jpg"], input[type="file"][accept*="png"]');
    if (await thumbs.count().catch(() => 0)) {
      await thumbs.first().setInputFiles(meta.thumbnail).catch(() => {});
    }
  }

  box.submitted = true;
  const published = await click(page, ["Publish", "Veröffentlichen", "Submit", "Upload"], { timeout: 30_000 });
  if (!published) throw new Retry("SUBMIT_NOT_FOUND", `odysee: no publish control; ${await fieldLine(page)}`);

  await page.waitForTimeout(4000);
  const url = await readBackUrl(page, [VIDEO_URL], { timeout: 6 * 60_000 });
  const body = await page.locator("body").innerText().catch(() => "");
  const state = /waiting for confirmation|warte auf bestätigung/i.test(body) ? "confirming" : "published";
  return {
    id: url.split("/").pop(),
    url,
    state,
    evidence: `the claim page is ${url}${state === "confirming" ? " (the page still shows it waiting for confirmation)" : ""}; attached by ${attached}`,
  };
}
