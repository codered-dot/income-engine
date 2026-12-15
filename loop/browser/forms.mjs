/**
 * The ordinary form work: close the banner or the dialog, tick the styled box
 * by its label, attach the file by the input or by the drop zone, fill the
 * field that came late, wait for the upload to stop, read the address back.
 */
import { Retry, Stop, captchaPage, inventory } from "./session.mjs";

/** Click a button or link by any of its names. Late elements are waited for. */
export async function click(page, names, { timeout = 30_000, exact = false } = {}) {
  for (const name of names) {
    for (const role of ["button", "link"]) {
      const target = page.getByRole(role, { name, exact }).first();
      if (!(await target.count().catch(() => 0))) continue;
      if (!(await target.isVisible().catch(() => false))) continue;
      await target.click({ timeout }).catch(async () => {
        await target.click({ timeout, force: true }).catch(() => {});
      });
      return name;
    }
  }
  for (const name of names) {
    const node = page.getByText(name, { exact }).first();
    if (!(await node.count().catch(() => 0))) continue;
    if (!(await node.isVisible().catch(() => false))) continue;
    await node.click({ timeout }).catch(() => {});
    return name;
  }
  return null;
}

/** Click a named control, or raise a Retry that says which name was missing. */
export async function mustClick(page, names, label) {
  const hit = await click(page, names);
  if (!hit) throw new Retry("CONTROL_NOT_FOUND", `${label}: none of ${names.join(" | ")}`);
  return hit;
}

const CLOSERS = [
  "Accept all", "Accept All", "Accept", "I agree", "Agree", "Got it", "OK", "Ok", "Okay", "Allow all",
  "Alle akzeptieren", "Akzeptieren", "Verstanden", "Zustimmen", "Einverstanden", "Schließen", "Abbrechen",
  "Cancel", "Close", "No thanks", "Not now", "Maybe later", "Dismiss", "Continue", "Skip", "Continue as", "Discard",
];

/**
 * Accept a cookie dialog, including the OneTrust banner that Odysee, Dailymotion
 * and others use: its button usually carries an id, not a plain name.
 */
export async function acceptCookies(page) {
  let hit = 0;
  const buttons = [
    page.locator("#onetrust-accept-btn-handler"),
    page.locator('button[id*="accept" i], a[id*="accept" i], button[class*="accept" i]'),
  ];
  for (const group of buttons) {
    const count = Math.min(await group.count().catch(() => 0), 4);
    for (let i = 0; i < count; i += 1) {
      const button = group.nth(i);
      if (!(await button.isVisible().catch(() => false))) continue;
      await button.click({ timeout: 3000 }).catch(() => {});
      hit += 1;
      await page.waitForTimeout(400);
    }
  }
  const named = page.getByRole("button", { name: /^(accept all cookies|accept all|accept cookies|i accept|allow all|accept)$/i }).first();
  if ((await named.count().catch(() => 0)) && (await named.isVisible().catch(() => false))) {
    await named.click({ timeout: 3000 }).catch(() => {});
    hit += 1;
  }
  return hit;
}

/** Press the first useful button in any visible dialog, including "Continue as ...". */
export async function dialogSweep(page) {
  let closed = 0;
  const dialogs = page.locator('[role="dialog"], dialog[open], [class*="modal"], [class*="Modal"]');
  const count = await dialogs.count().catch(() => 0);
  for (let i = 0; i < count; i += 1) {
    const dialog = dialogs.nth(i);
    if (!(await dialog.isVisible().catch(() => false))) continue;
    const button = dialog
      .getByRole("button", {
        name: /^(accept all|accept|allow all|agree|got it|ok|okay|continue|continue as .+|close|dismiss|not now|maybe later|skip|no thanks|discard|alle akzeptieren|akzeptieren|verstanden|weiter)$/i,
      })
      .first();
    if ((await button.count().catch(() => 0)) && (await button.isVisible().catch(() => false))) {
      await button.click({ timeout: 3000 }).catch(() => {});
      closed += 1;
      await page.waitForTimeout(500);
    }
  }
  return closed;
}

