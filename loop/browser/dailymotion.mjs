/**
 * Dailymotion. The partner area takes the file, then asks for the facts, then
 * for the audience, then for the visibility. The order matters: Save stays
 * grey until the audience and the visibility are answered.
 */
import { open, Retry, Stop } from "./session.mjs";
import { attach, click, dismiss, fillText, readBackUrl, waitDone } from "./forms.mjs";

export const name = "dailymotion";
export const transport = "browser";
export const needs = ["DAILYMOTION_COOKIES"];

const PARTNER = "https://www.dailymotion.com/partner";
const VIDEO_URL = /https?:\/\/(?:www\.)?dailymotion\.com\/video\/[a-z0-9]{6,}/gi;

export async function upload({ page, video, meta, box }) {
  await open(page, PARTNER, "dailymotion partner");
  await dismiss(page, 3);
  if (/sign in|log in|anmelden/i.test(page.url())) {
    throw new Stop("SESSION_EXPIRED", `the partner area sent the page to ${page.url()}`);
  }

  const added = await click(
    page,
    ["Video hinzufügen", "Add video", "Add a video", "Upload a video", "Upload"],
    { timeout: 20_000 },
  );
  if (!added) throw new Retry("CONTROL_NOT_FOUND", "dailymotion: no add-video control");
  await page.waitForLoadState("domcontentloaded").catch(() => {});

  if (!(await page.locator('input[type="file"]').count().catch(() => 0))) {
    throw new Stop("SESSION_EXPIRED", "dailymotion: the add-video page has no file field");
  }
  await attach(page, video.path);
  await dismiss(page, 2);
  await waitDone(page, { timeout: 15 * 60_000, quiet: 25_000 });

  await click(page, ["Info hinzufügen", "Add info", "Add details"], { timeout: 8000 });
  await fillText(page, ["Title", "Titel", "Video title"], meta.title);
  const description = page.locator('textarea, [contenteditable="true"]').first();
  if (await description.count().catch(() => 0)) {
    await description.fill(String(meta.description || "").slice(0, 5000)).catch(() => {});
  }
  await fillText(page, ["Tags", "Schlagwörter"], (meta.tags || []).slice(0, 10).join(" ")).catch(() => {});

  await click(page, ["Weiter", "Continue", "Next", "Suivant"], { timeout: 20_000 });
  await page.waitForTimeout(1500);

  const audience = await click(
    page,
    ["Besucher", "Visitors", "Everyone", "Alle Besucher", "For all audiences"],
    { timeout: 15_000 },
  );
  if (!audience) {
    const notForKids = page.getByText(/not directed to children|nicht an kinder|für kinder geeignet/i).first();
    if (await notForKids.count().catch(() => 0)) await notForKids.click({ timeout: 5000 }).catch(() => {});
  }
  await click(page, ["Öffentlich", "Public", "Everyone can see"], { timeout: 15_000 });

  box.submitted = true;
  const saved = await click(page, ["Speichern", "Save", "Publish", "Veröffentlichen"], { timeout: 20_000 });
  if (!saved) throw new Retry("SUBMIT_NOT_FOUND", "dailymotion: no Save control");

  await page.waitForLoadState("domcontentloaded", { timeout: 60_000 }).catch(() => {});
  const url = await readBackUrl(page, [VIDEO_URL], { timeout: 5 * 60_000 });
  return {
    id: (url.match(/video\/([a-z0-9]{6,})/i) || ["", ""])[1],
    url,
    state: "public",
    evidence: `the saved video page is ${url}`,
  };
}
