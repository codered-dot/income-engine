/**
 * Self-test for the clip ledger. It proves the two guards work, using footage
 * it makes itself, so the test never touches the real ledger.
 *
 *   1. a clip is added to a temporary ledger
 *   2. a re-encoded copy of that clip, under a different URL, must be REFUSED
 *   3. a clip with different pictures must be CLEAR
 *
 *   node loop/selftest.mjs
 *
 * Uses FFMPEG from the environment, else "ffmpeg" on PATH.
 */
import { execFileSync } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const FFMPEG = process.env.FFMPEG || "ffmpeg";
const dir = await mkdtemp(join(tmpdir(), "clip-ledger-"));
const ledgerPath = join(dir, "clips.json");

const ff = (...args) =>
  execFileSync(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: ["ignore", "pipe", "pipe"] });

const runLedger = (args) => {
  try {
    const stdout = execFileSync(process.execPath, [new URL("./clip-ledger.mjs", import.meta.url).pathname, ...args], {
      encoding: "utf8",
      env: { ...process.env, CLIP_LEDGER: ledgerPath, FFMPEG },
    });
    return { code: 0, json: JSON.parse(stdout) };
  } catch (err) {
    let json = null;
    try {
      json = JSON.parse(String(err.stdout || ""));
    } catch {
      json = { raw: String(err.stdout || "").slice(0, 400) };
    }
    return { code: err.status ?? 1, json };
  }
};

const a = join(dir, "a.mp4");
const a2 = join(dir, "a-reencoded.mp4");
const b = join(dir, "b.mp4");

ff("-f", "lavfi", "-i", "testsrc2=size=640x360:rate=30:duration=6", "-pix_fmt", "yuv420p", a);
ff("-i", a, "-vf", "scale=320:180", "-c:v", "libx264", "-crf", "34", a2);
ff("-f", "lavfi", "-i", "color=c=blue:size=640x360:rate=30:duration=6,drawbox=x=0:y=0:w=220:h=360:color=yellow:t=fill",
  "-pix_fmt", "yuv420p", b);

const checks = [];
const added = runLedger(["add", "--url", "https://example.test/clip-a/", "--author", "Selftest",
  "--licence", "CC0", "--licence-url", "https://creativecommons.org/publicdomain/zero/1.0/",
  "--episode", "selftest", "--file", a]);
checks.push({ name: "add a fresh clip", pass: added.code === 0 && added.json.verdict === "ADDED" });

const reencoded = runLedger(["check", "--url", "https://example.test/another-name.mp4", "--file", a2]);
checks.push({
  name: "refuse the same footage re-encoded under a new URL",
  pass: reencoded.code === 1 && reencoded.json.reason === "FRAME_MATCH",
  got: reencoded.json,
});

const sameUrl = runLedger(["check", "--url", "https://example.test/clip-a/"]);
checks.push({ name: "refuse the same source URL", pass: sameUrl.code === 1 && sameUrl.json.reason === "SOURCE_URL_USED" });

const fresh = runLedger(["check", "--url", "https://example.test/clip-b/", "--file", b]);
checks.push({ name: "clear different footage", pass: fresh.code === 0 && fresh.json.verdict === "CLEAR" });

const failed = checks.filter((c) => !c.pass);
console.log(JSON.stringify({ dir, checks, result: failed.length ? "FAIL" : "PASS" }, null, 2));
process.exit(failed.length ? 1 : 0);