/** Close cookie banners, welcome modals, "Continue as ..." and "what is new" popups. */
export async function dismiss(page, rounds = 3) {
  let closed = 0;
  for (let round = 0; round < rounds; round += 1) {
    let any = 0;
    any += await acceptCookies(page);
    for (const name of CLOSERS) {
      const button = page.getByRole("button", { name, exact: true }).first();
      if (!(await button.count().catch(() => 0))) continue;
      if (!(await button.isVisible().catch(() => false))) continue;
      await button.click({ timeout: 3000 }).catch(() => {});
      any += 1;
      closed += 1;
    }
    // "Continue as <name>" is a dialog button with a suffix, so match it by text.
    const asWho = page.getByRole("button", { name: /^continue as /i }).first();
    if ((await asWho.count().catch(() => 0)) && (await asWho.isVisible().catch(() => false))) {
      await asWho.click({ timeout: 3000 }).catch(() => {});
      any += 1;
      closed += 1;
    }
    const cross = page
      .locator('button[aria-label="Close"], button[aria-label="Schließen"], [role="dialog"] button[aria-label*="lose"]')
      .first();
    if ((await cross.count().catch(() => 0)) && (await cross.isVisible().catch(() => false))) {
      await cross.click({ timeout: 3000 }).catch(() => {});
      any += 1;
      closed += 1;
    }
    any += await dialogSweep(page);
    if (!any) break;
    await page.waitForTimeout(600);
  }
  return closed;
}

/** Fill a text box found by label, placeholder, aria-label, name or id. */
export async function fillText(page, names, value, { timeout = 20_000 } = {}) {
  const text = String(value);
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    for (const name of names) {
      for (const locator of [
        page.getByLabel(name, { exact: false }).first(),
        page.getByPlaceholder(name, { exact: false }).first(),
        page.locator(`[aria-label*="${name}" i]`).first(),
        page.locator(`input[name="${name}"], textarea[name="${name}"], [id="${name}"]`).first(),
      ]) {
        if (!(await locator.count().catch(() => 0))) continue;
        if (!(await locator.isVisible().catch(() => false))) continue;
        await locator.fill(text).catch(() => {});
        if ((await locator.inputValue().catch(() => "")) === text) return name;
      }
    }
    await page.waitForTimeout(500);
  }
  throw new Retry("FIELD_NOT_FOUND", `could not fill ${names.join(" | ")}`);
}

/** Fill the first visible text box in page order. The page's own labels go on the error. */
export async function fillFirstField(page, value, { timeout = 40_000, skip = [] } = {}) {
  const text = String(value);
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const boxes = page.locator('input[type="text"], input:not([type]), textarea');
    const count = Math.min(await boxes.count().catch(() => 0), 20);
    for (let i = 0; i < count; i += 1) {
      const box = boxes.nth(i);
      if (!(await box.isVisible().catch(() => false))) continue;
      const meta = `${await box.getAttribute("name").catch(() => "")} ${await box.getAttribute("placeholder").catch(() => "")}`.toLowerCase();
      if (skip.some((word) => meta.includes(word))) continue;
      await box.fill(text).catch(() => {});
      if ((await box.inputValue().catch(() => "")) === text) return `field ${i + 1}`;
    }
    await page.waitForTimeout(800);
  }
  throw new Retry("FIELD_NOT_FOUND", `no visible text box took "${text.slice(0, 40)}"`);
}

/** A short list of the fields the page really has, for the error line. */
export async function fieldLine(page) {
  const data = await inventory(page);
  if (!data) return "no field list";
  const shown = data.fields
    .filter((field) => field.visible)
    .slice(0, 8)
    .map((field) => `${field.tag}${field.type ? `[${field.type}]` : ""}${field.placeholder ? ` ph="${field.placeholder}"` : ""}${field.label ? ` label="${field.label.slice(0, 30)}"` : ""}`);
  return `fields: ${shown.join(" ; ") || "none visible"}`;
}

/** True when the page has a file input (visible or hidden) in any frame. */
export async function hasFileInput(page) {
  for (const frame of page.frames()) {
    const n = await frame.locator('input[type="file"]').count().catch(() => 0);
    if (n) return true;
  }
  return false;
}

