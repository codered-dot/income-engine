/**
 * Fake driver for CLI tests. No browser.
 * BRIDGE_FAKE_SCENARIO: JSON map providerId -> { answer } | { code, message }
 * BRIDGE_FAKE_LOG: file that gets one line per ask() call
 */
import { appendFileSync } from "node:fs";
import { BridgeError } from "../lib/engine.mjs";

export async function createDriver() {
  return {
    async ask(id) {
      if (process.env.BRIDGE_FAKE_LOG) appendFileSync(process.env.BRIDGE_FAKE_LOG, `${id}\n`);
      const scenario = JSON.parse(process.env.BRIDGE_FAKE_SCENARIO || "{}");
      const spec = scenario[id] ?? {};
      if (spec.code) throw new BridgeError(spec.code, spec.message ?? `${id}: ${spec.code}`);
      return { answer: spec.answer ?? `answer from ${id}`, meta: { fake: true } };
    },
    async close() {},
  };
}

export default createDriver;
