/**
 * Local fixture checks for the three browser fixes.
 *
 * These launch a real headless Chromium against small local HTML pages. The
 * daily auto run does not always install Chromium, so the test skips when the
 * browser cannot start unless REQUIRE_BROWSER_FIXTURES=1 (set by the manual
 * retry workflow, which installs Chromium first).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { putFile, setCover } from "../loop/browser/tiktok.mjs";
import { choosePrimaryCategory } from "../loop/browser/rumble.mjs";

const NO_BROWSER_DEPS = !process.env.CI && !existsSync("/usr/lib/x86_64-linux-gnu/libglib-2.0.so.0");

async function withBrowser(fn) {
  let browser;
  try {
    browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  } catch (err) {
    if (process.env.REQUIRE_BROWSER_FIXTURES === "1") throw err;
    return { skipped: `chromium unavailable: ${String(err?.message || err).slice(0, 120)}` };
  }
  try {
    return await fn(browser);
  } finally {
    await browser.close().catch(() => {});
  }
}

test("TikTok putFile uses the file path and attaches through Select video", { skip: NO_BROWSER_DEPS && process.env.REQUIRE_BROWSER_FIXTURES !== "1" }, async (t) => {
  const res = await withBrowser(async (browser) => {
    const dir = mkdtempSync(join(tmpdir(), "tt-fixture-"));
    const video = join(dir, "clip-short.mp4");
    writeFileSync(video, Buffer.alloc(4096, 7));
    const page = await browser.newPage();
    await page.setContent(`<!doctype html><input id="f" type="file" accept="video/mp4" style="display:none">
      <button onclick="document.getElementById('f').click()">Select video</button>`);
    const got = await putFile(page, video);
    await page.close();
    return got;
  });
  if (res.skipped) return t.skip(res.skipped);
  assert.ok(res, "putFile must attach the file");
  assert.match(res.how, /Select video filechooser took clip-short\.mp4 \(4096 bytes\)/);
  assert.equal(res.bytes, 4096);
});

test("TikTok setCover polls for a late-mounted cover input and confirms the dialog", { skip: NO_BROWSER_DEPS && process.env.REQUIRE_BROWSER_FIXTURES !== "1" }, async (t) => {
  const res = await withBrowser(async (browser) => {
    const dir = mkdtempSync(join(tmpdir(), "tt-cover-"));
    const thumb = join(dir, "thumb.jpg");
    writeFileSync(thumb, Buffer.alloc(2048, 5));
    const page = await browser.newPage();
    await page.setContent(`<!doctype html>
      <button id="edit" onclick="openDlg()">Edit cover</button>
      <div id="dlg" role="dialog" style="display:none;position:fixed;left:0;top:0;width:420px;height:320px;background:#fff">
        <button id="up">Upload cover</button>
        <button id="confirm" style="display:none" onclick="document.getElementById('dlg').style.display='none'">Confirm</button>
      </div>
      <script>
        function openDlg() {
          document.getElementById('dlg').style.display = 'block';
          setTimeout(function () {
            var input = document.createElement('input');
            input.type = 'file';
            input.accept = '';
            input.onchange = function () { document.getElementById('confirm').style.display = 'inline-block'; };
            document.getElementById('dlg').insertBefore(input, document.getElementById('dlg').firstChild);
          }, 900);
        }
      </script>`);
    const note = await setCover(page, thumb, { measured: { meanLuma: 72, range: 120, sharpness: 9 } });
    await page.close();
    return note;
  });
  if (res.skipped) return t.skip(res.skipped);
  assert.match(res, /cover thumb\.jpg attached via image input/);
  assert.match(res, /and confirmed/);
});

test("Rumble category succeeds when the dropdown placeholder changes after the pick", { skip: NO_BROWSER_DEPS && process.env.REQUIRE_BROWSER_FIXTURES !== "1" }, async (t) => {
  const res = await withBrowser(async (browser) => {
    const page = await browser.newPage();
    await page.setContent(`<!doctype html>
      <div data-sentry-component="CIDropdown">
        <button id="cat" onclick="document.getElementById('list').style.display='block'">Primary category</button>
        <div id="list" style="display:none">
          <div class="cursor-pointer select-none" onclick="pick('Gaming')">Gaming</div>
          <div class="cursor-pointer select-none" onclick="pick('Travel')">Travel</div>
        </div>
      </div>
      <script>
        function pick(name) {
          document.getElementById('cat').textContent = name;
          document.getElementById('list').style.display = 'none';
        }
      </script>`);
    const steps = [];
    const got = await choosePrimaryCategory(page, { category: "Gaming" }, (name, detail) => steps.push({ name, detail }));
    await page.close();
    return { got, steps };
  });
  if (res.skipped) return t.skip(res.skipped);
  assert.equal(res.got.chosen, "Gaming");
  assert.equal(res.got.buttonText, "Gaming");
  assert.ok(res.steps.some((s) => s.name === "category"));
});
