// Build the web copy of one episode: the MP4 that GitHub Pages can serve, the
// 1200x630 poster and the WebVTT captions. The 1080p master stays where it is
// and is never touched.
//
// Usage (from the repo root):
//   FFMPEG=/path/to/ffmpeg node formats/make-web.mjs formats/episodes/<slug>
//
// Output: blog/public/video/<slug>/<slug>-web.mp4, ...-poster-1200x630.jpg,
// <slug>.vtt. The blog export copies this folder to /video/<slug>/ on the site.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const episodeDir = resolve(process.argv[2] || "");
if (!existsSync(join(episodeDir, "cut.json"))) {
  console.error("usage: node formats/make-web.mjs formats/episodes/<slug>");
  process.exit(1);
}

const FFMPEG = process.env.FFMPEG || "ffmpeg";
const cut = JSON.parse(readFileSync(join(episodeDir, "cut.json"), "utf8"));
const slug = cut.slug;
const outDir = join(root, "blog", "public", "video", slug);
mkdirSync(outDir, { recursive: true });

const mp4 = join(outDir, `${slug}-web.mp4`);
const poster = join(outDir, `${slug}-poster-1200x630.jpg`);
const vtt = join(outDir, `${slug}.vtt`);

// The web copy: same picture size as the master, smaller bit rate, and the moov
// atom first so a browser can start before the whole file arrives. The cap is
// 20 MB for a short and 24 MB for a long cut; this encode lands near 17 MB.
execFileSync(
  FFMPEG,
  [
    "-y",
    "-i", cut.file,
    "-c:v", "libx264",
    "-preset", "slow",
    "-crf", "24",
    "-maxrate", "3.4M",
    "-bufsize", "7M",
    "-pix_fmt", "yuv420p",
    "-movflags", "+faststart",
    "-c:a", "aac",
    "-b:a", "128k",
    "-ar", "48000",
    mp4,
  ],
  { stdio: ["ignore", "ignore", "pipe"] },
);

// The poster comes from the episode's own 16:9 thumbnail, cropped to the
// 1200x630 shape that link previews use.
const thumb = join(episodeDir, "thumb-1280x720.jpg");
if (existsSync(thumb)) {
  execFileSync(FFMPEG, ["-y", "-i", thumb, "-vf", "scale=1200:-2,crop=1200:630", "-q:v", "3", poster], {
    stdio: ["ignore", "ignore", "pipe"],
  });
} else {
  console.error(`no thumbnail at ${thumb}, so no poster was written`);
}

// The captions are the same lines the cut burns in, with the same times.
function stamp(seconds) {
  const ms = Math.round(seconds * 1000);
  const h = String(Math.floor(ms / 3600000)).padStart(2, "0");
  const m = String(Math.floor((ms % 3600000) / 60000)).padStart(2, "0");
  const s = String(Math.floor((ms % 60000) / 1000)).padStart(2, "0");
  const rest = String(ms % 1000).padStart(3, "0");
  return `${h}:${m}:${s}.${rest}`;
}

const cues = cut.shots.map((shot, index) => {
  const start = shot.start;
  const end = shot.start + shot.seconds;
  return `${index + 1}\n${stamp(start)} --> ${stamp(end)}\n${shot.text}\n`;
});
writeFileSync(vtt, `WEBVTT\n\n${cues.join("\n")}`);

const size = (path) => (existsSync(path) ? statSync(path).size : 0);
const mb = (bytes) => (bytes / 1024 / 1024).toFixed(2);
const webBytes = size(mp4);
const posterBytes = size(poster);
console.log(`web copy   ${mp4}  ${webBytes} B = ${mb(webBytes)} MB`);
console.log(`poster     ${poster}  ${posterBytes} B`);
console.log(`captions   ${vtt}  ${cut.shots.length} cues`);
const capMb = cut.seconds > 60 ? 24 : 20;
if (webBytes > capMb * 1024 * 1024) {
  console.error(`FAIL ${mb(webBytes)} MB is over the ${capMb} MB cap. Do not ship it: raise the CRF and look again.`);
  process.exitCode = 1;
} else {
  console.log(`OK under the ${capMb} MB cap`);
}
