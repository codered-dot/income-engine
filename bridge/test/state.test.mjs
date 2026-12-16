/**
 * state.json load/save/merge and the login/quota/cooldown rules.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { BRIDGE_DIR, loadRegistry } from "../lib/providers.mjs";
import {
  defaultState,
  isAvailable,
  loadState,
  markResult,
  markSignedIn,
  nextUtcMidnight,
  resetProvider,
  saveState,
} from "../lib/state.mjs";

test("defaultState covers every provider and flags login for the ones that need it", () => {
  const registry = loadRegistry();
  const state = defaultState(registry);
  assert.deepEqual(Object.keys(state.providers).sort(), [...registry.order].sort());
  assert.deepEqual(state.providers.aistudio.needs_human, ["sign_in"]);
  assert.deepEqual(state.providers.deepseek.needs_human, ["sign_in"]);
  assert.deepEqual(state.providers.qwen.needs_human, []);
  assert.deepEqual(state.providers.zai.needs_human, []);
  assert.equal(isAvailable(state, "qwen").ok, true);
  assert.equal(isAvailable(state, "aistudio").ok, false);
});

test("committed bridge/state.json has one clean entry per registry provider", () => {
  const registry = loadRegistry();
  const raw = JSON.parse(readFileSync(join(BRIDGE_DIR, "state.json"), "utf8"));
  assert.deepEqual(Object.keys(raw.providers).sort(), [...registry.order].sort());
  const allowedKeys = new Set([
    "automation_policy",
    "auth",
    "quota",
    "cooldown_until",
    "last_used",
    "last_result",
    "last_message",
    "needs_human",
  ]);
  for (const [id, entry] of Object.entries(raw.providers)) {
    for (const key of Object.keys(entry)) assert.ok(allowedKeys.has(key), `${id} has unexpected key ${key}`);
    assert.equal(entry.automation_policy, "manual_only", id);
  }
});

test("loadState returns defaults for a missing file and round-trips through saveState", () => {
  const registry = loadRegistry();
  const dir = mkdtempSync(join(tmpdir(), "bridge-state-"));
  const file = join(dir, "state.json");
  const fresh = loadState(file, registry);
  assert.equal(fresh.version, 1);
  assert.deepEqual(fresh.providers.qwen.needs_human, []);

  markResult(fresh, "qwen", { outcome: "ok", source: "manual", at: "2026-12-16T21:00:00.000Z" });
  saveState(file, fresh);
  const again = loadState(file, registry);
  assert.equal(again.providers.qwen.last_result, "ok");
  assert.equal(again.providers.qwen.last_used, "2026-12-16T21:00:00.000Z");
});

test("loadState keeps status from the file but policy from the registry", () => {
  const registry = loadRegistry();
  const dir = mkdtempSync(join(tmpdir(), "bridge-state-"));
  const file = join(dir, "state.json");
  writeFileSync(
    file,
    JSON.stringify({
      version: 1,
      providers: {
        qwen: { automation_policy: "allowed", auth: "signed_in", quota: "ok", needs_human: [], cooldown_until: null },
        ghost: { auth: "signed_in" },
      },
    }),
  );
  const state = loadState(file, registry);
  assert.equal(state.providers.qwen.automation_policy, "manual_only");
  assert.equal(state.providers.qwen.auth, "signed_in");
  assert.equal(state.providers.ghost.auth, "signed_in");
  assert.equal(state.providers.kimi.auth, "unknown", "missing registry provider is filled in");
});

test("markResult manual ok does not clear the automation profile sign-in flag", () => {
  const registry = loadRegistry();
  const state = defaultState(registry);
  markResult(state, "aistudio", { outcome: "ok", source: "manual", at: "2026-12-16T21:00:00.000Z" });
  assert.equal(state.providers.aistudio.last_result, "ok");
  assert.equal(state.providers.aistudio.quota, "ok");
  assert.equal(state.providers.aistudio.auth, "unknown");
  assert.deepEqual(state.providers.aistudio.needs_human, ["sign_in"]);

  markResult(state, "aistudio", { outcome: "ok", source: "automated", at: "2026-12-16T21:05:00.000Z" });
  assert.equal(state.providers.aistudio.auth, "signed_in");
  assert.deepEqual(state.providers.aistudio.needs_human, []);
});

test("markResult verification and captcha set hard-stop flags; reset and markSignedIn clear them", () => {
  const registry = loadRegistry();
  const state = defaultState(registry);
  markResult(state, "kimi", { outcome: "verification_required", at: "2026-12-16T21:00:00.000Z", message: "verify it's you" });
  assert.equal(state.providers.kimi.auth, "verification_required");
  assert.deepEqual(state.providers.kimi.needs_human, ["sign_in", "verification"]);
  assert.equal(state.providers.kimi.last_message, "verify it's you");
  assert.equal(isAvailable(state, "kimi").outcome, "verification_required");

  resetProvider(state, "kimi", "2026-12-16T21:10:00.000Z");
  assert.deepEqual(state.providers.kimi.needs_human, []);
  assert.equal(state.providers.kimi.auth, "unknown");
  assert.equal(isAvailable(state, "kimi").ok, true);

  markResult(state, "zai", { outcome: "captcha" });
  assert.deepEqual(state.providers.zai.needs_human, ["captcha"]);
  markSignedIn(state, "zai", "2026-12-16T21:20:00.000Z");
  assert.equal(state.providers.zai.auth, "signed_in");
  assert.deepEqual(state.providers.zai.needs_human, []);
});

test("quota_exhausted and rate_limited cool down until next UTC midnight", () => {
  const registry = loadRegistry();
  const state = defaultState(registry);
  markResult(state, "deepseek", { outcome: "quota_exhausted", at: "2026-12-31T23:59:00.000Z" });
  assert.equal(state.providers.deepseek.quota, "exhausted");
  assert.equal(state.providers.deepseek.cooldown_until, "2027-01-01T00:00:00.000Z");
  assert.equal(isAvailable(state, "deepseek", new Date("2026-12-31T23:59:30.000Z")).outcome, "signed_out",
    "sign_in is checked before cooldown");
  resetProvider(state, "deepseek");
  markResult(state, "deepseek", { outcome: "quota_exhausted", at: "2026-12-31T23:59:00.000Z" });
  assert.equal(isAvailable(state, "deepseek", new Date("2026-12-31T23:59:30.000Z")).outcome, "quota_exhausted");
  assert.equal(isAvailable(state, "deepseek", new Date("2027-01-01T00:00:00.000Z")).ok, true);
  assert.equal(nextUtcMidnight(new Date("2026-12-16T00:00:00.000Z")).toISOString(), "2026-12-17T00:00:00.000Z");
});
