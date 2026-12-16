/**
 * Registry schema, policy gate and guide files.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";

import {
  BRIDGE_DIR,
  UnknownProviderError,
  getProvider,
  loadRegistry,
  parseProviderList,
  policyAllowsAutomation,
  validateRegistry,
} from "../lib/providers.mjs";

const DAY = "2026-12-16";

test("shipped registry is valid and complete for every provider", () => {
  const registry = loadRegistry();
  assert.equal(registry.checked, DAY);
  assert.equal(registry.order.length, 9);
  for (const id of registry.order) {
    const provider = getProvider(registry, id);
    assert.equal(provider.automation_policy, "manual_only", id);
    assert.match(provider.url, /^https:\/\//, id);
    assert.equal(typeof provider.login_required, "boolean", id);
    assert.ok(provider.best_reasoning.steps.length >= 3, `${id} needs UI steps`);
    assert.ok(provider.best_reasoning.model.length > 0, id);
    assert.ok(provider.finish_signals.length > 0, id);
    assert.ok(provider.anti_automation.length > 0, id);
    assert.ok(provider.policy_basis.length > 40, id);
    for (const source of provider.policy_sources) {
      assert.match(source.url, /^https:\/\//, `${id} source url`);
      assert.ok(source.title.length > 0, `${id} source title`);
    }
    assert.ok(existsSync(join(BRIDGE_DIR, provider.manual_guide)), `${id} guide ${provider.manual_guide} is missing`);
    assert.ok(Array.isArray(provider.automation.input) && provider.automation.input.length > 0, id);
    assert.ok(Array.isArray(provider.automation.answer) && provider.automation.answer.length > 0, id);
    assert.equal(provider.automation.verified_against_live_ui, false, `${id} selectors must stay marked unverified`);
  }
});

test("policy gate only allows automation with an explicit allowed policy and a policy basis", () => {
  const registry = loadRegistry();
  const base = structuredClone(getProvider(registry, "qwen"));

  assert.equal(policyAllowsAutomation(base).allowed, false);

  const noBasis = { ...base, automation_policy: "allowed", policy_basis: "  " };
  const verdict = policyAllowsAutomation(noBasis);
  assert.equal(verdict.allowed, false);
  assert.match(verdict.reason, /policy_basis is empty/);

  const allowed = { ...base, automation_policy: "allowed", policy_basis: "Written permission from the provider, 2026-12-16" };
  assert.equal(policyAllowsAutomation(allowed).allowed, true);
});

test("validateRegistry rejects bad entries", () => {
  const registry = loadRegistry();
  const bad = (mutate) => {
    const copy = structuredClone(registry);
    mutate(copy);
    return copy;
  };
  assert.throws(() => validateRegistry(bad((r) => (r.order = []))), /order is empty/);
  assert.throws(() => validateRegistry(bad((r) => (r.providers.qwen.url = "http://chat.qwen.ai"))), /https/);
  assert.throws(() => validateRegistry(bad((r) => (r.providers.qwen.automation_policy = "maybe"))), /automation_policy/);
  assert.throws(
    () => validateRegistry(bad((r) => {
      r.providers.qwen.automation_policy = "allowed";
      r.providers.qwen.automation.input = [];
    })),
    /allowed.*needs automation\.input/,
  );
  assert.throws(() => validateRegistry(bad((r) => delete r.providers.kimi.policy_sources)), /policy_sources/);
  assert.throws(() => validateRegistry(bad((r) => (r.providers.kimi.id = "other"))), /does not match/);
  assert.throws(() => validateRegistry(bad((r) => (r.order = ["aistudio", "ghost"]))), /no such entry/);
});

test("parseProviderList keeps order, drops duplicates and rejects unknown ids", () => {
  const registry = loadRegistry();
  assert.deepEqual(parseProviderList("qwen, kimi,qwen", registry), ["qwen", "kimi"]);
  assert.throws(() => parseProviderList("nope", registry), UnknownProviderError);
});
