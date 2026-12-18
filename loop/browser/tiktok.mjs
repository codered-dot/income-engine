/**
 * TikTok. The studio serves a different upload page per session: a "Continue
 * as ..." dialog or a cookie banner can sit in front of it, and the file input
 * can be behind a drop zone that opens a file chooser. So this module closes
 * what is in front, waits for the upload address, then attaches through any
 * file input on the page (any frame, video accept or not) or through the drop
 * zone itself.
 *
 * The video id is read by identity, never by order. Before the file is attached
 * this module records every id the content manager holds plus every id the
 * ledger already knows. After Post it accepts only a NEW numeric id. If two or
 * more are new it takes the newest by the id's own timestamp. If none is new it
 * stops with NO_NEW_ID and prints no link.
 *
 * The caption is typed like a person types: click the caption area until it is
 * focused, type in short bursts with real key events, then read the field back
 * and compare its length with the text before Post is pressed.
 */
import { stat } from "node:fs/promises";
import { basename } from "node:path";
import { open, Retry, Stop } from "./session.mjs";
import { attachImage, click, dismiss, fieldLine, hasFileInput, waitDone } from "./forms.mjs";
import { checkThumbnailFile, firstBrightFrameMs, validateThumbStats } from "../thumbnails.mjs";

export const name = "tiktok";
export const transport = "browser";
export const needs = ["TIKTOK_COOKIES"];

const STUDIO = "https://www.tiktok.com/tiktokstudio/upload?from=upload";
const CONTENT = "https://www.tiktok.com/tiktokstudio/content";
const VIDEO_LINK = /tiktok\.com\/(@[\w.-]+)\/video\/(\d{6,})/i;
const EDITOR = '[contenteditable="true"], .public-DraftEditor-content, [data-contents="true"], textarea';

