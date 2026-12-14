/**
 * Rumble. No upload token is issued to us, so the only path is the signed-in
 * browser at upload.php. The two consent boxes make Submit work: while either
 * stays unticked the button does nothing, which looks like a dead button.
 */
import { open, Retry, Stop } from "./session.mjs";
import { attach, click, dismiss, fillText, mustClick, readBackUrl, waitDone } from "./forms.mjs";

export const name = "rumble";
export const transport = "browser";
export const needs = ["RUMBLE_COOKIES"];

const UPLOAD = "https://rumble.com/upload.php";
const VIDEO_URL = /https?:\/\/(?:www\.)?rumble\.com\/(?:shorts\/)?v[a-z0-9]{5,}-[a-z0-9-]+\.html/gi;

/** Tick every visible consent box. A styled box hides its input, so its label is clicked too. */
async function tickConsent(page) {
  const boxes = page.locator('input[type="checkbox"]');
  const count = await boxes.count().catch(() => 0);
  let ticked = 0;
  for (let i = 0; i < count; i += 1) {
    const box = boxes.nth(i);
    if (!(await box.isVisible().catch(() => false))) continue;
    if (!(await box.isChecked().catch(() => false))) {
      await box.check({ force: true, timeout: 5000 }).catch(() => {});
    }
    if (await box.isChecked().catch(() => false)) {
      ticked += 1;
      continue;
    }
    const id = await box.getAttribute("id").catch(() => null);
    if (!id) continue;
    const label = page.locator(`label[for="${id}"]`).first();
    if (!(await label.count().catch(() => 0))) continue;
    await label.click({ timeout: 5000 }).catch(() => {});
    if (await box.isChecked().catch(() => false)) ticked += 1;
  }
  return ticked;
}

export async function upload({ page, video, meta, box }) {
  await open(page, UPLOAD, "rumble upload");
  await dismiss(page, 3);
  if (!(await page.locator('input[type="file"]').count().catch(() => 0))) {
    throw new Stop("SESSION_EXPIRED", "upload.php shows no file field: the cookie is no longer signed in");
  }

  await attach(page, video.path);
  await dismiss(page, 2);
  await waitDone(page, { timeout: 12 * 60_000, quiet: 20_000 });

  await fillText(page, ["Title", "Video title", "title"], meta.title);
  const description = page.locator('textarea[name="description"], textarea#description, textarea').first();
  if (await description.count().catch(() => 0)) {
    await description.fill(String(meta.description || "").slice(0, 5000)).catch(() => {});
  }
  await fillText(page, ["Tags", "tags"], (meta.tags || []).slice(0, 12).join(", ")).catch(() => {});

  const select = page.locator("select").first();
  if (await select.count().catch(() => 0)) {
    const wanted = meta.category || "Gaming";
    await select.selectOption({ label: wanted }).catch(async () => {
      const options = await select.locator("option").allTextContents().catch(() => []);
      const near = options.find((text) => new RegExp(wanted, "i").test(text));
      if (near) await select.selectOption({ label: near }).catch(() => {});
    });
  }

  // Non-exclusive licence: the account keeps the rights to the same file.
  await click(page, ["Non-exclusive", "Nicht exklusiv", "Non exclusive"], { timeout: 5000 });

  const ticked = await tickConsent(page);
  if (ticked < 2) {
    throw new Retry("CONSENT_BOXES", `only ${ticked} consent boxes could be ticked; Submit stays dead without both`);
  }

  // Submit is pressed once. The box tells the caller not to try again.
  box.submitted = true;
  const submit = page
    .locator('button[type="submit"], input[type="submit"], button')
    .filter({ hasText: /^(Upload|Publish|Submit|Save|Hochladen|Ver(ö|oe)ffentlichen)$/i })
    .first();
  if (await submit.count().catch(() => 0)) {
    await submit.click({ timeout: 30_000 }).catch(async () => {
      await submit.click({ force: true, timeout: 10_000 });
    });
  } else {
    await mustClick(page, ["Upload", "Publish", "Submit"], "rumble submit");
  }

  await page.waitForLoadState("domcontentloaded", { timeout: 60_000 }).catch(() => {});
  const url = await readBackUrl(page, [VIDEO_URL], { timeout: 5 * 60_000 });

  // A vertical file under three minutes becomes a Short, and Rumble answers on
  // a /shorts/ address. The report says the address the page gave.
  return {
    id: (url.match(/v[a-z0-9]{5,}/i) || [""])[0],
    url,
    state: "published",
    evidence: `upload.php redirected to ${url}`,
  };
}
