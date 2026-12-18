/**
 * Dailymotion, end to end, against a local fixture.
 *
 * The real partner area lives at /partner/<id>/media/video and carries an
 * "Add video" button; /partner/<id>/upload answers 404. This test puts that
 * shape on a local server: a media page with two DRAFT rows named "short", one
 * PUBLIC row, a "Select all" checkbox that would tick all three, per-row
 * checkboxes, a toolbar Delete with a confirm dialog, the "Add video" button,
 * an upload modal with the hidden file input behind "Select videos" that moves
 * to a details form after the file is attached (title, description, tags, Save
 * disabled until title), and a video page at the end. The module must remove
 * ONLY the two drafts, attach to the hidden input, fill the details and return
 * the video address.
 *
 * Run with PW_NO_BROWSER=1 on a machine without the Chromium system libraries.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import { chromium } from "playwright";

const MEDIA_PAGE = `<!doctype html><html><body>
<h1>Media</h1>
<table>
  <tr><td><input type="checkbox" id="selectall" /></td><td>Select all</td><td><button id="toolbar-delete" disabled>Delete</button></td></tr>
  <tr id="draft1" class="row"><td><input type="checkbox" class="rowbox" data-id="draft1" /></td><td>DRAFT / PRIVATE</td><td>short</td><td>0:27</td><td><button aria-label="More options">...</button></td></tr>
  <tr id="draft2" class="row"><td><input type="checkbox" class="rowbox" data-id="draft2" /></td><td>DRAFT / PRIVATE</td><td>short</td><td>0:27</td><td><button aria-label="More options">...</button></td></tr>
  <tr id="public" class="row"><td><input type="checkbox" class="rowbox" data-id="public" /></td><td>PUBLIC</td><td>Cheetah vs Leopard</td><td>0:37</td><td></td></tr>
</table>
<div id="confirm" role="dialog" style="display:none"><p>Delete selected videos?</p><button id="cancel">Cancel</button><button id="confirm-delete">Delete</button></div>
<button id="add">Add video</button>
<script>
  const boxes = [...document.querySelectorAll('.rowbox')];
  const del = document.getElementById('toolbar-delete');
  const sync = () => { del.disabled = !boxes.some(b => b.checked); };
  boxes.forEach(b => b.onchange = sync);
  document.getElementById('selectall').onchange = (e) => { boxes.forEach(b => { b.checked = e.target.checked; }); sync(); };
  del.onclick = () => { document.getElementById('confirm').style.display = 'block'; };
  document.getElementById('cancel').onclick = () => { document.getElementById('confirm').style.display = 'none'; };
  document.getElementById('confirm-delete').onclick = () => {
    const ids = boxes.filter(b => b.checked).map(b => b.dataset.id);
    fetch('/delete', { method: 'POST', body: JSON.stringify(ids) }).then(() => {
      boxes.filter(b => b.checked).forEach(b => b.closest('tr').remove());
      document.getElementById('confirm').style.display = 'none';
    });
  };
  document.getElementById('add').onclick = () => { location.href = '/partner/x6vvqeu/media/video/upload'; };
</script>
</body></html>`;

const UPLOAD_PAGE = `<!doctype html><html><body>
<h1>Upload</h1>
<div id="modal" role="dialog">
  <div id="drop">Upload videos Drag and drop up to 10 videos <button type="button" id="select">Select videos</button></div>
  <form id="details" method="post" action="/save" enctype="multipart/form-data" style="display:none">
    <input type="file" name="file" style="display:none" />
    <input type="text" name="title" placeholder="Title" />
    <textarea name="description" placeholder="Description"></textarea>
    <input type="text" name="tags" placeholder="Tags" />
    <p>Public</p>
    <button type="submit" id="save" disabled>Save</button>
  </form>
  <p id="failed" style="display:none">Upload failed Reupload</p>
</div>
<script>
  const file = document.querySelector('input[type="file"]');
  const details = document.getElementById('details');
  const drop = document.getElementById('drop');
  const title = details.querySelector('input[name="title"]');
  const save = document.getElementById('save');
  file.addEventListener('change', () => {
    if (file.files.length) { drop.style.display = 'none'; details.style.display = 'block'; }
  });
  title.addEventListener('input', () => { save.disabled = !title.value.trim(); });
</script>
</body></html>`;

let server;
let base;
let apiMode = "ok";
const posts = [];
const deleted = [];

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
    if (req.method === "GET" && req.url.startsWith("/user/x6vvqeu/videos")) {
      const cheetah = { id: "xc5f7d2", title: "Cheetah vs Leopard", created_time: 1797281402, status: "published", private: false, url: "https://www.dailymotion.com/video/xc5f7d2" };
      const fresh = { id: "abc123testclip", title: "Publisher test clip", created_time: Math.floor(Date.now() / 1000), status: "published", private: false, url: "https://www.dailymotion.com/video/abc123testclip" };
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ list: apiMode === "noid" ? [cheetah] : [cheetah, fresh] }));
      return;
    }
    if (req.method === "GET" && req.url.startsWith("/video/abc123testclip?")) {
      const good = { id: "abc123testclip", title: "Publisher test clip", created_time: Math.floor(Date.now() / 1000), status: "published", private: false, url: "https://www.dailymotion.com/video/abc123testclip" };
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(apiMode === "poison" ? { ...good, url: "https://www.dailymotion.com/partner/x6vvqeu/media/video/details" } : good));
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
      const body = Buffer.concat(chunks);
      posts.push({ url: req.url, bytes: body.length });
      if (req.url === "/delete") {
        try {
          for (const id of JSON.parse(body.toString("utf8") || "[]")) deleted.push(id);
        } catch {
          /* ignore malformed fixture payload */
        }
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

