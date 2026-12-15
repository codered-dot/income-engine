/**
 * Rumble. No upload token is issued to us, so the only path is the signed-in
 * browser at upload.php.
 *
 * The two consent boxes sit at the BOTTOM of the upload form, below the
 * description, not near Submit. They are not visible checkboxes: each is a
 * styled label over a hidden input, so the label text is clicked and the hidden
 * input's own checked state is read back. Submit stays disabled until both are
 * ticked, so the button's disabled attribute is read before and after, and a
 * picture is taken of both states.
 */
import { open, Retry, Stop, scene } from "./session.mjs";
import { attach, click, dismiss, fieldLine, fillFirstField, fillText, hasFileInput, readBackUrl, waitDone, waitFileInput } from "./forms.mjs";

export const name = "rumble";
export const transport = "browser";
export const needs = ["RUMBLE_COOKIES"];

const UPLOAD = "https://rumble.com/upload.php";
const VIDEO_URL = /https?:\/\/(?:www\.)?rumble\.com\/(?:shorts\/)?v[a-z0-9]{5,}-[a-z0-9-]+\.html/gi;
const CONSENT_WORDS = /own the rights|i own|rights to|licen[cs]e|exclusive|i agree|terms|copyright|not infringe|my own/i;

/** Every checkbox on the page, hidden or not, with the page's own checked state. */
async function boxes(page) {
  return page
    .evaluate(() =>
      [...document.querySelectorAll('input[type="checkbox"]')].map((el, index) => {
        const flat = (node) => String(node.innerText || node.textContent || "").trim().replace(/\s+/g, " ");
        const label =
          el.labels && el.labels[0]
            ? flat(el.labels[0])
            : el.closest("label")
              ? flat(el.closest("label"))
              : "";
        const rect = el.getBoundingClientRect();
        return {
          index,
          id: el.id || "",
          name: el.name || "",
          checked: Boolean(el.checked),
          label: label.slice(0, 140),
          visible: rect.width > 0 && rect.height > 0,
        };
      }),
    )
    .catch(() => []);
}

/** The Submit control, in the shapes Rumble has used. */
async function submitState(page) {
  const candidates = [
    page.locator('button[type="submit"], input[type="submit"]').first(),
    page.getByRole("button", { name: /^(upload|publish|submit|save|hochladen|veröffentlichen)$/i }).first(),
    page.locator("button:has-text('Upload'), button:has-text('Publish')").first(),
  ];
  for (const candidate of candidates) {
    if (!(await candidate.count().catch(() => 0))) continue;
    const state = await candidate
      .evaluate((el) => ({
        text: String(el.innerText || el.value || "").trim().slice(0, 40),
        disabled: Boolean(el.disabled),
        aria: el.getAttribute("aria-disabled"),
      }))
      .catch(() => null);
    if (!state) continue;
    return { locator: candidate, dead: state.disabled || state.aria === "true", ...state };
  }
  return null;
}

/** Click the visible label that belongs to one styled box, then read the page's state. */
async function tickByLabel(page, info) {
  const label = info.label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").slice(0, 60);
  const byText = label ? page.locator("label").filter({ hasText: new RegExp(label, "i") }).first() : null;
  const byFor = info.id ? page.locator(`label[for="${info.id}"]`).first() : null;
  const tries = [];
  if (byFor) tries.push(byFor);
  if (byText) tries.push(byText);
  tries.push(page.locator('input[type="checkbox"]').nth(info.index).locator("xpath=ancestor::label[1]"));
  for (const target of tries) {
    if (!(await target.count().catch(() => 0))) continue;
    if (!(await target.isVisible().catch(() => false))) continue;
    await target.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
    await target.click({ timeout: 8000 }).catch(async () => {
      await target.click({ timeout: 5000, force: true }).catch(() => {});
    });
    return "label";
  }
  // Last resort: the input itself. force skips the hidden-element check, but the
  // checked state is still the page's own state, read back below.
  await page
    .locator('input[type="checkbox"]')
    .nth(info.index)
    .check({ force: true, timeout: 5000 })
    .catch(() => {});
  return "input";
}

