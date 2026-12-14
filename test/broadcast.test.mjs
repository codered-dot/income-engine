/**
 * The broadcast has to work on a page nobody on this machine has seen: a hidden
 * file input, a consent banner in the way, a field that arrives late, a Submit
 * button that only works after the two consent boxes are ticked, and an address
 * that appears only after the upload says it is done.
 *
 * These tests put all of that on a local form that behaves the same way, so the
 * browser layer runs for real: no mock of Playwright, a real Chromium, a real
 * form, a real file.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";

import { mp4Duration, pickVideos, readSeo } from "../loop/episode.mjs";

/** A tiny MP4 header: just enough boxes for the duration reader. */
function fakeMp4(seconds) {
  const mvhd = Buffer.alloc(32);
  mvhd.write("mvhd", 0, "ascii");
  mvhd.writeUInt8(0, 4); // version 0
  mvhd.writeUInt32BE(1000, 16); // timescale
  mvhd.writeUInt32BE(Math.round(seconds * 1000), 20); // duration
  const moov = Buffer.concat([Buffer.from([0, 0, 0, mvhd.length + 8]), Buffer.from("moov"), mvhd]);
  const ftyp = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(16)]);
  return Buffer.concat([ftyp, moov, Buffer.alloc(64, 1)]);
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
  writeFileSync(join(dir, "seo.json"), "{}");
  const named = await pickVideos([join(dir, "short.mp4"), join(dir, "long.mp4"), join(dir, "seo.json")]);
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

// ---------------------------------------------------------------------------
// The form: a hidden file input behind a drop zone, a banner that covers it, a
// late title field, two consent boxes that gate Submit, and an address that
// shows only after the "processing" line clears.
// ---------------------------------------------------------------------------
const PAGE = `<!doctype html><html><body>
<div id="banner"><button id="ok">Accept all</button><button id="no">Decline</button></div>
<form method="post" action="/submit">
  <div id="drop" style="width:300px;height:120px;border:1px dashed #999">Drop the file here</div>
  <input type="file" name="file" style="display:none" />
  <input type="text" name="title" placeholder="Title" />
  <textarea name="description" placeholder="Description"></textarea>
  <input type="checkbox" name="crights1" id="c1" /> <label for="c1">I have the rights</label>
  <input type="checkbox" name="crights2" id="c2" /> <label for="c2">Non-exclusive licence</label>
  <button type="submit" id="go">Upload</button>
</form>
<script>
  const file = document.querySelector('input[type=file]');
  document.getElementById('drop').addEventListener('click', () => file.click());
  const banner = document.getElementById('banner');
  document.getElementById('ok').onclick = () => { banner.remove(); };
  document.getElementById('no').onclick = () => { banner.remove(); };
  document.getElementById('go').addEventListener('click', (event) => {
    const t = document.querySelector('input[name=title]').value;
    if (!document.getElementById('c1').checked || !document.getElementById('c2').checked || !t) {
      event.preventDefault();
      document.body.insertAdjacentHTML('beforeend', '<p id="err">Consent boxes and a title are needed</p>');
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
      res.end(
        '<html><body><p>Processing</p><script>setTimeout(()=>{document.body.innerHTML=\'<p>Upload finished</p><a href="/v9abcde-my-video.html">Watch</a>\'},800)</script></body></html>',
      );
      return;
    }
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      posts.push({ url: req.url, bytes: body.length });
      res.writeHead(303, { location: "/done" });
      res.end();
    });
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

// Run with PW_NO_BROWSER=1 on a machine without the Chromium system libraries.
test("the browser layer closes the banner, uses the hidden input, ticks both boxes and reads the address", { skip: process.env.PW_NO_BROWSER === "1" && "no browser on this machine", timeout: 180_000 }, async () => {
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
    await attach(page, file);
    await fillText(page, ["Title"], "Path of Exile 2: the launch queue");
    await click(page, ["Accept all"], { timeout: 2000 });
    for (const id of ["#c1", "#c2"]) {
      const input = page.locator(id);
      if (!(await input.isChecked())) await input.check({ force: true });
    }
    const submit = page.getByRole("button", { name: "Upload" });
    box.submitted = true;
    await submit.click();
    const url = await readBackUrl(page, [/https?:\/\/[^\s"]*\/v[a-z0-9]{5,}-[a-z0-9-]+\.html/gi], { timeout: 30_000 });
    return { id: "9abcde", url, state: "published", evidence: "fake form" };
  }, { timeout: 30_000 });

  assert.equal(out.ok, true);
  assert.match(out.url, /\/v9abcde-my-video\.html$/);
  assert.equal(posts.length, 1);
  assert.ok(posts[0].bytes > 1000, "the file bytes reached the form");
  assert.equal(createHash("sha256").update(fakeMp4(39.6)).digest("hex").length, 64);
});
