/**
 * Optional Playwright driver. Loaded only when a provider is allowed to be
 * automated by its registry policy. The engine and the CLI tests never import
 * this file.
 *
 * Rules in this driver:
 * - one persistent browser profile (signed in by a human, never by the script);
 * - text/role-based selectors from providers.json, with a model check;
 * - finish = stop button gone AND answer text unchanged for N polls;
 * - any CAPTCHA, login-verification or login wall throws a hard stop;
 * - nothing here solves a CAPTCHA, hides automation, or works around a block.
 */
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { BridgeError } from "./engine.mjs";
import { classifyPage, classifySnapshot, stateToCode } from "./detect.mjs";
import { extractAnswer } from "./extract.mjs";

export function defaultProfileDir() {
  return process.env.BRIDGE_PROFILE_DIR || join(homedir(), ".config", "income-engine-bridge", "profile");
}

async function firstVisible(scope, selectors = []) {
  for (const selector of selectors ?? []) {
    const locator = scope.locator(selector).first();
    try {
      if ((await locator.count()) > 0 && (await locator.isVisible())) return locator;
    } catch {
      // A selector Playwright cannot parse or a detached node: try the next one.
    }
  }
  return null;
}

async function anyVisible(scope, selectors = []) {
  return (await firstVisible(scope, selectors)) !== null;
}

