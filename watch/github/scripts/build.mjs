#!/usr/bin/env node
/**
 * Builds the static Codered Watch site from the committed JSON.
 *
 *   node watch/github/scripts/build.mjs                      # -> public/watch
 *   node watch/github/scripts/build.mjs --out .preview/watch # for a local look
 *   node watch/github/scripts/build.mjs --now 2026-12-15T09:00:00Z  # freeze the clock
 */
import { resolve } from "node:path";
import { buildSite } from "../src/render.mjs";
import { DEFAULT_OUT_DIR, defaultDataDir, loadData } from "../src/store.mjs";

function arg(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index > -1 && process.argv[index + 1] ? process.argv[index + 1] : "";
}

function parseNow() {
  const raw = arg("now");
  if (!raw) return Date.now();
  const numeric = Number(raw);
  if (Number.isFinite(numeric) && numeric > 0) return numeric;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : Date.now();
}

const dataDir = arg("data") ? resolve(arg("data")) : defaultDataDir();
const outDir = arg("out") ? resolve(arg("out")) : DEFAULT_OUT_DIR;
const site = arg("site");
const data = await loadData(dataDir);
const result = await buildSite({
  data,
  now: parseNow(),
  outDir,
  configOverride: site ? { site_url: site } : undefined,
  log: console.log,
});
console.log(`[watch] ${result.monitors} monitor(s), ${result.pages} files written`);
