/**
 * Dailymotion. There is no add-video button on the dashboard: the upload page
 * is a URL of its own. This module goes to the upload page by address, tries
 * every address it knows, reads the partner page only for its own upload link,
 * and waits for the file input itself.
 *
 * When the partner area answers with its sign-in page, the page's own
 * "Continue" button is pressed once: it reuses the session the cookie already
 * holds. No password is ever typed. If the session is really gone, the module
 * stops with the address and the page's words.
 *
 * DAILYMOTION_BASE points the whole module at a local fixture, so the path can
 * be tested end to end while the cookie is being refreshed. The only piece the
 * fixture cannot prove is the real signed-in session.
 */
import { open, Retry, Stop } from "./session.mjs";
import { dismiss, fieldLine, fillFirstField, fillText, readBackUrl, waitDone, waitFileInput, attachAny } from "./forms.mjs";

export const name = "dailymotion";
export const transport = "browser";
export const needs = ["DAILYMOTION_COOKIES"];

const BASE = (process.env.DAILYMOTION_BASE || "https://www.dailymotion.com").replace(/\/+$/, "");
const VIDEO_URL = new RegExp(`${BASE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/video/[a-z0-9]{6,}`, "gi");
const CANDIDATES = [`${BASE}/upload`, `${BASE}/partner/upload`, `${BASE}/partner/manage/upload`];
const signedOut = (page) => /sign-in|\/login|\/signin|auth\.dailymotion/i.test(page.url());

/** Press the page's own "Continue" once, to reuse the session the cookie holds. */
async function continueSignIn(page) {
  const cont = page.getByRole("button", { name: /^(continue|weiter|suivant)$/i }).first();
  if (!(await cont.count().catch(() => 0)) || !(await cont.isVisible().catch(() => false))) return false;
  await cont.click({ timeout: 6000 }).catch(() => {});
  await page.waitForTimeout(4000);
  return true;
}

/** Read the partner page for its own upload link and the account name. */
async function discover(page) {
  const html = await page.content().catch(() => "");
  const found = new Set();
  for (const match of String(html).matchAll(/href="([^"]*\/upload[^"]*)"/gi)) {
    try {
      found.add(new URL(match[1], BASE).href);
    } catch {
      /* an odd link is just skipped */
    }
  }
  for (const match of String(html).matchAll(/"(?:username|screenname)"\s*:\s*"([\w.-]+)"/g)) found.add(`${BASE}/${match[1]}/upload`);
  return [...found].filter((url) => url.startsWith(BASE)).slice(0, 6);
}

async function reachUpload(page) {
  const tried = [];
  const attempt = async (url) => {
    tried.push(url);
    await open(page, url, "dailymotion upload");
    await dismiss(page, 3);
    if (await waitFileInput(page, { timeout: 20_000 })) return page.url();
    if (signedOut(page) && (await continueSignIn(page)) && (await waitFileInput(page, { timeout: 20_000 }))) return page.url();
    return null;
  };
  for (const url of CANDIDATES) {
    const landed = await attempt(url);
    if (landed) return { landed, tried };
  }
  await open(page, `${BASE}/partner`, "dailymotion partner");
  await dismiss(page, 3);
  for (const url of await discover(page)) {
    if (tried.includes(url)) continue;
    const landed = await attempt(url);
    if (landed) return { landed, tried };
  }
  return { landed: null, tried, page: page.url() };
}

export async function upload({ page, video, meta, box }) {
  const reached = await reachUpload(page);
  if (!reached.landed) {
    const body = (await page.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 200);
    throw new Stop(
      "SESSION_EXPIRED",
      `no upload page showed a file input; tried ${reached.tried.join(", ")}; last page ${reached.page}; said "${body}"; ${await fieldLine(page)}`,
    );
  }

  const attached = await attachAny(page, video.path, { timeout: 90_000 });
  await dismiss(page, 3);
  await waitDone(page, { timeout: 15 * 60_000, quiet: 25_000 });
  await dismiss(page, 2);

  let filled = false;
  let saved = false;
  const steps = [];
  for (let round = 0; round < 14 && !saved; round += 1) {
    await dismiss(page, 1);
    if (!filled) {
      try {
        const hit = await fillText(page, ["Title", "Titel", "Video title", "Add a title"], meta.title, { timeout: 2500 });
        filled = true;
        steps.push(`title by ${hit}`);
        const description = page.locator('[contenteditable="true"], textarea').filter({ visible: true }).first();
        if (await description.count().catch(() => 0)) await description.fill(String(meta.description || "").slice(0, 5000)).catch(() => {});
        await fillText(page, ["Tags", "Schlagwörter", "Add tags"], (meta.tags || []).slice(0, 10).join(" "), { timeout: 4000 }).catch(() => {});
      } catch {
        steps.push(`round ${round}: no title field`);
      }
    }

    const notForKids = page.getByText(/not directed to children|not made for kids|all audiences|für kinder geeignet/i).first();
    if ((await notForKids.count().catch(() => 0)) && (await notForKids.isVisible().catch(() => false))) {
      await notForKids.click({ timeout: 4000 }).catch(() => {});
    }
    const visibleChoice = page.getByText(/^(Public|Öffentlich|Everyone can see)$/i).first();
    if ((await visibleChoice.count().catch(() => 0)) && (await visibleChoice.isVisible().catch(() => false))) {
      await visibleChoice.click({ timeout: 4000 }).catch(() => {});
    }

    const save = page.getByRole("button", { name: /^(Save|Speichern|Publish|Veröffentlichen)$/i }).first();
    if ((await save.count().catch(() => 0)) && (await save.isVisible().catch(() => false)) && !(await save.isDisabled().catch(() => true))) {
      if (!filled) {
        await fillFirstField(page, meta.title, { timeout: 15_000, skip: ["search", "tag"] }).catch(() => {});
        filled = true;
        steps.push("title by order");
      }
      box.submitted = true;
      await save.click({ timeout: 25_000 }).catch(() => {});
      saved = true;
      steps.push("save clicked");
      break;
    }
    const next = page.getByRole("button", { name: /^(Next|Weiter|Continue|Suivant)$/i }).first();
    if ((await next.count().catch(() => 0)) && (await next.isVisible().catch(() => false)) && !(await next.isDisabled().catch(() => true))) {
      await next.click({ timeout: 8000 }).catch(() => {});
      steps.push("next clicked");
      await page.waitForTimeout(2500);
      continue;
    }
    await page.waitForTimeout(2000);
  }

  if (!saved) throw new Retry("SUBMIT_NOT_FOUND", `dailymotion: no Save button became enabled (${steps.join(", ")}; attached ${attached}); ${await fieldLine(page)}`);

  await page.waitForLoadState("domcontentloaded", { timeout: 60_000 }).catch(() => {});
  const url = await readBackUrl(page, [VIDEO_URL], { timeout: 6 * 60_000 });
  return {
    id: (url.match(/video\/([a-z0-9]{6,})/i) || ["", ""])[1],
    url,
    state: "public",
    evidence: `upload page ${reached.landed}; attached ${attached}; saved at ${url}; ${steps.join(", ")}`,
  };
}
