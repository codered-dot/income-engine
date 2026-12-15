#!/usr/bin/env node
/**
 * Adds Codered Watch to the existing GitHub Pages workflow without touching
 * anything else.
 *
 *   node watch/github/scripts/patch-pages.mjs          # edit .github/workflows/pages.yml
 *   node watch/github/scripts/patch-pages.mjs --check  # report only, write nothing
 *
 * The script makes two idempotent edits:
 *   1. adds `- "watch/github/**"` to on.push.paths
 *   2. adds a "Build Codered Watch" step before configure-pages /
 *      upload-pages-artifact, so the watch site is built into public/watch on
 *      every Pages deployment.
 *
 * It refuses to write when it cannot find the two anchors, so a different
 * pages.yml is never corrupted.
 */
import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PAGES_STEP = `      - name: Build Codered Watch
        run: node watch/github/scripts/build.mjs
`;

/** Pure text transform. Returns { text, changed, notes, ok }. */
export function patchPagesYaml(input) {
  let text = String(input ?? "").replace(/\r\n/g, "\n");
  const notes = [];
  let changed = false;
  if (!/^name:\s*pages\s*$/m.test(text) && !/upload-pages-artifact/.test(text)) {
    return { ok: false, changed: false, notes: ["this does not look like a GitHub Pages workflow (no upload-pages-artifact step)"] };
  }

  if (!text.includes('"watch/github/**"')) {
    const pathLine = /^( +)paths:[ \t]*\n/m.exec(text);
    if (!pathLine) {
      notes.push("no on.push.paths block found; skipped the path entry (watch workflows still dispatch pages.yml directly)");
    } else {
      const entry = `${pathLine[1]}  - "watch/github/**"\n`;
      const at = pathLine.index + pathLine[0].length;
      text = `${text.slice(0, at)}${entry}${text.slice(at)}`;
      changed = true;
      notes.push("added watch/github/** to on.push.paths");
    }
  } else {
    notes.push("on.push.paths already lists watch/github/**");
  }

  if (!/name:\s*Build Codered Watch/.test(text)) {
    const anchor = /^ {6}- uses:\s*actions\/configure-pages@/m.exec(text) || /^ {6}- uses:\s*actions\/upload-pages-artifact@/m.exec(text);
    if (!anchor) {
      return { ok: false, changed: false, notes: [...notes, "no configure-pages or upload-pages-artifact step found"] };
    }
    text = `${text.slice(0, anchor.index)}${PAGES_STEP}\n${text.slice(anchor.index)}`;
    changed = true;
    notes.push("added the Build Codered Watch step before the Pages upload");
  } else {
    notes.push("Build Codered Watch step already present");
  }

  return { ok: true, changed, notes, text };
}

async function main() {
  const args = process.argv.slice(2);
  const check = args.includes("--check");
  const file = args.find((arg) => !arg.startsWith("--")) || join(resolve(fileURLToPath(new URL("../../../", import.meta.url))), ".github/workflows/pages.yml");
  let input;
  try {
    input = await readFile(file, "utf8");
  } catch {
    console.error(`[watch] ${file} not found. If the repository has no Pages workflow, follow watch/github/README.md (Part 2, step 3).`);
    process.exit(1);
  }
  const result = patchPagesYaml(input);
  for (const note of result.notes) console.log(`[watch] ${note}`);
  if (!result.ok) {
    console.error("[watch] pages.yml was not changed.");
    process.exit(1);
  }
  if (check) {
    console.log(result.changed ? "[watch] pages.yml needs the Codered Watch step." : "[watch] pages.yml already has the Codered Watch step.");
    process.exit(result.changed ? 1 : 0);
  }
  if (!result.changed) {
    console.log("[watch] pages.yml already patched.");
    return;
  }
  await writeFile(file, result.text, "utf8");
  console.log(`[watch] patched ${file}. Review the diff before you commit.`);
}

const invokedDirectly = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (invokedDirectly) {
  main().catch((error) => {
    console.error("[watch] patch-pages failed:", error?.message || error);
    process.exit(1);
  });
}
