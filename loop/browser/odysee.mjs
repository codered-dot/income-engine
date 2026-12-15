/**
 * Odysee. One page, four numbered steps: 1 File, 2 Details, 3 Visibility,
 * 4 Publish. The real page (read from its own evidence) drops the file into an
 * "Optimize Video" panel with a Next button; the title field lives on step 2
 * and only appears after Next. A OneTrust cookie dialog sits over the page.
 *
 * So this module accepts the cookie dialog, attaches the file, then walks the
 * wizard: Next while the facts are not shown, fill the title on the details
 * step, and press Publish only when that button is enabled.
 */
import { open, Retry, Stop } from "./session.mjs";
import { attachAny, dismiss, fieldLine, fillFirstField, fillText, readBackUrl, waitFileInput } from "./forms.mjs";

export const name = "odysee";
export const transport = "browser";
export const needs = ["ODYSEE_COOKIES"];

const UPLOAD = "https://odysee.com/$/upload";
const VIDEO_URL = /https?:\/\/(?:www\.)?odysee\.com\/@[\w.:%-]+\/[^/\s"'<>]+(?::[\w]+)?/gi;

export async function upload({ page, video, meta, box }) {
  await open(page, UPLOAD, "odysee upload");
  await dismiss(page, 4);
  if (/\/signin|\/login/i.test(page.url())) {
    throw new Stop("SESSION_EXPIRED", `the upload page sent the page to ${page.url()}`);
  }
  if (!(await waitFileInput(page, { timeout: 45_000 }))) {
    throw new Stop("SESSION_EXPIRED", `odysee: the upload page has no file field; ${await fieldLine(page)}`);
  }

  const attached = await attachAny(page, video.path, {
    timeout: 60_000,
    selectors: ['input[type="file"][accept*="video"]', 'input[type="file"]'],
  });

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

  let titleFilled = false;
  let published = false;
  let steps = [];
  for (let round = 0; round < 14 && !published; round += 1) {
    await dismiss(page, 1);

    // The facts step: the first visible text box that is not the site search.
    if (!titleFilled) {
      try {
        const hit = await fillText(page, ["Title", "Titel", "Name", "Add a title", "Video title"], meta.title, { timeout: 2500 });
        titleFilled = true;
        steps.push(`title by ${hit}`);
        const description = page.locator('textarea, [contenteditable="true"]').filter({ visible: true }).first();
        if (await description.count().catch(() => 0)) {
          await description.fill(String(meta.description || "").slice(0, 5000)).catch(() => {});
        }
        await fillText(page, ["Tags"], (meta.tags || []).slice(0, 10).join(", "), { timeout: 4000 }).catch(() => {});
      } catch {
        steps.push(`round ${round}: no title field yet`);
      }
    }

    const publish = page.getByRole("button", { name: /^(Publish|Veröffentlichen)$/i }).first();
    const publishVisible = (await publish.count().catch(() => 0)) && (await publish.isVisible().catch(() => false));
    if (publishVisible && !(await publish.isDisabled().catch(() => true))) {
      if (!titleFilled) {
        await fillFirstField(page, meta.title, { timeout: 15_000, skip: ["search"] }).catch(() => {});
        titleFilled = true;
        steps.push("title by order");
      }
      box.submitted = true;
      await publish.click({ timeout: 25_000 }).catch(() => {});
      published = true;
      steps.push("publish clicked");
      break;
    }

    const next = page.getByRole("button", { name: /^Next$/i }).first();
    if ((await next.count().catch(() => 0)) && (await next.isVisible().catch(() => false)) && !(await next.isDisabled().catch(() => true))) {
      await next.click({ timeout: 8000 }).catch(() => {});
      steps.push("next clicked");
      await page.waitForTimeout(2500);
      continue;
    }
    await page.waitForTimeout(2000);
  }

  if (!published) {
    throw new Retry("WIZARD_STUCK", `odysee: no Publish button became enabled (${steps.join(", ")}; attached ${attached}); ${await fieldLine(page)}`);
  }

  await page.waitForTimeout(4000);
  const url = await readBackUrl(page, [VIDEO_URL], { timeout: 6 * 60_000 });
  const body = await page.locator("body").innerText().catch(() => "");
  const state = /waiting for confirmation|warte auf bestätigung/i.test(body) ? "confirming" : "published";
  return {
    id: url.split("/").pop(),
    url,
    state,
    evidence: `the claim page is ${url}${state === "confirming" ? " (the page still shows it waiting for confirmation)" : ""}; attached by ${attached}; ${steps.join(", ")}`,
  };
}
