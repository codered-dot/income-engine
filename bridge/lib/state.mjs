/**
 * bridge/state.json: per-provider login and quota status.
 * No secrets, no cookies, no passwords: only status flags and timestamps.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { getProvider, providerOrder } from "./providers.mjs";

export const STATE_VERSION = 1;

export function defaultProviderState(provider) {
  const needsHuman = [];
  if (provider?.login_required === true) needsHuman.push("sign_in");
  return {
    automation_policy: provider?.automation_policy ?? "manual_only",
    auth: "unknown",
    quota: "unknown",
    cooldown_until: null,
    last_used: null,
    last_result: null,
    last_message: null,
    needs_human: needsHuman,
  };
}

export function defaultState(registry) {
  const providers = {};
  for (const id of providerOrder(registry)) providers[id] = defaultProviderState(getProvider(registry, id));
  return {
    version: STATE_VERSION,
    updated: null,
    note: "Per-provider login and quota status for the overflow web bridge. Updated by bridge/ask.mjs. No secrets, cookies or passwords belong here.",
    providers,
  };
}

export function nextUtcMidnight(date = new Date()) {
  const d = new Date(date);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0, 0));
}

function union(a = [], b = []) {
  return [...new Set([...a, ...b])];
}

/**
 * Merge a state file with the registry: the file wins for status, the registry
 * wins for policy, and missing providers are filled in.
 */
export function loadState(file, registry) {
  const base = defaultState(registry);
  if (!file || !existsSync(file)) return base;
  const parsed = JSON.parse(readFileSync(file, "utf8"));
  const state = {
    ...base,
    ...parsed,
    providers: { ...base.providers },
  };
  const saved = parsed.providers && typeof parsed.providers === "object" ? parsed.providers : {};
  for (const id of Object.keys(base.providers)) {
    state.providers[id] = {
      ...base.providers[id],
      ...(saved[id] ?? {}),
      automation_policy: getProvider(registry, id).automation_policy,
    };
  }
  for (const [id, entry] of Object.entries(saved)) {
    if (!state.providers[id]) state.providers[id] = { ...entry };
  }
  return state;
}

export function saveState(file, state) {
  writeFileSync(file, JSON.stringify(state, null, 2) + "\n", "utf8");
}

/**
 * Should the bridge try this provider automatically now?
 * A provider that needs a human (sign-in, verification, CAPTCHA) is skipped
 * until the human clears it: that is the hard stop.
 */
export function isAvailable(state, providerId, now = new Date()) {
  const entry = state.providers?.[providerId];
  if (!entry) return { ok: true };
  const needs = Array.isArray(entry.needs_human) ? entry.needs_human : [];
  if (needs.length) {
    const isVerification = needs.includes("verification") || needs.includes("captcha");
    return {
      ok: false,
      outcome: isVerification ? "verification_required" : "signed_out",
      reason: `needs a human first: ${needs.join(", ")}. Sign in or verify by hand, then run --mark-signed-in --provider=${providerId} (or --reset).`,
    };
  }
  if (entry.cooldown_until) {
    const until = Date.parse(entry.cooldown_until);
    if (Number.isFinite(until) && until > new Date(now).getTime()) {
      const outcome = entry.quota === "exhausted" ? "quota_exhausted" : "rate_limited";
      return { ok: false, outcome, reason: `cooling down until ${entry.cooldown_until}` };
    }
  }
  return { ok: true };
}

/**
 * Record one result for one provider and update auth/quota/cooldown/needs_human.
 * source: "automated" (driver) or "manual" (--record-answer).
 * A manual record never clears a sign-in or verification flag for the
 * automation profile, because the two browsers are not the same profile.
 */
export function markResult(state, providerId, { outcome, at, message = null, source = "automated" } = {}) {
  state.providers ??= {};
  const entry = (state.providers[providerId] ??= {
    automation_policy: "manual_only",
    auth: "unknown",
    quota: "unknown",
    cooldown_until: null,
    last_used: null,
    last_result: null,
    last_message: null,
    needs_human: [],
  });
  if (!Array.isArray(entry.needs_human)) entry.needs_human = [];
  const ts = at ?? new Date().toISOString();
  entry.last_used = ts;
  entry.last_result = outcome;
  entry.last_message = message ? String(message).slice(0, 500) : null;

  switch (outcome) {
    case "ok":
      entry.quota = "ok";
      entry.cooldown_until = null;
      if (source !== "manual") {
        entry.auth = "signed_in";
        entry.needs_human = [];
      }
      break;
    case "signed_out":
      entry.auth = "signed_out";
      entry.needs_human = union(entry.needs_human, ["sign_in"]);
      entry.cooldown_until = null;
      break;
    case "verification_required":
    case "captcha":
      entry.auth = "verification_required";
      entry.needs_human = union(entry.needs_human, [outcome === "captcha" ? "captcha" : "verification"]);
      entry.cooldown_until = null;
      break;
    case "rate_limited":
      entry.quota = "limited";
      entry.cooldown_until = nextUtcMidnight(new Date(ts)).toISOString();
      break;
    case "quota_exhausted":
      entry.quota = "exhausted";
      entry.cooldown_until = nextUtcMidnight(new Date(ts)).toISOString();
      break;
    default:
      // timeout, error, no_answer, model_unavailable, manual_only: nothing changes
      // except last_result, so the next provider is tried.
      break;
  }
  state.updated = ts;
  return entry;
}

export function markSignedIn(state, providerId, at = new Date().toISOString()) {
  const entry = (state.providers[providerId] ??= {});
  entry.auth = "signed_in";
  entry.quota = "ok";
  entry.needs_human = [];
  entry.cooldown_until = null;
  entry.last_result = entry.last_result ?? "ok";
  state.updated = at;
  return entry;
}

export function resetProvider(state, providerId, at = new Date().toISOString()) {
  const entry = (state.providers[providerId] ??= {});
  entry.auth = "unknown";
  entry.quota = "unknown";
  entry.needs_human = [];
  entry.cooldown_until = null;
  entry.last_result = null;
  entry.last_message = null;
  state.updated = at;
  return entry;
}
