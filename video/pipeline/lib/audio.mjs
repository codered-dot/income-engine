/**
 * The two audio helpers stream/edit.mjs needs, with no extra package.
 *
 * decodePcm() returns the clip's own track as signed 16-bit mono PCM. The
 * renderer uses it only to find the loud windows; it never mixes a second track.
 * probe() reads the duration from ffprobe.
 */
import { execFileSync } from "node:child_process";

export function decodePcm(ffmpeg, file, rate = 16000) {
  return execFileSync(
    ffmpeg,
    ["-v", "error", "-i", file, "-map", "0:a:0", "-f", "s16le", "-ac", "1", "-ar", String(rate), "-"],
    { maxBuffer: 1024 * 1024 * 1024 },
  );
}

export function probe(ffprobe, file) {
  const raw = execFileSync(
    ffprobe,
    ["-v", "error", "-show_entries", "format=duration", "-of", "json", file],
    { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  );
  const parsed = JSON.parse(raw || "{}");
  const seconds = Number(parsed?.format?.duration);
  return { seconds: Number.isFinite(seconds) ? seconds : 0 };
}
