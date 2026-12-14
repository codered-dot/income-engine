/**
 * Odysee. Four steps on one page: the file, the facts, the thumbnail, the
 * publish. The claim is ready at once, but the page says "waiting for
 * confirmation" while the network indexes it. The address is real before
 * that message clears.
 */
import { open, Retry, Stop } from "./session.mjs";
import { attach, click, dismiss, fillText, readBackUrl, waitDone } from "./forms.mjs";

export const name = "odysee";
export const transport = "browser";
export const needs = ["ODYSEE_COOKIES"];

const UPLOAD = "https://odysee.com/$/upload";
const VIDEO_URL = /https?:\/\/(?:www\.)?odysee\.com\/@[\w.:%-]+\/[^\/\s"'<>]+(?::[\w]+)?/gi;

export async function upload({ page, video, meta, box }) {
  await open(page, UPLOAD, "odysee upload");
  await dismiss(page, 3);
  if (/sign in|log in/i.test(page.url())) {
    throw new Stop("SESSION_EXPIRED", `the upload page sent the page to ${page.url()}`);
  }
  if (!(await page.locator('input[type="file"]').count().catch(() => 0))) {
    throw new Stop("SESSION_EXPIRED", "odysee: the upload page has no file field");
  }

  await attach(page, video.path);
  await dismiss(page, 2);
  await waitDone(page, { timeout: 15 * 60_000, quiet: 20_000 });

  await fillText(page, ["Title", "Titel", "Name"], meta.title);
  const description = page.locator("textarea").first();
  if (await description.count().catch(() => 0)) {
    await description.fill(String(meta.description || "").slice(0, 5000)).catch(() => {});
  }
  await fillText(page, ["Tags"], (meta.tags || []).slice(0, 10).join(", ")).catch(() => {});

  // The thumbnail is its own step on this page.
  if (meta.thumbnail) {
    const thumbs = page.locator('input[type="file"][accept*="image"], input[type="file"][accept*=".jpg"]');
    if (await thumbs.count().catch(() => 0)) {
      await thumbs.first().setInputFiles(meta.thumbnail).catch(() => {});
    }
  }

  box.submitted = true;
  const published = await click(page, ["Publish", "Veröffentlichen", "Submit", "Upload"], { timeout: 30_000 });
  if (!published) throw new Retry("SUBMIT_NOT_FOUND", "odysee: no publish control");

  await page.waitForTimeout(4000);
  const url = await readBackUrl(page, [VIDEO_URL], { timeout: 6 * 60_000 });
  const body = await page.locator("body").innerText().catch(() => "");
  const state = /waiting for confirmation|warte auf bestätigung/i.test(body) ? "confirming" : "published";
  return {
    id: url.split("/").pop(),
    url,
    state,
    evidence: `the claim page is ${url}${state === "confirming" ? " (the page still shows it waiting for confirmation)" : ""}`,
  };
}
