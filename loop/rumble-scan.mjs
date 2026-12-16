/**
 * Read-only Rumble Studio content audit.
 *
 * Opens the signed-in Studio content page with the Rumble cookie session and
 * records what the channel really has: page text, video links, rows and the
 * result of a search for "Hollow Knight". It never opens a file chooser,
 * never presses a publish control and uploads nothing. The result is written
 * to loop/shots/rumble-studio-scan.json.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SHOT_DIR, open, withPlatform } from "./browser/session.mjs";
import { dismiss } from "./browser/forms.mjs";

const CONTENT_URL = "https://studio.rumble.com/content";

function grab() {
  const flat = (node) => String(node.innerText || node.textContent || "").replace(/\s+/g, " ").trim();
  const seen = (el) => {
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };
  const links = [...document.querySelectorAll("a[href]")].map((el) => ({
    text: flat(el).slice(0, 200),
    href: el.href || "",
    aria: el.getAttribute("aria-label") || "",
    visible: seen(el),
  }));
  const buttons = [...document.querySelectorAll("button, [role='button'], input[type='submit'], input[type='button']")].map((el) => ({
    text: (flat(el) || el.value || "").slice(0, 160),
    aria: el.getAttribute("aria-label") || "",
    visible: seen(el),
    disabled: Boolean(el.disabled) || el.getAttribute("aria-disabled") === "true",
  }));
  const inputs = [...document.querySelectorAll("input, textarea, select")].map((el) => ({
    tag: el.tagName.toLowerCase(),
    type: el.getAttribute("type") || "",
    placeholder: el.getAttribute("placeholder") || "",
    aria: el.getAttribute("aria-label") || "",
    name: el.getAttribute("name") || "",
    id: el.getAttribute("id") || "",
    value: el.tagName === "SELECT" ? "" : String(el.value || "").slice(0, 120),
    visible: seen(el),
  }));
  const text = String(document.body?.innerText || document.body?.textContent || "").replace(/\s+/g, " ").trim();
  return {
    url: location.href,
    title: document.title,
    text: text.slice(0, 16000),
    links: links.filter((x) => x.visible || /video|content|hollow/i.test(`${x.text} ${x.href}`)).slice(0, 200),
    buttons: buttons.filter((x) => x.visible || /search|video/i.test(`${x.text} ${x.aria}`)).slice(0, 80),
    inputs,
  };
}

async function snap(page, label) {
  return {
    label,
    at: new Date().toISOString(),
    url: page.url(),
    title: await page.title().catch(() => ""),
    data: await page.evaluate(grab).catch((err) => ({ error: String(err?.message || err).slice(0, 300) })),
  };
}

async function findSearchInput(page) {
  const selectors = [
    "input[placeholder*='Search' i]",
    "input[type='search']",
    "input[aria-label*='Search' i]",
    "input[placeholder*='Title' i]",
  ];
  for (const selector of selectors) {
    const loc = page.locator(selector).first();
    if (await loc.count().catch(() => 0)) return { loc, selector };
  }
  const searchButton = page.getByRole("button", { name: /Search your videos|Search/i }).first();
  if (await searchButton.count().catch(() => 0)) {
    searchButton.click({ timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(1500);
    for (const selector of selectors) {
      const loc = page.locator(selector).first();
      if (await loc.count().catch(() => 0)) return { loc, selector };
    }
  }
  return null;
}

await withPlatform(
  "rumble",
  async (page) => {
    await open(page, CONTENT_URL, "rumble studio content");
    await dismiss(page, 3);
    await page.waitForTimeout(6000);
    const before = await snap(page, "content before search");

    let search = { attempted: false };
    const found = await findSearchInput(page);
    if (found) {
      search = { attempted: true, selector: found.selector };
      try {
        await found.loc.click({ timeout: 8000 });
        await found.loc.fill("Hollow Knight", { timeout: 8000 });
        await found.loc.press("Enter", { timeout: 8000 });
        search.filled = "Hollow Knight";
        await page.waitForTimeout(7000);
        search.url = page.url();
      } catch (err) {
        search.error = String(err?.message || err).slice(0, 300);
      }
    } else {
      search.reason = "no search input found on the content page";
    }
    const after = await snap(page, "content after search");

    const scan = {
      at: new Date().toISOString(),
      mode: "read-only content audit; no upload, no file chooser, no publish control",
      target: CONTENT_URL,
      finalUrl: before.url,
      title: before.title,
      contentAudit: { search, before, after },
    };
    mkdirSync(SHOT_DIR, { recursive: true });
    const file = join(SHOT_DIR, "rumble-studio-scan.json");
    writeFileSync(file, `${JSON.stringify(scan, null, 2)}\n`);
    console.log(JSON.stringify({ file, finalUrl: scan.finalUrl, title: scan.title, search }));
    console.log(`beforeText ${String(before.data?.text || "").slice(0, 4000)}`);
    console.log(`afterText ${String(after.data?.text || "").slice(0, 4000)}`);
    return { scan };
  },
  { attempts: 1, box: {} },
);
