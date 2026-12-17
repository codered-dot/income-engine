/**
 * Published fingerprint baseline for skill 9 (anti-duplication).
 * Adds one Short and one Long entry after a real broadcast. Never removes
 * entries; keeps the last 100 per kind.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const FILE = "loop/fingerprints.json";

function readJson(path, fallback) {
  if (!existsSync(path)) return fallback;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return fallback;
  }
}

function keysOf(seg) {
  const keys = [];
  if (seg?.clip) keys.push(seg.clip);
  if (Array.isArray(seg?.clipsUsed)) keys.push(...seg.clipsUsed);
  if (seg?.left?.key) keys.push(seg.left.key);
  if (seg?.right?.key) keys.push(seg.right.key);
  return keys.filter(Boolean);
}

function windowsOf(segs) {
  return segs
    .filter((s) => s && s.clip && Number.isFinite(Number(s.source_start)) && Number.isFinite(Number(s.source_end)))
    .map((s) => ({ clip: s.clip, start: Number(Number(s.source_start).toFixed(2)), end: Number(Number(s.source_end).toFixed(2)) }));
}

export function recordEpisodeFingerprints(root, episodeId, { links = [], at = new Date().toISOString() } = {}) {
  const dir = join(root, "stream", "episodes", episodeId);
  const path = join(root, FILE);
  const data = readJson(path, { version: 1, updated_at: null, items: [] }) || { version: 1, items: [] };
  const items = Array.isArray(data.items) ? data.items : [];
  const urlFor = (kind) => {
    const row = (links || []).find((l) => l && l.kind === kind && l.url);
    return row?.url || null;
  };
  let added = 0;
  for (const kind of ["short", "long"]) {
    const cutPath = join(dir, kind === "short" ? "cut-short.json" : "cut-long.json");
    if (!existsSync(cutPath)) continue;
    let cut;
    try {
      cut = JSON.parse(readFileSync(cutPath, "utf8"));
    } catch {
      continue;
    }
    const hash = cut.fingerprint?.hash || null;
    if (!hash) continue;
    const segs = kind === "short" ? cut.segments || [] : [...(cut.hook || []), ...(cut.segments || [])];
    const entry = {
      episode: episodeId,
      kind,
      platform: "youtube",
      url: urlFor(kind),
      published_at: at,
      hash,
      source_clips: [...new Set(segs.flatMap(keysOf))],
      source_windows: windowsOf(segs),
    };
    const existing = items.findIndex((i) => i.episode === episodeId && i.kind === kind);
    if (existing >= 0) items[existing] = { ...items[existing], ...entry, published_at: items[existing].published_at || at };
    else {
      items.push(entry);
      added += 1;
    }
  }
  for (const kind of ["short", "long"]) {
    const rows = items.filter((i) => i.kind === kind);
    if (rows.length > 100) {
      const keep = new Set(rows.slice(-100));
      for (let i = items.length - 1; i >= 0; i -= 1) {
        if (items[i].kind === kind && !keep.has(items[i])) items.splice(i, 1);
      }
    }
  }
  data.version = 1;
  data.updated_at = at;
  data.items = items;
  mkdirSync(join(root, "loop"), { recursive: true });
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
  return { path: FILE, added, total: items.length, episode: episodeId };
}
