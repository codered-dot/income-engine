/**
 * Dailymotion, through the partner area.
 *
 * The partner area lives at /partner/<id>/media/video and carries an
 * "Video hinzufügen" / "Add video" button. /partner/<id>/upload answers 404,
 * so the media page is the way in. Two junk DRAFT rows named "short" sit in
 * that account and are removed first: only rows whose label is DRAFT / PRIVATE
 * are ticked (never the header "Select all", because that also ticks the
 * PUBLIC video), then the toolbar "Delete" and its confirm button are pressed.
 *
 * After "Add video" the uploader is traced: every file input in every frame,
 * and the visible text of every modal or menu. If there is no file input at
 * all, the trace is saved in loop/shots and named on the error.
 *
 * DAILYMOTION_BASE points the module at a local fixture, so the whole path can
 * be tested while the cookie is being refreshed.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { stat } from "node:fs/promises";
import { basename, join, relative } from "node:path";
import { SHOT_DIR, open, Retry, Stop } from "./session.mjs";
import { attachAny, click, dismiss, fieldLine, hasFileInput, readBackUrl, waitFileInput } from "./forms.mjs";

export const name = "dailymotion";
export const transport = "browser";
export const needs = ["DAILYMOTION_COOKIES"];

const BASE = (process.env.DAILYMOTION_BASE || "https://www.dailymotion.com").replace(/\/+$/, "");
const PARTNER = process.env.DAILYMOTION_PARTNER || "x6vvqeu";
const MEDIA = `${BASE}/partner/${PARTNER}/media/video`;
const VIDEO_URL = new RegExp(`${BASE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/(?:partner/[^/\\s]+/media/)?video/[a-zA-Z0-9]{6,}`, "g");
const signedOut = (page) => /sign-in|\/login|\/signin|auth\.dailymotion/i.test(page.url());
const DIALOG_SELECTOR = '[role="dialog"], dialog[open], [class*="modal" i], [class*="Modal"], [class*="popover" i], [class*="Popover"], [class*="dropdown" i], [class*="Dropdown"], [class*="menu" i], [class*="Menu"]';

/** Press the page's own "Continue" once, to reuse the session the cookie holds. */
async function continueSignIn(page) {
  const cont = page.getByRole("button", { name: /^(continue|weiter|suivant)$/i }).first();
  if (!(await cont.count().catch(() => 0)) || !(await cont.isVisible().catch(() => false))) return false;
  await cont.click({ timeout: 6000 }).catch(() => {});
  await page.waitForTimeout(4000);
  return true;
}

const draftCount = async (page) => {
  const body = await page.locator("body").innerText().catch(() => "");
  return (String(body).match(/DRAFT\s*\/\s*PRIVATE/gi) || []).length;
};

const isDraftRow = (text) => {
  const flat = String(text || "").replace(/\s+/g, " ");
  if (!/DRAFT\s*\/\s*PRIVATE/i.test(flat)) return false;
  const rest = flat.replace(/DRAFT\s*\/\s*PRIVATE/gi, "");
  if (/\bPUBLIC\b|PUBLI[EÉ]/i.test(rest)) return false;
  return /\bshort\b/i.test(rest);
};

/** Tick only the DRAFT/PRIVATE "short" rows, one checkbox at a time. */
async function selectDraftRows(page) {
  let selected = 0;
  for (let round = 0; round < 6; round += 1) {
    const labels = page.getByText(/^short$/i).filter({ visible: true });
    const count = await labels.count().catch(() => 0);
    let clicked = false;
    for (let i = 0; i < count; i += 1) {
      const label = labels.nth(i);
      const row = label.locator('xpath=ancestor::*[.//input[@type="checkbox"] or .//*[@role="checkbox"]][1]');
      if (!(await row.count().catch(() => 0))) continue;
      const text = await row.innerText().catch(() => "");
      if (!isDraftRow(text)) continue;
      const box = row.locator('input[type="checkbox"], [role="checkbox"]').first();
      if (!(await box.count().catch(() => 0))) continue;
      if (!(await box.isVisible().catch(() => false))) continue;
      const checked = await box
        .evaluate((el) => (el.tagName === "INPUT" ? el.checked : el.getAttribute("aria-checked") === "true"))
        .catch(() => false);
      if (checked) continue;
      await box
        .click({ timeout: 6000, force: true })
        .catch(async () => {
          await box.click({ timeout: 6000 }).catch(() => {});
        });
      await page.waitForTimeout(700);
      const nowChecked = await box
        .evaluate((el) => (el.tagName === "INPUT" ? el.checked : el.getAttribute("aria-checked") === "true"))
        .catch(() => false);
      if (nowChecked) {
        selected += 1;
        clicked = true;
        break;
      }
    }
    if (!clicked) break;
  }
  return selected;
}

