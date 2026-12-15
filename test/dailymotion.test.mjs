/**
 * Dailymotion, end to end, against a local fixture.
 *
 * The real partner area lives at /partner/<id>/media/video and carries a
 * "Video hinzufügen" button; /partner/<id>/upload answers 404. This test puts
 * that shape on a local server: a media page with one junk draft named "short"
 * and a delete menu, the "Video hinzufügen" button, an upload form with a
 * hidden file input and a Save button that really submits, and a video page at
 * the end. The module must remove the draft, walk the form and return the video
 * address.
 *
 * Run with PW_NO_BROWSER=1 on a machine without the Chromium system libraries.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";

const MEDIA_PAGE = `<!doctype html><html><body>
<h1>Media</h1>
<table>
  <tr id="draft"><td>short</td><td>0:27</td><td><button aria-label="More options" id="more">...</button></td></tr>
  <tr><td>Cheetah vs Leopard</td><td>4:12</td><td></td></tr>
</table>
<div id="menu" style="display:none"><button id="del">Löschen</button></div>
<button id="add">Video hinzufügen</button>
<script>
  document.getElementById('more').onclick = () => { document.getElementById('menu').style.display = 'block'; };
  document.getElementById('del').onclick = () => { fetch('/delete', { method: 'POST' }).then(() => document.getElementById('draft').remove()); };
  document.getElementById('add').onclick = () => { location.href = '/partner/x6vvqeu/media/video/upload'; };
</script>
</body></html>`;

const UPLOAD_PAGE = `<!doctype html><html><body>
<h1>Upload</h1>
<form method="post" action="/save" enctype="multipart/form-data">
  <input type="file" name="file" style="display:none" />
  <input type="text" name="title" placeholder="Title" />
  <textarea name="description" placeholder="Description"></textarea>
  <p>Public</p>
  <button type="submit" id="save">Save</button>
</form>
</body></html>`;

let server;
let base;
const posts = [];

before(async () => {
  server = createServer((req, res) => {
    if (req.method === "GET" && req.url === "/partner/x6vvqeu/media/video") {
      res.writeHead(200, { "content-type": "text/html" });
      res.end(MEDIA_PAGE);
      return;
    }
    if (req.method === "GET" && req.url === "/partner/x6vvqeu/media/video/upload") {
      res.writeHead(200, { "content-type": "text/html" });
      res.end(UPLOAD_PAGE);
      return;
    }
    if (req.method === "GET" && req.url.startsWith("/video/")) {
      res.writeHead(200, { "content-type": "text/html" });
      res.end(`<html><head><title>Test clip</title></head><body><h1>Test clip</h1></body></html>`);
      return;
    }
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      posts.push({ url: req.url, bytes: Buffer.concat(chunks).length });
      if (req.url === "/delete") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end("{}");
        return;
      }
      res.writeHead(303, { location: "/video/abc123testclip" });
      res.end();
    });
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

test("dailymotion removes the draft, walks the media page and returns the video address", { skip: process.env.PW_NO_BROWSER === "1" && "no browser on this machine", timeout: 240_000 }, async () => {
  process.env.DAILYMOTION_COOKIES = JSON.stringify([
    { name: "sid", value: "test", domain: "127.0.0.1", path: "/", expires: -1, httpOnly: true, secure: false, sameSite: "Lax" },
  ]);
  process.env.DAILYMOTION_BASE = base;
  const { withPlatform } = await import("../loop/browser/session.mjs");
  const dailymotion = await import("../loop/browser/dailymotion.mjs");

  const dir = mkdtempSync(join(tmpdir(), "dm-"));
  const file = join(dir, "test-clip.mp4");
  writeFileSync(file, Buffer.alloc(8192, 7));

  const out = await withPlatform(
    "dailymotion",
    (page, ctx) => dailymotion.upload({ page, video: { path: file, kind: "short", seconds: 6 }, meta: { title: "Publisher test clip", description: "Test clip. No footage.", tags: ["test"] }, box: ctx.box }),
    { timeout: 60_000 },
  );

  assert.equal(out.ok, true);
  assert.match(out.url, /\/video\/abc123testclip$/);
  assert.ok(posts.some((post) => post.url === "/delete"), "the junk draft was deleted");
  const saved = posts.find((post) => post.url === "/save");
  assert.ok(saved, "the form was submitted once");
  assert.ok(saved.bytes > 8000, `the file bytes reached the form: got ${saved.bytes}`);
});
