/**
 * Run all 10 VIDEO skill gates on one episode folder and return one report.
 * Every gate is a separate process with its own JSON stdout and exit code.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const VIDEO_ROOT = resolve(HERE, "..");

export const GATE_SKILLS = [
  "rights-and-audio-hygiene",
  "action-spike-segmentation",
  "dead-air-and-pacing-control",
  "transformative-visual-storytelling",
  "vertical-reframe-and-safe-zones",
  "diegetic-sfx-and-loudness-mastering",
  "platform-native-title-and-hook-copy",
  "high-ctr-thumbnail-engineering",
  "anti-duplication-fingerprinting",
  "cross-platform-cadence-and-telemetry",
];

export function runQualityGates(episodeDir, { timeoutMs = 180000, env = process.env } = {}) {
  const gates = [];
  const failures = [];
  for (const skill of GATE_SKILLS) {
    const script = join(VIDEO_ROOT, skill, "scripts", "gate.mjs");
    if (!existsSync(script)) {
      const row = { skill, ok: false, errors: [{ code: "GATE_SCRIPT_MISSING", message: script }], evidence: {} };
      gates.push(row);
      failures.push({ skill, code: "GATE_SCRIPT_MISSING", message: script });
      continue;
    }
    const gateArgs = [script, "--episode", episodeDir, "--no-write"];
    if (env.QUALITY_GATE_NOW) gateArgs.push("--now", env.QUALITY_GATE_NOW);
    const r = spawnSync(process.execPath, gateArgs, {
      encoding: "utf8",
      timeout: timeoutMs,
      env,
      maxBuffer: 32 * 1024 * 1024,
    });
    let parsed = null;
    try {
      parsed = JSON.parse(String(r.stdout || "").trim());
    } catch {
      parsed = null;
    }
    if (!parsed) {
      const row = { skill, ok: false, errors: [{ code: "GATE_OUTPUT_INVALID", message: String(r.stderr || r.stdout || `exit ${r.status}`).slice(0, 500) }], evidence: {} };
      gates.push(row);
      failures.push({ skill, code: "GATE_OUTPUT_INVALID", message: row.errors[0].message });
      continue;
    }
    const ok = r.status === 0 && parsed.ok === true;
    gates.push({ ...parsed, ok });
    if (!ok) {
      for (const e of parsed.errors || []) failures.push({ skill, code: e.code, message: e.message });
    }
  }
  return {
    version: 1,
    at: new Date().toISOString(),
    episode: resolve(episodeDir),
    ok: failures.length === 0,
    gates,
    failures,
  };
}