export async function createPlaywrightDriver(options = {}) {
  let chromium;
  try {
    ({ chromium } = await import("playwright"));
  } catch {
    throw new BridgeError(
      "ERROR",
      "Playwright is not installed. Run `npm install` in the repo root, then `npx playwright install chromium`. See bridge/README.md.",
    );
  }

  const log = options.log ?? (() => {});
  const profileDir = options.profileDir || defaultProfileDir();
  mkdirSync(profileDir, { recursive: true });
  const headless = options.headless ?? process.env.BRIDGE_HEADLESS === "1";
  const launchOptions = {
    headless,
    viewport: { width: 1440, height: 1000 },
  };
  if (process.env.BRIDGE_CHANNEL) launchOptions.channel = process.env.BRIDGE_CHANNEL;
  const context = await chromium.launchPersistentContext(profileDir, launchOptions);

  async function chromeText(page, answerText = "") {
    const body = await page.locator("body").innerText({ timeout: 5000 }).catch(() => "");
    if (!answerText) return body;
    const idx = body.lastIndexOf(answerText);
    return idx >= 0 ? body.slice(0, idx) + body.slice(idx + answerText.length) : body.replace(answerText, "");
  }

  async function classifyNow(page) {
    const answerText = await readAnswerText(page, null);
    const text = await chromeText(page, answerText);
    const title = await page.title().catch(() => "");
    return classifyPage({ url: page.url(), title, text });
  }

  async function assertPageOk(page) {
    const verdict = await classifyNow(page);
    if (verdict.state !== "ok") {
      throw new BridgeError(stateToCode(verdict.state), `hard stop: ${verdict.state} (${verdict.reason})`);
    }
  }

  async function selectModel(page, provider) {
    const model = provider.automation?.model;
    if (!model) return;
    for (const step of model.steps ?? []) {
      const target = await firstVisible(page, step.click);
      if (!target) {
        if (step.optional) continue;
        throw new BridgeError("MODEL_UNAVAILABLE", `model step not found: ${(step.click ?? []).join(" | ")}`);
      }
      await target.click({ timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(step.wait_ms ?? 400);
    }
    if (model.verify_any?.length && !(await anyVisible(page, model.verify_any))) {
      throw new BridgeError("MODEL_UNAVAILABLE", `could not confirm the best reasoning model for ${provider.id}`);
    }
  }

  async function waitForInput(page, provider, timeoutMs) {
    const deadline = Date.now() + Math.min(timeoutMs, 30000);
    while (Date.now() < deadline) {
      const input = await firstVisible(page, provider.automation?.input);
      if (input) return input;
      const verdict = await classifyNow(page);
      if (verdict.state !== "ok") {
        throw new BridgeError(stateToCode(verdict.state), `hard stop: ${verdict.state} (${verdict.reason})`);
      }
      await page.waitForTimeout(500);
    }
    throw new BridgeError("ERROR", `prompt input not found on ${provider.id}`);
  }

  async function readAnswerText(page, provider) {
    const selectors = provider?.automation?.answer ?? [];
    for (const selector of selectors) {
      const locator = page.locator(selector);
      const count = await locator.count().catch(() => 0);
      for (let i = count - 1; i >= 0; i--) {
        const text = await locator.nth(i).innerText({ timeout: 1000 }).catch(() => "");
        if (text && text.trim()) return text.trim();
      }
    }
    return "";
  }

  async function extractFromPage(page, provider) {
    const selectors = provider?.automation?.answer ?? [];
    for (const selector of selectors) {
      const locator = page.locator(selector);
      const count = await locator.count().catch(() => 0);
      for (let i = count - 1; i >= 0; i--) {
        const html = await locator.nth(i).innerHTML({ timeout: 1000 }).catch(() => "");
        if (!html || !html.trim()) continue;
        const answer = extractAnswer({ html });
        if (answer) return { answer, selector };
      }
    }
    throw new BridgeError("NO_ANSWER", `no assistant answer found on ${provider.id}`);
  }

  async function ask(providerId, provider, prompt, runOptions = {}) {
    const timeoutMs = runOptions.timeoutMs ?? options.timeoutMs ?? 600000;
    const pollMs = runOptions.pollMs ?? options.pollMs ?? 750;
    const stablePolls = runOptions.stablePolls ?? options.stablePolls ?? 4;
    const page = await context.newPage();
    try {
      log(`${providerId}: open ${provider.url}`);
      await page.goto(provider.url, { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.waitForTimeout(1500);
      await assertPageOk(page);

      await selectModel(page, provider);
      const input = await waitForInput(page, provider, timeoutMs);
      await input.click();
      await input.fill(prompt);
      await page.waitForTimeout(300);

      const send = await firstVisible(page, provider.automation?.send);
      if (send) await send.click();
      else await input.press("Enter");

      const started = Date.now();
      const deadline = started + timeoutMs;
      let lastText = "";
      let unchanged = 0;
      let continues = 0;

      while (Date.now() < deadline) {
        await page.waitForTimeout(pollMs);
        const answerText = await readAnswerText(page, provider);
        const text = await chromeText(page, answerText);
        const verdict = classifyPage({ url: page.url(), title: await page.title().catch(() => ""), text });
        if (verdict.state !== "ok") {
          throw new BridgeError(stateToCode(verdict.state), `hard stop: ${verdict.state} (${verdict.reason})`);
        }
        const busyVisible = await anyVisible(page, provider.automation?.busy);
        const pausedVisible = await anyVisible(page, provider.automation?.paused);
        unchanged = answerText && answerText === lastText ? unchanged + 1 : 0;
        lastText = answerText;

        const decision = classifySnapshot({
          text: answerText,
          busyVisible,
          pausedVisible,
          unchangedPolls: unchanged,
          requiredStablePolls: stablePolls,
        });

        if (decision === "paused") {
          if (continues >= 2) throw new BridgeError("TIMEOUT", `${providerId} paused twice; not resuming again`);
          const button = await firstVisible(page, provider.automation?.paused);
          if (button) {
            await button.click().catch(() => {});
            continues += 1;
            unchanged = 0;
          }
          continue;
        }
        if (decision === "done") {
          const { answer, selector } = await extractFromPage(page, provider);
          if (!answer.trim()) throw new BridgeError("NO_ANSWER", `${providerId} finished with an empty answer`);
          return {
            answer,
            meta: {
              provider: providerId,
              model: provider.best_reasoning.model,
              selector,
              elapsed_ms: Date.now() - started,
            },
          };
        }
      }
      throw new BridgeError("TIMEOUT", `${providerId}: no finished answer after ${timeoutMs} ms`);
    } finally {
      await page.close().catch(() => {});
    }
  }

  return {
    ask,
    async close() {
      await context.close().catch(() => {});
    },
  };
}
