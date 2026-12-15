import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * The repository is the store. Four small JSON files under watch/github/data:
 *
 *   config.json    what the product is (repo, site URL, Stripe Pro link)
 *   monitors.json  every monitor: id, owner (GitHub login), issue, name, url
 *   status.json    the last check per monitor, compact history, last run
 *   pro.json       Pro grants per GitHub login (Stripe ids, no email, no card)
 *
 * Workflows commit only what changed, so a quiet run makes no commit.
 */

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
export const DATA_DIR = join(REPO_ROOT, "watch/github/data");
export const DEFAULT_OUT_DIR = join(REPO_ROOT, "public/watch");

const FILES = {
  config: "config.json",
  monitors: "monitors.json",
  status: "status.json",
  pro: "pro.json",
};

export function defaultDataDir(env = process.env) {
  return env.WATCH_DATA_DIR ? resolve(env.WATCH_DATA_DIR) : DATA_DIR;
}

export async function loadData(dir = defaultDataDir()) {
  const read = async (name, fallback) => {
    const file = join(dir, name);
    if (!existsSync(file)) {
      if (fallback === undefined) throw new Error(`Missing data file: ${file}`);
      return structuredClone(fallback);
    }
    const raw = await readFile(file, "utf8").catch((error) => {
      throw new Error(`Cannot read ${file}: ${error.message}`);
    });
    try {
      return JSON.parse(raw);
    } catch (error) {
      throw new Error(`${file} is not valid JSON: ${error.message}`);
    }
  };

  const config = await read(FILES.config);
  if (!config || typeof config !== "object") throw new Error(`${FILES.config} must be a JSON object`);

  const monitors = await read(FILES.monitors, { schema: 1, monitors: [] });
  const status = await read(FILES.status, { schema: 1, last_run: null, last_pages_at: 0, checks: {} });
  const pro = await read(FILES.pro, { schema: 1, grants: [] });

  if (!Array.isArray(monitors.monitors)) monitors.monitors = [];
  if (!Array.isArray(pro.grants)) pro.grants = [];
  if (!status.checks || typeof status.checks !== "object") status.checks = {};
  return { config, monitors, status, pro };
}

/** Writes only the files that changed. Returns the paths that were written. */
export async function saveData(dir, data) {
  const changed = [];
  for (const key of ["config", "monitors", "status", "pro"]) {
    if (!data[key]) continue;
    const file = join(dir, FILES[key]);
    const next = `${JSON.stringify(data[key], null, 2)}\n`;
    let prev = "";
    try {
      prev = await readFile(file, "utf8");
    } catch {
      prev = "";
    }
    if (prev !== next) {
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, next);
      changed.push(file);
    }
  }
  return changed;
}

/** The absolute page URL of a monitor's status page. */
export function statusPageUrl(config, monitorId) {
  const base = String(config?.site_url || "").replace(/\/+$/, "/");
  return `${base}status/${monitorId}/`;
}

export function siteUrl(config, path = "") {
  const base = String(config?.site_url || "").replace(/\/+$/, "/");
  return `${base}${String(path || "").replace(/^\/+/, "")}`;
}

export function repoUrl(config) {
  return `https://github.com/${config.repo}`;
}

/** A link that opens a GitHub issue form, with field values prefilled by id. */
export function issueFormUrl(config, template, fields = {}) {
  const url = new URL(`https://github.com/${config.repo}/issues/new`);
  url.searchParams.set("template", template);
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined && value !== null && String(value) !== "") url.searchParams.set(key, String(value));
  }
  return url.toString();
}