/** Wait until the page shows a file input, or the drop zone that opens one. */
export async function waitFileInput(page, { timeout = 45_000 } = {}) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await hasFileInput(page)) return true;
    await page.waitForTimeout(700);
  }
  return false;
}

const VIDEO_ACCEPT = /video|\*|mp4|quicktime|\./i;

/** What attach returns: the input it used and how many files the page now holds. */
function attached(selector, files) {
  return { selector, files, toString: () => selector };
}

async function setOnInputs(page, filePath, selectors) {
  for (const frame of page.frames()) {
    for (const selector of selectors) {
      const inputs = frame.locator(selector);
      const count = await inputs.count().catch(() => 0);
      for (let i = 0; i < count; i += 1) {
        const input = inputs.nth(i);
        const accept = (await input.getAttribute("accept").catch(() => "")) || "";
        if (accept && !VIDEO_ACCEPT.test(accept)) continue;
        const took = await input
          .setInputFiles(filePath, { timeout: 15_000 })
          .then(() => true)
          .catch(() => false);
        if (!took) continue;
        // Read the page's own state. The input can vanish the moment the page
        // takes the file (TikTok swaps to its editor at once), so a detached
        // input counts as taken; an input that is there and empty does not.
        const files = await input
          .evaluate((element) => (element.files ? element.files.length : 0))
          .catch(() => -1);
        if (files !== 0) return { selector, files: files > 0 ? files : 1 };
      }
    }
  }
  return null;
}

async function clickToChooser(page, filePath) {
  const groups = [
    page.getByText(/select (a )?(video|file)|choose (a )?(video|file)|upload (a )?video|drag (and|&) drop|drop (your )?video|drop files|browse/i),
    page.locator('button:has-text("Select"), button:has-text("Upload"), button:has-text("Choose"), [class*="upload"] button, [class*="Upload"] button'),
    page.locator('input[type="file"] + label, label[for*="file" i], [class*="dropzone"], [class*="Dropzone"], [class*="drop-zone"], [class*="UploadArea"]'),
  ];
  for (const group of groups) {
    const count = Math.min(await group.count().catch(() => 0), 8);
    for (let i = 0; i < count; i += 1) {
      const trigger = group.nth(i);
      if (!(await trigger.isVisible().catch(() => false))) continue;
      const waiting = page.waitForEvent("filechooser", { timeout: 12_000 }).catch(() => null);
      await trigger.click({ timeout: 8000, force: true }).catch(() => {});
      const chooser = await waiting;
      if (!chooser) continue;
      const took = await chooser
        .setFiles(filePath)
        .then(() => true)
        .catch(() => false);
      if (took) return "filechooser";
    }
  }
  return null;
}

/** Attach the file: first the input the page already has, then the drop zone. */
export async function attachAny(page, filePath, { timeout = 60_000, selectors = [] } = {}) {
  const list = [...selectors, 'input[type="file"][accept*="video"]', 'input[type="file"]'];
  const deadline = Date.now() + timeout;
  let chooserTried = false;
  while (Date.now() < deadline) {
    const byInput = await setOnInputs(page, filePath, list);
    if (byInput) return attached(byInput.selector, byInput.files);
    if (!chooserTried) {
      const byChooser = await clickToChooser(page, filePath);
      if (byChooser) return attached(byChooser, 1);
      chooserTried = true;
    }
    await page.waitForTimeout(900);
  }
  throw new Retry("FILE_INPUT_NOT_FOUND", `no file input or drop zone took ${filePath}`);
}

/** Attach through a plain file input only. Keeps working for pages that have one. */
export async function attach(page, filePath, { timeout = 30_000, selectors = [] } = {}) {
  const list = [...selectors, 'input[type="file"]'];
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const took = await setOnInputs(page, filePath, list);
    if (took) return attached(took.selector, took.files);
    await page.waitForTimeout(700);
  }
  throw new Retry("FILE_INPUT_NOT_FOUND", `no file input took ${filePath}`);
}

