/**
 * The ordinary form work: close the banner, fill the field that came late,
 * attach the file, wait for the upload to stop, read the address back.
 *
 * Every helper waits instead of failing on the first look, because a platform
 * on a slow day renders its fields after the page says it is ready.
 */
import { Retry, Stop, captchaPage } from "./session.mjs";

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

/** Close cookie banners, welcome modals and "what is new" popups, without failing. */
export async function dismiss(page, rounds = 3) {
  const names = [
    "Accept all", "Accept All", "Accept", "I agree", "Agree", "Got it", "OK", "Ok", "Okay", "Allow all",
    "Alle akzeptieren", "Akzeptieren", "Verstanden", "Zustimmen", "Einverstanden", "Schließen", "Abbrechen",
    "Cancel", "Close", "No thanks", "Not now", "Maybe later", "Dismiss", "Continue", "Skip",
  ];
  let closed = 0;
  for (let round = 0; round < rounds; round += 1) {
    let any = 0;
    for (const name of names) {
      const button = page.getByRole("button", { name, exact: true }).first();
      if (!(await button.count().catch(() => 0))) continue;
      if (!(await button.isVisible().catch(() => false))) continue;
      await button.click({ timeout: 3000 }).catch(() => {});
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
    if (!any) break;
    await page.waitForTimeout(600);
  }
  return closed;
}

/** Fill a text box found by label, placeholder, name or id. */
export async function fillText(page, names, value, { timeout = 20_000 } = {}) {
  const text = String(value);
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    for (const name of names) {
      for (const locator of [
        page.getByLabel(name, { exact: false }).first(),
        page.getByPlaceholder(name, { exact: false }).first(),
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

/**
 * Attach the file. A drop zone often hides its input, so a hidden input is used
 * on purpose: it is the input the page itself uses. The input must then hold the
 * file: a click that opens a picker and takes nothing is not an upload.
 */
export async function attach(page, filePath, { timeout = 30_000, selectors = [] } = {}) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    for (const selector of [...selectors, 'input[type="file"]']) {
      const inputs = page.locator(selector);
      const count = await inputs.count().catch(() => 0);
      for (let i = 0; i < count; i += 1) {
        const input = inputs.nth(i);
        const accept = (await input.getAttribute("accept").catch(() => "")) || "";
        if (accept && !/video|\*|mp4|\./i.test(accept)) continue;
        const took = await input
          .setInputFiles(filePath, { timeout: 10_000 })
          .then(() => true)
          .catch(() => false);
        if (!took) continue;
        const held = await input.evaluate((element) => (element.files ? element.files.length : 0)).catch(() => 0);
        if (held > 0) return { selector, files: held };
      }
    }
    await page.waitForTimeout(700);
  }
  throw new Retry("FILE_INPUT_NOT_FOUND", `no file input took ${filePath}`);
}

/** Wait until the page stops saying it is uploading. */
export async function waitDone(page, { timeout = 15 * 60_000, quiet = 25_000 } = {}) {
  const busy = /uploading|processing|verarbeitung|hochladen|wird hochgeladen|wird verarbeitet|transferring|optimizing|bearbeitung|preparing/i;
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

/**
 * Read the public URL the platform gave the video. The page address is tried
 * first, then every link, then the text, because a site can show the address
 * before it redirects to it.
 */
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
    if (/published|veröffentlicht|live|processing|fertig|hochgeladen/i.test(String(body))) {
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
