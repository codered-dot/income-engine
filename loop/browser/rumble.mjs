/**
 * Rumble, through Rumble Studio.
 *
 * What the read-only walk (loop/rumble-scan.mjs, workflow run 49524413683, saved
 * in loop/shots/rumble-studio-scan.json) proved:
 *   - https://studio.rumble.com/ lands on https://studio.rumble.com/home signed
 *     in as @coderedengine.
 *   - /home has no file input. The dashboard "Upload video" button and the
 *     direct address /home/upload?ref=rumble both leave the page on the dashboard
 *     with no file input. Those two paths are dead ends and are not used here.
 *   - The top-bar "Create" button opens a menu with six rows. The first row is
 *     "Upload Video" ("Upload your video directly to Rumble").
 *   - "Upload Video" keeps the address /home and opens an in-page modal whose
 *     visible button is "Select File". The modal holds a video file input with
 *     accept="video/*" and aria-label "Choose video file to upload" (and a
 *     separate image/* input for thumbnails).
 *
 * So the path is exactly: home -> Create -> Upload Video -> Select File. Before
 * the file is set, the video/* input must be attached, enabled and accepting
 * video. The Studio modal walks through upload -> Video Details -> Visibility,
 * then finishes with "Finish" ("Finish and close"). There is no separate
 * publish button. Short and Long use the same path; if a Long video shows a
 * control that differs from the verified Short walk, the adapter records the
 * difference and stops instead of guessing.
 *
 * Every step is recorded in a walk file in loop/shots. On any failure a
 * screenshot, the page state, the exact control labels and the walk are saved
 * before the error is rethrown, the same way the Dailymotion adapter does it.
 * A category-only failure happens after the file is already uploading: the
 * dropdown is retried in place, then the adapter stops. It never reloads the
 * page and uploads the same file a second time.
 *
 * A URL is only returned when it was seen on the live public video page with
 * the expected title on it. The URL in the finalization answer alone is not
 * proof and is never claimed as verified.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { SHOT_DIR, open, Retry, Stop, scene } from "./session.mjs";
import { dismiss } from "./forms.mjs";

export const name = "rumble";
export const transport = "browser";
export const needs = ["RUMBLE_COOKIES"];

export const VIDEO_URL = /https?:\/\/(?:www\.)?rumble\.com\/(?:shorts\/)?v[a-z0-9]{5,}(?:-[a-z0-9-]+\.html)?/i;

const NON_ASCII = /[^\x00-\x7F]/;
const CHAPTERS = /(^|\n)\s*chapters?\s*:?/i;
const VIEW_COUNT = /\b\d[\d.,]*\s*(?:k|m|million|thousand)?\s*views?\b/i;
const UPLOAD_WAIT_MS = 15 * 60_000;
const READBACK_WAIT_MS = 5 * 60_000;
const FINALIZE_WAIT_MS = 3 * 60_000;

const flat = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
const studioHome = () => `${(process.env.RUMBLE_STUDIO_BASE || "https://studio.rumble.com").replace(/\/+$/, "")}/home`;
const escapeRe = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The public video id in a Rumble video or Short address. */
export function rumbleVideoId(url) {
  const text = String(url ?? "").trim();
  const hit =
    text.match(/rumble\.com\/(?:shorts\/)?(v[a-z0-9]{5,})(?:-[a-z0-9-]+\.html)?/i) ||
    text.match(/^\/?(?:shorts\/)?(v[a-z0-9]{5,})(?:-[a-z0-9-]+\.html)?/i);
  return hit ? hit[1] : "";
}

/** Title rules for Rumble: plain ASCII, no CHAPTERS marker, no view count. */
export function rumbleTitleProblem(title) {
  const text = String(title ?? "");
  if (!text.trim()) return "TITLE_MISSING";
  if (text.trim().length < 5) return "TITLE_TOO_SHORT";
  if (text.trim().length > 100) return "TITLE_TOO_LONG";
  if (NON_ASCII.test(text)) return "TITLE_NON_ASCII";
  if (CHAPTERS.test(text)) return "TITLE_HAS_CHAPTERS";
  if (VIEW_COUNT.test(text)) return "TITLE_HAS_VIEW_COUNT";
  return null;
}

/** A visible Rumble Short control on a Long video is a difference: stop and record it. */
export function longControlProblem(kind, shortVisible) {
  if (kind !== "long" || !shortVisible) return null;
  return "RUMBLE_LONG_CONTROL_DIFFERENCE";
}

/**
 * A category-only failure happens after the file is already uploading. Retrying
 * the whole task would upload the same file again; the first upload may already
 * be complete. Retry the dropdown in place, then stop without a second upload.
 */
export const CATEGORY_ATTEMPTS = 3;

export function categoryRetryPlan(attempt) {
  return Number(attempt) < CATEGORY_ATTEMPTS ? "retry-in-place" : "stop";
}

export function categoryNotSetError(detail) {
  const text = String(detail || "").trim();
  return new Stop(
    "RUMBLE_CATEGORY_NOT_SET",
    /not restarted/i.test(text) ? text : `${text} Nothing was published; the upload was not restarted.`,
  );
}

function balancedObjectAt(text, openAt) {
  let depth = 0;
  let quote = "";
  let escaped = false;
  for (let i = openAt; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === quote) quote = "";
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return text.slice(openAt, i + 1);
    }
  }
  return "";
}

function callObject(text, callName) {
  const re = new RegExp(`\\b${callName}\\s*\\(\\s*\\{`);
  const hit = re.exec(text);
  if (!hit) return "";
  const openAt = text.indexOf("{", hit.index + callName.length);
  return openAt < 0 ? "" : balancedObjectAt(text, openAt);
}

