/**
 * The footage ledger: one row per clip that became part of an episode.
 *
 * stream/edit.mjs calls loadLedger() and recordEpisode(). The ledger is written
 * only after both the Short and the Long exist. A clip already recorded for the
 * same episode is not added twice; a clip already used by another episode is
 * refused, so the same footage cannot be published again by accident.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const DEFAULT_PATH = process.env.FOOTAGE_LEDGER || resolve(ROOT, "footage/used.json");

export function loadLedger(path = DEFAULT_PATH) {
  if (!existsSync(path)) return { clips: [] };
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8"));
    return { ...parsed, clips: Array.isArray(parsed.clips) ? parsed.clips : [] };
  } catch {
    return { clips: [] };
  }
}

export function recordEpisode({ episode, clips = [], title = "" }, path = DEFAULT_PATH) {
  const ledger = loadLedger(path);
  const added = [];
  const refused = [];
  const seen = new Set(ledger.clips.map((clip) => String(clip.key || clip.sha256 || "")));
  for (const clip of clips) {
    const key = String(clip.key || clip.sha256 || "");
    if (!key) {
      refused.push({ clip, reason: "NO_KEY" });
      continue;
    }
    if (seen.has(key)) {
      refused.push({ clip, reason: "ALREADY_RECORDED" });
      continue;
    }
    const row = {
      key,
      sha256: clip.sha256 || null,
      episode,
      title,
      source: clip.source || null,
      creator: clip.creator || clip.author || null,
      page: clip.page || null,
      path: clip.path || null,
      at: new Date().toISOString(),
    };
    ledger.clips.push(row);
    seen.add(key);
    added.push(row);
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify({ ...ledger, updatedAt: new Date().toISOString() }, null, 2)}\n`);
  return { added, refused, path, total: ledger.clips.length };
}