/** Wait until the page stops saying it is uploading. */
export async function waitDone(page, { timeout = 15 * 60_000, quiet = 25_000 } = {}) {
  const busy = /uploading|processing|verarbeitung|hochladen|wird hochgeladen|wird verarbeitet|transferring|optimizing|bearbeitung|preparing|being uploaded|upload in progress/i;
  const started = Date.now();
  let clearSince = null;
  while (Date.now() - started < timeout) {
    if (await captchaPage(page)) throw new Stop("CAPTCHA", "the upload page asked for a captcha");
    const body = await page.locator("body").innerText().catch(() => "");
    if (busy.test(String(body).slice(-6000))) {
      clearSince = null;
    } else if (clearSince === null) {
      clearSince = Date.now();
    } else if (Date.now() - clearSince >= quiet) {
      return true;
    }
    await page.waitForTimeout(1000);
  }
  throw new Retry("UPLOAD_TIMEOUT", "the page never said the upload finished");
}

const ABSOLUTE = /https?:\/\/[^\s"'<>]+/g;

/** Read the public URL the platform gave the video, from any page. */
export async function readBackUrl(page, patterns, { timeout = 120_000, quiet = 40_000 } = {}) {
  const started = Date.now();
  const matches = (text) => {
    for (const pattern of patterns) {
      const hit = String(text || "").match(pattern);
      if (hit) return hit[0];
    }
    return null;
  };
  let sameSince = null;
  while (Date.now() - started < timeout) {
    if (await captchaPage(page)) throw new Stop("CAPTCHA", "a captcha appeared after the upload");
    const here = matches(page.url());
    if (here) return here;
    const hrefs = await page
      .locator("a[href]")
      .evaluateAll((nodes) => nodes.map((node) => node.href))
      .catch(() => []);
    for (const href of hrefs) {
      const hit = matches(href);
      if (hit) return hit;
    }
    const body = await page.locator("body").innerText().catch(() => "");
    const hit = matches((String(body).match(ABSOLUTE) || []).join("\n"));
    if (hit) return hit;
    if (/published|veröffentlicht|live|processing|fertig|hochgeladen|in review/i.test(String(body))) {
      if (sameSince === null) sameSince = Date.now();
      else if (Date.now() - sameSince > quiet) {
        throw new Stop("URL_NOT_SHOWN", `accepted, but no address: ${String(body).replace(/\s+/g, " ").slice(0, 200)}`);
      }
    }
    await page.waitForTimeout(1500);
  }
  const body = await page.locator("body").innerText().catch(() => "");
  throw new Stop("URL_NOT_SHOWN", `no address after ${Math.round(timeout / 1000)} s: ${String(body).replace(/\s+/g, " ").slice(0, 200)}`);
}

/**
 * Attach a thumbnail/cover image to the first image-only file input in any
 * frame. Never touches a video input. Returns { ok, where, detail } so a
 * platform that does not offer image upload can record an honest reason.
 */
export async function attachImage(page, filePath, { allowEmptyAccept = false } = {}) {
  if (!filePath) return { ok: false, where: null, detail: "no thumbnail path" };
  for (const frame of page.frames()) {
    const inputs = frame.locator('input[type="file"]');
    const count = Math.min(await inputs.count().catch(() => 0), 10);
    for (let i = 0; i < count; i += 1) {
      const input = inputs.nth(i);
      const accept = String((await input.getAttribute("accept").catch(() => "")) || "");
      const videoOnly = /video\//i.test(accept) && !/image\//i.test(accept);
      const imageAccept = /image\/|\.jpe?g|\.png|\.webp|\.gif/i.test(accept);
      if (videoOnly) continue;
      if (!imageAccept && !(allowEmptyAccept && !accept.trim())) continue;
      const took = await input
        .setInputFiles(filePath, { timeout: 12_000 })
        .then(() => true)
        .catch(() => false);
      if (took) {
        return { ok: true, where: `image input ${i + 1} in ${frame.url() || "main frame"}`, detail: `attached ${String(filePath).split(/[\\/]/).pop()}` };
      }
    }
  }
  return { ok: false, where: null, detail: "no image/* file input in any frame" };
}
