/**
 * Failure diagnostics and attach fixes around the platform modules.
 *
 * Dailymotion: the partner module stops when its banner says "upload failed".
 * This wrapper clicks the banner's own "See details" link, reads the exact
 * text, and records the network answer (method, status and response body)
 * before rethrowing the same stop/retry with that evidence.
 *
 * TikTok: its upload page keeps the real control behind a file chooser. This
 * wrapper polls the studio page's own readiness, makes the chooser's setFiles
 * use the local file path (never a large in-memory copy), and records the page
 * state at the moment an attach still fails.
 */
import { open as openFile } from "node:fs/promises";
import { basename } from "node:path";
import { Retry, Stop, networkLines, scene, watchNetwork } from "./session.mjs";

const flatText = (value) => String(value || "").replace(/\s+/g, " ").trim();

function changedPart(before, after) {
  let prefix = 0;
  const maxPrefix = Math.min(before.length, after.length);
  while (prefix < maxPrefix && before[prefix] === after[prefix]) prefix += 1;
  let suffix = 0;
  while (
    suffix < before.length - prefix &&
    suffix < after.length - prefix &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  ) {
    suffix += 1;
  }
  return after.slice(prefix, after.length - suffix).trim();
}

async function clickSeeDetails(page) {
  const patterns = [/see details/i, /details anzeigen/i, /voir les d[ée]tails/i, /show details/i, /view details/i];
  for (const pattern of patterns) {
    for (const role of ["link", "button"]) {
      const target = page.getByRole(role, { name: pattern }).filter({ visible: true }).first();
      if (!(await target.count().catch(() => 0))) continue;
      if (!(await target.isVisible().catch(() => false))) continue;
      await target.scrollIntoViewIfNeeded().catch(() => {});
      await target.click({ timeout: 8000 }).catch(async () => {
        await target.click({ timeout: 5000, force: true }).catch(() => {});
      });
      return true;
    }
  }
  const textTarget = page.getByText(/see details/i).filter({ visible: true }).first();
  if ((await textTarget.count().catch(() => 0)) && (await textTarget.isVisible().catch(() => false))) {
    await textTarget.scrollIntoViewIfNeeded().catch(() => {});
    await textTarget.click({ timeout: 8000 }).catch(async () => {
      await textTarget.click({ timeout: 5000, force: true }).catch(() => {});
    });
    return true;
  }
  return false;
}

const DETAIL_SELECTOR =
  '[role="dialog"], [role="alert"], [role="alertdialog"], [role="tooltip"], [class*="modal" i], [class*="Modal"], [class*="popover" i], [class*="Popover"], [class*="toast" i], [class*="Toast"], [class*="notification" i], [class*="Notification"], [class*="drawer" i], [class*="Drawer"]';

async function readDetailsText(page, beforeText) {
  const deadline = Date.now() + 10_000;
  let best = "";
  while (Date.now() < deadline) {
    const overlays = [];
    const nodes = page.locator(DETAIL_SELECTOR).filter({ visible: true });
    const count = Math.min(await nodes.count().catch(() => 0), 24);
    for (let i = 0; i < count; i += 1) {
      const text = flatText(await nodes.nth(i).innerText().catch(() => ""));
      if (text.length > 12 && text.length <= 2500) overlays.push(text);
    }
    const newOverlay = overlays
      .filter((text) => !beforeText.includes(text.slice(0, 80)))
      .sort((a, b) => a.length - b.length)[0];
    if (newOverlay) return newOverlay;
    const bodyAfter = flatText(await page.locator("body").innerText().catch(() => ""));
    if (bodyAfter !== beforeText) {
      const added = changedPart(beforeText, bodyAfter);
      if (added && added.length > 4) best = added.slice(0, 1500);
    }
    if (best) {
      await page.waitForTimeout(700);
      const settled = flatText(await page.locator("body").innerText().catch(() => ""));
      const more = changedPart(beforeText, settled);
      if (more && more.length > 4) best = more.slice(0, 1500);
      break;
    }
    await page.waitForTimeout(400);
  }
  if (best) return best;
  const after = flatText(await page.locator("body").innerText().catch(() => ""));
  return after === beforeText ? "" : after.slice(0, 1500);
}

