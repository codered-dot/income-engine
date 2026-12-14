#!/usr/bin/env node
// Measure the llms.txt this blog ships and write src/llms-figures.js.
//
// /what-you-get/ shows one real excerpt of the file, its line count, its byte
// size and its sha256. The numbers have to come from the file a reader can
// download, not from a count written by hand, so this script reads the exported
// file and writes the module the page imports.
//
//   node scripts/measure-llms.mjs [--out public/blog] [--date 2026-12-14]
//   node scripts/measure-llms.mjs --check      # fail if the module is stale
//
// Run it after an export, then export again so the page carries the numbers.
// `--check` proves the pair still agrees.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at === -1 ? fallback : args[at + 1];
};
const outDir = resolve(process.cwd(), flag("out", resolve(root, "../public/blog")));
const day = flag("date", new Date().toISOString().slice(0, 10));
const check = args.includes("--check");
const target = resolve(root, "src/llms-figures.js");
const FILE = resolve(outDir, "llms.txt");

if (!existsSync(FILE)) {
  console.error(`measure-llms: no llms.txt in ${outDir}. Run the export first.`);
  process.exit(1);
}

const text = readFileSync(FILE, "utf8");
const bytes = Buffer.byteLength(text, "utf8");
const lines = text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
const sha256 = createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex");
// The excerpt: the audit block, from its heading to the last line under it.
const all = text.split("\n");
const start = all.findIndex((line) => line.startsWith("## How the audit works"));
if (start === -1) {
  console.error("measure-llms: the file has no '## How the audit works' section");
  process.exit(1);
}
// The heading, a blank line, then the first four link lines of the section:
// enough to show the shape of the file (`- [Title](URL): one sentence`) without
// printing the whole block on the page.
const excerpt = [all[start], ""];
for (let index = start + 1; index < all.length && excerpt.length < 6; index += 1) {
  const line = all[index];
  if (line.startsWith("## ")) break;
  if (line.trim() === "") continue;
  excerpt.push(line);
}
// The path this file was measured at, as a reader would type it.
const url = "https://codered-dot.github.io/income-engine/blog/llms.txt";
const path = "/llms.txt";

const module = `// The shipped llms.txt, measured by scripts/measure-llms.mjs on ${day}.
// Do not edit by hand: the page prints these numbers and its excerpt verbatim,
// so a hand edit would put a number on the page that the file does not carry.

export const LLMS_FIGURES = Object.freeze({
  url: ${JSON.stringify(url)},
  path: ${JSON.stringify(path)},
  date: ${JSON.stringify(day)},
  lines: ${lines},
  bytes: ${bytes},
  sha256: ${JSON.stringify(sha256)},
  excerpt: ${JSON.stringify(excerpt, null, 2)},
});
`;

if (check) {
  const current = existsSync(target) ? readFileSync(target, "utf8") : "";
  const parse = (source) => {
    const pick = (key) => {
      const match = source.match(new RegExp(`${key}: (\\d+|"[^"]*")`));
      return match ? match[1].replace(/^"|"$/g, "") : null;
    };
    return { lines: pick("lines"), bytes: pick("bytes"), sha256: pick("sha256"), date: pick("date") };
  };
  const have = parse(current);
  const want = { lines: String(lines), bytes: String(bytes), sha256, date: day };
  const keys = ["lines", "bytes", "sha256", "date"].filter((key) => have[key] !== want[key]);
  if (keys.length > 0) {
    console.error(`measure-llms: src/llms-figures.js is stale for ${keys.join(", ")}`);
    for (const key of keys) console.error(`  ${key}: module ${have[key]}, file ${want[key]}`);
    process.exit(1);
  }
  console.log(`measure-llms: src/llms-figures.js matches llms.txt (${lines} lines, ${bytes} bytes)`);
  process.exit(0);
}

writeFileSync(target, module);
console.log(`measure-llms: ${lines} lines, ${bytes} bytes, sha256 ${sha256.slice(0, 16)}…`);
console.log(`measure-llms: excerpt ${excerpt.length} lines, written to src/llms-figures.js`);
