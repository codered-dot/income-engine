import { rm, mkdir, stat } from 'node:fs/promises';
import { build } from 'esbuild';

await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });

const result = await build({
  entryPoints: ['src/worker.ts'],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  outfile: 'dist/worker.js',
  minify: true,
  legalComments: 'none',
  logLevel: 'warning',
  metafile: true,
});

const size = (await stat('dist/worker.js')).size;
const inputs = Object.keys(result.metafile?.inputs ?? {}).length;
console.log(`built dist/worker.js: ${(size / 1024).toFixed(1)} KB from ${inputs} modules`);