/** File facts checked before the upload: size, length, container and codecs. */
async function mp4Facts(filePath, expectedBytes, seconds) {
  const facts = {
    path: filePath,
    bytes: null,
    expectedBytes: Number(expectedBytes || 0) || null,
    seconds: Number(seconds || 0) || null,
    readable: false,
    ftyp: "",
    atoms: [],
    codecs: [],
  };
  let handle = null;
  try {
    handle = await openFile(filePath, "r");
    const info = await handle.stat();
    facts.bytes = info.size;
    facts.readable = true;
    const head = Buffer.alloc(16);
    const first = await handle.read(head, 0, 16, 0);
    if (first.bytesRead >= 12 && head.toString("ascii", 4, 8) === "ftyp") {
      facts.ftyp = head.toString("ascii", 8, 12).trim();
    }
    let offset = 0;
    for (let i = 0; i < 24 && offset + 8 <= info.size; i += 1) {
      const header = Buffer.alloc(16);
      const got = await handle.read(header, 0, 16, offset);
      if (got.bytesRead < 8) break;
      let size = header.readUInt32BE(0);
      const type = header.toString("ascii", 4, 8);
      let headerSize = 8;
      if (size === 0) {
        size = info.size - offset;
      } else if (size === 1) {
        if (got.bytesRead < 16) break;
        size = Number(header.readBigUInt64BE(8));
        headerSize = 16;
      }
      if (!/^[\x20-\x7e]{4}$/.test(type) || size < 8) break;
      facts.atoms.push(type);
      if (type === "moov" && size <= 4 * 1024 * 1024) {
        const moov = Buffer.alloc(size - headerSize);
        await handle.read(moov, 0, moov.length, offset + headerSize);
        for (const code of ["avc1", "avc3", "hvc1", "hev1", "vp09", "av01", "mp4a", "mp4v"]) {
          if (moov.includes(Buffer.from(code, "ascii")) && !facts.codecs.includes(code)) facts.codecs.push(code);
        }
      }
      offset += size;
    }
  } catch (err) {
    facts.error = String(err?.message || err).slice(0, 160);
  } finally {
    await handle?.close().catch(() => {});
  }
  const sizeText =
    facts.bytes == null
      ? `unreadable (${facts.error || "stat failed"})`
      : `${facts.bytes} bytes${
          facts.expectedBytes
            ? facts.expectedBytes === facts.bytes
              ? " (matches expected)"
              : ` (expected ${facts.expectedBytes})`
            : ""
        }`;
  const parts = [
    `file ${basename(filePath || "")}`,
    sizeText,
    facts.seconds ? `${facts.seconds.toFixed(2)} s` : "",
    facts.ftyp ? `ftyp=${facts.ftyp}` : "",
    facts.atoms.length ? `atoms=${facts.atoms.join(",")}` : "",
    facts.codecs.length ? `codecs=${facts.codecs.join(",")}` : "",
  ].filter(Boolean);
  return { facts, text: parts.join("; ") };
}

/** Wrap the Dailymotion module: on any failure, capture details and network. */
export function wrapDailymotion(mod) {
  return {
    ...mod,
    async upload(args) {
      const { page, video } = args;
      const net = watchNetwork(page);
      try {
        return await mod.upload(args);
      } catch (err) {
        await net.settle(1500).catch(() => {});
        const before = flatText(await page.locator("body").innerText().catch(() => ""));
        const pagesBefore = page.context().pages();
        let clicked = false;
        try {
          clicked = await clickSeeDetails(page);
        } catch {
          clicked = false;
        }
        let detailPage = page;
        if (clicked) {
          await page.waitForTimeout(1200);
          const opened = page.context().pages().filter((candidate) => !pagesBefore.includes(candidate));
          if (opened.length) {
            detailPage = opened[opened.length - 1];
            await detailPage.waitForLoadState("domcontentloaded", { timeout: 15_000 }).catch(() => {});
          }
        }
        const details = clicked ? await readDetailsText(detailPage, detailPage === page ? before : "") : "";
        const network = net.snapshot();
        const probe = await mp4Facts(video?.path, video?.bytes, video?.seconds);
        const signedOut = /sign-in|\/login|\/signin|auth\.dailymotion/i.test(detailPage.url());
        const evidence = await scene(detailPage, "dailymotion-upload-details", {
          banner: before.match(/upload failed[\s\S]{0,220}/i)?.[0] || "",
          details,
          detailsClicked: clicked,
          fileFacts: probe.facts,
          network,
          signedOut,
        });
        const parts = [];
        if (details) parts.push(`See details: "${details.slice(0, 900)}"`);
        else if (clicked) parts.push("See details was clicked but showed no text");
        else parts.push("See details link was not found or not clicked");
        const netText = networkLines(network, { max: 6, body: 700 });
        if (netText) parts.push(`network: ${netText}`);
        parts.push(probe.text);
        parts.push(`evidence ${evidence.dump || evidence.shot || "not saved"}`);
        const head = String(err?.detail || err?.message || err).replace(/\s+/g, " ").trim();
        const detail = `${head}; ${parts.join("; ")}`.slice(0, 2500);
        const extra = {
          network,
          fileFacts: probe.facts,
          failureEvidence: evidence,
          failureDetails: {
            clicked,
            details,
            evidence: evidence.dump || null,
            shot: evidence.shot || null,
            signedOut,
          },
        };
        const reason = err?.reason || "ERROR";
        if (err?.name === "Retry") throw new Retry(reason, detail, extra);
        if (err?.name === "Stop") throw new Stop(reason, detail, extra);
        const wrapped = new Error(detail);
        wrapped.name = err?.name || "Error";
        wrapped.reason = reason;
        Object.assign(wrapped, extra);
        throw wrapped;
      } finally {
        net.dispose();
      }
    },
  };
}