export async function upload({ page, video, meta, box }) {
  await open(page, UPLOAD, "rumble upload");
  await dismiss(page, 3);
  if (!(await waitFileInput(page, { timeout: 30_000 }))) {
    throw new Stop("SESSION_EXPIRED", "upload.php shows no file field: the cookie is no longer signed in");
  }
  await attach(page, video.path);

  await fillText(page, ["Title", "Video title", "title"], meta.title).catch(async () => {
    // The title box can be named only by its own placeholder.
    await fillFirstField(page, meta.title, { skip: ["tag"] });
  });
  const description = page.locator('textarea[name="description"], textarea#description, textarea').first();
  if (await description.count().catch(() => 0)) {
    await description.fill(String(meta.description || "").slice(0, 5000)).catch(() => {});
  }
  await fillText(page, ["Tags", "tags"], (meta.tags || []).slice(0, 12).join(", ")).catch(() => {});

  // Category: a select, when the page has one.
  const select = page.locator("select").first();
  if (await select.count().catch(() => 0)) {
    const wanted = meta.rumbleCategory || meta.category || "Gaming";
    await select.selectOption({ label: wanted }).catch(async () => {
      const options = await select.locator("option").allTextContents().catch(() => []);
      const near = options.find((text) => new RegExp(wanted, "i").test(text));
      if (near) await select.selectOption({ label: near }).catch(() => {});
    });
  }

  // Non-exclusive licence: the account keeps the rights to the same file.
  await click(page, ["Non-exclusive", "Nicht exklusiv", "Non exclusive"], { timeout: 5000 });
  await waitDone(page, { timeout: 12 * 60_000, quiet: 20_000 });

  // The consent boxes are below the description, at the bottom of the form.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)).catch(() => {});
  await page.waitForTimeout(500);
  const before = await scene(page, "rumble-consent-before");
  const submitBefore = await submitState(page);

  for (let pass = 0; pass < 3; pass += 1) {
    const list = await boxes(page);
    const wanted = list.filter((info) => CONSENT_WORDS.test(info.label));
    const targets = (wanted.length ? wanted : list).filter((info) => !info.checked);
    if (!targets.length) break;
    for (const info of targets) {
      await tickByLabel(page, info);
      await page.waitForTimeout(250);
    }
    // Stop as soon as Submit itself is alive: that is the page saying yes.
    const now = await submitState(page);
    if (now && !now.dead) break;
  }

  const after = await scene(page, "rumble-consent-after");
  const submitAfter = await submitState(page);
  const list = await boxes(page);
  const ticked = list.filter((info) => info.checked);
  const unticked = list.filter((info) => !info.checked);
  const marked = `consent: ${ticked.length}/${list.length} checked; Submit disabled ${submitBefore ? submitBefore.dead : "?"} -> ${submitAfter ? submitAfter.dead : "?"}; shots ${before.shot} ${after.shot}`;

  if (!submitAfter) throw new Retry("SUBMIT_NOT_FOUND", `no Submit control; ${marked}`);
  if (submitAfter.dead) {
    throw new Retry(
      "CONSENT_BOXES",
      `Submit still disabled; ${marked}; boxes ${JSON.stringify(list.map((info) => ({ label: info.label.slice(0, 50), checked: info.checked, visible: info.visible })))}; unticked ${unticked.length}; ${await fieldLine(page)}`,
    );
  }

  // Submit is only pressed once. The flag tells withPlatform not to try again.
  box.submitted = true;
  await submitAfter.locator.click({ timeout: 30_000 }).catch(async () => {
    await submitAfter.locator.click({ force: true, timeout: 10_000 });
  });

  await page.waitForLoadState("domcontentloaded", { timeout: 60_000 }).catch(() => {});
  const url = await readBackUrl(page, [VIDEO_URL], { timeout: 6 * 60_000 });

  return {
    id: (url.match(/v[a-z0-9]{5,}/i) || [""])[0],
    url,
    state: "published",
    evidence: `upload.php went to ${url}; ${marked}`,
  };
}
