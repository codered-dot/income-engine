#!/usr/bin/env node
/**
 * Overflow web bridge CLI. See bridge/README.md.
 *
 * Manual-first: every researched provider is manual_only because its terms
 * forbid bots or automated access to the chat UI. The CLI prints a ready
 * manual pack and records the answer. Automation runs only for a provider
 * whose registry entry says automation_policy "allowed" with a policy_basis.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  BRIDGE_DIR,
  getProvider,
  loadRegistry,
  parseProviderList,
  policyAllowsAutomation,
  providerOrder,
} from "./lib/providers.mjs";
import { cleanAnswer } from "./lib/extract.mjs";
import { BridgeError, EXIT, buildManualPack, runWithFallback } from "./lib/engine.mjs";
import { loadState, markResult, markSignedIn, resetProvider, saveState } from "./lib/state.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));

const BOOL = new Set(["list", "json", "manual", "help", "all", "headless", "headed", "raw-prompt", "mark-signed-in", "reset", "html"]);
const VALUED = new Set(["provider", "prompt-file", "prompt", "out", "state", "registry", "record-answer", "driver", "profile", "timeout-ms", "poll-ms", "stable-polls"]);

function usage() {
  return `Overflow web bridge (bridge/ask.mjs)

Usage:
  node bridge/ask.mjs --list [--json]
  node bridge/ask.mjs --manual --provider=<id> --prompt-file=<in.md>
  node bridge/ask.mjs --provider=<id> --record-answer=<raw.txt> [--out=<out.md>] [--html]
  node bridge/ask.mjs --provider=<id[,id...]> --prompt-file=<in.md> [--out=<out.md>]
  node bridge/ask.mjs --all --prompt-file=<in.md>
  node bridge/ask.mjs --provider=<id> --mark-signed-in | --reset

Options:
  --provider=<id[,id...]>  Provider id(s), in fallback order. Repeatable.
  --all                    Every provider in registry order.
  --prompt-file=<path>     Prompt file (Markdown or text).
  --prompt=<text>          Prompt as text.
  --manual                 Print the manual pack for the first provider instead
                           of automating. Includes the prompt to paste.
  --raw-prompt             With --manual: do not append the answer contract.
  --record-answer=<path>   Clean a saved answer, record the manual use in
                           state.json, write the clean answer to --out/stdout.
  --html                   With --record-answer: treat the saved file as HTML.
  --out=<path>             Write the answer to a file (default: stdout).
  --state=<path>           State file (default: bridge/state.json).
  --registry=<path>        Provider registry (default: bridge/providers.json).
  --driver=<path>          Module exporting createDriver() (tests / custom).
  --profile=<dir>          Browser profile dir (env BRIDGE_PROFILE_DIR).
  --timeout-ms=<n>         Per-provider wait limit (default 600000).
  --poll-ms=<n>            Poll interval (default 750).
  --stable-polls=<n>       Unchanged polls before "done" (default 4).
  --headless | --headed    Browser mode for automation (default headed).
  --list [--json]          Show providers, policies and state.
  --mark-signed-in         Clear sign-in/verification flags for one provider.
  --reset                  Reset cooldown and flags for one provider.

Exit codes:
  0 ok   2 usage   3 manual_only (nothing automatable)   4 all providers failed
  5 human needed (sign-in or verification)   6 could not extract an answer

Manual flow at midnight:
  1. node bridge/ask.mjs --manual --provider=aistudio --prompt-file=.tmp/bridge/in.md > .tmp/bridge/pack.md
  2. Follow the pack in your own browser. Save the answer text to .tmp/bridge/raw.txt.
  3. node bridge/ask.mjs --provider=aistudio --record-answer=.tmp/bridge/raw.txt --out=.tmp/bridge/out.md
See bridge/manual/MANUAL.md and bridge/ROUTER.md.
`;
}

function parseArgs(argv) {
  const flags = {};
  const providers = [];
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith("--")) throw new BridgeError("USAGE", `unexpected argument "${token}"`);
    const body = token.slice(2);
    const eq = body.indexOf("=");
    let key;
    let value;
    if (eq >= 0) {
      key = body.slice(0, eq);
      value = body.slice(eq + 1);
    } else {
      key = body;
      if (VALUED.has(key)) {
        value = argv[++i];
        if (value === undefined) throw new BridgeError("USAGE", `--${key} needs a value`);
      } else {
        value = true;
      }
    }
    if (!BOOL.has(key) && !VALUED.has(key)) throw new BridgeError("USAGE", `unknown option --${key}`);
    if (VALUED.has(key) && value === true) throw new BridgeError("USAGE", `--${key} needs a value`);
    if (key === "provider") {
      providers.push(...String(value).split(",").map((s) => s.trim()).filter(Boolean));
    } else {
      flags[key] = value;
    }
  }
  return { flags, providers };
}

function writeOutput(answer, out) {
  const text = answer.endsWith("\n") ? answer : `${answer}\n`;
  if (out && out !== true) {
    const target = resolve(String(out));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, text, "utf8");
  } else {
    process.stdout.write(text);
  }
}

function listTable(registry, state) {
  const rows = providerOrder(registry).map((id) => {
    const provider = getProvider(registry, id);
    const entry = state.providers[id] ?? {};
    const gate = policyAllowsAutomation(provider);
    return {
      id,
      name: provider.name,
      policy: gate.allowed ? "allowed" : "manual_only",
      auth: entry.auth ?? "unknown",
      quota: entry.quota ?? "unknown",
      cooldown: entry.cooldown_until ?? "-",
      needs_human: Array.isArray(entry.needs_human) && entry.needs_human.length ? entry.needs_human.join(",") : "-",
      last_result: entry.last_result ?? "-",
      guide: `bridge/${provider.manual_guide}`,
    };
  });
  return rows;
}

function renderList(rows) {
  const cols = ["id", "name", "policy", "auth", "quota", "cooldown", "needs_human", "last_result", "guide"];
  const widths = {};
  for (const col of cols) widths[col] = Math.max(col.length, ...rows.map((r) => String(r[col]).length));
  const line = (r) => cols.map((c) => String(r[c]).padEnd(widths[c])).join("  ").trimEnd();
  return [line(Object.fromEntries(cols.map((c) => [c, c]))), ...rows.map(line)].join("\n") + "\n";
}

async function main(argv) {
  const { flags, providers } = parseArgs(argv);
  if (flags.help) {
    process.stdout.write(usage());
    return EXIT.OK;
  }

  const registry = loadRegistry(flags.registry ? resolve(String(flags.registry)) : undefined);
  const statePath = flags.state ? resolve(String(flags.state)) : join(BRIDGE_DIR, "state.json");
  let state;
  try {
    state = loadState(statePath, registry);
  } catch (err) {
    throw new BridgeError("USAGE", `cannot read state file ${statePath}: ${err.message}`);
  }
  const now = () => new Date();

  if (flags.list) {
    const rows = listTable(registry, state);
    if (flags.json) process.stdout.write(JSON.stringify({ checked: registry.checked, providers: rows }, null, 2) + "\n");
    else process.stdout.write(renderList(rows));
    return EXIT.OK;
  }

  const selected = providers.length
    ? parseProviderList(providers.join(","), registry)
    : flags.all
      ? providerOrder(registry)
      : [];

  if (flags["mark-signed-in"] || flags.reset) {
    if (selected.length !== 1) throw new BridgeError("USAGE", "--mark-signed-in and --reset need exactly one --provider=<id>");
    const id = selected[0];
    getProvider(registry, id);
    if (flags["mark-signed-in"]) markSignedIn(state, id, now().toISOString());
    else resetProvider(state, id, now().toISOString());
    saveState(statePath, state);
    process.stdout.write(`${id}: ${flags["mark-signed-in"] ? "marked signed in" : "reset"}\n`);
    return EXIT.OK;
  }

  if (flags["record-answer"]) {
    if (selected.length !== 1) throw new BridgeError("USAGE", "--record-answer needs exactly one --provider=<id>");
    const id = selected[0];
    getProvider(registry, id);
    const rawPath = resolve(String(flags["record-answer"]));
    if (!existsSync(rawPath)) throw new BridgeError("EXTRACT", `answer file not found: ${rawPath}`);
    const answer = cleanAnswer(readFileSync(rawPath, "utf8"), { html: Boolean(flags.html) });
    if (!answer) throw new BridgeError("EXTRACT", `no answer text found in ${rawPath}`);
    markResult(state, id, { outcome: "ok", source: "manual", at: now().toISOString() });
    saveState(statePath, state);
    writeOutput(answer, flags.out);
    return EXIT.OK;
  }

  let prompt = null;
  if (typeof flags.prompt === "string") prompt = flags.prompt;
  else if (flags["prompt-file"]) {
    const promptPath = resolve(String(flags["prompt-file"]));
    if (!existsSync(promptPath)) throw new BridgeError("USAGE", `prompt file not found: ${promptPath}`);
    prompt = readFileSync(promptPath, "utf8");
  }
  if (prompt !== null && !prompt.trim()) throw new BridgeError("USAGE", "the prompt is empty");

  if (flags.manual) {
    if (!selected.length) throw new BridgeError("USAGE", "--manual needs --provider=<id>");
    if (prompt === null) throw new BridgeError("USAGE", "--manual needs --prompt-file=<path> or --prompt=<text>");
    const provider = getProvider(registry, selected[0]);
    process.stdout.write(buildManualPack(provider, prompt, { contract: !flags["raw-prompt"] }));
    return EXIT.OK;
  }

  if (!selected.length) throw new BridgeError("USAGE", "choose --provider=<id[,id...]> or --all (or run --list)");
  if (prompt === null) throw new BridgeError("USAGE", "give the prompt with --prompt-file=<path> or --prompt=<text>");

  // Policy gate: do not load Playwright when nothing is automatable.
  const automatable = selected.filter((id) => policyAllowsAutomation(getProvider(registry, id)).allowed);
  if (!automatable.length) {
    const lines = ["No automatable provider in the list: every selected provider is manual_only."];
    for (const id of selected) {
      const provider = getProvider(registry, id);
      const gate = policyAllowsAutomation(provider);
      lines.push(`- ${id} (${provider.name}): ${gate.reason}; guide: bridge/${provider.manual_guide}`);
    }
    lines.push("");
    lines.push("The script does not drive these chat UIs. Use the manual procedure:");
    lines.push(`  node bridge/ask.mjs --manual --provider=${selected[0]} --prompt-file=<file>`);
    lines.push("  ... follow the pack in your browser, save the answer to raw.txt ...");
    lines.push(`  node bridge/ask.mjs --provider=${selected[0]} --record-answer=raw.txt --out=out.md`);
    lines.push("See bridge/manual/MANUAL.md and bridge/RESEARCH.md.");
    process.stderr.write(lines.join("\n") + "\n");
    return EXIT.MANUAL_ONLY;
  }

  const numeric = {};
  for (const key of ["timeout-ms", "poll-ms", "stable-polls"]) {
    if (flags[key] === undefined) continue;
    const value = Number(flags[key]);
    if (!Number.isFinite(value) || value <= 0) throw new BridgeError("USAGE", `--${key} must be a positive number`);
    numeric[key] = value;
  }
  const driverOptions = {
    profileDir: flags.profile ? resolve(String(flags.profile)) : undefined,
    headless: flags.headless ? true : flags.headed ? false : undefined,
    timeoutMs: numeric["timeout-ms"],
    pollMs: numeric["poll-ms"],
    stablePolls: numeric["stable-polls"],
  };
  const log = (message) => process.stderr.write(`[bridge] ${message}\n`);

  let driver;
  if (flags.driver) {
    const modulePath = resolve(String(flags.driver));
    const mod = await import(pathToFileURL(modulePath).href);
    const factory = mod.createDriver ?? mod.default;
    if (typeof factory !== "function") throw new BridgeError("USAGE", `driver module ${modulePath} must export createDriver (or default)`);
    driver = await factory({ ...driverOptions, registry, state, log });
  } else {
    const { createPlaywrightDriver } = await import("./lib/driver-playwright.mjs");
    driver = await createPlaywrightDriver({ ...driverOptions, log });
  }

  try {
    const result = await runWithFallback({
      registry,
      state,
      providerIds: selected,
      now,
      ask: (id, provider) => driver.ask(id, provider, prompt, driverOptions),
      onEvent: (attempt) =>
        process.stderr.write(`[bridge] ${attempt.provider}: ${attempt.outcome}${attempt.reason ? ` (${attempt.reason})` : ""}\n`),
    });
    saveState(statePath, state);
    if (result.ok) {
      writeOutput(result.answer, flags.out);
      return EXIT.OK;
    }
    const lines = ["No provider produced an answer."];
    for (const attempt of result.attempts) {
      lines.push(`- ${attempt.provider}: ${attempt.outcome}${attempt.reason ? ` — ${attempt.reason}` : ""}`);
    }
    if (result.exitCode === EXIT.HUMAN_NEEDED) {
      lines.push("");
      lines.push("A provider asked for sign-in or verification. Stop. Do not try to solve it.");
      lines.push("Sign in by hand, or use the manual procedure.");
    }
    lines.push("");
    lines.push(`Manual fallback: node bridge/ask.mjs --manual --provider=${selected[0]} --prompt-file=<file>`);
    process.stderr.write(lines.join("\n") + "\n");
    return result.exitCode;
  } finally {
    await driver.close?.();
  }
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (err) {
  if (err instanceof BridgeError || err?.code === "UNKNOWN_PROVIDER" || err?.code === "INVALID_REGISTRY") {
    process.stderr.write(`bridge: ${err.message}\n`);
    const usageError = err.code === "USAGE" || err.code === "UNKNOWN_PROVIDER" || err.code === "INVALID_REGISTRY";
    if (usageError) process.stderr.write("\nRun with --help for usage.\n");
    process.exitCode = usageError ? EXIT.USAGE : err.code === "EXTRACT" ? EXIT.EXTRACT : EXIT.FAILED;
  } else {
    process.stderr.write(`bridge: ${err?.message ?? String(err)}\n`);
    process.exitCode = EXIT.FAILED;
  }
}