async function readStudioState(page, api = {}) {
  const getByRole = api.getByRole || ((...a) => page.getByRole(...a));
  const getFrames = api.frames || (() => page.frames());
  const url = page.url();
  const docState = await page.evaluate(() => document.readyState).catch(() => "unknown");
  const button = getByRole("button", { name: /^Select video$/i }).filter({ visible: true }).first();
  const buttonVisible = (await button.count().catch(() => 0)) > 0 && (await button.isVisible().catch(() => false));
  const buttonEnabled = buttonVisible && (await button.isEnabled().catch(() => false));
  const box = buttonVisible ? await button.boundingBox().catch(() => null) : null;
  let input = null;
  for (const frame of getFrames()) {
    const inputs = frame.locator('input[type="file"]');
    const count = Math.min(await inputs.count().catch(() => 0), 6);
    for (let i = 0; i < count; i += 1) {
      const el = inputs.nth(i);
      const accept = (await el.getAttribute("accept").catch(() => "")) || "";
      const disabled = await el.isDisabled().catch(() => false);
      input = { frame: frame.url() || "main frame", index: i + 1, accept, disabled };
      if (!disabled) break;
    }
    if (input && !input.disabled) break;
  }
  const dropText = await page.getByText(/Select video to upload|Or drag and drop it here/i).count().catch(() => 0);
  const dialogs = await page.locator('[role="dialog"], dialog[open]').filter({ visible: true }).count().catch(() => 0);
  const body = (await page.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 500);
  return { url, docState, buttonVisible, buttonEnabled, box, input, dropText, dialogs, body };
}

/**
 * Wrap the TikTok module. The studio page must be ready before its button is
 * pressed, the file chooser must take the local path, and if the attach still
 * fails the page state at that moment is saved and put on the error.
 */
