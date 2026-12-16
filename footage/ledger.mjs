/**
 * The clip ledger: one record per source file that has ever gone into an
 * episode, and the hard rule that no source file may go into two episodes.
 *
 * `footage/used.json` holds the records. A record is keyed twice, by file id
 * and by sha256, so the same clip is refused whether it comes back under a new
 * name or from a mirror.
 *
 * The renderer calls `assertFresh` before it draws a frame and `recordEpisode`
 * after the file passes. A clip that is already in the ledger for a different
 * episode stops the render; fewer than `MIN_FRESH` fresh clips stops it too.
 */

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = resolve(HERE, "..");
export const LEDGER_PATH = join(HERE, "used.json");
export const MIN_FRESH = 6;

export function clipId(clip) {
  const source = String(clip.source ?? "unknown").toLowerCase();
  const fileId = String(clip.file_id ?? clip.title ?? clip.id ?? "").trim();
  return `${source}:${fileId}`;
}

export function sha256File(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

export function loadLedger(path = LEDGER_PATH) {
  if (!existsSync(path)) return { version: 1, note: "Global clip ledger. No source file may go into two episodes.", clips: [] };
  const body = JSON.parse(readFileSync(path, "utf8"));
  if (!Array.isArray(body.clips)) body.clips = [];
  return body;
}

export function saveLedger(ledger, path = LEDGER_PATH) {
  mkdirSync(dirname(path), { recursive: true });
  const out = { ...ledger, updated_at: new Date().toISOString() };
  writeFileSync(path, `${JSON.stringify(out, null, 2)}\n`);
  return path;
}

/** Index both keys, so a lookup never has to walk the list twice. */
function index(ledger) {
  const byId = new Map();
  const bySha = new Map();
  for (const rec of ledger.clips) {
    if (rec.id) byId.set(rec.id, rec);
    if (rec.file_id) byId.set(`${rec.source}:${rec.file_id}`, rec);
    if (rec.sha256) bySha.set(rec.sha256, rec);
  }
  return { byId, bySha };
}

/**
 * The ledger record that blocks this clip, or null.
 * A clip from the same episode does not block a re-render of that episode.
 */
export function duplicateOf(clip, ledger, { episode = null } = {}) {
  const { byId, bySha } = index(ledger);
  const id = clipId(clip);
  const hit = byId.get(id) ?? (clip.sha256 ? bySha.get(clip.sha256) : null) ?? null;
  if (!hit) return null;
  if (episode && hit.episode === episode) return null;
  return hit;
}

/**
 * The gate. Returns the verdict; never throws, so a caller can report why.
 * `clips` is the exact list that would go into the cut, one entry per cut segment.
 */
export function freshnessGate({ episode, clips, ledger = loadLedger(), min = MIN_FRESH }) {
  const unique = [];
  const seen = new Set();
  for (const clip of clips) {
    const id = clipId(clip);
    if (seen.has(id)) {
      // Two segments from one source file is a repeat inside one video.
      continue;
    }
    seen.add(id);
    unique.push(clip);
  }
  const duplicates = [];
  for (const clip of unique) {
    const hit = duplicateOf(clip, ledger, { episode });
    if (hit) duplicates.push({ id: clipId(clip), title: clip.title ?? null, used_in: hit.episode, sha256: hit.sha256 });
  }
  const fresh = unique.filter((c) => !duplicates.some((d) => d.id === clipId(c)));
  const ok = duplicates.length === 0 && fresh.length >= min;
  const failed = [];
  if (duplicates.length) failed.push(`${duplicates.length} clip(s) already used in another episode: ${duplicates.map((d) => `${d.title ?? d.id} (${d.used_in})`).join("; ")}`);
  if (fresh.length < min) failed.push(`only ${fresh.length} fresh clips, ${min} needed`);
  return {
    ok,
    episode,
    clips: unique.length,
    fresh: fresh.length,
    need: min,
    duplicates,
    failed,
    freshClips: fresh,
    at: new Date().toISOString(),
  };
}

/** Same as the gate, but a refusal is an error with the reason in it. */
export function assertFresh(args) {
  const verdict = freshnessGate(args);
  if (!verdict.ok) throw new Error(`fresh footage gate refused ${args.episode}: ${verdict.failed.join(" | ")}`);
  return verdict;
}

/** Append one record per clip. Refuses a clip that is already in another episode. */
export function recordEpisode({ episode, clips, title = null, path = LEDGER_PATH, ledger = loadLedger(path), at = new Date().toISOString() }) {
  const added = [];
  const refused = [];
  for (const clip of clips) {
    const hit = duplicateOf(clip, ledger, { episode });
    if (hit) {
      refused.push({ id: clipId(clip), title: clip.title ?? null, used_in: hit.episode });
      continue;
    }
    const existing = ledger.clips.find((r) => r.id === clipId(clip) && r.episode === episode);
    if (existing) continue;
    const record = {
      id: clipId(clip),
      source: clip.source,
      file_id: clip.file_id ?? clip.title ?? clip.id,
      title: clip.title ?? null,
      author: clip.author ?? "unknown",
      licence: clip.licence ?? "unknown",
      licence_url: clip.licence_url ?? null,
      checked_at: clip.checked_at ?? null,
      share_alike: Boolean(clip.share_alike),
      page: clip.page ?? clip.url ?? null,
      file_url: clip.file_url ?? clip.download_url ?? null,
      sha256: clip.sha256 ?? null,
      bytes: clip.bytes ?? null,
      width: clip.width ?? null,
      height: clip.height ?? null,
      seconds: clip.seconds ?? null,
      episode,
      title_of_episode: title,
      used_at: at,
    };
    ledger.clips.push(record);
    added.push(record);
  }
  if (added.length) saveLedger(ledger, path);
  return { added, refused, path, total: ledger.clips.length };
}

/** Seed from a pool file or a list of records without going through a render. */
export function seedEpisode({ episode, clips, title = null, path = LEDGER_PATH }) {
  return recordEpisode({ episode, clips, title, path });
}
