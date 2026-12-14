#!/usr/bin/env node
/**
 * Local static server that behaves like GitHub Pages: directory index files,
 * a 301 to the trailing slash for directories, and /404.html for misses.
 *
 *   node scripts/serve.mjs [--port 3002] [--root public]
 */

import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { join, extname, normalize } from "node:path";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i > -1 ? args[i + 1] : fallback;
};

const PORT = Number(opt("port", process.env.PORT || 3002));
const ROOT = join(process.cwd(), opt("root", "public"));

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".pdf": "application/pdf",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
};

async function fileInfo(path) {
  try {
    const s = await stat(path);
    return s.isFile() ? s : null;
  } catch {
    return null;
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, "");

  if (!path.endsWith("/")) {
    if (await fileInfo(join(ROOT, path))) {
      const body = await readFile(join(ROOT, path));
      res.writeHead(200, { "content-type": TYPES[extname(path)] || "application/octet-stream" });
      return res.end(body);
    }
    if (await fileInfo(join(ROOT, path, "index.html"))) {
      res.writeHead(301, { location: path + "/" + url.search });
      return res.end();
    }
  } else if (await fileInfo(join(ROOT, path, "index.html"))) {
    const body = await readFile(join(ROOT, path, "index.html"));
    res.writeHead(200, { "content-type": TYPES[".html"] });
    return res.end(body);
  }

  const notFound = await fileInfo(join(ROOT, "404.html"));
  res.writeHead(404, { "content-type": TYPES[".html"] });
  res.end(notFound ? await readFile(join(ROOT, "404.html")) : "404");
});

server.listen(PORT, "0.0.0.0", () => console.log(`serving ${ROOT} on http://0.0.0.0:${PORT}`));
