import { createServer } from 'node:http';
import { mkdir, writeFile, access } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const PORT = Number.parseInt(process.env.PORT ?? '3003', 10);
const HOST = '0.0.0.0';

try {
  await access('../core/dist/index.js');
} catch {
  console.error('Core is not built. Run: npm run build -w @agentready/core');
  process.exit(1);
}

await mkdir('dist', { recursive: true });
const bundle = await build({
  entryPoints: ['src/worker.ts'],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  write: false,
  logLevel: 'warning',
});

const code = bundle.outputFiles?.[0]?.text;
if (!code) {
  console.error('Worker bundle was empty.');
  process.exit(1);
}
const modulePath = 'dist/worker.dev.mjs';
await writeFile(modulePath, code);

const mod = await import(`${pathToFileURL(process.cwd() + '/' + modulePath).href}?v=${Date.now()}`);
const worker = mod.default;

function toHeaders(nodeHeaders) {
  const headers = new Headers();
  for (const [key, value] of Object.entries(nodeHeaders)) {
    if (['host', 'connection', 'content-length', 'transfer-encoding'].includes(key)) continue;
    if (Array.isArray(value)) headers.set(key, value.join(', '));
    else if (value !== undefined) headers.set(key, String(value));
  }
  return headers;
}

const server = createServer(async (req, res) => {
  const started = Date.now();
  try {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length > 0 ? Buffer.concat(chunks) : undefined;
    const headers = toHeaders(req.headers);
    if (!headers.has('x-forwarded-for') && req.socket.remoteAddress) {
      headers.set('x-forwarded-for', req.socket.remoteAddress);
    }

    const request = new Request(`http://${req.headers.host ?? `localhost:${PORT}`}${req.url ?? '/'}`, {
      method: req.method ?? 'GET',
      headers,
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
    });

    const response = await worker.fetch(
      request,
      { SITE_URL: process.env.SITE_URL },
      { waitUntil: () => undefined, passThroughOnException: () => undefined },
    );

    const responseHeaders = {};
    response.headers.forEach((value, key) => {
      responseHeaders[key] = value;
    });
    res.writeHead(response.status, responseHeaders);
    const buffer = Buffer.from(await response.arrayBuffer());
    res.end(buffer);
    console.log(`${req.method ?? 'GET'} ${req.url ?? '/'} ${response.status} ${Date.now() - started}ms`);
  } catch (error) {
    console.error(error);
    res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Dev server error. Check the terminal.');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`AgentReady dev server: http://localhost:${PORT}`);
  console.log('Reports use the in-memory store. They last until the server restarts.');
});

function shutdown() {
  server.close(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