/** Ids in `after` that are not in `before`, in first-seen order. */
export function pickNewIds(beforeIds, afterIds) {
  const known = new Set((beforeIds || []).map(String));
  const out = [];
  const seen = new Set();
  for (const raw of afterIds || []) {
    const id = String(raw);
    if (!id || known.has(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/** TikTok ids carry their creation time in the top 32 bits; newer ids sort first. */
export function videoTimeFromId(id) {
  try {
    return Number(BigInt(String(id)) >> 32n);
  } catch {
    return 0;
  }
}

/** Newest by the id's own date; ties fall back to the larger id. */
export function newestTikTokId(ids) {
  const list = [...new Set((ids || []).map(String))];
  if (!list.length) return null;
  list.sort((a, b) => videoTimeFromId(b) - videoTimeFromId(a) || (BigInt(b) > BigInt(a) ? 1 : -1));
  return list[0];
}

/** Every tiktok.com/@name/video/<id> the page shows, id -> full address. */
async function collectVideoLinks(page) {
  const hrefs = await page
    .locator("a[href]")
    .evaluateAll((nodes) => nodes.map((node) => node.href || ""))
    .catch(() => []);
  const body = await page.locator("body").innerText().catch(() => "");
  const map = new Map();
  const add = (raw) => {
    const text = String(raw || "");
    const match = text.match(VIDEO_LINK);
    const handle = match ? match[1] : "@coderedengine";
    let id = match ? match[2] : "";
    if (!id) {
      const local = text.match(/\/video\/(\d{6,})/);
      if (local) id = local[1];
    }
    if (!id) return;
    if (!map.has(id)) map.set(id, `https://www.tiktok.com/${handle.replace(/^@?/, "@")}/video/${id}`);
  };
  for (const href of hrefs) add(href);
  for (const token of String(body).split(/[\s"'<>]+/)) add(token);
  return map;
}

async function clearDrafts(page) {
  let cleared = 0;
  for (let round = 0; round < 3; round += 1) {
    const discard = page.getByRole("button", { name: /^Discard$/i }).first();
    if (!(await discard.count().catch(() => 0)) || !(await discard.isVisible().catch(() => false))) break;
    await discard.click({ timeout: 6000 }).catch(() => {});
    await page.waitForTimeout(1500);
    const again = page.getByRole("button", { name: /^Discard$/i }).last();
    if ((await again.count().catch(() => 0)) && (await again.isVisible().catch(() => false))) {
      await again.click({ timeout: 4000 }).catch(() => {});
      await page.waitForTimeout(1500);
    }
    cleared += 1;
  }
  return cleared;
}

/** Wait until the upload page has rendered its own Select video control. */
async function waitUploadScreen(page, timeout = 120_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (/\/login|signup|sign-up/i.test(page.url())) {
      throw new Stop("SESSION_EXPIRED", `the studio sent the page to ${page.url()}`);
    }
    const button = page.getByRole("button", { name: /^Select video$/i }).first();
    const hasButton = (await button.count().catch(() => 0)) && (await button.isVisible().catch(() => false));
    const hasText = await page.getByText(/Select video to upload|Or drag and drop it here/i).count().catch(() => 0);
    if (hasButton || hasText || (await hasFileInput(page))) return true;
    await page.waitForTimeout(1500);
  }
  return false;
}

/** Send the file by path to the first file input that will take it. */
async function tryFileInputs(page, fileName, filePath, size) {
  for (const frame of page.frames()) {
    const inputs = frame.locator('input[type="file"]');
    const count = Math.min(await inputs.count().catch(() => 0), 6);
    for (let i = 0; i < count; i += 1) {
      const input = inputs.nth(i);
      const accept = (await input.getAttribute("accept").catch(() => "")) || "";
      if (accept && !/video|\*|mp4|quicktime|\./i.test(accept)) continue;
      const took = await input
        .setInputFiles(filePath, { timeout: 60_000 })
        .then(() => true)
        .catch(() => false);
      if (took) return { how: `input ${i + 1} in ${frame.url() || "main frame"} took ${fileName} (${size} bytes)`, bytes: size };
    }
  }
  return null;
}

/** Attach the file by path: press Select video first, then chooser or hidden input. */
export async function putFile(page, filePath) {
  // Pass the path, not a Buffer: a 621 MB Long can time out or exhaust memory when copied into the browser as one buffer.
  const size = (await stat(filePath)).size;
  const fileName = basename(filePath);
  const button = page.getByRole("button", { name: /^Select video$/i }).first();
  const hasButton = (await button.count().catch(() => 0)) && (await button.isVisible().catch(() => false));

  if (hasButton) {
    const chooserPromise = page.waitForEvent("filechooser", { timeout: 15_000 }).catch(() => null);
    await button.click({ timeout: 10_000 }).catch(async () => {
      await button.click({ timeout: 10_000, force: true }).catch(() => {});
    });
    const chooser = await chooserPromise;
    if (chooser) {
      const took = await chooser
        .setFiles(filePath)
        .then(() => true)
        .catch(() => false);
      if (took) return { how: `Select video filechooser took ${fileName} (${size} bytes)`, bytes: size };
    }
    // Some builds mount or enable the input late; poll for it after the click.
    for (let round = 0; round < 30; round += 1) {
      await page.waitForTimeout(1000);
      const late = await tryFileInputs(page, fileName, filePath, size);
      if (late) return { ...late, how: `Select video pressed, then ${late.how}` };
    }
    return null;
  }

  for (let round = 0; round < 30; round += 1) {
    const late = await tryFileInputs(page, fileName, filePath, size);
    if (late) return late;
    await page.waitForTimeout(1000);
  }
  return null;
}

/** The editor is there when Uploaded shows AND the Select video screen is gone. */
async function waitEditor(page, timeout) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const uploaded = await page.getByText(/Uploaded|Hochgeladen|Replace|Remplacer/i).count().catch(() => 0);
    const uploadScreen = await page.getByText("Select video to upload").count().catch(() => 0);
    if (uploaded && !uploadScreen) {
      const boxes = page.locator(EDITOR);
      const count = Math.min(await boxes.count().catch(() => 0), 12);
      for (let i = 0; i < count; i += 1) {
        if (await boxes.nth(i).isVisible().catch(() => false)) return `editor at ${page.url()}`;
      }
      return `uploaded state at ${page.url()}, no caption box yet`;
    }
    await page.waitForTimeout(2000);
  }
  return null;
}

/** The caption box: the visible editable area in the main editor column. */
async function findCaptionBox(page) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const preferred = [
      page.locator('[data-e2e="caption-input"]').first(),
      page.locator('.public-DraftEditor-content[contenteditable="true"]').first(),
      page.locator('[data-contents="true"][contenteditable="true"]').first(),
    ];
    for (const candidate of preferred) {
      if ((await candidate.count().catch(() => 0)) && (await candidate.isVisible().catch(() => false))) return candidate;
    }
    const boxes = page.locator('[contenteditable="true"], textarea');
    const count = Math.min(await boxes.count().catch(() => 0), 16);
    let best = null;
    let bestScore = -Infinity;
    for (let i = 0; i < count; i += 1) {
      const box = boxes.nth(i);
      if (!(await box.isVisible().catch(() => false))) continue;
      const info = await box
        .evaluate((el) => {
          const r = el.getBoundingClientRect();
          return {
            x: r.x, y: r.y, w: r.width, h: r.height,
            hint: `${el.getAttribute("data-placeholder") || ""} ${el.getAttribute("aria-label") || ""} ${el.getAttribute("placeholder") || ""} ${(el.innerText || "").slice(0, 80)}`,
            editable: el.isContentEditable || el.tagName === "TEXTAREA",
          };
        })
        .catch(() => null);
      if (!info || !info.editable || info.w < 120 || info.h < 12 || info.x < 140) continue;
      const score = (/describe|caption|description|details|write/i.test(info.hint) ? 1000 : 0) + (info.w * info.h) / 2000 - Math.abs(info.y - 150) / 30;
      if (score > bestScore) {
        bestScore = score;
        best = box;
      }
    }
    if (best) return best;
    await page.waitForTimeout(500);
  }
  return null;
}

async function readCaptionValue(box) {
  const value = await box
    .evaluate((el) => (el.tagName === "TEXTAREA" || el.tagName === "INPUT" ? el.value : el.innerText || el.textContent || ""))
    .catch(() => "");
  return String(value || "").replace(/\u200b/g, "").replace(/\r/g, "").trim();
}

async function clickCaptionUntilReady(page, box) {
  for (let tryNo = 0; tryNo < 3; tryNo += 1) {
    await box.scrollIntoViewIfNeeded().catch(() => {});
    const rect = await box.boundingBox().catch(() => null);
    if (rect) {
      await page.mouse.click(rect.x + Math.max(8, rect.width / 2), rect.y + Math.min(Math.max(8, rect.height / 2), 24)).catch(() => {});
    } else {
      await box.click({ timeout: 6000, force: true }).catch(() => {});
    }
    await page.waitForTimeout(450);
    const focused = await box
      .evaluate((el) => document.activeElement === el || el.contains(document.activeElement))
      .catch(() => false);
    if (focused) return true;
  }
  await box.focus().catch(() => {});
  return box
    .evaluate((el) => document.activeElement === el || el.contains(document.activeElement))
    .catch(() => false);
}

async function typeInBursts(page, text) {
  for (let i = 0; i < text.length; i += 24) {
    await page.keyboard.type(text.slice(i, i + 24), { delay: 14 }).catch(() => {});
    await page.waitForTimeout(110);
  }
}

async function clearCaption(page, box) {
  await page.keyboard.press("Control+A").catch(() => {});
  await page.keyboard.press("Backspace").catch(() => {});
  await page.waitForTimeout(250);
}

async function captionAttempt(page, box, text, { newLine = false, clear = true } = {}) {
  const focused = await clickCaptionUntilReady(page, box);
  if (!focused) return { ok: false, value: await readCaptionValue(box), reason: "caption box did not take focus" };
  if (clear) await clearCaption(page, box);
  if (newLine) {
    await page.keyboard.press("Enter").catch(() => {});
    await page.waitForTimeout(200);
  }
  await typeInBursts(page, text);
  await page.waitForTimeout(800);
  const value = await readCaptionValue(box);
  const want = text.replace(/\r/g, "").trim();
  const got = value.trim();
  // The editor turns newlines/spaces into its own whitespace; compare content, not layout.
  const compact = (s) => String(s).replace(/\s+/g, "");
  const wantC = compact(want);
  const gotC = compact(got);
  const prefixOk = gotC.slice(0, Math.min(24, wantC.length)) === wantC.slice(0, Math.min(24, wantC.length));
  const lengthOk = gotC.length > 0 && Math.abs(gotC.length - wantC.length) <= 2;
  return { ok: gotC.length > 0 && prefixOk && lengthOk, value, wantedLength: want.length };
}

/**
 * Fill the caption like a person: click until focused, type in bursts, read it
 * back. Two tries with the full text; if both miss, one final try with the same
 * text on a new line and the trailing hashtag line removed.
 */
async function fillCaption(page, text, withoutTags) {
  const box = await findCaptionBox(page);
  if (!box) return { ok: false, value: "", wantedLength: String(text).length, reason: "no visible caption box" };
  const attempts = [];
  for (let tryNo = 1; tryNo <= 2; tryNo += 1) {
    const result = await captionAttempt(page, box, text, { clear: tryNo > 1 });
    attempts.push({ try: tryNo, ok: result.ok, length: (result.value || "").length });
    if (result.ok) return { ...result, via: `full text try ${tryNo}`, attempts };
  }
  const fallback = await captionAttempt(page, box, withoutTags, { newLine: true, clear: true });
  attempts.push({ try: "new-line-no-hashtags", ok: fallback.ok, length: (fallback.value || "").length });
  if (fallback.ok) return { ...fallback, via: "new line without trailing hashtags", attempts };
  return {
    ok: false,
    value: fallback.value ?? "",
    wantedLength: fallback.wantedLength ?? String(withoutTags).length,
    reason: "caption stayed empty or short after two tries and one new-line try",
    attempts,
  };
}

async function readContentManagerIds(page) {
  await open(page, CONTENT, "tiktok content manager");
  await dismiss(page, 2);
  await page.waitForTimeout(2500);
  for (let i = 0; i < 3; i += 1) {
    await page.mouse.wheel(0, 1200).catch(() => {});
    await page.waitForTimeout(700);
  }
  const links = await collectVideoLinks(page);
  return [...links.keys()];
}

/** Reject a black, near-black or near-uniform cover before it can be uploaded. */
export function coverGate(stats, label = "cover") {
  const check = validateThumbStats(stats);
  if (!check.ok) {
    throw new Stop("BLACK_THUMBNAIL", `tiktok: refusing ${label}: ${check.failures.join("; ")}`);
  }
  return check;
}

/** Check the cover file on disk. No path or a black frame stops the upload. */
export function assertCoverFile(filePath) {
  if (!filePath) throw new Stop("TIKTOK_COVER_REQUIRED", "tiktok: no cover thumbnail path; refusing to post without a cover");
  const check = checkThumbnailFile(filePath);
  if (!check.ok) {
    throw new Stop("BLACK_THUMBNAIL", `tiktok: refusing cover ${basename(filePath)}: ${check.failures.join("; ")}`);
  }
  return check;
}

/** Close editor popups that block the cover control without discarding the upload. */
async function clearEditorPopups(page) {
  let closed = 0;
  const checks = page.getByText(/Turn on automatic content checks\?/i).first();
  if ((await checks.count().catch(() => 0)) && (await checks.isVisible().catch(() => false))) {
    const dialog = page.locator('[role="dialog"], dialog[open]').filter({ visible: true }).filter({ hasText: /automatic content checks/i }).first();
    const cancel = (await dialog.count().catch(() => 0))
      ? dialog.getByRole("button", { name: /^(Cancel|No thanks|Not now|Close)$/i }).filter({ visible: true }).first()
      : page.getByRole("button", { name: /^Cancel$/i }).filter({ visible: true }).first();
    if ((await cancel.count().catch(() => 0)) && (await cancel.isVisible().catch(() => false))) {
      await cancel.click({ timeout: 5000 }).catch(() => {});
      closed += 1;
      await page.waitForTimeout(700);
    } else {
      const cross = dialog.locator('button[aria-label*="lose" i], button[aria-label="Close"]').first();
      if ((await cross.count().catch(() => 0)) && (await cross.isVisible().catch(() => false))) {
        await cross.click({ timeout: 5000 }).catch(() => {});
        closed += 1;
        await page.waitForTimeout(700);
      }
    }
  }
  const gotIt = page.getByRole("button", { name: /^Got it$/i }).filter({ visible: true }).first();
  if ((await gotIt.count().catch(() => 0)) && (await gotIt.isVisible().catch(() => false))) {
    await gotIt.click({ timeout: 5000 }).catch(() => {});
    closed += 1;
    await page.waitForTimeout(500);
  }
  return closed;
}

/** Attach the episode's own bright cover to the post. No cover, no post. */
export async function setCover(page, thumbPath, check) {
  const label = basename(thumbPath);
  const m = check?.measured || {};
  const proof = `mean luma ${m.meanLuma}, range ${m.range}, sharpness ${m.sharpness ?? "n/a"}`;
  await clearEditorPopups(page);
  const candidates = [
    page.getByRole("button", { name: /Edit cover|Select cover|Upload cover|Change cover|Add cover/i }).first(),
    page.getByText(/Edit cover|Select cover|Upload cover|Change cover|Add cover/i).first(),
  ];
  let opened = false;
  for (const candidate of candidates) {
    if ((await candidate.count().catch(() => 0)) && (await candidate.isVisible().catch(() => false))) {
      await candidate.click({ timeout: 8000 }).catch(async () => {
        await candidate.click({ timeout: 8000, force: true }).catch(() => {});
      });
      opened = true;
      break;
    }
  }
  if (!opened) {
    throw new Stop("TIKTOK_COVER_CONTROL", `tiktok: no Edit/Upload cover control on the editor; refusing to post without a cover (${label})`);
  }
  await page.waitForTimeout(1200);
  await clearEditorPopups(page);
  const visibleDialogs = () => page.locator('[role="dialog"], dialog[open]').filter({ visible: true });
  const currentScope = async () => ((await visibleDialogs().count().catch(() => 0)) > 0 ? visibleDialogs().first() : page);
  let scope = await currentScope();
  const chooserOn = async (candidate, where, waitMs = 4000) => {
    if (!(await candidate.count().catch(() => 0)) || !(await candidate.isVisible().catch(() => false))) return null;
    const chooserPromise = page.waitForEvent("filechooser", { timeout: waitMs }).catch(() => null);
    await candidate.click({ timeout: 6000 }).catch(async () => {
      await candidate.click({ timeout: 6000, force: true }).catch(() => {});
    });
    const chooser = await chooserPromise;
    if (!chooser) return null;
    const took = await chooser.setFiles(thumbPath).then(() => true).catch(() => false);
    return took ? { ok: true, where, detail: `attached ${label}` } : null;
  };
  // Some builds hide the image input behind an Upload cover tab inside the dialog.
  const uploadTab = scope.getByText(/^(Upload cover|Upload|Upload image|Upload photo)$/i).filter({ visible: true }).first();
  let attached = (await chooserOn(uploadTab, "Upload cover filechooser", 1500)) || { ok: false, where: null, detail: "upload tab did not open a chooser" };
  if (!attached.ok) {
    await page.waitForTimeout(700);
    await page.waitForTimeout(300);
    scope = await currentScope();
  }
  // The image input can mount late after the cover dialog opens; poll for it.
  let triedChooser = false;
  const deadline = Date.now() + 18_000;
  while (!attached.ok && Date.now() < deadline) {
    attached = await attachImage(page, thumbPath, { allowEmptyAccept: true });
    if (attached.ok) break;
    if (!triedChooser || Date.now() > deadline - 9000) {
      scope = await currentScope();
      const chooserButton = scope
        .getByRole("button", { name: /Upload (cover|image|photo)|Choose (cover|image|file)|Select (cover|image)|Upload/i })
        .filter({ visible: true })
        .first();
      const byChooser = await chooserOn(chooserButton, "cover filechooser");
      if (byChooser) {
        attached = byChooser;
        break;
      }
      triedChooser = true;
    }
    await page.waitForTimeout(600);
  }
  if (!attached.ok) {
    throw new Stop("TIKTOK_COVER_ATTACH", `tiktok: cover control opened but no image input took ${label} (${attached.detail}); refusing to post without a cover`);
  }
  scope = await currentScope();
  const dialogs = visibleDialogs();
  await page.waitForTimeout(1500);
  // Confirm/Save must close the cover dialog before Post is allowed.
  let confirmed = false;
  const confirm = scope.getByRole("button", { name: /^(Confirm|Save|Done|Apply|OK|Confirm cover|Save cover)$/i }).filter({ visible: true }).last();
  if ((await confirm.count().catch(() => 0)) && (await confirm.isVisible().catch(() => false))) {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline && !(await confirm.isEnabled().catch(() => false))) {
      await page.waitForTimeout(500);
    }
    await confirm.click({ timeout: 8000 }).catch(() => {});
    confirmed = true;
    await page.waitForTimeout(1200);
  }
  if ((await dialogs.count().catch(() => 0)) > 0) {
    throw new Stop("TIKTOK_COVER_CONFIRM", `tiktok: cover ${label} attached via ${attached.where} but the dialog did not close (${confirmed ? "confirm clicked" : "no Confirm/Save button"}); refusing to post with an unapplied cover`);
  }
  return `cover ${label} attached via ${attached.where} (${attached.detail}; ${proof})${confirmed ? " and confirmed" : ""}`;
}

export async function upload({ page, video, meta, box, knownIds = [] }) {
  const coverCheck = assertCoverFile(meta?.thumbnail);
  // Measure the first bright frame from the delivered file for TikTok's
  // video_cover_timestamp_ms. The browser editor uses the bright image cover;
  // this measured timestamp travels in the metadata/evidence and the API path
  // sends it as video_cover_timestamp_ms.
  const coverFrame = firstBrightFrameMs(video.path);
  meta.coverTimestampMs = coverFrame.ms;
  const ledgerIds = (knownIds || []).map(String).filter(Boolean);

  // Before the upload: every video id the content manager holds right now.
  let beforeIds = [];
  let snapshotNote = "";
  try {
    beforeIds = await readContentManagerIds(page);
    snapshotNote = `content manager had ${beforeIds.length} id(s) before upload`;
  } catch (err) {
    snapshotNote = `content manager snapshot failed: ${String(err?.reason || err?.message || err).slice(0, 120)}`;
  }
  const known = new Set([...ledgerIds, ...beforeIds]);

  await open(page, STUDIO, "tiktok studio");
  await dismiss(page, 4);
  if (/\/login|signup|sign-up/i.test(page.url())) throw new Stop("SESSION_EXPIRED", `the studio sent the page to ${page.url()}`);

  const drafts = await clearDrafts(page);
  await dismiss(page, 2);
  const ready = await waitUploadScreen(page, 120_000);
  if (!ready) {
    const body = (await page.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 200);
    throw new Retry("UPLOAD_PAGE_LATE", `tiktok: upload page did not show Select video after clearing ${drafts} draft(s); page ${page.url()}; page says: ${body}`);
  }

  const attached = await putFile(page, video.path);
  if (!attached) {
    const framesWithInputs = [];
    for (const frame of page.frames()) {
      const n = await frame.locator('input[type="file"]').count().catch(() => 0);
      framesWithInputs.push(`${frame.url() || "(frame)"}=${n}`);
    }
    const body = (await page.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 220);
    throw new Retry("FILE_INPUT_NOT_FOUND", `tiktok: no file input took the buffer; file inputs [${framesWithInputs.join(" ; ")}]; page ${page.url()}; page says "${body}"; ${await fieldLine(page)}`);
  }

  const editor = await waitEditor(page, 180_000);
  if (!editor) {
    const body = (await page.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 240);
    throw new Retry("EDITOR_LATE", `tiktok: no Uploaded state 180 s after ${attached.how}; page says: ${body}`);
  }
  // No dialog sweep here: its button list holds "Discard", which is the editor's own button.
  await waitDone(page, { timeout: 10 * 60_000, quiet: 10_000 }).catch(() => {});
  const coverNote = await setCover(page, meta.thumbnail, coverCheck);
  const timestampNote = `video_cover_timestamp_ms ${coverFrame.ms} (first bright frame at ${coverFrame.at}s measured from ${basename(video.path)}; mean luma ${coverFrame.stats.yAvg}, variance ${coverFrame.stats.variance})`;

  const hashtagList = (meta.hashtags?.length ? meta.hashtags : (meta.tags || []).map((tag) => `#${String(tag).replace(/^#/, "").replace(/\s+/g, "")}`))
    .map((tag) => {
      const clean = String(tag).replace(/^#/, "").replace(/[^A-Za-z0-9]/g, "");
      return clean ? `#${clean}` : "";
    })
    .filter(Boolean);
  const hashtags = hashtagList.join(" ");
  const baseText = meta.caption || [meta.title, meta.description].filter(Boolean).join("\n");
  const caption = String(
    meta.caption || [meta.title, meta.description, ...(hashtagList.length && !String(meta.description || "").includes(hashtagList[0]) ? [hashtags] : [])].filter(Boolean).join("\n"),
  ).slice(0, 2200);
  const captionWithoutTags = (hashtags ? caption.replace(hashtags, "").replace(/\n{3,}/g, "\n\n") : caption).slice(0, 2200);
  const typed = await fillCaption(page, caption, captionWithoutTags);
  if (!typed.ok) {
    const value = String(typed.value || "");
    throw new Stop(
      "CAPTION_FIELD",
      `tiktok: caption field has ${value.length} char(s), wanted ${typed.wantedLength} (${typed.reason}); field value "${value.slice(0, 160)}"; ${typed.attempts?.map((a) => `try ${a.try}:${a.ok ? "ok" : "miss"}:${a.length}`).join(", ")}; ${editor}; ${await fieldLine(page)}`,
    );
  }

  // Wait for the visible Post button to be enabled, then press it exactly once.
  let postButton = null;
  for (const label of ["Post", "Veröffentlichen", "Publish", "Beitrag veröffentlichen"]) {
    const candidate = page.getByRole("button", { name: label, exact: true }).filter({ visible: true }).first();
    if ((await candidate.count().catch(() => 0)) && (await candidate.isVisible().catch(() => false))) {
      postButton = candidate;
      break;
    }
  }
  if (!postButton) throw new Retry("SUBMIT_NOT_FOUND", `tiktok: no visible Post button; ${await fieldLine(page)}`);
  const enableDeadline = Date.now() + 120_000;
  while (Date.now() < enableDeadline && !(await postButton.isEnabled().catch(() => false))) {
    await page.waitForTimeout(2000);
  }
  await postButton.scrollIntoViewIfNeeded().catch(() => {});
  box.submitted = true;
  await postButton.click({ timeout: 30_000 }).catch(() => {});
  await page.waitForTimeout(5000);
  const studioAfter = (await page.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 500);

  // Read the id back by identity: only a numeric id that is NEW against the
  // ledger and the pre-upload content-manager snapshot is accepted.
  const waitMs = Number(process.env.TIKTOK_WAIT_MS || 5 * 60_000);
  const started = Date.now();
  let fresh = [];
  let links = new Map();
  let lastReload = 0;
  await page.waitForTimeout(5000);
  while (Date.now() - started < waitMs) {
    links = await collectVideoLinks(page);
    fresh = pickNewIds([...known], [...links.keys()]);
    if (fresh.length) break;

    if (!/tiktokstudio\/content/i.test(page.url())) {
      await open(page, CONTENT, "tiktok content manager").catch(() => {});
      await dismiss(page, 2);
      lastReload = Date.now();
    } else {
      await page.waitForTimeout(5000);
      if (Date.now() - lastReload > 20000) {
        await page.reload({ waitUntil: "domcontentloaded" }).catch(() => {});
        await dismiss(page, 2);
        lastReload = Date.now();
      }
    }
    await page.waitForTimeout(2000);
  }

  if (!fresh.length) {
    const body = (await page.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 400);
    throw new Stop(
      "NO_NEW_ID",
      `tiktok: no new video id appeared in ${Math.round(waitMs / 1000)} s; ${known.size} known id(s) excluded (ledger ${ledgerIds.length} + snapshot ${beforeIds.length}); studio after Post said "${studioAfter.slice(0, 220)}"; page ${page.url()}; page said "${body.slice(0, 220)}"; ${await fieldLine(page)}`,
    );
  }

  const id = newestTikTokId(fresh);
  if (known.has(id)) throw new Stop("NO_NEW_ID", `tiktok: newest id ${id} is already known (ledger or snapshot); refusing to print an old link`);
  const url = links.get(id) || `https://www.tiktok.com/@coderedengine/video/${id}`;
  const body = await page.locator("body").innerText().catch(() => "");
  const state = /review|überprüfung|prüfung|in bearbeitung/i.test(body) ? "in_review" : "public";
  return {
    id,
    url,
    state,
    readBack: true,
    evidence: `new video id ${id} (chosen newest of ${fresh.length} new id(s) by id time) on the content manager; ${known.size} old id(s) excluded (${snapshotNote}, ledger ${ledgerIds.length}); caption ${typed.value.length}/${typed.wantedLength} chars via ${typed.via}; ${coverNote}; ${timestampNote}; ${attached.how}; drafts cleared ${drafts}; ${state === "in_review" ? "account still shows it in review" : "listed"}`,
  };
}
