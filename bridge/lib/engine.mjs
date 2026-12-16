/**
 * Overflow bridge engine: provider order, policy gate, fallback, hard stop.
 *
 * The driver is injected: a Playwright driver in real use, a fake driver in
 * tests. This module never imports Playwright, so it is testable without a
 * browser.
 */
import { getProvider, policyAllowsAutomation } from "./providers.mjs";
import { isAvailable, markResult } from "./state.mjs";

export const EXIT = {
  OK: 0,
  USAGE: 2,
  MANUAL_ONLY: 3,
  FAILED: 4,
  HUMAN_NEEDED: 5,
  EXTRACT: 6,
};

export class BridgeError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = "BridgeError";
    this.code = code;
    this.details = details;
  }
}

export const CODE_TO_OUTCOME = {
  SIGNED_OUT: "signed_out",
  VERIFICATION_REQUIRED: "verification_required",
  CAPTCHA: "captcha",
  RATE_LIMITED: "rate_limited",
  QUOTA_EXHAUSTED: "quota_exhausted",
  MODEL_UNAVAILABLE: "model_unavailable",
  TIMEOUT: "timeout",
  NO_ANSWER: "no_answer",
  ERROR: "error",
};

const HUMAN_OUTCOMES = new Set(["signed_out", "verification_required", "captcha"]);

/**
 * Try each provider in order. A provider is skipped when the policy gate says
 * manual_only or when its state needs a human or is cooling down. A failed
 * provider is never retried in the same run; the next provider gets the turn.
 *
 * @returns {Promise<{ok: boolean, provider?: string, answer?: string, meta?: object,
 *   attempts: object[], exitCode: number}>}
 */
export async function runWithFallback({
  registry,
  state,
  providerIds,
  ask,
  now = () => new Date(),
  onEvent = () => {},
}) {
  const attempts = [];
  const record = (attempt) => {
    attempts.push(attempt);
    onEvent(attempt);
    return attempt;
  };

  for (const id of providerIds) {
    const provider = getProvider(registry, id);
    const gate = policyAllowsAutomation(provider);
    if (!gate.allowed) {
      record({ provider: id, outcome: "manual_only", reason: gate.reason, guide: provider.manual_guide });
      continue;
    }

    const availability = isAvailable(state, id, now());
    if (!availability.ok) {
      record({ provider: id, outcome: availability.outcome, reason: availability.reason });
      continue;
    }

    try {
      const result = await ask(id, provider);
      const answer = typeof result === "string" ? result : result?.answer;
      const meta = typeof result === "object" && result ? (result.meta ?? {}) : {};
      if (typeof answer !== "string" || !answer.trim()) {
        throw new BridgeError("NO_ANSWER", `${id} returned an empty answer`);
      }
      markResult(state, id, { outcome: "ok", at: now().toISOString(), source: "automated" });
      record({ provider: id, outcome: "ok", meta });
      return { ok: true, provider: id, answer: answer.trim(), meta, attempts, exitCode: EXIT.OK };
    } catch (err) {
      const code = err instanceof BridgeError ? err.code : "ERROR";
      const outcome = CODE_TO_OUTCOME[code] ?? "error";
      const at = now().toISOString();
      markResult(state, id, { outcome, at, message: err?.message ?? String(err), source: "automated" });
      record({ provider: id, outcome, code, reason: err?.message ?? String(err) });
    }
  }

  const allManualOnly = attempts.length > 0 && attempts.every((a) => a.outcome === "manual_only");
  const humanNeeded = attempts.some((a) => HUMAN_OUTCOMES.has(a.outcome));
  const exitCode = allManualOnly ? EXIT.MANUAL_ONLY : humanNeeded ? EXIT.HUMAN_NEEDED : EXIT.FAILED;
  return { ok: false, attempts, exitCode };
}

export const ANSWER_CONTRACT =
  "Answer contract: Return only the final answer in Markdown. Do not describe your process or add a preamble. Do not add a closing offer. Mark any claim you could not verify as UNVERIFIED.";

export function buildManualPrompt(prompt, { contract = true } = {}) {
  const body = String(prompt ?? "").trim();
  if (!contract) return `${body}\n`;
  return `${body}\n\n---\n${ANSWER_CONTRACT}\n`;
}

/**
 * Ready-to-use pack for a manual run: URL, model steps, finish signals,
 * stop rules, the prompt to paste, and the command to record the answer.
 */
export function buildManualPack(provider, prompt, { contract = true } = {}) {
  const lines = [
    `# Manual bridge pack: ${provider.name} (${provider.id})`,
    "",
    `Policy: ${provider.automation_policy} — ${provider.policy_stance}`,
    `Policy basis: ${provider.policy_basis}`,
    `URL: ${provider.url}`,
    `Login: ${provider.login}`,
    "",
    "## Select the best reasoning mode",
    `Model: ${provider.best_reasoning.model}`,
    `Effort: ${provider.best_reasoning.effort}`,
    ...provider.best_reasoning.steps.map((step, i) => `${i + 1}. ${step}`),
    ...(provider.best_reasoning.note ? ["", `Note: ${provider.best_reasoning.note}`] : []),
    "",
    "## Know when the answer is finished",
    ...provider.finish_signals.map((s) => `- ${s}`),
    "",
    "## Stops (never bypass)",
    ...provider.anti_automation.map((s) => `- ${s}`),
    "- If a sign-in verification, CAPTCHA or 'verify you are human' screen appears: stop. Do not solve it. Tell the user.",
    "",
    "## Prompt (copy the text between the fences)",
    "~~~~text",
    buildManualPrompt(prompt, { contract }).trimEnd(),
    "~~~~",
    "",
    "## After the answer",
    "1. Copy the full answer text into raw.txt (or save the page text to raw.txt).",
    "2. Clean it and record the manual use:",
    `   node bridge/ask.mjs --provider=${provider.id} --record-answer=raw.txt --out=out.md`,
    `Guide: bridge/${provider.manual_guide}`,
  ];
  return lines.join("\n") + "\n";
}
