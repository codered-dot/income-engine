/**
 * Fallback, policy gate, hard stop and state updates with a fake driver.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { getProvider, loadRegistry, policyAllowsAutomation } from "../lib/providers.mjs";
import { isAvailable, defaultState, markSignedIn } from "../lib/state.mjs";
import {
  ANSWER_CONTRACT,
  BridgeError,
  EXIT,
  buildManualPack,
  buildManualPrompt,
  runWithFallback,
} from "../lib/engine.mjs";

function fixtureRegistry(allowedIds) {
  const registry = structuredClone(loadRegistry());
  for (const id of allowedIds) {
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
  return registry;
}

/** Default state, with every allowed provider already signed in by a human. */
function fixtureState(registry) {
  const state = defaultState(registry);
  for (const entry of Object.values(state.providers)) {
    if (entry.automation_policy === "allowed") {
      entry.auth = "signed_in";
      entry.needs_human = [];
    }
  }
  return state;
}

test("shipped registry: every provider is manual_only and the driver is never called", async () => {
  const registry = loadRegistry();
  const state = fixtureState(registry);
  let called = false;
  const result = await runWithFallback({
    registry,
    state,
    providerIds: ["aistudio", "qwen", "kimi"],
    ask: () => {
      called = true;
      throw new Error("driver must not be called for manual_only providers");
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.exitCode, EXIT.MANUAL_ONLY);
  assert.equal(called, false);
  assert.deepEqual(result.attempts.map((a) => a.outcome), ["manual_only", "manual_only", "manual_only"]);
  assert.equal(result.attempts[0].guide, "manual/aistudio.md");
  for (const id of registry.order) {
    assert.equal(policyAllowsAutomation(getProvider(registry, id)).allowed, false, id);
  }
});

test("fallback: signed out -> rate limited -> answer, with state updated per provider", async () => {
  const registry = fixtureRegistry(["qwen", "zai", "kimi"]);
  const state = fixtureState(registry);
  const now = () => new Date("2026-12-16T22:00:00.000Z");
  const calls = [];
  const events = [];
  const result = await runWithFallback({
    registry,
    state,
    providerIds: ["qwen", "zai", "kimi"],
    now,
    onEvent: (a) => events.push(a.outcome),
    ask: async (id) => {
      calls.push(id);
      if (id === "qwen") throw new BridgeError("SIGNED_OUT", "qwen asks to sign in");
      if (id === "zai") throw new BridgeError("RATE_LIMITED", "zai limit reached");
      return { answer: "  Kimi answer  ", meta: { model: "K3" } };
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.provider, "kimi");
  assert.equal(result.answer, "Kimi answer");
  assert.equal(result.exitCode, EXIT.OK);
  assert.deepEqual(result.meta, { model: "K3" });
  assert.deepEqual(calls, ["qwen", "zai", "kimi"]);
  assert.deepEqual(events, ["signed_out", "rate_limited", "ok"]);

  assert.equal(state.providers.qwen.auth, "signed_out");
  assert.deepEqual(state.providers.qwen.needs_human, ["sign_in"]);
  assert.equal(state.providers.zai.quota, "limited");
  assert.equal(state.providers.zai.cooldown_until, "2026-12-17T00:00:00.000Z");
  assert.equal(state.providers.kimi.auth, "signed_in");
  assert.equal(state.providers.kimi.quota, "ok");
  assert.equal(state.providers.kimi.last_result, "ok");
  assert.equal(state.providers.kimi.last_used, "2026-12-16T22:00:00.000Z");
});

test("hard stop: verification wall marks the provider, skips it next run, and releases after sign-in", async () => {
  const registry = fixtureRegistry(["qwen", "zai"]);
  const state = fixtureState(registry);
  const now = () => new Date("2026-12-16T10:00:00.000Z");
  let calls = 0;
  const ask = async (id) => {
    calls += 1;
    if (id === "qwen") throw new BridgeError("VERIFICATION_REQUIRED", "hard stop: verification_required");
    return "zai answer";
  };

  const first = await runWithFallback({ registry, state, providerIds: ["qwen", "zai"], ask, now });
  assert.equal(first.ok, true);
  assert.equal(first.provider, "zai");
  assert.equal(calls, 2);
  assert.equal(state.providers.qwen.auth, "verification_required");
  assert.deepEqual(state.providers.qwen.needs_human, ["verification"]);

  const second = await runWithFallback({ registry, state, providerIds: ["qwen"], ask, now });
  assert.equal(second.ok, false);
  assert.equal(second.exitCode, EXIT.HUMAN_NEEDED);
  assert.equal(calls, 2, "driver must not be called while the provider needs a human");
  assert.equal(second.attempts[0].outcome, "verification_required");
  assert.match(second.attempts[0].reason, /needs a human/);

  markSignedIn(state, "qwen", now().toISOString());
  const third = await runWithFallback({
    registry,
    state,
    providerIds: ["qwen"],
    ask: async () => "ok after sign-in",
    now,
  });
  assert.equal(third.ok, true);
  assert.equal(third.answer, "ok after sign-in");
  assert.deepEqual(state.providers.qwen.needs_human, []);
});

test("CAPTCHA is a hard stop with its own flag", async () => {
  const registry = fixtureRegistry(["qwen"]);
  const state = fixtureState(registry);
  const result = await runWithFallback({
    registry,
    state,
    providerIds: ["qwen"],
    ask: async () => {
      throw new BridgeError("CAPTCHA", "captcha wall");
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.exitCode, EXIT.HUMAN_NEEDED);
  assert.equal(state.providers.qwen.auth, "verification_required");
  assert.deepEqual(state.providers.qwen.needs_human, ["captcha"]);
  assert.equal(isAvailable(state, "qwen").ok, false);
});

test("cooldown blocks a rate-limited provider until the next UTC day", async () => {
  const registry = fixtureRegistry(["zai"]);
  const state = fixtureState(registry);
  const t0 = new Date("2026-12-16T22:00:00.000Z");
  await runWithFallback({
    registry,
    state,
    providerIds: ["zai"],
    now: () => t0,
    ask: async () => {
      throw new BridgeError("RATE_LIMITED", "limit");
    },
  });
  const blocked = isAvailable(state, "zai", new Date("2026-12-16T23:59:59.000Z"));
  assert.equal(blocked.ok, false);
  assert.equal(blocked.outcome, "rate_limited");
  assert.equal(isAvailable(state, "zai", new Date("2026-12-17T00:00:01.000Z")).ok, true);

  const skipped = await runWithFallback({
    registry,
    state,
    providerIds: ["zai"],
    now: () => new Date("2026-12-16T23:00:00.000Z"),
    ask: async () => {
      throw new Error("must not be called during cooldown");
    },
  });
  assert.equal(skipped.ok, false);
  assert.equal(skipped.attempts[0].outcome, "rate_limited");
  assert.match(skipped.attempts[0].reason, /cooling down/);
});

test("generic errors and empty answers fall through to the next provider", async () => {
  const registry = fixtureRegistry(["qwen", "zai", "kimi"]);
  const state = fixtureState(registry);
  const calls = [];
  const result = await runWithFallback({
    registry,
    state,
    providerIds: ["qwen", "zai", "kimi"],
    ask: async (id) => {
      calls.push(id);
      if (id === "qwen") throw new Error("page crashed");
      if (id === "zai") return { answer: "   " };
      return "final";
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.provider, "kimi");
  assert.deepEqual(calls, ["qwen", "zai", "kimi"]);
  assert.equal(result.attempts[0].outcome, "error");
  assert.equal(result.attempts[1].outcome, "no_answer");
  assert.equal(state.providers.qwen.auth, "signed_in", "a page error does not change the sign-in state");
  assert.equal(state.providers.qwen.last_result, "error");
});

test("all providers failing gives exit code 4", async () => {
  const registry = fixtureRegistry(["qwen", "zai"]);
  const state = fixtureState(registry);
  const result = await runWithFallback({
    registry,
    state,
    providerIds: ["qwen", "zai"],
    ask: async (id) => {
      throw new BridgeError(id === "qwen" ? "TIMEOUT" : "MODEL_UNAVAILABLE", `${id} failed`);
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.exitCode, EXIT.FAILED);
  assert.deepEqual(result.attempts.map((a) => a.outcome), ["timeout", "model_unavailable"]);
});

test("manual prompt contract and manual pack content", () => {
  const provider = getProvider(loadRegistry(), "qwen");
  const withContract = buildManualPrompt("Solve X.", { contract: true });
  assert.ok(withContract.startsWith("Solve X.\n\n---\n"));
  assert.ok(withContract.includes(ANSWER_CONTRACT));
  assert.equal(buildManualPrompt("Solve X.", { contract: false }), "Solve X.\n");

  const pack = buildManualPack(provider, "Solve X.");
  assert.match(pack, /Manual bridge pack: Qwen Chat \(qwen\)/);
  assert.match(pack, /Policy: manual_only/);
  assert.match(pack, /URL: https:\/\/chat\.qwen\.ai/);
  assert.match(pack, /Qwen3\.8-Max/);
  assert.match(pack, /Thinking/);
  assert.match(pack, /Solve X\./);
  assert.match(pack, /Answer contract:/);
  assert.match(pack, /node bridge\/ask\.mjs --provider=qwen --record-answer=raw\.txt --out=out\.md/);
  assert.match(pack, /never bypass/);
  assert.ok(!buildManualPack(provider, "Solve X.", { contract: false }).includes("Answer contract:"));
});
