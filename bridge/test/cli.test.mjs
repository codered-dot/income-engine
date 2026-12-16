/**
 * CLI end-to-end tests with no browser: manual-only gate, manual pack,
 * record-answer, and fallback through a fake driver and a fixture registry.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { loadRegistry } from "../lib/providers.mjs";
import { ANSWER_CONTRACT, EXIT } from "../lib/engine.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const BRIDGE = dirname(HERE);
const REPO = dirname(BRIDGE);
const ASK = join(BRIDGE, "ask.mjs");
const FAKE_DRIVER = join(HERE, "fake-driver.mjs");

function runCli(args, { env = {} } = {}) {
  return spawnSync(process.execPath, [ASK, ...args], {
    encoding: "utf8",
    cwd: REPO,
    env: { ...process.env, ...env },
    timeout: 30000,
  });
}

function workdir() {
  const dir = mkdtempSync(join(tmpdir(), "bridge-cli-"));
  const prompt = join(dir, "in.md");
  writeFileSync(prompt, "What is the best next step? Answer in one line.");
  return { dir, prompt, state: join(dir, "state.json") };
}

function allowedFixture(dir, ids) {
  const registry = structuredClone(loadRegistry());
  for (const id of ids) {
    const provider = registry.providers[id];
    provider.automation_policy = "allowed";
    provider.policy_basis = "test fixture: written permission from the provider";
    provider.automation ??= {
      input: ["textarea"],
      send: [],
      answer: [".answer"],
      busy: [],
      paused: [],
      model: { steps: [], verify_any: [] },
    };
  }
  const file = join(dir, "providers.json");
  writeFileSync(file, JSON.stringify(registry, null, 2));
  return file;
}

test("--list shows every provider, its policy and its guide", () => {
  const res = runCli(["--list"]);
  assert.equal(res.status, EXIT.OK);
  assert.match(res.stdout, /aistudio/);
  assert.match(res.stdout, /manual_only/);
  assert.match(res.stdout, /bridge\/manual\/aistudio\.md/);
  assert.match(res.stdout, /kimi/);

  const json = runCli(["--list", "--json"]);
  assert.equal(json.status, EXIT.OK);
  const parsed = JSON.parse(json.stdout);
  assert.equal(parsed.checked, "2026-12-16");
  assert.equal(parsed.providers.length, 9);
  assert.ok(parsed.providers.every((p) => p.policy === "manual_only"));
});

test("--help prints usage and exits 0", () => {
  const res = runCli(["--help"]);
  assert.equal(res.status, EXIT.OK);
  assert.match(res.stdout, /Usage:/);
  assert.match(res.stdout, /--record-answer/);
});

test("automation request for manual_only providers exits 3, prints nothing to stdout and points to the manual flow", () => {
  const { prompt, state } = workdir();
  const res = runCli(["--provider=aistudio,qwen", `--prompt-file=${prompt}`, `--state=${state}`]);
  assert.equal(res.status, EXIT.MANUAL_ONLY);
  assert.equal(res.stdout, "");
  assert.match(res.stderr, /manual_only/);
  assert.match(res.stderr, /bridge\/manual\/aistudio\.md/);
  assert.match(res.stderr, /--manual/);
  assert.equal(existsSync(state), false, "a refused run does not touch state");
});

test("unknown provider or missing prompt is a usage error (exit 2)", () => {
  const { prompt } = workdir();
  assert.equal(runCli(["--provider=nope", `--prompt-file=${prompt}`]).status, EXIT.USAGE);
  assert.equal(runCli(["--provider=qwen"]).status, EXIT.USAGE);
  assert.equal(runCli(["--provider=qwen", "--prompt-file=/nonexistent/in.md"]).status, EXIT.USAGE);
});

test("--manual prints the pack with URL, model steps, prompt and record command", () => {
  const { prompt } = workdir();
  const res = runCli(["--manual", "--provider=qwen", `--prompt-file=${prompt}`]);
  assert.equal(res.status, EXIT.OK);
  assert.match(res.stdout, /Manual bridge pack: Qwen Chat \(qwen\)/);
  assert.match(res.stdout, /URL: https:\/\/chat\.qwen\.ai/);
  assert.match(res.stdout, /Qwen3\.8-Max/);
  assert.match(res.stdout, /What is the best next step\?/);
  assert.ok(res.stdout.includes(ANSWER_CONTRACT));
  assert.match(res.stdout, /--record-answer=raw\.txt --out=out\.md/);

  const raw = runCli(["--manual", "--provider=kimi", `--prompt-file=${prompt}`, "--raw-prompt"]);
  assert.equal(raw.status, EXIT.OK);
  assert.ok(!raw.stdout.includes("Answer contract:"));
  assert.match(raw.stdout, /K3/);
});

test("--record-answer cleans the saved answer, writes it, and records a manual use", () => {
  const { dir, state } = workdir();
  const rawFile = join(dir, "raw.txt");
  const outFile = join(dir, "out.md");
  writeFileSync(rawFile, "Thinking...\nThought for 8 seconds\n\n## Answer\n\nFinal answer.\n\nCopy\nRegenerate\n");
  const res = runCli(["--provider=qwen", `--record-answer=${rawFile}`, `--out=${outFile}`, `--state=${state}`]);
  assert.equal(res.status, EXIT.OK, res.stderr);
  assert.equal(res.stdout, "");
  assert.equal(readFileSync(outFile, "utf8"), "## Answer\n\nFinal answer.\n");

  const saved = JSON.parse(readFileSync(state, "utf8"));
  assert.equal(saved.providers.qwen.last_result, "ok");
  assert.equal(saved.providers.qwen.quota, "ok");
  assert.equal(saved.providers.qwen.auth, "unknown", "a manual use does not sign in the automation profile");
  assert.deepEqual(saved.providers.qwen.needs_human, []);
  assert.ok(saved.providers.qwen.last_used);

  const empty = join(dir, "empty.txt");
  writeFileSync(empty, "  \n\n ");
  const bad = runCli(["--provider=qwen", `--record-answer=${empty}`, `--out=${outFile}`, `--state=${state}`]);
  assert.equal(bad.status, EXIT.EXTRACT);
  assert.match(bad.stderr, /no answer text/);
});

test("fallback with an allowed fixture: walls are recorded, the next provider answers, verification is a hard stop", () => {
  const { dir, prompt, state } = workdir();
  const registry = allowedFixture(dir, ["aistudio", "qwen", "kimi"]);
  const log = join(dir, "calls.log");

  // aistudio and kimi need a human sign-in by default in the fixture: clear them by hand.
  for (const id of ["aistudio", "kimi"]) {
    const mark = runCli([`--provider=${id}`, "--mark-signed-in", `--registry=${registry}`, `--state=${state}`]);
    assert.equal(mark.status, EXIT.OK, mark.stderr);
  }

  const base = [`--provider=aistudio,qwen,kimi`, `--prompt-file=${prompt}`, `--registry=${registry}`, `--state=${state}`, `--driver=${FAKE_DRIVER}`];

  const first = runCli(base, {
    env: {
      BRIDGE_FAKE_LOG: log,
      BRIDGE_FAKE_SCENARIO: JSON.stringify({
        aistudio: { code: "SIGNED_OUT", message: "aistudio: sign in again" },
        qwen: { code: "RATE_LIMITED", message: "qwen: limit" },
        kimi: { answer: "Kimi answer." },
      }),
    },
  });
  assert.equal(first.status, EXIT.OK, first.stderr);
  assert.equal(first.stdout, "Kimi answer.\n");
  assert.deepEqual(readFileSync(log, "utf8").trim().split("\n"), ["aistudio", "qwen", "kimi"]);
  let saved = JSON.parse(readFileSync(state, "utf8"));
  assert.equal(saved.providers.aistudio.auth, "signed_out");
  assert.deepEqual(saved.providers.aistudio.needs_human, ["sign_in"]);
  assert.equal(saved.providers.qwen.quota, "limited");
  assert.ok(saved.providers.qwen.cooldown_until.endsWith("T00:00:00.000Z"));
  assert.equal(saved.providers.kimi.last_result, "ok");

  // Second run: aistudio skipped (sign-in), qwen skipped (cooldown), kimi hits a verification wall.
  writeFileSync(log, "");
  const second = runCli(base, {
    env: {
      BRIDGE_FAKE_LOG: log,
      BRIDGE_FAKE_SCENARIO: JSON.stringify({ kimi: { code: "VERIFICATION_REQUIRED", message: "hard stop: verify it's you" } }),
    },
  });
  assert.equal(second.status, EXIT.HUMAN_NEEDED, second.stderr);
  assert.equal(second.stdout, "");
  assert.deepEqual(readFileSync(log, "utf8").trim().split("\n"), ["kimi"]);
  assert.match(second.stderr, /verification_required/);
  assert.match(second.stderr, /needs a human/);
  saved = JSON.parse(readFileSync(state, "utf8"));
  assert.equal(saved.providers.kimi.auth, "verification_required");
  assert.ok(saved.providers.kimi.needs_human.includes("verification"));

  // Third run: every provider stops without calling the driver.
  writeFileSync(log, "");
  const third = runCli(base, { env: { BRIDGE_FAKE_LOG: log } });
  assert.equal(third.status, EXIT.HUMAN_NEEDED, third.stderr);
  assert.equal(readFileSync(log, "utf8"), "");
  assert.match(third.stderr, /needs a human/);

  // Reset qwen, and it answers on the next run.
  const reset = runCli(["--provider=qwen", "--reset", `--registry=${registry}`, `--state=${state}`]);
  assert.equal(reset.status, EXIT.OK, reset.stderr);
  writeFileSync(log, "");
  const fourth = runCli(base, {
    env: { BRIDGE_FAKE_LOG: log, BRIDGE_FAKE_SCENARIO: JSON.stringify({ qwen: { answer: "Qwen answer." } }) },
  });
  assert.equal(fourth.status, EXIT.OK, fourth.stderr);
  assert.equal(fourth.stdout, "Qwen answer.\n");
  assert.deepEqual(readFileSync(log, "utf8").trim().split("\n"), ["qwen"]);
});

test("all allowed providers failing gives exit 4 and shows the manual fallback", () => {
  const { dir, prompt, state } = workdir();
  const registry = allowedFixture(dir, ["zai"]);
  const res = runCli(["--provider=zai", `--prompt-file=${prompt}`, `--registry=${registry}`, `--state=${state}`, `--driver=${FAKE_DRIVER}`], {
    env: { BRIDGE_FAKE_SCENARIO: JSON.stringify({ zai: { code: "ERROR", message: "boom" } }) },
  });
  assert.equal(res.status, EXIT.FAILED, res.stderr);
  assert.equal(res.stdout, "");
  assert.match(res.stderr, /boom/);
  assert.match(res.stderr, /Manual fallback: node bridge\/ask\.mjs --manual --provider=zai/);
  const saved = JSON.parse(readFileSync(state, "utf8"));
  assert.equal(saved.providers.zai.last_result, "error");
});
