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
import { click, dismiss, fieldLine, hasFileInput, waitFileInput } from "./forms.mjs";
import { findDailymotionIdInJson, readBackDailymotion, resolveFreshDailymotionId } from "../publish-readback.mjs";

export const name = "dailymotion";
export const transport = "browser";
export const needs = ["DAILYMOTION_COOKIES"];

const BASE = (process.env.DAILYMOTION_BASE || "https://www.dailymotion.com").replace(/\/+$/, "");
const PARTNER = process.env.DAILYMOTION_PARTNER || "x6vvqeu";
const MEDIA = `${BASE}/partner/${PARTNER}/media/video`;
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
      page.getByPlaceholder(/^(title|titel|video title|add a title|enter a title)$/i).first(),
      page.getByPlaceholder(/title/i).first(),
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

async function readLocatorValue(locator) {
  return locator
    .evaluate((el) => (el.tagName === "TEXTAREA" || el.tagName === "INPUT" ? el.value : el.innerText || el.textContent || ""))
    .then((value) => String(value || "").replace(/\u200b/g, "").trim())
    .catch(() => "");
}

async function attachOnce(page, filePath) {
  const fileName = basename(filePath);
  for (const frame of page.frames()) {
    const inputs = frame.locator('input[type="file"]');
    const count = Math.min(await inputs.count().catch(() => 0), 6);
    for (let i = 0; i < count; i += 1) {
      const input = inputs.nth(i);
      const accept = (await input.getAttribute("accept").catch(() => "")) || "";
      if (accept && !/video|\*|mp4|quicktime|\./i.test(accept)) continue;
      const ok = await input.setInputFiles(filePath, { timeout: 60_000 }).then(() => true).catch(() => false);
      if (ok) return `hidden input ${i + 1} in ${frame.url() || "main frame"} took ${fileName} once`;
    }
  }
  return null;
}

async function activePanel(page) {
  const dialogs = page.locator(DIALOG_SELECTOR).filter({ visible: true });
  const count = Math.min(await dialogs.count().catch(() => 0), 12);
  for (let i = count - 1; i >= 0; i -= 1) {
    const text = (await dialogs.nth(i).innerText().catch(() => "")).replace(/\s+/g, " ");
    if (/publish video|video info|video veröffentlichen|sichtbarkeit|visibility|monetization|made for kids|not made for kids/i.test(text)) {
      return dialogs.nth(i);
    }
  }
  return null;
}

async function visibleButton(scope, patterns) {
  let first = null;
  for (const pattern of patterns) {
    const buttons = scope.getByRole("button", { name: pattern }).filter({ visible: true });
    const count = Math.min(await buttons.count().catch(() => 0), 8);
    for (let i = 0; i < count; i += 1) {
      const button = buttons.nth(i);
      if (!(await button.isVisible().catch(() => false))) continue;
      const enabled = await button.isEnabled().catch(() => false);
      const text = (await button.innerText().catch(() => "")).trim();
      const hit = { locator: button, enabled, text };
      if (enabled) return hit;
      if (!first) first = hit;
    }
  }
  return first;
}

