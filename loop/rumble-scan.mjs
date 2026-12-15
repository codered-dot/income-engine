/**
 * Read-only walk over Rumble Studio after sign-in. Opens the Studio home and
 * tries the two upload controls (the dashboard "Upload video" button and the
 * Create menu -> "Upload Video" row). It never attaches a file, never presses
 * a publish/submit control and uploads nothing. The result is written to
 * loop/shots/rumble-studio-scan.json.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SHOT_DIR, open, withPlatform } from "./browser/session.mjs";
import { dismiss } from "./browser/forms.mjs";

const TARGET = "https://studio.rumble.com/";
const UPLOAD_URL = "https://studio.rumble.com/home/upload?ref=rumble";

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
    name: el.getAttribute("name") || "",
    id: el.getAttribute("id") || "",
    placeholder: el.getAttribute("placeholder") || "",
    aria: el.getAttribute("aria-label") || "",
    visible: seen(el),
  }));
  const fileInputs = [...document.querySelectorAll("input[type='file']")].map((el) => ({
    accept: el.getAttribute("accept") || "",
    name: el.getAttribute("name") || "",
    id: el.getAttribute("id") || "",
    aria: el.getAttribute("aria-label") || "",
    visible: seen(el),
  }));
  const menuItems = [
    ...document.querySelectorAll(
      "[role='menuitem'], [role='menuitemradio'], [role='option'], [data-sentry-component='CINavHeaderCreateMenuRow']",
    ),
  ].map((el) => ({
    text: flat(el).slice(0, 300),
    role: el.getAttribute("role") || "",
    visible: seen(el),
  }));
  const dialogs = [...document.querySelectorAll("[role='dialog'], dialog")].map((el) => ({
    text: flat(el).slice(0, 2000),
    aria: el.getAttribute("aria-label") || "",
    visible: seen(el),
  }));
  const text = String(document.body?.innerText || document.body?.textContent || "")
    .replace(/\s+/g, " ")
    .trim();
  return {
    url: location.href,
    title: document.title,
    text: text.slice(0, 4000),
    links: links.filter((x) => x.visible || /upload|create|video/i.test(`${x.text} ${x.href}`)).slice(0, 120),
    buttons: buttons.filter((x) => x.visible || /upload|create|verify/i.test(`${x.text} ${x.aria}`)).slice(0, 80),
    inputs,
    fileInputs,
    menuItems,
    dialogs,
  };
}

async function snap(page, label) {
  const frames = [];
  for (const frame of page.frames()) {
    if (frame === page.mainFrame()) continue;
    frames.push({ url: frame.url(), data: await frame.evaluate(grab).catch(() => null) });
  }
  return {
    label,
    at: new Date().toISOString(),
    url: page.url(),
    title: await page.title().catch(() => ""),
    data: await page.evaluate(grab).catch(() => null),
    frames,
  };
}

async function clickVisible(page, factories) {
  for (const make of factories) {
    const locator = make();
    const count = Math.min(await locator.count().catch(() => 0), 8);
    for (let i = 0; i < count; i += 1) {
      const item = locator.nth(i);
      if (!(await item.isVisible().catch(() => false))) continue;
      await item.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => {});
      await item.click({ timeout: 8000 }).catch(async () => {
        await item.click({ force: true, timeout: 5000 }).catch(() => {});
      });
      return { clicked: true, count, index: i };
    }
  }
  return { clicked: false };
}

await withPlatform(
  "rumble",
  async (page) => {
    let fileChooserEvents = 0;
    const httpFailures = [];
    const consoleErrors = [];
    page.on("filechooser", () => {
      fileChooserEvents += 1;
    });
    page.on("pageerror", (err) => consoleErrors.push(String(err).slice(0, 240)));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text().slice(0, 240));
    });
    page.on("response", (res) => {
      if (res.status() < 400 || httpFailures.length >= 25) return;
      try {
        const u = new URL(res.url());
        if (!/(^|\.)rumble\.com$/i.test(u.hostname)) return;
        httpFailures.push({ status: res.status(), method: res.request().method(), path: u.pathname });
      } catch {}
    });

    await open(page, TARGET, "rumble studio root");
    await dismiss(page, 4);
    await page.waitForTimeout(4000);
    const home = await snap(page, "home");

    const dashboardClick = await clickVisible(page, [
      () => page.getByRole("button", { name: /^Upload video$/i }),
      () => page.locator("button:has-text('Upload video')"),
      () => page.getByText(/^Upload video$/i),
    ]);
    await page.waitForTimeout(7000);
    await dismiss(page, 2);
    const dashboardUpload = await snap(page, "dashboard upload button");
    const choosersAfterDashboard = fileChooserEvents;

    await open(page, TARGET, "rumble studio home reset");
    await dismiss(page, 4);
    await page.waitForTimeout(4000);

    const createClick = await clickVisible(page, [
      () => page.getByRole("button", { name: "Create", exact: true }),
      () => page.locator("button[aria-label='Create']"),
      () => page.getByText(/^Create$/),
    ]);
    await page.waitForTimeout(1500);
    const createMenu = await snap(page, "create menu");

    const menuClick = await clickVisible(page, [
      () => page.getByText(/^Upload Video$/),
      () => page.locator("[role='menuitem']:has-text('Upload Video')"),
      () => page.locator("[data-sentry-component='CINavHeaderCreateMenuRow']:has-text('Upload Video')"),
      () => page.getByText(/Upload Video/i),
    ]);
    await page.waitForTimeout(7000);
    const createUpload = await snap(page, "create menu upload video");
    const choosersAfterCreate = fileChooserEvents;

    await open(page, UPLOAD_URL, "rumble studio upload url");
    await dismiss(page, 3);
    await page.waitForTimeout(5000);
    const directUploadUrl = await snap(page, "direct upload url");

    const frames = [];
    for (const frame of page.frames()) {
      if (frame === page.mainFrame()) continue;
      frames.push({ url: frame.url(), data: await frame.evaluate(grab).catch(() => null) });
    }

    const scan = {
      at: new Date().toISOString(),
      target: TARGET,
      finalUrl: home.url,
      title: home.title,
      main: home.data,
      steps: {
        home,
        dashboardUpload: { ...dashboardUpload, click: dashboardClick, fileChooserEvents: choosersAfterDashboard },
        createMenu: { ...createMenu, click: createClick },
        createUpload: { ...createUpload, click: menuClick, fileChooserEvents: choosersAfterCreate },
        directUploadUrl,
      },
      fileChooserEvents,
      httpFailures,
      consoleErrors: consoleErrors.slice(0, 20),
      frames,
    };
    mkdirSync(SHOT_DIR, { recursive: true });
    const file = join(SHOT_DIR, "rumble-studio-scan.json");
    writeFileSync(file, `${JSON.stringify(scan, null, 2)}\n`);
    console.log(JSON.stringify({ file, finalUrl: scan.finalUrl, title: scan.title }));
    for (const key of Object.keys(scan.steps)) {
      const s = scan.steps[key];
      console.log(JSON.stringify({
        step: key,
        url: s.url,
        click: s.click || null,
        fileChooserEvents: s.fileChooserEvents ?? null,
        fileInputs: s.data?.fileInputs?.length ?? null,
        visibleFileInputs: (s.data?.fileInputs || []).filter((x) => x.visible).length,
        dialogs: (s.data?.dialogs || []).filter((x) => x.visible).length,
        text: String(s.data?.text || "").slice(0, 300),
      }));
    }
  },
  { attempts: 1, box: {} },
);
