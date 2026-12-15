import { readFile, writeFile } from "node:fs/promises";

const path = "loop/browser/tiktok.mjs";
let s = await readFile(path, "utf8");

const oldHead = `/** Attach the episode's own bright cover to the post. No cover, no post. */
async function setCover(page, thumbPath, check) {
  const label = basename(thumbPath);
  const m = check?.measured || {};
  const proof = \`mean luma \${m.meanLuma}, range \${m.range}, sharpness \${m.sharpness ?? "n/a"}\`;
  const candidates = [`;

const newHead = `/** Close editor popups that block the cover control without discarding the upload. */
async function clearEditorPopups(page) {
  let closed = 0;
  const checks = page.getByText(/Turn on automatic content checks\\?/i).first();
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
async function setCover(page, thumbPath, check) {
  const label = basename(thumbPath);
  const m = check?.measured || {};
  const proof = \`mean luma \${m.meanLuma}, range \${m.range}, sharpness \${m.sharpness ?? "n/a"}\`;
  await clearEditorPopups(page);
  const candidates = [`;

if (!s.includes(oldHead)) throw new Error("head snippet not found");
s = s.replace(oldHead, newHead);

const oldWait = `  await page.waitForTimeout(1200);
  const dialogs = page.locator('[role="dialog"], dialog[open]').filter({ visible: true });`;
const newWait = `  await page.waitForTimeout(1200);
  await clearEditorPopups(page);
  const dialogs = page.locator('[role="dialog"], dialog[open]').filter({ visible: true });`;
if (!s.includes(oldWait)) throw new Error("wait snippet not found");
s = s.replace(oldWait, newWait);

await writeFile(path, s);
console.log("PATCHED");
