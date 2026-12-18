/**
 * The broadcast has to work on a page nobody on this machine has seen: a hidden
 * file input, a consent banner in the way, two consent boxes that gate Submit,
 * and an address that appears only after the upload says it is done.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import { chromium } from "playwright";

import { mp4Duration, pickVideos, readSeo } from "../loop/episode.mjs";

/** A tiny MP4 header: just enough boxes for the duration reader. */
function fakeMp4(seconds) {
  const mvhd = Buffer.alloc(32);
  mvhd.write("mvhd", 0, "ascii");
  mvhd.writeUInt8(0, 4);
  mvhd.writeUInt32BE(1000, 16);
  mvhd.writeUInt32BE(Math.round(seconds * 1000), 20);
  const moov = Buffer.concat([Buffer.from([0, 0, 0, mvhd.length + 8]), Buffer.from("moov"), mvhd]);
  const ftyp = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(16)]);
  return Buffer.concat([ftyp, moov, Buffer.alloc(4096, 1)]);
}

test("mp4Duration reads the header without ffprobe", () => {
  assert.equal(Math.round(mp4Duration(fakeMp4(39.6))), 40);
  assert.equal(Math.round(mp4Duration(fakeMp4(480))), 480);
  assert.equal(mp4Duration(Buffer.from("not a video")), 0);
});

test("the Short and the Long are found by name, and by length when unnamed", async () => {
  const dir = mkdtempSync(join(tmpdir(), "picks-"));
  writeFileSync(join(dir, "short.mp4"), fakeMp4(39));
  writeFileSync(join(dir, "long.mp4"), fakeMp4(500));
  const named = await pickVideos([join(dir, "short.mp4"), join(dir, "long.mp4")]);
  assert.match(named.short, /short\.mp4$/);
  assert.match(named.long, /long\.mp4$/);
  writeFileSync(join(dir, "a.mp4"), fakeMp4(20));
  writeFileSync(join(dir, "b.mp4"), fakeMp4(300));
  const unnamed = await pickVideos([join(dir, "a.mp4"), join(dir, "b.mp4")]);
  assert.match(unnamed.short, /a\.mp4$/);
  assert.match(unnamed.long, /b\.mp4$/);
});

test("seo.json gives both formats their own title, and the Short keeps #Shorts", () => {
  const seo = readSeo({ title: "Path of Exile 2", description: "d", tags: ["poe"], query: "path of exile 2" }, "clip-1");
  assert.equal(seo.short.title, "Path of Exile 2 #Shorts");
  assert.equal(seo.long.title, "Path of Exile 2");
  assert.deepEqual(seo.short.tags, ["poe"]);
});

// A hidden file input behind a drop zone, a banner over the form, two consent
// boxes that gate Submit, and an address that appears after "processing".
const PAGE = `<!doctype html><html><body>
<div id="banner"><button id="ok">Accept all</button></div>
<form method="post" action="/submit" enctype="multipart/form-data">
  <div id="drop">Drop the file here</div>
  <input type="file" name="file" style="display:none" />
  <input type="text" name="title" placeholder="Title" />
  <textarea name="description" placeholder="Description"></textarea>
  <input type="checkbox" name="crights1" id="c1" /> <label for="c1">I have the rights</label>
  <input type="checkbox" name="crights2" id="c2" /> <label for="c2">Non-exclusive licence</label>
  <button type="submit" id="go">Upload</button>
</form>
<script>
  const banner = document.getElementById('banner');
  document.getElementById('ok').onclick = () => banner.remove();
  document.getElementById('go').addEventListener('click', (event) => {
    const t = document.querySelector('input[name=title]').value;
    if (!document.getElementById('c1').checked || !document.getElementById('c2').checked || !t) {
      event.preventDefault();
    }
  });
</script></body></html>`;

let server;
let base;
const posts = [];

before(async () => {
  server = createServer((req, res) => {
    if (req.method === "GET" && req.url === "/upload") {
      res.writeHead(200, { "content-type": "text/html" });
      res.end(PAGE);
      return;
    }
    if (req.method === "GET" && req.url === "/done") {
      res.writeHead(200, { "content-type": "text/html" });
      res.end('<html><body><p>Processing</p><a href="/v9abcde-my-video.html">Watch</a></body></html>');
      return;
    }
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      const body = Buffer.concat(chunks);
      posts.push({ url: req.url, bytes: body.length, head: body.toString("utf8", 0, 300) });
      res.writeHead(303, { location: "/done" });
      res.end();
    });
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

// Skip only when the Playwright browser or its system libraries are absent.
const NO_BROWSER_DEPS = !existsSync(chromium.executablePath()) || !existsSync("/usr/lib/x86_64-linux-gnu/libglib-2.0.so.0");
test("the browser layer closes the banner, uses the hidden input, ticks both boxes and reads the address", { skip: (process.env.PW_NO_BROWSER === "1" || NO_BROWSER_DEPS) && "no browser on this machine", timeout: 180_000 }, async () => {
  process.env.RUMBLE_COOKIES = JSON.stringify([
    { name: "sid", value: "test", domain: "127.0.0.1", path: "/", expires: -1, httpOnly: true, secure: false, sameSite: "Lax" },
  ]);
  const { open, withPlatform } = await import("../loop/browser/session.mjs");
  const { attach, click, dismiss, fillText, readBackUrl } = await import("../loop/browser/forms.mjs");
  const dir = mkdtempSync(join(tmpdir(), "form-"));
  const file = join(dir, "short.mp4");
  writeFileSync(file, fakeMp4(39.6));

  const out = await withPlatform("rumble", async (page, { box }) => {
    await open(page, `${base}/upload`, "fake upload");
    await dismiss(page, 2);
    const attached = await attach(page, file);
    assert.equal(attached.files, 1, "the file input holds exactly one file");
    await fillText(page, ["Title"], "Path of Exile 2: the launch queue");
    await click(page, ["Accept all"], { timeout: 2000 });
    for (const id of ["#c1", "#c2"]) {
      const input = page.locator(id);
      if (!(await input.isChecked())) await input.check({ force: true });
    }
    const held = await page.locator('input[type="file"]').evaluate((element) => (element.files ? element.files.length : 0));
    assert.equal(held, 1, "the input still holds the file just before Submit");
    box.submitted = true;
    await page.getByRole("button", { name: "Upload" }).click();
    const url = await readBackUrl(page, [/https?:\/\/[^\s"]*\/v[a-z0-9]{5,}-[a-z0-9-]+\.html/gi], { timeout: 30_000 });
    return { id: "9abcde", url, state: "published", evidence: "fake form" };
  }, { timeout: 30_000 });

  assert.equal(out.ok, true);
  assert.match(out.url, /\/v9abcde-my-video\.html$/);
  assert.equal(posts.length, 1, "exactly one submission");
  assert.ok(posts[0].bytes > 4096, `file bytes in the body: got ${posts[0].bytes}, head: ${posts[0].head.slice(0, 120)}`);
});
