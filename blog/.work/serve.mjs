// Local preview only. Serves resolve() output so the pages can be looked at.
import { createServer } from "node:http";
import { resolve } from "../src/pages.js";

const server = createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  const path = url.pathname === "/" ? "/" : url.pathname.replace(/\/+$/, "");
  let result;
  try {
    result = resolve(path);
  } catch (error) {
    res.writeHead(500, { "content-type": "text/plain" });
    res.end(`resolve failed: ${error.message}\n`);
    return;
  }
  const body = typeof result.body === "string" ? result.body : Buffer.from(result.body);
  res.writeHead(result.status, { "content-type": result.type, "cache-control": "no-store" });
  res.end(body);
});

server.listen(3010, "0.0.0.0", () => console.log("preview on 3010"));
