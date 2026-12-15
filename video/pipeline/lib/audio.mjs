/**
 * The two audio helpers stream/edit.mjs needs, with no extra package.
 *
 * decodePcm() returns the clip's own track as signed 16-bit mono PCM. The
 * renderer uses it only to find the loud windows; it never mixes a second track.
 * probe() reads the duration and stream facts from ffprobe.
 */
import { execFileSync } from "node:child_process";

export function decodePcm(ffmpeg, file, rate = 16000) {
  return execFileSync(
    ffmpeg,
    ["-v", "error", "-i", file, "-map", "0:a:0", "-f", "s16le", "-ac", "1", "-ar", String(rate), "-"],
    { maxBuffer: 1024 * 1024 * 1024 },
  );
}

function rateToFps(rate) {
  const text = String(rate || "").trim();
  if (!text) return null;
  if (text.includes("/")) {
    const [num, den] = text.split("/").map(Number);
    if (Number.isFinite(num) && Number.isFinite(den) && den !== 0) return Number((num / den).toFixed(3));
    return null;
  }
  const n = Number(text);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function probe(ffprobe, file) {
  const raw = execFileSync(
    ffprobe,
    [
      "-v", "error",
      "-show_entries", "format=duration,bit_rate:stream=codec_type,codec_name,profile,width,height,r_frame_rate,avg_frame_rate,bit_rate",
      "-of", "json", file,
    ],
    { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  );
  const parsed = JSON.parse(raw || "{}");
  const seconds = Number(parsed?.format?.duration);
  const streams = Array.isArray(parsed?.streams) ? parsed.streams : [];
  const video = streams.find((s) => s.codec_type === "video") || null;
  const audio = streams.find((s) => s.codec_type === "audio") || null;
  const fps = rateToFps(video?.avg_frame_rate) ?? rateToFps(video?.r_frame_rate) ?? 0;
  const vBitRate = Number(video?.bit_rate || parsed?.format?.bit_rate);
  return {
    seconds: Number.isFinite(seconds) ? seconds : 0,
    width: Number(video?.width) || 0,
    height: Number(video?.height) || 0,
    fps,
    codec: video?.codec_name || null,
    profile: video?.profile || null,
    audioCodec: audio?.codec_name || null,
    vBitRate: Number.isFinite(vBitRate) && vBitRate > 0 ? vBitRate : null,
  };
}
