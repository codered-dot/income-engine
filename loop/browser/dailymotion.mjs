/**
 * Dailymotion. There is no add-video button to click on the dashboard: the
 * upload page is a URL of its own, and the page that answers it depends on the
 * signed-in account. So this module goes to the upload page by address and
 * waits for the file input itself, then for the title box the editor shows.
 *
 * The partner area asks for the facts, then the audience, then the visibility.
 * Save stays grey until the required answers are given.
 */
import { open, Retry, Stop } from "./session.mjs";
import { attach, click, dismiss, fieldLine, fillFirstField, fillText, hasFileInput, readBackUrl, waitDone, waitFileInput } from "./forms.mjs";

export const name = "dailymotion";
export const transport = "browser";
export const needs = ["DAILYMOTION_COOKIES"];

const HOME = "https://www.dailymotion.com";
const VIDEO_URL = /https?:\/\/(?:www\.)?dailymotion\.com\/video\/[a-z0-9]{6,}/gi;

/** The addresses the upload page has lived at, newest first. */
const CANDIDATES = [
  `${HOME}/upload`,
  `${HOME}/partner/upload`,
  `${HOME}/partner/manage/upload`,
  `${HOME}/partner/videos/upload`,
  `${HOME}/partner/new/upload`,
];

const signedOut = (page) => /\/login|\/signin|\/sign-in|auth\.dailymotion/i.test(page.url());

/** Read the partner page for its own upload link and the account name. */
async function discover(page) {
  const html = await page.content().catch(() => "");
  const found = new Set();
  for (const match of String(html).matchAll(/href="([^"]*\/upload[^"]*)"/gi)) {
    try {
      found.add(new URL(match[1], HOME).href);
    } catch {
      // an odd link is just skipped
    }
  }
  for (const match of String(html).matchAll(/"(?:username|screenname)"\s*:\s*"([\w.-]+)"/g)) {
    found.add(`${HOME}/${match[1]}/upload`);
  }
  return [...found].filter((url) => /^https:\/\/(www\.)?dailymotion\.com\//i.test(url)).slice(0, 6);
}

export async function upload({ page, video, meta, box }) {
  const tried = [];
  let landed = null;

  for (const url of CANDIDATES) {
    tried.push(url);
    await open(page, url, "dailymotion upload");
    await dismiss(page, 3);
    if (signedOut(page)) throw new Stop("SESSION_EXPIRED", `the upload page sent the page to ${page.url()}`);
    if (await waitFileInput(page, { timeout: 15_000 })) {
      landed = page.url();
      break;
    }
  }

  if (!landed) {
    // The dashboard is only read for its own link, never clicked through.
    await open(page, `${HOME}/partner`, "dailymotion partner");
    await dismiss(page, 3);
    if (signedOut(page)) throw new Stop("SESSION_EXPIRED", `the partner area sent the page to ${page.url()}`);
    for (const url of await discover(page)) {
      if (tried.includes(url)) continue;
      tried.push(url);
      await open(page, url, "dailymotion upload");
      await dismiss(page, 2);
      if (await waitFileInput(page, { timeout: 15_000 })) {
        landed = page.url();
        break;
      }
    }
  }

  if (!landed) {
    throw new Retry(
      "FILE_INPUT_NOT_FOUND",
      `no upload page showed a file input; tried ${tried.join(", ")}; page ${page.url()}; ${await fieldLine(page)}`,
    );
  }

  await attach(page, video.path);
  await dismiss(page, 3);
  await waitDone(page, { timeout: 15 * 60_000, quiet: 25_000 });
  await dismiss(page, 2);

  // The facts. "Add info" opens the form when it is not open already.
  await click(page, ["Info hinzufügen", "Add info", "Add details"], { timeout: 6000 });
  try {
    await fillText(page, ["Title", "Titel", "Video title", "Add a title"], meta.title, { timeout: 60_000 });
  } catch {
    await fillFirstField(page, meta.title, { skip: ["tag", "search"] });
  }
  const description = page.locator('[contenteditable="true"], textarea').first();
  if (await description.count().catch(() => 0)) {
    await description.fill(String(meta.description || "").slice(0, 5000)).catch(() => {});
  }
  await fillText(page, ["Tags", "Schlagwörter", "Add tags"], (meta.tags || []).slice(0, 10).join(" "), { timeout: 8000 }).catch(() => {});

  // Continue, when the page is a wizard.
  await click(page, ["Weiter", "Continue", "Next", "Suivant"], { timeout: 8000 });
  await page.waitForTimeout(1500);

  // Audience: not directed to children. Visibility: public.
  const notForKids = page.getByText(/not directed to children|not made for kids|für kinder geeignet|all audiences|everyone/i).first();
  if (await notForKids.count().catch(() => 0)) await notForKids.click({ timeout: 5000 }).catch(() => {});
  const audience = await click(page, ["Besucher", "Visitors", "Everyone", "Alle Besucher", "For all audiences", "All audiences"], { timeout: 8000 });
  const visible = await click(page, ["Öffentlich", "Public", "Everyone can see"], { timeout: 8000 });
  await page.waitForTimeout(1000);

  box.submitted = true;
  const saved = await click(page, ["Speichern", "Save", "Publish", "Veröffentlichen"], { timeout: 20_000 });
  if (!saved) throw new Retry("SUBMIT_NOT_FOUND", `dailymotion: no Save control; ${await fieldLine(page)}`);

  await page.waitForLoadState("domcontentloaded", { timeout: 60_000 }).catch(() => {});
  const url = await readBackUrl(page, [VIDEO_URL], { timeout: 6 * 60_000 });
  return {
    id: (url.match(/video\/([a-z0-9]{6,})/i) || ["", ""])[1],
    url,
    state: "public",
    evidence: `upload page ${landed}; audience ${audience || "default"}; visibility ${visible || "default"}; saved at ${url}`,
  };
}
