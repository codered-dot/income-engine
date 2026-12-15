/**
 * Dailymotion, through the partner area.
 *
 * The partner area lives at /partner/<id>/media/video and carries a
 * "Video hinzufügen" button. /partner/<id>/upload answers 404, so the media
 * page is the way in. Two junk drafts named "short" sit in that account and are
 * removed first, at most two, and only rows whose whole label is "short".
 *
 * DAILYMOTION_BASE points the module at a local fixture, so the whole path can
 * be tested while the cookie is being refreshed.
 */
import { open, Retry, Stop } from "./session.mjs";
import { attachAny, click, dismiss, fieldLine, fillFirstField, fillText, readBackUrl, waitDone, waitFileInput } from "./forms.mjs";

export const name = "dailymotion";
export const transport = "browser";
export const needs = ["DAILYMOTION_COOKIES"];

const BASE = (process.env.DAILYMOTION_BASE || "https://www.dailymotion.com").replace(/\/+$/, "");
const PARTNER = process.env.DAILYMOTION_PARTNER || "x6vvqeu";
const MEDIA = `${BASE}/partner/${PARTNER}/media/video`;
const VIDEO_URL = new RegExp(`${BASE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/video/[a-zA-Z0-9]{6,}`, "g");
const signedOut = (page) => /sign-in|\/login|\/signin|auth\.dailymotion/i.test(page.url());

/** Press the page's own "Continue" once, to reuse the session the cookie holds. */
async function continueSignIn(page) {
  const cont = page.getByRole("button", { name: /^(continue|weiter|suivant)$/i }).first();
  if (!(await cont.count().catch(() => 0)) || !(await cont.isVisible().catch(() => false))) return false;
  await cont.click({ timeout: 6000 }).catch(() => {});
  await page.waitForTimeout(4000);
  return true;
}

/** Remove the junk drafts: rows whose whole label is "short", at most two. */
async function removeDrafts(page) {
  const removed = [];
  for (let round = 0; round < 2; round += 1) {
    const label = page.getByText(/^short$/i).first();
    if (!(await label.count().catch(() => 0)) || !(await label.isVisible().catch(() => false))) break;
    const row = label.locator("xpath=ancestor::*[self::tr or self::li or contains(@class,'row') or contains(@class,'card') or contains(@class,'item')][1]");
    const menu = row
      .locator('button[aria-label*="more" i], button[aria-label*="option" i], button[aria-label*="menü" i], button[aria-label*="menu" i], button:has-text("⋯"), button:has-text("...")')
      .first();
    if (!(await menu.count().catch(() => 0))) break;
    await menu.click({ timeout: 6000 }).catch(() => {});
    await page.waitForTimeout(900);
    const item = page.getByRole("menuitem", { name: /^(delete|löschen|supprimer)$/i }).first();
    const del = (await item.count().catch(() => 0)) ? item : page.getByRole("button", { name: /^(delete|löschen|supprimer)$/i }).first();
    if (!(await del.count().catch(() => 0))) break;
    await del.click({ timeout: 6000 }).catch(() => {});
    await page.waitForTimeout(900);
    const confirm = page.getByRole("button", { name: /^(delete|löschen|supprimer|confirm|bestätigen)$/i }).last();
    if ((await confirm.count().catch(() => 0)) && (await confirm.isVisible().catch(() => false))) {
      await confirm.click({ timeout: 6000 }).catch(() => {});
    }
    await page.waitForTimeout(2500);
    removed.push("short");
  }
  return removed;
}

/** The page's own "Video hinzufügen" button opens the upload form. */
async function openUploader(page) {
  const before = page.url();
  const pressed = await click(page, ["Video hinzufügen", "Add video", "Ajouter une vidéo", "Video hinzufuegen", "Upload"], { timeout: 20_000 });
  if (!pressed) return { pressed: null, landed: page.url() };
  await page.waitForTimeout(3000);
  await dismiss(page, 3);
  if (page.url() === before) {
    // Some builds open the form in place instead of navigating.
    await waitFileInput(page, { timeout: 20_000 });
  }
  return { pressed, landed: page.url() };
}

export async function upload({ page, video, meta, box }) {
  await open(page, MEDIA, "dailymotion media");
  await dismiss(page, 3);
  if (signedOut(page)) {
    await continueSignIn(page);
    if (signedOut(page)) {
      const body = (await page.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 200);
      throw new Stop("SESSION_EXPIRED", `the partner area sent the page to ${page.url()}; it said "${body}"`);
    }
  }

  const drafts = await removeDrafts(page);
  await dismiss(page, 2);

  const opened = await openUploader(page);
  if (!(await waitFileInput(page, { timeout: 30_000 }))) {
    const body = (await page.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 240);
    throw new Retry(
      "UPLOADER_NOT_FOUND",
      `media page ${MEDIA}: pressed ${opened.pressed || "nothing"}, landed ${opened.landed}, no file input; drafts removed ${drafts.length}; page said "${body}"; ${await fieldLine(page)}`,
    );
  }

  const attached = await attachAny(page, video.path, { timeout: 90_000 });
  await dismiss(page, 3);
  await waitDone(page, { timeout: 15 * 60_000, quiet: 20_000 });
  await dismiss(page, 2);

  let filled = false;
  let saved = false;
  const steps = [];
  for (let round = 0; round < 14 && !saved; round += 1) {
    await dismiss(page, 1);
    if (!filled) {
      try {
        const hit = await fillText(page, ["Title", "Titel", "Video title", "Add a title"], meta.title, { timeout: 3000 });
        filled = true;
        steps.push(`title by ${hit}`);
        const description = page.locator('[contenteditable="true"], textarea').first();
        if (await description.count().catch(() => 0)) await description.fill(String(meta.description || "").slice(0, 5000)).catch(() => {});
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

    const save = page.getByRole("button", { name: /^(Save|Speichern|Publish|Veröffentlichen|Next|Weiter)$/i }).first();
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
    await page.waitForTimeout(2000);
  }

  if (!saved) throw new Retry("SUBMIT_NOT_FOUND", `dailymotion: no Save button became enabled (${steps.join(", ")}; attached ${attached}); ${await fieldLine(page)}`);

  await page.waitForLoadState("domcontentloaded", { timeout: 60_000 }).catch(() => {});
  const url = await readBackUrl(page, [VIDEO_URL], { timeout: 6 * 60_000 });
  return {
    id: (url.match(/video\/([a-zA-Z0-9]{6,})/) || ["", ""])[1],
    url,
    state: "public",
    evidence: `media page ${MEDIA}; drafts removed ${drafts.length}; pressed ${opened.pressed}; attached ${attached}; saved at ${url}; ${steps.join(", ")}`,
  };
}
