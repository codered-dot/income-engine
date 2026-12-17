/**
 * Append-only history ledger for stream/history/used-clips.json.
 *
 * The deterministic anti-duplication guard scans every episode folder
 * directly, and this ledger is a second permanent record. Records are only
 * appended; prior entries are never removed.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const EMPTY = { version: 1, note: "Append-only ledger of every clip and source moment used by an episode. Prior entries are never removed.", entries: [] };

function slotsOf(cut, video) {
  const out = [];
  const manifest = cut?.clips && !Array.isArray(cut.clips) && typeof cut.clips === "object" ? cut.clips : {};
  (cut?.segments || []).forEach((seg, idx) => {
    for (const side of ["left", "right"]) {
      const slot = seg?.[side];
      if (!slot) continue;
      const clipKey = slot.clipKey || slot.key;
      if (!clipKey) continue;
      const meta = manifest[clipKey] || {};
      out.push({
        video,
        segmentIndex: seg.index ?? idx,
        clipKey,
        start: Number(slot.start ?? seg.source_start),
        end: Number(slot.end ?? seg.source_end),
        sha256: slot.sha256 ?? meta.sha256 ?? null,
        vodId: slot.vodId ?? meta.vodId ?? null,
        vodOffsetSec: slot.vodOffsetSec ?? meta.vodOffsetSec ?? null,
      });
    }
  });
  return out;
}

/** Append all slots of one episode's cut files. Returns newly added count. */
export function appendEpisodeHistory(episode, { episodesDir = "stream/episodes", historyPath = "stream/history/used-clips.json" } = {}) {
  const dir = join(episodesDir, episode);
  const shortPath = join(dir, "cut-short.json");
  const longPath = join(dir, "cut-long.json");
  if (!existsSync(shortPath) || !existsSync(longPath)) return { added: 0, total: 0, skipped: "cut files missing" };
  let ledger = EMPTY;
  if (existsSync(historyPath)) {
    ledger = JSON.parse(readFileSync(historyPath, "utf8"));
    if (!Array.isArray(ledger.entries)) ledger.entries = [];
  }
  const existing = new Set(ledger.entries.map((e) => `${e.episode}|${e.video}|${e.segmentIndex}|${e.clipKey}|${e.start}|${e.end}`));
  const records = [
    ...slotsOf(JSON.parse(readFileSync(shortPath, "utf8")), "short"),
    ...slotsOf(JSON.parse(readFileSync(longPath, "utf8")), "long"),
  ].map((e) => ({ episode, ...e }));
  let added = 0;
  for (const rec of records) {
    const key = `${rec.episode}|${rec.video}|${rec.segmentIndex}|${rec.clipKey}|${rec.start}|${rec.end}`;
    if (existing.has(key)) continue;
    existing.add(key);
    ledger.entries.push(rec);
    added += 1;
  }
  if (added > 0 || !existsSync(historyPath)) {
    mkdirSync(dirname(historyPath), { recursive: true });
    ledger.updated_at = new Date().toISOString();
    writeFileSync(historyPath, `${JSON.stringify(ledger, null, 2)}\n`);
  }
  return { added, total: ledger.entries.length };
}

export function historySlots(episode, opts = {}) {
  const dir = join(opts.episodesDir || "stream/episodes", episode);
  const shortPath = join(dir, "cut-short.json");
  const longPath = join(dir, "cut-long.json");
  if (!existsSync(shortPath) || !existsSync(longPath)) return [];
  return [
    ...slotsOf(JSON.parse(readFileSync(shortPath, "utf8")), "short"),
    ...slotsOf(JSON.parse(readFileSync(longPath, "utf8")), "long"),
  ].map((e) => ({ episode, ...e }));
}
