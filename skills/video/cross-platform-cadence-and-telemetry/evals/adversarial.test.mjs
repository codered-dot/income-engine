import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const GATE = resolve(HERE, "..", "scripts", "gate.mjs");

test("cross-platform-cadence-and-telemetry: adversarial fixture fails closed with machine-readable errors", () => {
  const dir = mkdtempSync(join(tmpdir(), "cross-platform-cadence-and-telemetry-eval-"));
  writeFileSync(join(dir, "record.json"), JSON.stringify({ clips: [{ key: "bad:1", title: "TTS voice-over music", creator: "", page: "", licence: "" }] }));
  writeFileSync(join(dir, "cut-short.json"), JSON.stringify({ width: 100, height: 100, segments: [{ clip: "bad:1", seconds: 99, action: { anchor_used: false } }], audio: { source: "tts", generated: ["voice_over"], tts: true } }));
  writeFileSync(join(dir, "cut-long.json"), JSON.stringify({ width: 100, height: 100, segments: [{ clip: "bad:1", seconds: 99, action: { anchor_used: false } }], audio: { source: "tts", generated: ["voice_over"], tts: true } }));
  writeFileSync(join(dir, "seo.json"), JSON.stringify({ platforms: { youtube: { short: { title: "x" } }, tiktok: { short: { caption: "x" } } } }));
  const r = spawnSync(process.execPath, [GATE, "--episode", dir, "--no-write"], { encoding: "utf8" });
  assert.notEqual(r.status, 0, "gate must exit non-zero on poisoned evidence");
  const out = JSON.parse(r.stdout);
  assert.equal(out.ok, false);
  assert.equal(out.skill, "cross-platform-cadence-and-telemetry");
  assert.ok(Array.isArray(out.errors) && out.errors.length > 0, "machine-readable errors");
  assert.ok(out.errors.every((e) => e.code && e.code !== "GATE_CRASHED"), "no gate crash");
});