async function setupEnv() {
  process.env.DAILYMOTION_COOKIES = JSON.stringify([
    { name: "sid", value: "test", domain: "127.0.0.1", path: "/", expires: -1, httpOnly: true, secure: false, sameSite: "Lax" },
  ]);
  process.env.DAILYMOTION_BASE = base;
  process.env.DAILYMOTION_API_BASE = base;
  process.env.DAILYMOTION_ID_WAIT_MS = "5000";
  process.env.DAILYMOTION_ID_POLL_MS = "100";
  const { withPlatform } = await import("../loop/browser/session.mjs");
  const dailymotion = await import("../loop/browser/dailymotion.mjs");
  const dir = mkdtempSync(join(tmpdir(), "dm-"));
  const file = join(dir, "test-clip.mp4");
  writeFileSync(file, Buffer.alloc(8192, 7));
  return { withPlatform, dailymotion, file };
}

function runUpload({ withPlatform, dailymotion, file }) {
  return withPlatform(
    "dailymotion",
    (page, ctx) => dailymotion.upload({ page, video: { path: file, kind: "short", seconds: 6 }, meta: { title: "Publisher test clip", description: "Test clip. No footage.", tags: ["test"] }, box: ctx.box }),
    { timeout: 60_000 },
  );
}

const NO_BROWSER_DEPS = !existsSync(chromium.executablePath()) || !existsSync("/usr/lib/x86_64-linux-gnu/libglib-2.0.so.0");
test("dailymotion removes only the DRAFT rows and returns the public video after API read-back", { skip: (process.env.PW_NO_BROWSER === "1" || NO_BROWSER_DEPS) && "no browser on this machine", timeout: 240_000 }, async () => {
  apiMode = "ok";
  const env = await setupEnv();
  const out = await runUpload(env);

  assert.equal(out.ok, true);
  assert.equal(out.id, "abc123testclip", "id came from fresh channel media, not the partner page");
  assert.equal(out.url, "https://www.dailymotion.com/video/abc123testclip");
  assert.match(out.url, /\/video\/abc123testclip$/);
  assert.equal(out.readBack, true);
  assert.match(out.evidence, /public read-back dailymotion public API .*status published, private false/);
  assert.deepEqual(deleted.sort(), ["draft1", "draft2"], "only the two DRAFT rows were deleted, never the PUBLIC row");
  assert.ok(!deleted.includes("public"), "the published video was not deleted");
  const saved = posts.find((post) => post.url === "/save");
  assert.ok(saved, "the form was submitted once");
  assert.ok(saved.bytes > 8000, `the file bytes reached the form: got ${saved.bytes}`);
});

test("dailymotion rejects a partner/media URL from the public API as NOT_A_PUBLIC_LINK", { skip: (process.env.PW_NO_BROWSER === "1" || NO_BROWSER_DEPS) && "no browser on this machine", timeout: 240_000 }, async () => {
  apiMode = "poison";
  const env = await setupEnv();
  await assert.rejects(
    () => runUpload(env),
    (err) => {
      assert.equal(err?.reason, "NOT_A_PUBLIC_LINK", `got ${err?.reason}: ${err?.message}`);
      assert.match(String(err?.detail || err?.message), /partner\/x6vvqeu\/media\/video\/details/);
      return true;
    },
  );
});

test("dailymotion without a new video id ends NO_VIDEO_ID_AFTER_UPLOAD with the page's own words", { skip: (process.env.PW_NO_BROWSER === "1" || NO_BROWSER_DEPS) && "no browser on this machine", timeout: 240_000 }, async () => {
  apiMode = "noid";
  const env = await setupEnv();
  process.env.DAILYMOTION_ID_WAIT_MS = "400";
  process.env.DAILYMOTION_ID_POLL_MS = "50";
  await assert.rejects(
    () => runUpload(env),
    (err) => {
      assert.equal(err?.reason, "NO_VIDEO_ID_AFTER_UPLOAD", `got ${err?.reason}: ${err?.message}`);
      assert.match(String(err?.detail || err?.message), /page said "Test clip"/);
      assert.match(String(err?.detail || err?.message), /abc123testclip|\/video\/abc123testclip/);
      return true;
    },
  );
});