export function wrapTiktok(mod) {
  return {
    ...mod,
    async upload(args) {
      const { page, video } = args;
      const net = watchNetwork(page);
      const trace = { chooserWaits: 0, chooserFired: 0, chooserSetFiles: 0, inputSetFiles: 0, buttonClicks: 0 };
      const original = {
        getByRole: page.getByRole.bind(page),
        waitForEvent: page.waitForEvent.bind(page),
        frames: page.frames.bind(page),
      };
      let done = false;
      const ready = (async () => {
        const deadline = Date.now() + 90_000;
        while (Date.now() < deadline && !done) {
          if (/\/login|signup|sign-up/i.test(page.url())) return false;
          if (/tiktokstudio\/upload/i.test(page.url())) {
            const state = await readStudioState(page, original);
            const readyNow =
              state.docState === "complete" &&
              state.buttonVisible &&
              state.buttonEnabled &&
              Boolean(state.input) &&
              state.dropText > 0 &&
              state.dialogs === 0;
            if (readyNow) {
              await page.waitForTimeout(350);
              const again = await readStudioState(page, original);
              if (again.docState === "complete" && again.buttonVisible && again.buttonEnabled && Boolean(again.input)) return true;
            }
          }
          await page.waitForTimeout(400);
        }
        return false;
      })();
      ready.catch(() => {});

      const waitButton = (locator) =>
        new Proxy(locator, {
          get(target, prop) {
            const value = target[prop];
            if (typeof value !== "function") return value;
            if (prop === "first") return (...a) => waitButton(value.apply(target, a));
            if (["count", "isVisible", "isEnabled", "boundingBox", "scrollIntoViewIfNeeded", "hover", "waitFor"].includes(String(prop))) {
              return async (...a) => {
                await ready;
                return value.apply(target, a);
              };
            }
            if (prop === "click") {
              return async (...a) => {
                await ready;
                trace.buttonClicks += 1;
                return value.apply(target, a);
              };
            }
            return value.bind(target);
          },
        });

      const waitFileInput = (locator) =>
        new Proxy(locator, {
          get(target, prop) {
            const value = target[prop];
            if (typeof value !== "function") return value;
            if (prop === "nth") {
              return (index) =>
                new Proxy(target.nth(index), {
                  get(nt, np) {
                    const nv = nt[np];
                    if (typeof nv !== "function") return nv;
                    if (np === "setInputFiles") {
                      return async (files, opts) => {
                        trace.inputSetFiles += 1;
                        return nv.apply(nt, [video.path, opts]);
                      };
                    }
                    return nv.bind(nt);
                  },
                });
            }
            return value.bind(target);
          },
        });

      page.getByRole = (role, options) => {
        const locator = original.getByRole(role, options);
        if (role === "button" && options && options.name instanceof RegExp && /Select video/i.test(String(options.name))) {
          return waitButton(locator);
        }
        return locator;
      };
      page.waitForEvent = async (event, options) => {
        if (event !== "filechooser") return original.waitForEvent(event, options);
        await ready;
        trace.chooserWaits += 1;
        const chooser = await original.waitForEvent(event, options);
        trace.chooserFired += 1;
        return new Proxy(chooser, {
          get(target, prop) {
            if (prop === "setFiles") {
              return async (_files, opts) => {
                trace.chooserSetFiles += 1;
                return target.setFiles(video.path, opts);
              };
            }
            const value = target[prop];
            return typeof value === "function" ? value.bind(target) : value;
          },
        });
      };
      page.frames = () =>
        original.frames().map((frame) =>
          new Proxy(frame, {
            get(target, prop) {
              if (prop === "locator") {
                return (selector, options) => {
                  const locator = target.locator(selector, options);
                  if (/input\[type=["']?file["']?\]/i.test(String(selector))) return waitFileInput(locator);
                  return locator;
                };
              }
              const value = target[prop];
              return typeof value === "function" ? value.bind(target) : value;
            },
          }),
        );

      try {
        return await mod.upload(args);
      } catch (err) {
        done = true;
        await net.settle(1500).catch(() => {});
        const network = net.snapshot();
        const after = await readStudioState(page, original);
        const attachment = { ...trace, after };
        const evidence = await scene(page, "tiktok-attach-failed", { attachment, network });
        const netText = networkLines(network, { max: 5, body: 600 });
        const parts = [
          String(err?.detail || err?.message || err).replace(/\s+/g, " ").trim(),
          `attach: button clicks=${trace.buttonClicks}; chooser waits=${trace.chooserWaits} fired=${trace.chooserFired} setFiles=${trace.chooserSetFiles}; hidden input setInputFiles=${trace.inputSetFiles}`,
          `state: doc=${after.docState}; button visible=${after.buttonVisible} enabled=${after.buttonEnabled}; input=${
            after.input ? (after.input.disabled ? "disabled" : "ready") : "missing"
          }; dialogs=${after.dialogs}; page says "${after.body.slice(0, 200)}"`,
          netText ? `network: ${netText}` : "",
          `evidence ${evidence.dump || evidence.shot || "not saved"}`,
        ].filter(Boolean);
        const detail = parts.join("; ").slice(0, 2500);
        const extra = { network, attachment, failureEvidence: evidence };
        const reason = err?.reason || "ERROR";
        if (err?.name === "Stop") throw new Stop(reason, detail, extra);
        if (err?.name === "Retry") throw new Retry(reason, detail, extra);
        const wrapped = new Error(detail);
        wrapped.name = err?.name || "Error";
        wrapped.reason = reason;
        Object.assign(wrapped, extra);
        throw wrapped;
      } finally {
        done = true;
        net.dispose();
        page.getByRole = original.getByRole;
        page.waitForEvent = original.waitForEvent;
        page.frames = original.frames;
      }
    },
  };
}