function decodeString(raw) {
  return String(raw)
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\\(["'\\/])/g, "$1");
}

/** Read one string field from an object literal, without evaluating the body. */
function objectStringField(block, field) {
  const re = new RegExp(`(?:["']?${field}["']?)\\s*:\\s*(?:"((?:\\\\.|[^"\\\\])*)"|'((?:\\\\.|[^'\\\\])*)')`);
  const hit = re.exec(block);
  if (!hit) return "";
  return decodeString(hit[1] ?? hit[2] ?? "");
}

function objectNumberField(block, field) {
  const re = new RegExp(`(?:["']?${field}["']?)\\s*:\\s*(-?\\d+)`);
  const hit = re.exec(block);
  return hit ? hit[1] : "";
}

function allQuotedValues(block) {
  const out = [];
  const re = /"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'/g;
  let hit;
  while ((hit = re.exec(block))) {
    const value = decodeString(hit[1] ?? hit[2] ?? "");
    if (value && !/^(?:url|title|fid|embed|embedMonetize)$/i.test(value)) out.push(value);
  }
  return out;
}

/**
 * Parse the answer to the finalization POST (upload.php?form=1). Rumble sends
 * `setSuccess({...})` or `setErrors({...})`, not always strict JSON, so this
 * reads the call object and its string fields without running remote code.
 */
export function parseRumbleFinalize(body) {
  const raw = String(body ?? "").trim();
  const preview = raw.slice(0, 600);
  if (!raw) return { ok: false, error: "empty finalization response", raw: preview };

  const errors = callObject(raw, "setErrors");
  if (errors) {
    const parts = allQuotedValues(errors).slice(0, 8);
    return { ok: false, error: parts.join("; ") || "finalization returned setErrors", raw: preview };
  }

  let payload = null;
  const success = callObject(raw, "setSuccess");
  if (success) {
    try {
      payload = JSON.parse(success);
    } catch {
      payload = {
        url: objectStringField(success, "url"),
        title: objectStringField(success, "title"),
        fid: objectNumberField(success, "fid") || undefined,
      };
    }
  } else {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") payload = parsed;
    } catch {
      payload = null;
    }
  }

  if (!payload || typeof payload !== "object") return { ok: false, error: "no setSuccess object in finalization response", raw: preview };
  const url = String(payload.url ?? "").trim();
  const title = String(payload.title ?? "").trim();
  if (!url || !title) return { ok: false, error: "setSuccess is missing url or title", raw: preview };
  return { ok: true, url, title, fid: payload.fid, raw: preview };
}

async function ariaChecked(locator) {
  return locator
    .evaluate((el) => {
      if (el.tagName === "INPUT") return Boolean(el.checked);
      const value = el.getAttribute("aria-checked");
      if (value === "true") return true;
      if (value === "false") return false;
      if (el.getAttribute("data-state") === "checked") return true;
      if (el.type === "checkbox" || el.type === "radio") return Boolean(el.checked);
      return false;
    })
    .catch(() => false);
}

async function visibleAlertTexts(page) {
  const nodes = page.locator('[role="alert"]').filter({ visible: true });
  const texts = await nodes.allInnerTexts().catch(() => []);
  return texts.map(flat).filter(Boolean).slice(0, 8);
}

async function controlSnapshot(page) {
  return page
    .evaluate(() => {
      const flat = (node) => String(node?.innerText || node?.textContent || "").replace(/\s+/g, " ").trim();
      const visible = (el) => {
        const rect = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
      };
      const labelOf = (el) => {
        if (el.getAttribute("aria-label")) return el.getAttribute("aria-label");
        if (el.labels && el.labels[0]) return flat(el.labels[0]);
        const holder = el.closest("label");
        if (holder) return flat(holder);
        return "";
      };
      return {
        url: location.href,
        title: document.title,
        alerts: [...document.querySelectorAll('[role="alert"]')].filter(visible).map(flat).filter(Boolean).slice(0, 8),
        buttons: [...document.querySelectorAll('button,[role="button"],[role="radio"],[role="checkbox"],[role="switch"]')]
          .filter(visible)
          .slice(0, 100)
          .map((el) => ({
            role: el.getAttribute("role") || (el.tagName === "BUTTON" ? "button" : el.tagName.toLowerCase()),
            text: (flat(el) || el.value || "").slice(0, 100),
            aria: el.getAttribute("aria-label") || "",
            checked: el.getAttribute("aria-checked") ?? (el.type === "checkbox" || el.type === "radio" ? String(el.checked) : ""),
            disabled: Boolean(el.disabled) || el.getAttribute("aria-disabled") === "true",
            expanded: el.getAttribute("aria-expanded") || "",
          }))
          .filter((item) => item.text || item.aria),
        fields: [...document.querySelectorAll("input,textarea,select")]
          .filter(visible)
          .slice(0, 50)
          .map((el) => ({
            tag: el.tagName.toLowerCase(),
            type: el.type || "",
            id: el.id || "",
            name: el.name || "",
            placeholder: el.placeholder || "",
            aria: el.getAttribute("aria-label") || "",
            accept: el.accept || "",
            disabled: Boolean(el.disabled),
            checked: el.type === "checkbox" || el.type === "radio" ? Boolean(el.checked) : null,
            value: el.type === "checkbox" || el.type === "radio" || el.type === "file" ? "" : String(el.value || "").slice(0, 120),
          })),
        labels: [...document.querySelectorAll("label")].filter(visible).map(labelOf).filter(Boolean).slice(0, 80),
        modalText: [...document.querySelectorAll('[role="dialog"], dialog[open], [data-sentry-component="CIVideoUploadModalContent"]')]
          .filter(visible)
          .map(flat)
          .filter(Boolean)
          .slice(0, 3)
          .map((text) => text.slice(0, 1600)),
        bodyText: flat(document.body).slice(0, 2000),
      };
    })
    .catch(() => null);
}

function controlsLine(controls) {
  if (!controls) return "controls not readable";
  const buttons = (controls.buttons || [])
    .slice(0, 24)
    .map((item) => {
      const name = item.aria || item.text;
      return `${item.role}:"${name}"${item.checked === "true" ? " [checked]" : item.checked === "false" ? " [unchecked]" : ""}${item.disabled ? " (disabled)" : ""}`;
    })
    .join(" ; ");
  const fields = (controls.fields || [])
    .slice(0, 16)
    .map((field) => `${field.tag}[${field.type || "text"}]${field.placeholder ? ` ph="${field.placeholder}"` : ""}${field.aria ? ` aria="${field.aria}"` : ""}${field.disabled ? " (disabled)" : ""}`)
    .join(" ; ");
  return `${[
    controls.alerts?.length ? `alerts=[${controls.alerts.join(" | ")}]` : "",
    buttons ? `buttons=[${buttons}]` : "",
    fields ? `fields=[${fields}]` : "",
    controls.labels?.length ? `labels=[${controls.labels.slice(0, 24).join(" | ")}]` : "",
  ]
    .filter(Boolean)
    .join("; ")
    .slice(0, 1900)}`;
}

function saveWalk(walk, extra = {}) {
  try {
    mkdirSync(SHOT_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const safe = String(walk.episode || "rumble").replace(/[^a-z0-9-_]+/gi, "-").slice(0, 60);
    const file = join(SHOT_DIR, `rumble-walk-${safe}-${stamp}.json`);
    writeFileSync(file, `${JSON.stringify({ ...walk, ...extra }, null, 2)}\n`);
    return relative(process.cwd(), file);
  } catch {
    return null;
  }
}

async function waitUsableVideoInput(page, timeout = 45_000) {
  const deadline = Date.now() + timeout;
  let last = null;
  while (Date.now() < deadline) {
    const input = page.locator('input[type="file"][accept*="video/"]').first();
    if (await input.count().catch(() => 0)) {
      last = await input
        .evaluate((el) => ({
          connected: Boolean(el.isConnected),
          disabled: Boolean(el.disabled),
          accept: el.accept || "",
          id: el.id || "",
          name: el.name || "",
          aria: el.getAttribute("aria-label") || "",
          multiple: Boolean(el.multiple),
        }))
        .catch(() => null);
      if (last && last.connected && !last.disabled && /video\//i.test(last.accept)) return { locator: input, state: last };
    }
    await page.waitForTimeout(500);
  }
  throw new Retry("FILE_INPUT_NOT_READY", `no attached, enabled video/* file input became usable in ${timeout} ms; last seen ${JSON.stringify(last)}`);
}

async function ensureCoderedSignedIn(page, step) {
  const account = page.getByRole("button", { name: /Open account menu, signed in as @/i }).first();
  const appeared = await account.waitFor({ state: "visible", timeout: 45_000 }).then(() => true).catch(() => false);
  if (!appeared) {
    const url = page.url();
    const body = flat(await page.locator("body").innerText().catch(() => ""));
    if (/sign.?in|log.?in|auth/i.test(url) || /sign in to continue|log in to continue|sign in|log in/i.test(body.slice(0, 1500))) {
      throw new Stop("SESSION_EXPIRED", `Rumble Studio sent the saved RUMBLE_COOKIES to ${url}; page said "${body.slice(0, 220)}"`);
    }
    throw new Stop("STUDIO_NOT_SIGNED_IN", `Rumble Studio home shows no signed-in account control; page ${url} said "${body.slice(0, 240)}"`);
  }
  const label = flat(await account.getAttribute("aria-label").catch(() => "")) || flat(await account.innerText().catch(() => ""));
  if (!/@coderedengine\b/i.test(label)) {
    throw new Stop("WRONG_ACCOUNT", `Rumble Studio is signed in as "${label}", expected @coderedengine; refusing to upload under another identity`);
  }
  step("studio-signed-in", `opened ${page.url()} signed in as @coderedengine (account control "${label}")`);
  return label;
}

async function openStudioUploader(page, video, step) {
  const home = studioHome();
  await open(page, home, "rumble studio");
  await dismiss(page, 2).catch(() => {});
  await ensureCoderedSignedIn(page, step);

  const create = page.getByRole("button", { name: "Create", exact: true }).first();
  await create.waitFor({ state: "visible", timeout: 45_000 }).catch(() => {
    throw new Retry("CREATE_NOT_FOUND", `Rumble Studio home ${page.url()} shows no Create button`);
  });
  await create.click({ timeout: 30_000 });
  const uploadItem = page.getByRole("menuitem").filter({ hasText: /Upload Video/i }).first();
  const menuShown = await uploadItem.waitFor({ state: "visible", timeout: 20_000 }).then(() => true).catch(() => false);
  const menuItems = (await page.getByRole("menuitem").allInnerTexts().catch(() => [])).map(flat).filter(Boolean);
  if (!menuShown) throw new Retry("CREATE_MENU_NO_UPLOAD", `Create opened no "Upload Video" menuitem; menu items [${menuItems.join(" | ")}]`);
  step("create-menu", `clicked button "Create"; menu items [${menuItems.join(" | ")}]`);
  await uploadItem.click({ timeout: 30_000 });

  const heading = page.getByRole("heading", { name: "Upload Video", exact: true }).first();
  const headingShown = await heading.waitFor({ state: "visible", timeout: 45_000 }).then(() => true).catch(() => false);
  const selectButton = page.getByRole("button", { name: "Select File", exact: true }).first();
  const selectShown = await selectButton.waitFor({ state: "visible", timeout: 20_000 }).then(() => true).catch(() => false);
  if (!headingShown || !selectShown) {
    const body = flat(await page.locator("body").innerText().catch(() => ""));
    throw new Retry("UPLOAD_MODAL_MISSING", `after "Upload Video" modal heading=${headingShown} Select File button=${selectShown}; page ${page.url()} said "${body.slice(0, 300)}"`);
  }

  const usable = await waitUsableVideoInput(page, 45_000);
  if (!(await selectButton.isEnabled().catch(() => false))) {
    throw new Retry("FILE_INPUT_NOT_READY", `"Select File" is disabled; video input ${JSON.stringify(usable.state)}`);
  }
  step(
    "uploader-ready",
    `modal heading "Upload Video"; button "Select File" enabled; video file input accept="${usable.state.accept}" id="${usable.state.id}" aria="${usable.state.aria}" connected=${usable.state.connected} disabled=${usable.state.disabled}`,
  );

  let chooser = null;
  const chooserPromise = page.waitForEvent("filechooser", { timeout: 15_000 }).catch(() => null);
  await selectButton.click({ timeout: 30_000 });
  chooser = await chooserPromise;

  let via = "";
  if (chooser) {
    try {
      await chooser.setFiles(video.path);
      via = `Select File filechooser -> ${basename(video.path)}`;
    } catch (err) {
      via = "";
    }
  }
  if (!via) {
    const again = await waitUsableVideoInput(page, 10_000);
    await again.locator.setInputFiles(video.path, { timeout: 30_000 });
    via = `usable video/* input setInputFiles -> ${basename(video.path)} (Select File was clicked; no chooser event)`;
  }

  const titleInput = page.getByPlaceholder("Title (required)", { exact: true }).first();
  const titleShown = await titleInput.waitFor({ state: "visible", timeout: 90_000 }).then(() => true).catch(() => false);
  if (!titleShown) {
    const alerts = await visibleAlertTexts(page);
    const body = flat(await page.locator("body").innerText().catch(() => ""));
    throw new Retry(
      "UPLOAD_NOT_STARTED",
      `after setting ${basename(video.path)} via ${via}, the details form did not appear; alerts ${JSON.stringify(alerts)}; page said "${body.slice(-500)}"`,
    );
  }
  step("select-file", `pressed "Select File"; set ${basename(video.path)} via ${via}; details form appeared with field "Title (required)" and "Description (required)"`);
  return { titleInput, via, inputState: usable.state };
}

async function openAccordion(page, title) {
  let trigger = page.getByRole("button", { name: new RegExp(`^${escapeRe(title)}\\b`, "i") }).first();
  if (!(await trigger.count().catch(() => 0)) || !(await trigger.isVisible().catch(() => false))) {
    const node = page.getByText(title, { exact: true }).first();
    if (!(await node.count().catch(() => 0)) || !(await node.isVisible().catch(() => false))) return { shown: false };
    trigger = node;
  }
  if ((await trigger.getAttribute("aria-expanded").catch(() => "")) !== "true") {
    await trigger.click({ timeout: 10_000 }).catch(() => {});
    await page.waitForTimeout(500);
  }
  const expanded = (await trigger.getAttribute("aria-expanded").catch(() => "")) === "true";
  return { shown: true, expanded, trigger };
}

async function chooseRadio(page, groupName, radioPattern, what) {
  const group = page.getByRole("radiogroup", { name: groupName, exact: true }).first();
  await group.waitFor({ state: "visible", timeout: 6000 }).catch(() => {});
  const groupVisible = (await group.count().catch(() => 0)) > 0 && (await group.isVisible().catch(() => false));
  if (!groupVisible) throw new Stop("RUMBLE_CONTROL_MISSING", `${what}: radio group "${groupName}" is not visible`);
  const choices = await group
    .getByRole("radio")
    .evaluateAll((nodes) =>
      nodes.map((el) => ({
        name: el.getAttribute("aria-label") || String(el.innerText || el.textContent || "").replace(/\s+/g, " ").trim(),
        checked: el.getAttribute("aria-checked") === "true" || Boolean(el.checked),
        disabled: Boolean(el.disabled) || el.getAttribute("aria-disabled") === "true",
      })),
    )
    .catch(() => []);
  const radio = group.getByRole("radio", { name: radioPattern }).first();
  if (!(await radio.count().catch(() => 0))) {
    throw new Stop("RUMBLE_CONTROL_MISSING", `${what}: no radio matches ${radioPattern}; choices ${JSON.stringify(choices)}`);
  }
  let checked = await ariaChecked(radio);
  if (!checked) {
    await radio.click({ timeout: 10_000 }).catch(async () => {
      await radio.click({ timeout: 10_000, force: true }).catch(() => {});
    });
    await page.waitForTimeout(500);
    checked = await ariaChecked(radio);
  }
  if (!checked) {
    // The Studio radio button can be a zero-size input inside its label; clicking the label is the honest fallback.
    const label = group.locator("label").filter({ hasText: radioPattern }).first();
    if ((await label.count().catch(() => 0)) && (await label.isVisible().catch(() => false))) {
      await label.click({ timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(500);
      checked = await ariaChecked(radio);
    }
  }
  if (!checked) {
    throw new Stop("RUMBLE_CONTROL_NOT_SET", `${what}: the radio matching ${radioPattern} did not become checked; choices ${JSON.stringify(choices)}`);
  }
  const picked = choices.find((choice) => choice.checked)?.name || "";
  return { checked, picked, choices };
}

export async function choosePrimaryCategory(page, meta, step) {
  const wanted = String(meta.category || "Gaming").trim() || "Gaming";
  const candidates = [wanted];
  if (/^gaming$/i.test(wanted)) candidates.push("Video Games");
  const dropdowns = page.locator('[data-sentry-component="CIDropdown"]');
  const visibleCategoryDropdown = async () => {
    const options = [
      page.locator('[data-sentry-element="CIFormFieldSection"]').filter({ hasText: /^\s*Category\b/ }).first().locator('[data-sentry-component="CIDropdown"]').first(),
      page.locator('[data-sentry-element="CIFormFieldSection"]').filter({ has: page.getByText("Category", { exact: true }) }).first().locator('[data-sentry-component="CIDropdown"]').first(),
      dropdowns.filter({ hasText: /Primary category/i }).first(),
      dropdowns.first(),
    ];
    for (const candidate of options) {
      if ((await candidate.count().catch(() => 0)) && (await candidate.isVisible().catch(() => false))) return candidate;
    }
    return null;
  };
  const dropdownText = async () => {
    // Re-find the dropdown every time: after a pick the placeholder text changes
    // ("Primary category" -> "Gaming"), so a locator filtered by placeholder is stale.
    const fresh = await visibleCategoryDropdown();
    if (!fresh) return "";
    const button = fresh.locator("button").first();
    return (
      flat(await button.innerText().catch(() => "")) ||
      flat(await button.textContent().catch(() => "")) ||
      flat(await fresh.innerText().catch(() => ""))
    );
  };
  let dropdown = await visibleCategoryDropdown();
  if (!dropdown) throw new Stop("RUMBLE_CATEGORY_CONTROL_MISSING", 'details form shows no primary Category dropdown');
  const search = page.locator('[data-sentry-component="CISearchInput"] input').first();
  const options = page.locator("div.cursor-pointer.select-none").filter({ visible: true });
  let allOptions = [];
  let lastProblem = "";

  // The file is already uploading here. The saved shot for this run shows
  // "Gaming" and "Checks complete" while the readback was blank. Re-find the
  // trigger in place; never reload and upload the same file again.
  for (let attempt = 1; attempt <= CATEGORY_ATTEMPTS; attempt += 1) {
    lastProblem = "";
    dropdown = await visibleCategoryDropdown();
    if (!dropdown) {
      lastProblem = "primary Category dropdown disappeared";
      break;
    }
    const trigger = dropdown.locator("button").first();
    const clicked = await trigger.click({ timeout: 10_000 }).then(() => true).catch(() => false);
    if (!clicked) {
      lastProblem = "primary Category dropdown did not open";
    } else {
      await page.waitForTimeout(600);
      const hasSearch = (await search.count().catch(() => 0)) > 0 && (await search.isVisible().catch(() => false));

      for (const candidate of candidates) {
        if (hasSearch) await search.fill(candidate).catch(() => {});
        await page.waitForTimeout(400);
        for (let waitRound = 0; waitRound < 20; waitRound += 1) {
          const texts = (await options.allInnerTexts().catch(() => [])).map(flat).filter(Boolean);
          if (texts.length) {
            const index = texts.findIndex(
              (text) => text.toLowerCase() === candidate.toLowerCase() || text.toLowerCase().startsWith(`${candidate.toLowerCase()} `),
            );
            if (index >= 0) {
              const picked = await options.nth(index).click({ timeout: 10_000 }).then(() => true).catch(() => false);
              if (!picked) {
                lastProblem = `category option "${texts[index]}" did not accept the click`;
                break;
              }
              let buttonText = "";
              const pickDeadline = Date.now() + 8000;
              while (Date.now() < pickDeadline) {
                await page.waitForTimeout(300);
                buttonText = await dropdownText();
                if (new RegExp(escapeRe(texts[index]), "i").test(buttonText)) break;
              }
              if (!new RegExp(escapeRe(texts[index]), "i").test(buttonText)) {
                lastProblem = `clicked category "${texts[index]}" but the dropdown now shows "${buttonText}"`;
                break;
              }
              const summary = `Primary category "${texts[index]}" selected (from meta category "${wanted}"); dropdown now "${buttonText}"; secondary category left blank (optional)`;
              step("category", summary);
              return { chosen: texts[index], buttonText, options: texts, requested: wanted };
            }
            break;
          }
          await page.waitForTimeout(500);
        }
        if (lastProblem) break;
        if (hasSearch) {
          await search.fill("").catch(() => {});
          await page.waitForTimeout(400);
          allOptions = (await options.allInnerTexts().catch(() => [])).map(flat).filter(Boolean);
        }
      }
    }

    if (!lastProblem) {
      lastProblem = `Rumble's Primary category list has no option for "${wanted}" (tried ${candidates.join(", ")}); visible options [${allOptions.join(" | ")}]`;
    }
    const plan = categoryRetryPlan(attempt);
    step(
      "category-retry",
      `category attempt ${attempt}/${CATEGORY_ATTEMPTS}: ${lastProblem}; ${plan === "stop" ? "stopping without restarting the upload" : "retrying the dropdown in place without restarting the upload"}`,
    );
    await page.keyboard.press("Escape").catch(() => {});
    await page.waitForTimeout(500);
    if (plan === "stop") break;
  }

  throw categoryNotSetError(`${lastProblem || "the category dropdown did not keep a value"}. Nothing was published; the upload was not restarted.`);
}

async function fillDetails(page, video, meta, walk, step) {
  const title = String(meta.title ?? "").trim();
  const titleProblem = rumbleTitleProblem(title);
  if (titleProblem) throw new Stop("TITLE_INVALID", `Rumble title refused before upload: ${titleProblem} ("${title.slice(0, 120)}")`);
  const description = String(meta.description ?? "").trim();
  if (description.length < 5) throw new Stop("DESCRIPTION_INVALID", "Rumble description is empty or shorter than 5 characters");
  if (description.length > 5000) throw new Stop("DESCRIPTION_INVALID", `Rumble description is ${description.length} characters; the form limit is 5000`);
  if (CHAPTERS.test(description)) throw new Stop("DESCRIPTION_HAS_CHAPTERS", "Rumble description holds a CHAPTERS block");

  const titleInput = page.getByPlaceholder("Title (required)", { exact: true }).first();
  await titleInput.fill(title);
  const titleRead = await titleInput.inputValue().catch(() => "");
  if (titleRead !== title) throw new Retry("TITLE_NOT_FILLED", `title field read back "${titleRead.slice(0, 120)}" after filling it`);

  const descInput = page.getByPlaceholder("Description (required)", { exact: true }).first();
  await descInput.waitFor({ state: "visible", timeout: 20_000 });
  await descInput.fill(description);
  const descRead = await descInput.inputValue().catch(() => "");
  if (descRead !== description) throw new Retry("DESCRIPTION_NOT_FILLED", "description field did not keep the text that was filled");

  const tags = (Array.isArray(meta.tags) ? meta.tags : []).map(String).slice(0, 10);
  let tagsNote = "tags field not shown";
  const tagsInput = page.getByPlaceholder("Add tags", { exact: true }).first();
  if ((await tagsInput.count().catch(() => 0)) && (await tagsInput.isVisible().catch(() => false))) {
    const tagsText = tags.join(", ");
    if (tagsText) {
      await tagsInput.fill(tagsText);
      const tagsRead = await tagsInput.inputValue().catch(() => "");
      tagsNote = tagsRead === tagsText ? `tags "${tagsText}"` : `tags field read back "${tagsRead}" after filling "${tagsText}"`;
      if (tagsRead !== tagsText) throw new Retry("TAGS_NOT_FILLED", tagsNote);
    }
  }

  let authorNote = "Video Author kept at Studio default";
  const coderedRadio = page.getByRole("radio", { name: /codered/i }).first();
  if ((await coderedRadio.count().catch(() => 0)) && (await coderedRadio.isVisible().catch(() => false))) {
    let checked = await ariaChecked(coderedRadio);
    if (!checked) {
      await coderedRadio.click({ timeout: 8000 }).catch(async () => {
        await coderedRadio.click({ timeout: 8000, force: true }).catch(() => {});
      });
      await page.waitForTimeout(400);
      checked = await ariaChecked(coderedRadio);
    }
    if (!checked) throw new Retry("AUTHOR_NOT_SELECTED", "CodeRed channel radio was found but did not become selected");
    authorNote = `Video Author option matching "codered" selected (${flat(await coderedRadio.getAttribute("aria-label").catch(() => "")) || "channel radio"})`;
  } else {
    const authorLabels = await page
      .getByRole("radio")
      .evaluateAll((nodes) => nodes.map((el) => String(el.getAttribute("aria-label") || el.innerText || "").replace(/\s+/g, " ").trim()).filter(Boolean))
      .catch(() => []);
    authorNote += `; visible author choices [${authorLabels.join(" | ")}]; account menu signed in as @coderedengine`;
  }

  const category = await choosePrimaryCategory(page, meta, step);
  step(
    "details-filled",
    `title "${title}" (${title.length} chars, plain ASCII, no CHAPTERS, no view count); description ${description.length} chars; ${tagsNote}; ${authorNote}; ${category.chosen}; thumbnail left at Rumble default`,
  );
  return { title, description, tags, tagsNote, authorNote, category: category.chosen, categoryButton: category.buttonText };
}

async function waitForUploadReady(page, timeout = UPLOAD_WAIT_MS) {
  const deadline = Date.now() + timeout;
  let last = "";
  while (Date.now() < deadline) {
    const alerts = await visibleAlertTexts(page);
    if (alerts.some((text) => /upload failed|upload error|please try again|too large|not supported|select a video/i.test(text))) {
      throw new Retry("RUMBLE_UPLOAD_FAILED", `Rumble Studio upload failed: alerts ${JSON.stringify(alerts)}`);
    }
    const next = page.getByRole("button", { name: /Go to next step/i }).first();
    const visible = await next.isVisible().catch(() => false);
    const enabled = visible && (await next.isEnabled().catch(() => false));
    if (enabled) {
      const body = flat(await page.locator("body").innerText().catch(() => ""));
      const status = /Checks complete\. No issues found\./i.test(body) ? "Checks complete. No issues found." : "Next enabled";
      return { status, alerts };
    }
    const body = flat(await page.locator("body").innerText().catch(() => ""));
    if (/Rumble video upload failed/i.test(body)) {
      throw new Retry("RUMBLE_UPLOAD_FAILED", `Rumble Studio upload failed: page said "${body.slice(-450)}"`);
    }
    last = body;
    await page.waitForTimeout(1500);
  }
  throw new Retry("UPLOAD_TIMEOUT", `Rumble Studio upload did not finish in ${Math.round(timeout / 1000)} s; page said "${last.slice(-500)}"`);
}

async function configureSettings(page, step, videoKind = "short") {
  const termsHeading = page.getByText("Terms & Conditions", { exact: true }).first();
  const termsShown = await termsHeading.waitFor({ state: "visible", timeout: 30_000 }).then(() => true).catch(() => false);
  if (!termsShown) throw new Retry("SETTINGS_STEP_MISSING", "Next did not show the Visibility / Terms & Conditions step");

  // Licence / monetization: Rumble Only is the monetized, non-exclusive option.
  const monetizationAccordion = await openAccordion(page, "Monetization");
  if (!monetizationAccordion.shown) throw new Stop("RUMBLE_CONTROL_MISSING", 'settings step shows no "Monetization" section');
  const monetization = await chooseRadio(page, "Monetization", /^Rumble Only\b/i, "monetization/licence");
  const monetizationText = flat(await page.locator('[data-sentry-component="CIVideoUploadSettingsMonetization"]').first().innerText().catch(() => ""));
  if (!/non-exclusive/i.test(monetizationText) && !/non-exclusive/i.test(monetization.picked)) {
    throw new Stop(
      "RUMBLE_LICENCE_UNCONFIRMED",
      `The selected monetization option "${monetization.picked || "Rumble Only"}" did not show the non-exclusive wording; choices ${JSON.stringify(monetization.choices)}`,
    );
  }

  // Content availability is free to watch when the section is shown.
  let availabilityNote = "Content Availability section not shown (default free)";
  const availabilityAccordion = await openAccordion(page, "Content Availability");
  if (availabilityAccordion.shown) {
    const availability = await chooseRadio(page, "Content availability", /^Free to watch\b/i, "content availability");
    availabilityNote = `Content availability "${availability.picked || "Free to watch"}" checked`;
  }

  // Public visibility.
  const visibilityAccordion = await openAccordion(page, "Visibility");
  if (!visibilityAccordion.shown) throw new Stop("RUMBLE_CONTROL_MISSING", 'settings step shows no "Visibility" section');
  const visibility = await chooseRadio(page, "Video visibility", /^Public\b/i, "visibility");
  const visibilityChoices = visibility.choices.map((choice) => `${choice.name}${choice.checked ? " [checked]" : ""}`).join(", ");

  // Rumble Short toggle, when this account/video shows it. Studio renders it as a hidden checkbox, not a switch role.
  // The verified Short walk showed no Rumble Short toggle. For a Long video, a visible Short control is a
  // difference from that walk: record it and stop without touching it, rather than guess.
  let shortNote = "Rumble Short toggle not shown";
  const shortSection = page.locator('[data-sentry-component="CIVideoUploadSettingsRumbleShort"]').first();
  const shortShown = (await shortSection.count().catch(() => 0)) > 0 && (await shortSection.isVisible().catch(() => false));
  const longProblem = longControlProblem(videoKind, shortShown);
  if (longProblem) {
    const controls = await controlSnapshot(page);
    const line = controlsLine(controls);
    step("long-control-difference", `Long video: Rumble Short control is visible, but the verified Short walk showed no Rumble Short toggle. Stopped without touching it. ${line}`);
    throw new Stop(
      longProblem,
      `Long video: Rumble Short control differs from the verified Short walk (visible=${shortShown}); stopped without guessing. ${line}`,
      { failureDetails: { details: line, controls } },
    );
  }
  if (videoKind === "long") {
    step("long-control-check", "Long video: settings controls match the verified Short walk; Rumble Short toggle not shown");
  } else if (shortShown) {
    let shortToggle = shortSection.locator('input[type="checkbox"]').first();
    if (!(await shortToggle.count().catch(() => 0))) shortToggle = page.getByRole("switch").first();
    if ((await shortToggle.count().catch(() => 0))) {
      let on = await ariaChecked(shortToggle);
      if (!on) {
        await shortToggle.click({ timeout: 8000, force: true }).catch(async () => {
          const label = shortSection.locator('label[for]').first();
          await label.click({ timeout: 8000 }).catch(() => {});
        });
        await page.waitForTimeout(400);
        on = await ariaChecked(shortToggle);
      }
      shortNote = `Rumble Short toggle shown, ${on ? "on" : "off"}`;
      if (!on) throw new Stop("RUMBLE_SHORT_TOGGLE_OFF", "Rumble Short toggle is shown but could not be turned on");
    } else {
      shortNote = "Rumble Short label shown, toggle control not readable";
    }
  }

  // Terms: read the exact labels first; never tick an unknown box.
  const exclusiveLabel = page.locator('label[for="ci-rumble-exclusive-agreement"]').first();
  const termsLabel = page.locator('label[for="ci-rumble-terms-agreement"]').first();
  const exclusiveText = flat(await exclusiveLabel.innerText().catch(() => ""));
  const termsText = flat(await termsLabel.innerText().catch(() => ""));
  const expectedExclusive = /not signed an exclusive agreement/i.test(exclusiveText);
  const expectedTerms = /agree to the rumble/i.test(termsText) && /terms of service/i.test(termsText);
  if (!expectedExclusive || !expectedTerms) {
    const controls = await controlSnapshot(page);
    const named = (controls?.buttons || [])
      .filter((item) => item.role === "checkbox" || item.role === "button")
      .map((item) => item.aria || item.text)
      .filter(Boolean)
      .slice(0, 30);
    throw new Stop(
      "RUMBLE_TERMS_CHANGED",
      `Rumble's required terms controls do not match the known labels: exclusive="${exclusiveText || "(missing)"}", terms="${termsText || "(missing)"}". Visible controls [${named.join(" | ")}]. Stopped without ticking unknown boxes.`,
      { failureDetails: { details: `Visible controls at terms step: [${named.join(" | ")}]`, controls } },
    );
  }

  const toTick = [
    {
      id: "#ci-rumble-exclusive-agreement",
      roleName: "Confirm you have not signed an exclusive agreement with any other parties",
      label: exclusiveText,
    },
    {
      id: "#ci-rumble-terms-agreement",
      roleName: "Accept Rumble terms of service",
      label: termsText,
    },
  ];
  for (const item of toTick) {
    let box = page.getByRole("checkbox", { name: item.roleName, exact: true }).first();
    if (!(await box.count().catch(() => 0))) box = page.locator(item.id).first();
    if (!(await box.count().catch(() => 0)) || !(await box.isVisible().catch(() => false))) {
      throw new Stop("RUMBLE_TERMS_CHANGED", `Required terms checkbox "${item.roleName}" is not visible after its label was read: "${item.label}"`);
    }
    let checked = await ariaChecked(box);
    if (!checked) {
      await box.click({ timeout: 8000 }).catch(async () => {
        await box.click({ timeout: 8000, force: true }).catch(() => {});
      });
      await page.waitForTimeout(500);
      checked = await ariaChecked(box);
    }
    if (!checked) throw new Stop("RUMBLE_TERMS_NOT_TICKED", `Terms checkbox "${item.label}" did not become checked`);
  }

  step(
    "settings",
    `Monetization/licence="${monetization.picked || "Rumble Only"}" (non-exclusive wording seen: "${monetizationText.slice(0, 160)}"); ${availabilityNote}; Visibility="${visibility.picked || "Public"}" [${visibilityChoices}]; ${shortNote}; terms checkboxes ticked with labels "${exclusiveText}" and "${termsText}"`,
  );
  return { monetization: monetization.picked, visibility: visibility.picked, exclusiveText, termsText, visibilityChoices, availabilityNote, shortNote };
}

async function findFinishButton(page) {
  for (let round = 0; round < 2; round += 1) {
    const finish = page.getByRole("button", { name: /^Finish(?: and close)?$/i }).first();
    const visible = (await finish.count().catch(() => 0)) > 0 && (await finish.isVisible().catch(() => false));
    if (visible) {
      const text = flat(await finish.innerText().catch(() => ""));
      const aria = flat(await finish.getAttribute("aria-label").catch(() => ""));
      if (/boost/i.test(`${text} ${aria}`)) throw new Stop("RUMBLE_BOOST_ONLY", `Rumble shows a boosted finish control ("${text || aria}"); boosting spends money and is not allowed`);
      const deadline = Date.now() + 12_000;
      while (Date.now() < deadline) {
        if (await finish.isEnabled().catch(() => false)) return finish;
        await page.waitForTimeout(300);
      }
      const controls = await controlSnapshot(page);
      const alerts = await visibleAlertTexts(page);
      throw new Stop(
        "RUMBLE_FINISH_DISABLED",
        `Finish stayed disabled after settings; alerts ${JSON.stringify(alerts)}; ${controlsLine(controls)}`,
        { failureDetails: { details: controlsLine(controls), controls } },
      );
    }
    const next = page.getByRole("button", { name: /Go to next step/i }).first();
    const nextVisible = (await next.count().catch(() => 0)) > 0 && (await next.isVisible().catch(() => false));
    const nextEnabled = nextVisible && (await next.isEnabled().catch(() => false));
    if (round === 0 && nextEnabled) {
      await next.click({ timeout: 15_000 }).catch(() => {});
      await page.waitForTimeout(1200);
      continue;
    }
    const finishLike = page.locator('button:has-text("Finish")').filter({ visible: true });
    const texts = (await finishLike.allInnerTexts().catch(() => [])).map(flat).filter(Boolean);
    if (texts.some((value) => /boost/i.test(value))) {
      throw new Stop("RUMBLE_BOOST_ONLY", `Rumble shows only "${texts.join(" | ")}"; boosting spends money and is not allowed`);
    }
    break;
  }
  const controls = await controlSnapshot(page);
  throw new Stop("RUMBLE_FINISH_NOT_FOUND", `no "Finish" ("Finish and close") button visible; ${controlsLine(controls)}`, { failureDetails: { details: controlsLine(controls), controls } });
}

async function clickFinishAndCapture(page, finish, box, step) {
  const candidates = [];
  const onResponse = (res) => {
    try {
      const req = res.request();
      if (req.method() !== "POST") return;
      const url = res.url();
      let host = "";
      try {
        host = new URL(url).hostname;
      } catch {
        return;
      }
      if (!/(^|\.)rumble\.com$/i.test(host)) return;
      const post = String(req.postData() || "");
      const isFinalize = /form=1/i.test(url) || /source_app=studio/i.test(post) || (/upload\.php/i.test(url) && /title=/i.test(post));
      if (!isFinalize) return;
      const entry = {
        at: new Date().toISOString(),
        method: req.method(),
        url,
        status: res.status(),
        statusText: res.statusText(),
        body: "",
        requestBody: post.slice(0, 1200),
        done: false,
        error: null,
      };
      candidates.push(entry);
      res
        .text()
        .then((text) => {
          entry.body = text;
        })
        .catch((err) => {
          entry.error = String(err?.message || err).slice(0, 200);
        })
        .finally(() => {
          entry.done = true;
        });
    } catch {
      // A response that cannot be read is not evidence; the timeout below reports it.
    }
  };

  const finishText = flat(await finish.innerText().catch(() => "")) || flat(await finish.getAttribute("aria-label").catch(() => ""));
  if (!(await finish.isEnabled().catch(() => false))) {
    const controls = await controlSnapshot(page);
    const alerts = await visibleAlertTexts(page);
    const body = flat(await page.locator("body").innerText().catch(() => ""));
    throw new Stop(
      "RUMBLE_FINISH_DISABLED",
      `Finish stayed disabled; alerts ${JSON.stringify(alerts)}; ${controlsLine(controls)}; page said "${body.slice(-500)}"`,
      { failureDetails: { details: controlsLine(controls), controls } },
    );
  }

  page.on("response", onResponse);
  try {
    box.submitted = true;
    await finish.click({ timeout: 30_000 }).catch(async () => {
      await finish.click({ timeout: 10_000, force: true }).catch(() => {});
    });
    step("finish-clicked", `pressed "${finishText || "Finish"}" once; waiting for the upload.php?form=1 finalization response`);
    const deadline = Date.now() + FINALIZE_WAIT_MS;
    let chosen = null;
    while (Date.now() < deadline) {
      await page.waitForTimeout(400);
      for (const candidate of candidates) {
        if (!candidate.done) continue;
        if (candidate.status >= 400 || /setSuccess|setErrors/i.test(candidate.body || "")) {
          chosen = candidate;
          break;
        }
      }
      if (chosen) break;
    }
    if (!chosen) {
      const alerts = await visibleAlertTexts(page);
      const body = flat(await page.locator("body").innerText().catch(() => ""));
      const last = candidates.slice(-3).map((item) => ({ status: item.status, url: item.url, body: flat(item.body).slice(0, 400), error: item.error }));
      throw new Stop(
        "SUBMITTED_UNCONFIRMED",
        `Finish was pressed once, but no finalization answer with setSuccess/setErrors arrived in ${Math.round(FINALIZE_WAIT_MS / 1000)} s; alerts ${JSON.stringify(alerts)}; last responses ${JSON.stringify(last)}; page said "${body.slice(-500)}"`,
      );
    }
    return { response: chosen, finishText: finishText || "Finish" };
  } finally {
    page.off("response", onResponse);
  }
}

async function verifyPublicVideo(page, finalization, expectedTitle, step) {
  let target = String(finalization.url || "").trim();
  if (!target) throw new Stop("URL_UNVERIFIED", "finalization answer carried no URL to read back");
  if (!/^https?:\/\//i.test(target)) target = `https://rumble.com/${target.replace(/^\/+/, "")}`;
  const baseTitle = flat(expectedTitle).replace(/\s*#Shorts\b/i, "").trim();
  const expected = [...new Set([expectedTitle, finalization.title, baseTitle].map(flat).filter((value) => value.length >= 5))];
  const expectedId = rumbleVideoId(target) || rumbleVideoId(finalization.url);
  let last = null;
  let attempts = 0;
  const deadline = Date.now() + READBACK_WAIT_MS;

  while (Date.now() < deadline) {
    attempts += 1;
    try {
      await page.goto(target, { waitUntil: "domcontentloaded", timeout: 45_000 });
      await page.waitForTimeout(1800);
    } catch (err) {
      last = { at: new Date().toISOString(), error: String(err?.message || err).slice(0, 240), url: page.url() };
    }
    const currentUrl = page.url();
    const titleTag = flat(await page.title().catch(() => ""));
    const ogTitle = flat(await page.locator('meta[property="og:title"]').first().getAttribute("content").catch(() => ""));
    const body = flat(await page.locator("body").innerText().catch(() => ""));
    const bodyHead = body.slice(0, 14_000);
    const titleBlob = `${titleTag} ${ogTitle} ${bodyHead}`.toLowerCase();
    const matchedTitle = expected.find((value) => titleBlob.includes(value.toLowerCase())) || "";
    const currentIsRumbleVideo = VIDEO_URL.test(currentUrl);
    const currentId = rumbleVideoId(currentUrl);
    const idMatches = !expectedId || currentId === expectedId;
    const challenge = /just a moment|checking your browser|cf-chl|attention required|verify you are human/i.test(`${titleTag} ${bodyHead.slice(0, 700)}`);
    const channelSeen =
      /coderedengine/i.test(bodyHead) ||
      (await page
        .locator('a[href*="/c/"], a[href*="/user/"]')
        .evaluateAll((nodes) => nodes.some((node) => /coderedengine/i.test(`${node.href} ${node.textContent || ""}`)))
        .catch(() => false));
    last = {
      at: new Date().toISOString(),
      url: currentUrl,
      titleTag: titleTag.slice(0, 220),
      ogTitle: ogTitle.slice(0, 220),
      matchedTitle,
      expectedId,
      currentId,
      idMatches,
      channelSeen,
      challenge,
      bodySnippet: body.slice(0, 320),
      attempts,
    };
    if (matchedTitle && currentIsRumbleVideo && idMatches && !challenge) {
      let canonical = currentUrl;
      try {
        const url = new URL(currentUrl);
        url.search = "";
        url.hash = "";
        canonical = url.href.replace(/\/$/, "");
      } catch {
        // keep the address the page shows
      }
      const verified = {
        url: canonical,
        title: matchedTitle,
        finalUrl: currentUrl,
        titleTag,
        ogTitle,
        channelSeen,
        attempts,
        bodySnippet: body.slice(0, 400),
      };
      step("readback", `public page ${verified.url} shows title "${verified.title}" (title tag "${titleTag.slice(0, 160)}", og:title "${ogTitle.slice(0, 160)}", channel coderedengine seen=${channelSeen}, attempt ${attempts})`);
      return verified;
    }
    await page.waitForTimeout(10_000);
  }

  throw new Stop(
    "URL_UNVERIFIED",
    `finalization accepted url ${finalization.url} title "${finalization.title}", but the public page did not show the title on a Rumble video address within ${Math.round(READBACK_WAIT_MS / 1000)} s. Last seen: ${JSON.stringify(last)}. URL is unverified and is not claimed as a link.`,
    { failureDetails: { details: `Public page readback last seen: ${JSON.stringify(last)}`, lastSeen: last } },
  );
}

export async function upload({ page, video, meta, box, episode = "" }) {
  const walk = {
    platform: "rumble",
    at: new Date().toISOString(),
    episode: episode || null,
    studioHome: studioHome(),
    video: { file: basename(video.path || ""), kind: video.kind || "", bytes: video.bytes ?? null, seconds: video.seconds ?? null },
    expected: {
      title: String(meta.title ?? "").trim(),
      descriptionChars: String(meta.description ?? "").trim().length,
      tags: Array.isArray(meta.tags) ? meta.tags.map(String).slice(0, 10) : [],
      category: String(meta.category || "Gaming"),
      visibility: "Public",
      licence: "Rumble Only (monetized, non-exclusive)",
    },
    steps: [],
  };
  let current = page;
  const step = (name, detail, extra = {}) => {
    let url = "";
    try {
      url = current?.url ? current.url() : "";
    } catch {
      url = "";
    }
    const entry = { at: new Date().toISOString(), step: name, url, detail, ...extra };
    walk.steps.push(entry);
    return entry;
  };
  const switchPage = (next) => {
    current = next;
  };

  try {
    // Short and Long use the same Studio path. A Long stops and records the difference if a control differs.
    if (!meta) throw new Stop("META_MISSING", "Rumble upload received no seo metadata");
    step("start", `Rumble Studio path starts at ${studioHome()} (Create -> Upload Video -> Select File); file ${basename(video.path || "")}, kind ${video.kind || "?"}`);

    const { titleInput, via } = await openStudioUploader(page, video, step);
    const details = await fillDetails(page, video, meta, walk, step);

    const ready = await waitForUploadReady(page);
    step("upload-done", `upload finished: "${ready.status}"; alerts ${JSON.stringify(ready.alerts)}`);

    const next = page.getByRole("button", { name: /Go to next step/i }).first();
    if (!(await next.isEnabled().catch(() => false))) {
      const controls = await controlSnapshot(page);
      throw new Retry("NEXT_DISABLED", `Next is disabled after filling title/description/category and waiting for upload; ${controlsLine(controls)}`);
    }
    await next.click({ timeout: 30_000 });
    step("next-to-settings", `pressed Next ("Go to next step") once; moved to Visibility / Terms & Conditions step`);
    const settings = await configureSettings(page, step, video.kind || "short").catch((err) => {
      if (video.kind === "long" && err?.reason !== "RUMBLE_LONG_CONTROL_DIFFERENCE") {
        step("long-control-difference", `${err?.reason || err?.name || "ERROR"}: ${err?.detail || err?.message || String(err)}`);
      }
      throw err;
    });

    const finish = await findFinishButton(page);
    const finishTextPreview = flat(await finish.innerText().catch(() => "")) || flat(await finish.getAttribute("aria-label").catch(() => ""));
    if (!(await finish.isEnabled().catch(() => false))) {
      const controls = await controlSnapshot(page);
      const alerts = await visibleAlertTexts(page);
      const body = flat(await page.locator("body").innerText().catch(() => ""));
      throw new Stop(
        "RUMBLE_FINISH_DISABLED",
        `Finish stayed disabled after settings; alerts ${JSON.stringify(alerts)}; ${controlsLine(controls)}; page said "${body.slice(-500)}"`,
        { failureDetails: { details: controlsLine(controls), controls } },
      );
    }
    const { response } = await clickFinishAndCapture(page, finish, box, step);
    const responseNote = `POST ${response.url} -> ${response.status} ${response.statusText}`;
    if (response.status >= 400) {
      throw new Stop("RUMBLE_FINALIZE_FAILED", `${responseNote}; body ${flat(response.body).slice(0, 900)}`);
    }
    const parsed = parseRumbleFinalize(response.body);
    if (!parsed.ok) {
      throw new Stop("RUMBLE_FINALIZE_UNPARSED", `${responseNote}; parser said ${parsed.error}; body ${flat(response.body).slice(0, 900)}`);
    }
    step("finalize-accepted", `${responseNote}; setSuccess url "${parsed.url}" title "${parsed.title}"`);
    box.submitted = true;

    let toast = "";
    try {
      const toastNode = page.getByText("Upload finished successfully.", { exact: false }).filter({ visible: true }).first();
      await toastNode.waitFor({ state: "visible", timeout: 15_000 });
      toast = flat(await toastNode.innerText());
      const viewVideo = page.getByRole("button", { name: "View video", exact: true }).first();
      if ((await viewVideo.count().catch(() => 0)) && (await viewVideo.isVisible().catch(() => false))) toast += ' + button "View video"';
    } catch {
      toast = "";
    }
    step("published-toast", toast ? `toast "${toast}" visible` : "success toast not visible; finalization setSuccess was accepted");

    const readPage = await page.context().newPage();
    readPage.setDefaultTimeout(45_000);
    switchPage(readPage);
    let verified;
    try {
      verified = await verifyPublicVideo(readPage, parsed, details.title, step);
      const id = rumbleVideoId(verified.url);
      if (!id) throw new Stop("NO_NEW_ID", `public page shows ${verified.url} but no Rumble video id could be read from it`);
      const publishedScene = await scene(readPage, "rumble-published", {
        verifiedUrl: verified.url,
        verifiedTitle: verified.title,
        channelSeen: verified.channelSeen,
      }).catch(() => null);
      step("published-scene", `saved published page evidence ${publishedScene?.dump || "not saved"} shot ${publishedScene?.shot || "not saved"}`);
      switchPage(page);
      const walkFile = saveWalk(walk, { result: { verified, finalization: { url: parsed.url, title: parsed.title, fid: parsed.fid || null } } });
      const evidence = [
        `Rumble Studio home -> Create -> Upload Video -> Select File (${via})`,
        `title "${details.title}"; description ${details.description.length} chars; ${details.tagsNote}; ${details.authorNote}`,
        `category "${details.category}"; visibility "${settings.visibility || "Public"}"; licence "${settings.monetization || "Rumble Only"}" (non-exclusive)`,
        `terms ticked: "${settings.exclusiveText}" and "${settings.termsText}"`,
        `Finish ("${finishTextPreview || "Finish"}") pressed once -> POST upload.php?form=1 ${response.status}; finalization url "${parsed.url}" title "${parsed.title}"`,
        `live public page ${verified.url} shows title "${verified.title}" (final URL ${verified.finalUrl}, title tag "${verified.titleTag.slice(0, 120)}", channel coderedengine seen=${verified.channelSeen})`,
        `walk ${walkFile || "not saved"}`,
      ].join("; ");
      return {
        id,
        url: verified.url,
        title: verified.title,
        state: "published",
        readBack: true,
        evidence,
      };
    } finally {
      await readPage.close().catch(() => {});
    }
  } catch (err) {
    const errorPage = current || page;
    const controls = await controlSnapshot(errorPage);
    const evidence = await scene(errorPage, "rumble-failure", {
      walk,
      controlLabels: controls,
      failure: { name: err?.name || "Error", reason: err?.reason || "", detail: err?.detail || err?.message || String(err) },
    });
    const walkFile = saveWalk(walk, {
      failure: {
        at: new Date().toISOString(),
        name: err?.name || "Error",
        reason: err?.reason || "",
        detail: err?.detail || err?.message || String(err),
        screenshot: evidence.shot,
        pageDump: evidence.dump,
        controlLabels: controls,
      },
    });
    const line = controlsLine(controls);
    const head = String(err?.detail || err?.message || err).replace(/\s+/g, " ").trim().slice(0, 1600);
    const detail = `${head} | walk ${walkFile || "not saved"} | shot ${evidence.shot || "none"} | dump ${evidence.dump || "none"} | controls: ${line}`.slice(0, 4000);
    const extra = {
      failureEvidence: { shot: evidence.shot, dump: evidence.dump },
      failureDetails: {
        details: `Rumble Studio controls seen: ${line}`,
        evidence: walkFile || evidence.dump || null,
        shot: evidence.shot || null,
        walk: walkFile || null,
        controls,
      },
    };
    if (err?.name === "Stop") throw new Stop(err.reason || "RUMBLE_STOPPED", detail, extra);
    if (box?.submitted) throw new Stop("SUBMITTED_UNCONFIRMED", detail, extra);
    throw new Retry(err?.reason || err?.name || "RUMBLE_FAILED", detail, extra);
  }
}