export async function upload({ page, video, meta, box }) {
  const uploadStartedAt = Date.now();
  const responseIds = [];
  const onResponse = (res) => {
    try {
      const req = res.request();
      const method = String(req.method() || "").toUpperCase();
      if (!["POST", "PUT", "PATCH"].includes(method)) return;
      const url = String(res.url() || "");
      if (/google|facebook|doubleclick|collect|gtag|tagmanager|analytics/i.test(url)) return;
      const contentType = String((res.headers && res.headers()["content-type"]) || "").toLowerCase();
      if (!contentType.includes("json")) return;
      if (!/video|media|upload|publish|create|save/i.test(url)) return;
      Promise.resolve()
        .then(async () => {
          const json = await res.json().catch(() => null);
          const id = findDailymotionIdInJson(json);
          if (id) responseIds.push({ id, url, at: Date.now() });
        })
        .catch(() => {});
    } catch {
      /* one unreadable response does not stop the read-back */
    }
  };
  page.on("response", onResponse);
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
    attached = `filechooser took ${fileName} once`;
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
    // Exactly one attach: the old attachAny loop reset the input value and
    // started four uploads of the same file, which all failed.
    const took = await attachOnce(page, video.path);
    if (!took) {
      throw new Retry(
        "FILE_INPUT_NOT_FOUND",
        `dailymotion: hidden input did not take ${fileFacts}; ${await fieldLine(page)}; page said "${(await visibleDialogText(page)).slice(0, 300)}"`,
      );
    }
    attached = took;
  }

  const checkFailure = async (where) => {
    const state = await failureState(page);
    if (!state) return;
    throw new Stop(
      "UPLOAD_FAILED",
      `dailymotion ${where}: modal said "${state.text.slice(0, 500)}"; error text "${state.error}"; file ${fileFacts}; page ${page.url()}`,
    );
  };

  const steps = [`attached ${attached} (${fileFacts})`];
  let submitted = false;
  let stepNo = 0;
  let filledTitle = false;
  let filledDescription = false;
  let filledTags = false;
  let sawTitle = false;
  let sawDescription = false;
  let sawTags = false;
  const deadline = Date.now() + 8 * 60_000;

  while (Date.now() < deadline) {
    await checkFailure("in publish dialog");
    const panel = await activePanel(page);
    const scope = panel || page;

    const titleField = await peekField(page, "title");
    if (titleField) {
      sawTitle = true;
      const current = await readLocatorValue(titleField);
      const wantedTitle = String(meta.title || "").trim();
      if (!filledTitle || current !== wantedTitle) {
        let title = await setField(titleField, meta.title, page);
        if (title !== wantedTitle) {
          await titleField.click({ timeout: 6000, force: true }).catch(() => {});
          await page.keyboard.press("Control+A").catch(() => {});
          await page.keyboard.press("Backspace").catch(() => {});
          await page.keyboard.type(wantedTitle, { delay: 4 }).catch(() => {});
          title = await readLocatorValue(titleField);
        }
        filledTitle = Boolean(title);
        steps.push(`step ${stepNo + 1}: title ${title.length} chars`);
        if (title !== wantedTitle) {
          throw new Stop("DETAILS_FIELD", `dailymotion: title field reads "${title.slice(0, 80)}" instead of "${wantedTitle.slice(0, 80)}"; ${await fieldLine(page)}`);
        }
      }
    }

    const descField = await peekField(page, "description");
    if (descField) {
      sawDescription = true;
      const wanted = String(meta.description || "").slice(0, 5000);
      const current = await readLocatorValue(descField);
      if (!filledDescription || (wanted && current !== wanted.trim())) {
        const description = await setField(descField, wanted, page);
        filledDescription = Boolean(description);
        steps.push(`step ${stepNo + 1}: description ${description.length} chars`);
      }
    }

    const tagsField = await peekField(page, "tags");
    if (tagsField && !filledTags) {
      sawTags = true;
      const tagText = (meta.tags || [])
        .map((tag) => String(tag).replace(/^#/, "").trim())
        .filter(Boolean)
        .join(", ");
      if (tagText) {
        const tags = await setField(tagsField, tagText, page);
        filledTags = true;
        steps.push(`step ${stepNo + 1}: tags ${tags.length} chars`);
      }
    }

    const notForKids = scope
      .getByText(/not directed to children|not made for kids|all audiences|für kinder geeignet/i)
      .first();
    if ((await notForKids.count().catch(() => 0)) && (await notForKids.isVisible().catch(() => false))) {
      await notForKids.click({ timeout: 4000 }).catch(() => {});
    }

    const publicRadio = scope.getByRole("radio", { name: /^(Public|Öffentlich|Everyone can see)$/i }).first();
    if (
      (await publicRadio.count().catch(() => 0)) &&
      (await publicRadio.isVisible().catch(() => false)) &&
      !(await publicRadio.isChecked().catch(() => false))
    ) {
      await publicRadio.click({ timeout: 4000 }).catch(() => {});
      steps.push(`step ${stepNo + 1}: Public radio selected`);
    }

    const next = await visibleButton(scope, [/^(Next|Weiter|Suivant)$/i]);
    if (next && next.enabled) {
      await next.locator.click({ timeout: 25_000 }).catch(async () => {
        await next.locator.click({ force: true, timeout: 10_000 }).catch(() => {});
      });
      stepNo += 1;
      steps.push(`Next clicked -> step ${stepNo + 1} ("${next.text}")`);
      await page.waitForTimeout(2500);
      continue;
    }

    const save = await visibleButton(scope, [
      /^(Publish|Publish video|Save|Speichern|Veröffentlichen)$/i,
      /^(Save video|Video speichern|Save changes|Änderungen speichern)$/i,
    ]);
    if (save && save.enabled) {
      box.submitted = true;
      await save.locator.scrollIntoViewIfNeeded().catch(() => {});
      await save.locator.click({ timeout: 25_000 }).catch(async () => {
        await save.locator.click({ force: true, timeout: 10_000 }).catch(() => {});
      });
      steps.push(`final submit clicked once ("${save.text || "Publish"}")`);
      submitted = true;
      break;
    }

    await page.waitForTimeout(2000);
  }

  if (!sawTitle) steps.push("no title field appeared");
  if (!sawDescription) steps.push("description field not found");
  if (!sawTags) steps.push("tags field not found");

  if (!submitted) {
    throw new Retry(
      "SUBMIT_NOT_FOUND",
      `dailymotion: no enabled Next/Publish button appeared (${steps.join(", ")}); ${await fieldLine(page)}; dialog said "${(await visibleDialogText(page)).slice(0, 300)}"`,
    );
  }

  await page.waitForTimeout(4000);
  await checkFailure("after submit");

  // Real id only: take it from the upload response or from the newest channel
  // media with a fresh created_time. Never trust the page URL the session is on:
  // the partner details page ends in /video/details and is not a video.
  const waitMs = Number(process.env.DAILYMOTION_ID_WAIT_MS || 4 * 60_000);
  const pollMs = Number(process.env.DAILYMOTION_ID_POLL_MS || 3000);
  const idDeadline = Date.now() + waitMs;
  let candidateId = null;
  let idSource = "";
  let lastReadbackError = null;
  let lastChannelNote = "";
  try {
    while (Date.now() < idDeadline) {
      await checkFailure("after submit");
      if (!candidateId && responseIds.length) {
        const hit = responseIds[responseIds.length - 1];
        candidateId = hit.id;
        idSource = `upload response ${hit.url}`;
      }
      if (!candidateId) {
        const fresh = await resolveFreshDailymotionId({ channel: PARTNER, startedAtMs: uploadStartedAt, windowMs: 15 * 60_000 });
        lastChannelNote = fresh.detail || "";
        if (fresh.id) {
          candidateId = fresh.id;
          idSource = fresh.detail || `newest fresh channel media ${fresh.id}`;
        }
      }
      if (candidateId) {
        try {
          const rb = await readBackDailymotion(candidateId);
          page.off("response", onResponse);
          return {
            id: rb.id,
            url: rb.url,
            state: rb.state || "published",
            readBack: true,
            publicCheck: { ok: true, id: rb.id, url: rb.url, source: rb.source },
            evidence: `media page ${MEDIA}; drafts removed ${drafts.removed} (${drafts.detail}); pressed ${opened.pressed}${opened.action ? ` then ${opened.action}` : ""}; ${steps.join(", ")}; id ${rb.id} from ${idSource}; public read-back ${rb.source} confirmed ${rb.url} (status ${rb.status}, private ${rb.private}, created_time ${rb.created_time}); session page was ${page.url()}`,
          };
        } catch (err) {
          lastReadbackError = err;
          if (err?.reason === "NOT_A_PUBLIC_LINK" || err?.reason === "READBACK_MISMATCH") throw err;
        }
      }
      await page.waitForTimeout(pollMs);
    }
    const pageText = (await page.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").trim().slice(0, 1200);
    if (candidateId && lastReadbackError) {
      throw new Stop(
        lastReadbackError.reason || "READBACK_FAILED",
        `${lastReadbackError.detail || lastReadbackError.message || "dailymotion read-back failed"}; page said "${pageText}"; page ${page.url()}`,
      );
    }
    throw new Stop(
      "NO_VIDEO_ID_AFTER_UPLOAD",
      `dailymotion: publish was pressed, but no video id came back from the upload response or the public channel media with a fresh created_time in ${Math.round(waitMs / 1000)} s; ${lastChannelNote ? `${lastChannelNote}; ` : ""}page said "${pageText}"; page ${page.url()}; evidence ${opened.trace?.file || "not saved"}`,
    );
  } finally {
    page.off("response", onResponse);
  }
}
