/**
 * Provider registry: load, validate, and decide what may be automated.
 *
 * The policy gate is the core rule of this bridge: a provider is automated
 * only when its registry entry says automation_policy "allowed" AND records
 * why (policy_basis). Everything else is manual_only.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const BRIDGE_DIR = dirname(HERE);
export const REGISTRY_PATH = join(BRIDGE_DIR, "providers.json");

export class UnknownProviderError extends Error {
  constructor(id, known) {
    super(`unknown provider "${id}". Known: ${known.join(", ")}`);
    this.name = "UnknownProviderError";
    this.code = "UNKNOWN_PROVIDER";
  }
}

export function loadRegistry(path = REGISTRY_PATH) {
  const registry = JSON.parse(readFileSync(path, "utf8"));
  validateRegistry(registry);
  return registry;
}

export function validateRegistry(registry) {
  const errors = [];
  if (!registry || typeof registry !== "object") {
    throw new Error("providers.json is not an object");
  }
  const providers = registry.providers ?? {};
  const order = Array.isArray(registry.order) ? registry.order : [];
  if (!order.length) errors.push("order is empty");
  for (const id of order) {
    if (!providers[id]) errors.push(`order lists "${id}" but providers has no such entry`);
  }
  for (const [id, p] of Object.entries(providers)) {
    if (!p || typeof p !== "object") {
      errors.push(`${id}: entry is not an object`);
      continue;
    }
    if (p.id !== id) errors.push(`${id}: id "${p.id}" does not match the key`);
    for (const key of ["name", "url", "login", "policy_stance", "policy_basis", "manual_guide"]) {
      if (typeof p[key] !== "string" || !p[key].trim()) errors.push(`${id}: missing ${key}`);
    }
    if (!/^https:\/\//.test(p.url ?? "")) errors.push(`${id}: url must start with https://`);
    if (typeof p.login_required !== "boolean") errors.push(`${id}: login_required must be true or false`);
    if (!["allowed", "manual_only"].includes(p.automation_policy)) {
      errors.push(`${id}: automation_policy must be "allowed" or "manual_only"`);
    }
    if (!p.best_reasoning || typeof p.best_reasoning.model !== "string" || !Array.isArray(p.best_reasoning.steps) || !p.best_reasoning.steps.length) {
      errors.push(`${id}: best_reasoning needs a model and steps`);
    }
    if (!Array.isArray(p.finish_signals) || !p.finish_signals.length) errors.push(`${id}: finish_signals is empty`);
    if (!Array.isArray(p.anti_automation) || !p.anti_automation.length) errors.push(`${id}: anti_automation is empty`);
    if (!Array.isArray(p.policy_sources) || !p.policy_sources.length) errors.push(`${id}: policy_sources is empty`);
    if (p.automation_policy === "allowed" && !(p.automation?.input?.length && p.automation?.answer?.length)) {
      errors.push(`${id}: automation_policy "allowed" needs automation.input and automation.answer selectors`);
    }
  }
  if (errors.length) {
    const err = new Error(`providers.json is invalid:\n- ${errors.join("\n- ")}`);
    err.code = "INVALID_REGISTRY";
    throw err;
  }
  return true;
}

export function providerOrder(registry) {
  return [...registry.order];
}

export function getProvider(registry, id) {
  const provider = registry.providers[id];
  if (!provider) throw new UnknownProviderError(id, Object.keys(registry.providers));
  return provider;
}

/**
 * The policy gate. Returns { allowed, reason, guide }.
 * "allowed" without a recorded policy_basis is refused: no silent automation.
 */
export function policyAllowsAutomation(provider) {
  if (!provider || provider.automation_policy !== "allowed") {
    return {
      allowed: false,
      reason: `manual_only: ${provider?.policy_stance ?? "no policy recorded"}`,
      guide: provider?.manual_guide ?? null,
    };
  }
  if (typeof provider.policy_basis !== "string" || !provider.policy_basis.trim()) {
    return {
      allowed: false,
      reason: "automation_policy is allowed but policy_basis is empty; refused",
      guide: provider.manual_guide ?? null,
    };
  }
  return { allowed: true, reason: "allowed by registry policy", guide: provider.manual_guide ?? null };
}

export function parseProviderList(value, registry) {
  const ids = String(value)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const out = [];
  for (const id of ids) {
    getProvider(registry, id);
    if (!out.includes(id)) out.push(id);
  }
  return out;
}