/** Remove the junk drafts: tick only the DRAFT rows, then toolbar Delete. */
async function removeDrafts(page) {
  const before = await draftCount(page);
  let removed = 0;
  let method = "none";
  let confirmText = "";

  const selected = await selectDraftRows(page);
  if (selected > 0) {
    const del = page
      .getByRole("button", { name: /^(Delete|Löschen|Supprimer)$/i })
      .filter({ visible: true })
      .first();
    if ((await del.count().catch(() => 0)) && (await del.isEnabled().catch(() => false))) {
      await del.click({ timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(1200);
      const dialog = page.locator(DIALOG_SELECTOR).filter({ visible: true }).last();
      let confirm = dialog.getByRole("button", { name: /^(Delete|Löschen|Supprimer|Confirm|Bestätigen|Yes)$/i }).last();
      if (!(await confirm.count().catch(() => 0))) {
        confirm = page.getByRole("button", { name: /^(Confirm|Bestätigen|Yes)$/i }).filter({ visible: true }).last();
      }
      if ((await confirm.count().catch(() => 0)) && (await confirm.isVisible().catch(() => false))) {
        confirmText = (await confirm.innerText().catch(() => "")).trim();
        await confirm.click({ timeout: 8000 }).catch(() => {});
        await page.waitForTimeout(2000);
      }
      removed = selected;
      method = "row checkboxes + toolbar Delete";
    }
  }

  // Fallback: per-row "..." menu, only on a DRAFT row.
  if (removed === 0 && before > 0) {
    for (let round = 0; round < 2; round += 1) {
      const labels = page.getByText(/^short$/i).filter({ visible: true });
      const count = await labels.count().catch(() => 0);
      let hit = null;
      for (let i = 0; i < count; i += 1) {
        const row = labels.nth(i).locator('xpath=ancestor::*[self::tr or self::li or contains(@class,"row") or contains(@class,"Row") or contains(@class,"item")][1]');
        const text = await row.innerText().catch(() => "");
        if (isDraftRow(text)) {
          hit = row;
          break;
        }
      }
      if (!hit) break;
      const menu = hit
        .locator('button[aria-label*="more" i], button[aria-label*="option" i], button[aria-label*="menu" i], button:has-text("⋯"), button:has-text("...")')
        .first();
      if (!(await menu.count().catch(() => 0))) break;
      await menu.click({ timeout: 6000 }).catch(() => {});
      await page.waitForTimeout(900);
      const item = page.getByRole("menuitem", { name: /^(delete|löschen|supprimer)$/i }).first();
      const del = (await item.count().catch(() => 0)) ? item : page.getByRole("button", { name: /^(delete|löschen|supprimer)$/i }).last();
      if (!(await del.count().catch(() => 0))) break;
      await del.click({ timeout: 6000 }).catch(() => {});
      await page.waitForTimeout(900);
      const confirm = page.getByRole("button", { name: /^(delete|löschen|supprimer|confirm|bestätigen)$/i }).last();
      if ((await confirm.count().catch(() => 0)) && (await confirm.isVisible().catch(() => false))) {
        confirmText = (await confirm.innerText().catch(() => "")).trim();
        await confirm.click({ timeout: 6000 }).catch(() => {});
      }
      await page.waitForTimeout(2500);
      removed += 1;
      method = "row menu + Delete";
    }
  }

  const after = await draftCount(page);
  return {
    removed,
    before,
    after,
    method,
    confirmText,
    detail: `draft rows ${before} -> ${after}; removed ${removed} via ${method}${confirmText ? ` (confirm "${confirmText}")` : ""}; Select all NOT pressed because it also ticks the PUBLIC row`,
  };
}

/** Every file input in every frame and the visible text of every modal/menu. */
async function uploaderTrace(page) {
  const frames = [];
  for (const frame of page.frames()) {
    const fileInputs = await frame
      .locator('input[type="file"]')
      .evaluateAll((nodes) =>
        nodes.map((node) => {
          const rect = node.getBoundingClientRect();
          return {
            accept: node.accept || "",
            name: node.name || "",
            id: node.id || "",
            visible: rect.width > 0 && rect.height > 0,
          };
        }),
      )
      .catch(() => []);
    frames.push({ url: frame.url(), fileInputs });
  }
  const dialogs = await page
    .locator(DIALOG_SELECTOR)
    .evaluateAll((nodes) =>
      nodes
        .filter((el) => {
          const rect = el.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        })
        .map((el) => ({
          tag: el.tagName.toLowerCase(),
          role: el.getAttribute("role") || "",
          cls: String(el.className || "").slice(0, 80),
          text: String(el.innerText || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 1200),
        }))
        .filter((item) => item.text)
        .slice(0, 10),
    )
    .catch(() => []);
  const menus = await page
    .locator('[role="menuitem"], [role="option"], [role="menuitemradio"]')
    .evaluateAll((nodes) =>
      nodes
        .filter((el) => {
          const rect = el.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        })
        .map((el) => String(el.innerText || el.textContent || "").replace(/\s+/g, " ").trim())
        .filter(Boolean)
        .slice(0, 20),
    )
    .catch(() => []);
  const buttons = await page
    .locator('button, [role="button"], a')
    .evaluateAll((nodes) =>
      nodes
        .filter((el) => {
          const rect = el.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        })
        .map((el) => String(el.innerText || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 80))
        .filter(Boolean)
        .slice(0, 60),
    )
    .catch(() => []);
  const text = (await page.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 1200);
  return { at: new Date().toISOString(), url: page.url(), frames, dialogs, menus, buttons, text };
}

async function saveTrace(page, label) {
  const trace = await uploaderTrace(page);
  try {
    mkdirSync(SHOT_DIR, { recursive: true });
    const file = join(SHOT_DIR, `${label}-${Date.now()}.json`);
    writeFileSync(file, `${JSON.stringify(trace, null, 2)}\n`);
    trace.file = relative(process.cwd(), file);
  } catch {
    trace.file = null;
  }
  return trace;
}

async function waitUploaderArrival(page, pagesBefore, chooserRef, timeout = 12_000) {
  const deadline = Date.now() + timeout;
  let newPage = null;
  while (Date.now() < deadline) {
    if (chooserRef.value) return { chooser: true, newPage: null };
    if (await hasFileInput(page)) return { chooser: false, newPage: null };
    const opened = page.context().pages().filter((candidate) => !pagesBefore.includes(candidate));
    if (opened.length) {
      newPage = opened[opened.length - 1];
      return { chooser: false, newPage };
    }
    await page.waitForTimeout(400);
  }
  return { chooser: false, newPage };
}

/** The page's own "Video hinzufügen" / "Add video" button opens the uploader. */
async function openUploader(page, videoPath) {
  const before = page.url();
  const pagesBefore = [...page.context().pages()];
  const chooserRef = { value: null };
  const armChooser = () =>
    page
      .waitForEvent("filechooser", { timeout: 15_000 })
      .then((chooser) => {
        chooserRef.value = chooser;
        return chooser;
      })
      .catch(() => null);
  armChooser();

  const pressed = await click(page, ["Video hinzufügen", "Add video", "Ajouter une vidéo", "Video hinzufuegen"], { timeout: 20_000 });
  if (!pressed) {
    const trace = await saveTrace(page, "dailymotion-uploader-no-button");
    return { pressed: null, before, landed: page.url(), trace };
  }

  let arrived = await waitUploaderArrival(page, pagesBefore, chooserRef, 12_000);
  const takeChooser = async (chooser, via) => {
    const took = await chooser.setFiles(videoPath).then(() => true).catch(() => false);
    const trace = await saveTrace(page, `dailymotion-uploader-${via}`);
    return {
      pressed,
      before,
      landed: page.url(),
      attachedByChooser: took,
      chooserUsed: true,
      trace,
    };
  };
  if (arrived.chooser && chooserRef.value) return takeChooser(chooserRef.value, "chooser");
  if (arrived.newPage) {
    const view = arrived.newPage;
    await view.waitForLoadState("domcontentloaded", { timeout: 20_000 }).catch(() => {});
    await dismiss(view, 2);
    const trace = await saveTrace(view, "dailymotion-uploader-popup");
    return { pressed, before, landed: view.url(), page: view, trace };
  }
  if (await hasFileInput(page)) {
    const trace = await saveTrace(page, "dailymotion-uploader-file-input");
    return { pressed, before, landed: page.url(), trace };
  }

  // No input yet: trace what is visible, then try one obvious dialog/menu action.
  const firstTrace = await saveTrace(page, "dailymotion-uploader-dialog");
  const dialogAction = page
    .locator(DIALOG_SELECTOR)
    .filter({ visible: true })
    .getByRole("button", { name: /^(Upload video|Upload|Choose file|Select file|From computer|Browse|Hochladen|Datei auswählen)$/i })
    .first();
  let action = null;
  if ((await dialogAction.count().catch(() => 0)) && (await dialogAction.isVisible().catch(() => false))) {
    action = (await dialogAction.innerText().catch(() => "dialog action")).trim() || "dialog action";
    chooserRef.value = null;
    armChooser();
    await dialogAction.click({ timeout: 8000 }).catch(() => {});
  } else {
    chooserRef.value = null;
    armChooser();
    action = await click(page, ["Upload video", "Choose file", "Select file", "From computer", "Browse", "Upload"], { timeout: 5000 });
    if (!action) {
      const trace = await saveTrace(page, "dailymotion-uploader-not-found");
      return { pressed, before, landed: page.url(), action: null, trace, firstTrace };
    }
  }
  arrived = await waitUploaderArrival(page, pagesBefore, chooserRef, 10_000);
  if (arrived.chooser && chooserRef.value) return { ...(await takeChooser(chooserRef.value, "chooser-2")), action, firstTrace };
  if (arrived.newPage) {
    const view = arrived.newPage;
    await view.waitForLoadState("domcontentloaded", { timeout: 20_000 }).catch(() => {});
    await dismiss(view, 2);
    const trace = await saveTrace(view, "dailymotion-uploader-popup");
    return { pressed, before, landed: view.url(), page: view, action, trace, firstTrace };
  }
  if (await hasFileInput(page)) {
    const trace = await saveTrace(page, "dailymotion-uploader-file-input");
    return { pressed, before, landed: page.url(), action, trace, firstTrace };
  }
  const trace = await saveTrace(page, "dailymotion-uploader-not-found");
  return { pressed, before, landed: page.url(), action, trace, firstTrace };
}

const UPLOAD_FAILED_LINE =
  /(?:Upload failed|Upload fehlgeschlagen|Échec du t(?:é|e)léversement|Failed to upload|couldn't upload|konnte nicht hochgeladen werden)[\s\S]{0,220}/i;

async function visibleDialogText(page) {
  const dialogs = page.locator(DIALOG_SELECTOR).filter({ visible: true });
  const count = Math.min(await dialogs.count().catch(() => 0), 8);
  let best = "";
  for (let i = count - 1; i >= 0; i -= 1) {
    const text = (await dialogs.nth(i).innerText().catch(() => "")).replace(/\s+/g, " ").trim();
    if (text.length > best.length) best = text;
  }
  if (best) return best.slice(0, 900);
  return (await page.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").trim().slice(0, 900);
}

async function failureState(page) {
  const modal = await visibleDialogText(page);
  const body = (await page.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ");
  const hit = modal.match(UPLOAD_FAILED_LINE) || body.match(UPLOAD_FAILED_LINE);
  if (!hit) return null;
  return { text: modal, error: hit[0].replace(/\s+/g, " ").trim().slice(0, 300) };
}

async function peekField(page, kind) {
  const candidates = [];
  if (kind === "title") {
    candidates.push(
      page.getByLabel(/^(title|titel|video title|add a title)$/i).first(),
      page.getByPlaceholder(/^(title|titel|video title|add a title)$/i).first(),
      page.locator('input[name*="title" i], input[id*="title" i]').first(),
    );
  } else if (kind === "description") {
    candidates.push(
      page.getByLabel(/^(description|beschreibung|video description)$/i).first(),
      page.getByPlaceholder(/description|beschreibung|add a description/i).first(),
      page.locator('textarea[name*="description" i], textarea[id*="description" i]').first(),
      page.locator('textarea').filter({ visible: true }).first(),
    );
  } else if (kind === "tags") {
    candidates.push(
      page.getByLabel(/^(tags?|schlagwörter|mots-clés|add tags)$/i).first(),
      page.getByPlaceholder(/tags?|schlagwörter|mots-clés|add tags/i).first(),
      page.locator('input[name*="tag" i], input[id*="tag" i], input[aria-label*="tag" i], input[placeholder*="tag" i]').first(),
    );
  }
  for (const locator of candidates) {
    if (!(await locator.count().catch(() => 0))) continue;
    if (await locator.isVisible().catch(() => false)) return locator;
  }
  return null;
}

async function waitField(page, kind, timeout = 30_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const field = await peekField(page, kind);
    if (field) return field;
    await page.waitForTimeout(1000);
  }
  return null;
}

async function setField(locator, value, page) {
  const text = String(value || "");
  await locator.scrollIntoViewIfNeeded().catch(() => {});
  await locator.fill(text).catch(() => {});
  let read = await locator
    .evaluate((el) => (el.tagName === "TEXTAREA" || el.tagName === "INPUT" ? el.value : el.innerText || el.textContent || ""))
    .catch(() => "");
  if (!String(read || "").trim()) {
    await locator.click({ timeout: 6000, force: true }).catch(() => {});
    await page.keyboard.press("Control+A").catch(() => {});
    await page.keyboard.type(text, { delay: 4 }).catch(() => {});
    read = await locator
      .evaluate((el) => (el.tagName === "TEXTAREA" || el.tagName === "INPUT" ? el.value : el.innerText || el.textContent || ""))
      .catch(() => "");
  }
  return String(read || "").replace(/\u200b/g, "").trim();
}

async function visibleSave(page) {
  const groups = [
    /^(Save|Speichern|Publish|Veröffentlichen)$/i,
    /^(Save video|Video speichern|Save changes|Änderungen speichern)$/i,
  ];
  for (const pattern of groups) {
    const buttons = page.getByRole("button", { name: pattern }).filter({ visible: true });
    const count = Math.min(await buttons.count().catch(() => 0), 5);
    for (let i = 0; i < count; i += 1) {
      const button = buttons.nth(i);
      const enabled = await button.isEnabled().catch(() => false);
      return { locator: button, enabled, text: (await button.innerText().catch(() => "")).trim() };
    }
  }
  return null;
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

  const size = await stat(video.path).then((info) => info.size).catch(() => Number(video.bytes || 0));
  const fileName = basename(video.path);
  const fileFacts = `${fileName} ${size} bytes, ${Number(video.seconds || 0).toFixed(2)} s`;

  const opened = await openUploader(page, video.path);
  if (opened.page) page = opened.page;

  let attached = "";
  if (opened.attachedByChooser) {
    attached = `filechooser took ${fileName}`;
  } else if (!(await hasFileInput(page)) || !(await waitFileInput(page, { timeout: 15_000 }))) {
    const trace = opened.trace || (await saveTrace(page, "dailymotion-uploader-not-found"));
    const fileInputs = trace.frames
      .map((frame) => `${frame.url || "(frame)"} file inputs=${frame.fileInputs.length}${frame.fileInputs.length ? `[${frame.fileInputs.map((i) => i.accept || i.name || "file").join(",")}]` : ""}`)
      .join(" ; ");
    const dialogsText = trace.dialogs.length
      ? trace.dialogs.map((dialog) => `"${String(dialog.text).slice(0, 400)}"`).join(" | ")
      : "none";
    const menusText = trace.menus.length ? trace.menus.slice(0, 12).join(", ") : "none";
    throw new Retry(
      "UPLOADER_NOT_FOUND",
      `media page ${MEDIA}: pressed ${opened.pressed || "nothing"}${opened.action ? ` then ${opened.action}` : ""}, landed ${opened.landed || page.url()}, no file input; drafts removed ${drafts.removed} (${drafts.detail}); frames [${fileInputs}]; modals [${dialogsText}]; menu items [${menusText}]; trace ${trace.file || "not saved"}; page said "${String(trace.text || "").slice(0, 220)}"; ${await fieldLine(page)}`,
    );
  } else {
    // The dialog trace found one hidden input behind "Select videos". Attach
    // the file there first; do not sweep dialogs after this point.
    const took = await attachAny(page, video.path, {
      timeout: 90_000,
      selectors: ['input[type="file"][accept*="video"]', 'input[type="file"]'],
    });
    attached = `hidden input took ${fileName} via ${took.selector}`;
  }

  const checkFailure = async (where) => {
    const state = await failureState(page);
    if (!state) return;
    throw new Stop(
      "UPLOAD_FAILED",
      `dailymotion ${where}: modal said "${state.text.slice(0, 500)}"; error text "${state.error}"; file ${fileFacts}; page ${page.url()}`,
    );
  };

  // Wait for the modal to move from the drop zone to the details step: a
  // visible title field, or Dailymotion's own Upload failed text.
  let titleField = null;
  const detailsDeadline = Date.now() + 10 * 60_000;
  while (Date.now() < detailsDeadline) {
    await checkFailure("after attach");
    titleField = await peekField(page, "title");
    if (titleField) break;
    await page.waitForTimeout(2000);
  }
  if (!titleField) {
    const modal = await visibleDialogText(page);
    throw new Retry(
      "DETAILS_LATE",
      `dailymotion: modal never showed the details step after attach (${attached}; ${fileFacts}); modal said "${modal.slice(0, 400)}"; ${await fieldLine(page)}`,
    );
  }

  const steps = [`details step opened (${attached}; ${fileFacts})`];
  const title = await setField(titleField, meta.title, page);
  steps.push(`title filled ${title.length} chars`);
  if (!title) throw new Stop("DETAILS_FIELD", `dailymotion: title field stayed empty; modal said "${(await visibleDialogText(page)).slice(0, 500)}"; ${await fieldLine(page)}`);

  const descField = await waitField(page, "description", 20_000);
  if (descField) {
    const description = await setField(descField, String(meta.description || "").slice(0, 5000), page);
    steps.push(`description filled ${description.length} chars`);
  } else {
    steps.push("description field not found");
  }

  const tagsField = await waitField(page, "tags", 20_000);
  if (tagsField) {
    const tagText = (meta.tags || []).map((tag) => String(tag).replace(/^#/, "").trim()).filter(Boolean).join(", ");
    const tags = await setField(tagsField, tagText, page);
    steps.push(`tags filled ${tags.length} chars`);
  } else {
    steps.push("tags field not found");
  }

  const notForKids = page.getByText(/not directed to children|not made for kids|all audiences|für kinder geeignet/i).first();
  if ((await notForKids.count().catch(() => 0)) && (await notForKids.isVisible().catch(() => false))) {
    await notForKids.click({ timeout: 4000 }).catch(() => {});
  }
  const visibleChoice = page.getByText(/^(Public|Öffentlich|Everyone can see)$/i).first();
  if ((await visibleChoice.count().catch(() => 0)) && (await visibleChoice.isVisible().catch(() => false))) {
    await visibleChoice.click({ timeout: 4000 }).catch(() => {});
  }

  let save = null;
  const saveDeadline = Date.now() + 3 * 60_000;
  while (Date.now() < saveDeadline) {
    await checkFailure("before Save");
    save = await visibleSave(page);
    if (save && save.enabled) break;
    await page.waitForTimeout(2000);
  }
  if (!save || !save.enabled) {
    throw new Retry(
      "SUBMIT_NOT_FOUND",
      `dailymotion: Save never became enabled (${steps.join(", ")}; save ${save ? `"${save.text}" disabled` : "not found"}; ${await fieldLine(page)}; modal said "${(await visibleDialogText(page)).slice(0, 300)}")`,
    );
  }

  box.submitted = true;
  await save.locator.scrollIntoViewIfNeeded().catch(() => {});
  await save.locator.click({ timeout: 25_000 }).catch(async () => {
    await save.locator.click({ force: true, timeout: 10_000 }).catch(() => {});
  });
  steps.push(`Save clicked once ("${save.text}")`);
  await page.waitForTimeout(4000);
  await checkFailure("after Save");

  let url;
  try {
    url = await readBackUrl(page, [VIDEO_URL], { timeout: 6 * 60_000 });
  } catch (err) {
    await checkFailure("after Save");
    throw err;
  }
  return {
    id: (url.match(/video\/([a-zA-Z0-9]{6,})/) || ["", ""])[1],
    url,
    state: "public",
    readBack: true,
    evidence: `media page ${MEDIA}; drafts removed ${drafts.removed} (${drafts.detail}); pressed ${opened.pressed}${opened.action ? ` then ${opened.action}` : ""}; attached ${attached}; ${steps.join(", ")}; saved at ${url}`,
  };
}
