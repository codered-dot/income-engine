/**
 * Dailymotion, end to end, against a local fixture.
 *
 * The real partner area answers with its sign-in page until DAILYMOTION_COOKIES
 * is refreshed. This test puts the same shape on a local server: an upload
 * address that redirects to sign-in, a sign-in page with the page's own
 * "Continue" button, an upload page with a hidden file input, a title box and a
 * Save button, and a video page at the end. The module must walk all of it and
 * return the video address.
 *
 * Run with PW_NO_BROWSER=1 on a machine without the Chromium system libraries.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";

const UPLOAD_PAGE = `<!doctype html><html><body>
<h1>Upload</h1>
<form method="post" action="/save" enctype="multipart/form-data">
  <input type="file" name="file" style="display:none" />
  <input type="text" name="title" placeholder="Title" />
  <textarea name="description" placeholder="Description"></textarea>
  <p>Public</p>
  <button type="button" id="save">Save</button>
</form>
<script>document.getElementById('save').onclick = () => { location.href = '/video/abc123-test-clip'; };</script>
</body></html>`;

const SIGN_IN = `<!doctype html><html><body>
<h1>Dailymotion Studio</h1>
<p>No Dailymotion account yet? Sign up</p>
<button id="go">Continue</button>
<script>document.getElementById('go').onclick = () => { location.href = '/partner/upload'; };</script>
</body></html>`;

let server;
let base;
const posts = [];

before(async () => {
  server = createServer((req, res) => {
    if (req.method === "GET" && (req.url === "/upload" || req.url === "/partner")) {
      res.writeHead(302, { location: "/dm/partner/sign-in?urlback=/partner/upload" });
      res.end();
      return;
    }
    if (req.method === "GET" && req.url.startsWith("/dm/partner/sign-in")) {
      res.writeHead(200, { "content-type": "text/html" });
      res.end(SIGN_IN);
      return;
    }
    if (req.method === "GET" && req.url === "/partner/upload") {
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
      res.writeHead(303, { location: "/video/abc123-test-clip" });
      res.end();
    });
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

test("dailymotion walks sign-in, upload, facts and save, and returns the video address", { skip: process.env.PW_NO_BROWSER === "1" && "no browser on this machine", timeout: 240_000 }, async () => {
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
  assert.match(out.url, /\/video\/abc123-test-clip$/);
  assert.ok(posts.length >= 1, "the form was submitted once");
  assert.ok(posts[0].bytes > 8000, `the file bytes reached the form: got ${posts[0].bytes}`);
});
