/**
 * One pass over Rumble Studio after sign-in. Opens https://studio.rumble.com/
 * and writes every link and button on the page (and in every frame) to
 * loop/shots/rumble-studio-scan.json. It uploads nothing and presses nothing.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SHOT_DIR, open, withPlatform } from "./browser/session.mjs";
import { dismiss } from "./browser/forms.mjs";

const TARGET = "https://studio.rumble.com/";

function grab() {
  const flat = (node) => String(node.innerText || node.textContent || "").replace(/\s+/g, " ").trim();
  const seen = (el) => {
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };
  const links = [...document.querySelectorAll("a[href]")].map((el) => ({
    text: flat(el).slice(0, 160),
    href: el.href || "",
    aria: el.getAttribute("aria-label") || "",
    visible: seen(el),
  }));
  const buttons = [...document.querySelectorAll("button, [role='button'], input[type='submit'], input[type='button']")].map((el) => ({
    text: (flat(el) || el.value || "").slice(0, 160),
    aria: el.getAttribute("aria-label") || "",
    type: el.getAttribute("type") || "",
    disabled: Boolean(el.disabled) || el.getAttribute("aria-disabled") === "true",
    visible: seen(el),
  }));
  const inputs = [...document.querySelectorAll("input, textarea, select")].map((el) => ({
    tag: el.tagName.toLowerCase(),
    type: el.getAttribute("type") || "",
    accept: el.getAttribute("accept") || "",
    placeholder: el.getAttribute("placeholder") || "",
    aria: el.getAttribute("aria-label") || "",
    visible: seen(el),
  }));
  return {
    url: location.href,
    title: document.title,
    text: String(document.body?.innerText || "").replace(/\s+/g, " ").slice(0, 1500),
    links,
    buttons,
    inputs,
  };
}

await withPlatform(
  "rumble",
  async (page) => {
    await open(page, TARGET, "rumble studio root");
    await dismiss(page, 4);
    await page.waitForTimeout(4000);
    const pages = [];
    pages.push(await page.evaluate(grab).catch(() => null));
    const frames = [];
    for (const frame of page.frames()) {
      if (frame === page.mainFrame()) continue;
      frames.push({
        url: frame.url(),
        data: await frame.evaluate(grab).catch(() => null),
      });
    }
    const scan = {
      at: new Date().toISOString(),
      target: TARGET,
      finalUrl: page.url(),
      title: await page.title().catch(() => ""),
      main: pages[0],
      frames,
    };
    mkdirSync(SHOT_DIR, { recursive: true });
    const file = join(SHOT_DIR, "rumble-studio-scan.json");
    writeFileSync(file, `${JSON.stringify(scan, null, 2)}\n`);
    console.log(JSON.stringify({ file, finalUrl: scan.finalUrl, title: scan.title, links: scan.main?.links?.length, buttons: scan.main?.buttons?.length, inputs: scan.main?.inputs?.length }));
    console.log(JSON.stringify(scan.main));
  },
  { attempts: 1, box: {} },
);
