/**
 * Topic memory. One real trend per episode, never the same subject twice.
 *
 *   node loop/topic-ledger.mjs check --key "cheetah vs leopard"
 *   node loop/topic-ledger.mjs add   --key "cheetah vs leopard" --trend "why the cheetah wins the sprint" --evidence-url <url> --checked-on 2026-12-14 --episode <id>
 *   node loop/topic-ledger.mjs list
 *
 * A topic is refused when its key was used before, or when it shares two or
 * more significant words with a topic already used. A thin topic is refused by
 * the scout, not padded by this file: an entry needs an evidence URL and the
 * date it was checked.
 *
 * Exit 0 = clear, exit 1 = refused / error.
 */
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";

const LEDGER = process.env.TOPIC_LEDGER || new URL("./topics.json", import.meta.url).pathname;

const STOP = new Set([
  "the", "a", "an", "of", "and", "or", "to", "in", "on", "for", "with", "why", "how",
  "what", "is", "are", "was", "were", "vs", "versus", "new", "best", "top", "most",
]);

const out = (v, code = 0) => {
  console.log(JSON.stringify(v, null, 2));
  process.exit(code);
};

function arg(name, fallback = "") {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const normalise = (text) =>
  String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

const words = (text) => normalise(text).filter((w) => !STOP.has(w) && w.length > 2);
const keyOf = (text) => normalise(text).filter((w) => !STOP.has(w)).sort().join(" ");

async function loadLedger() {
  if (!existsSync(LEDGER)) return { version: 1, topics: [] };
  const ledger = JSON.parse(await readFile(LEDGER, "utf8"));
  ledger.topics = ledger.topics || [];
  return ledger;
}

function overlap(a, b) {
  const setA = new Set(words(a));
  const setB = new Set(words(b));
  const shared = [...setA].filter((w) => setB.has(w));
  return shared;
}

const command = (process.argv[2] || "").trim();
if (!command) out({ error: "usage: check|add|list" }, 1);

if (command === "list") {
  const ledger = await loadLedger();
  out({ count: ledger.topics.length, topics: ledger.topics.map((t) => ({ key: t.key, episode: t.episode, checkedOn: t.checkedOn })) });
}

if (command === "check") {
  const key = arg("key");
  if (!key) out({ error: "--key is required" }, 1);
  const ledger = await loadLedger();
  const wanted = keyOf(key);
  const exact = ledger.topics.find((t) => t.key === wanted);
  if (exact) out({ verdict: "REFUSED", reason: "TOPIC_USED", topic: exact }, 1);
  for (const topic of ledger.topics) {
    const shared = overlap(key, `${topic.key} ${topic.trend || ""}`);
    if (shared.length >= 2) out({ verdict: "REFUSED", reason: "TOPIC_TOO_CLOSE", topic: topic.key, shared }, 1);
  }
  out({ verdict: "CLEAR", key: wanted, topicsInLedger: ledger.topics.length });
}

if (command === "add") {
  const key = arg("key");
  const evidenceUrl = arg("evidence-url");
  const checkedOn = arg("checked-on");
  const trend = arg("trend");
  const episode = arg("episode");
  if (!key || !evidenceUrl || !checkedOn) {
    out({ error: "--key, --evidence-url and --checked-on are required" }, 1);
  }
  const ledger = await loadLedger();
  const wanted = keyOf(key);
  if (ledger.topics.some((t) => t.key === wanted)) {
    out({ verdict: "REFUSED", reason: "TOPIC_USED", key: wanted }, 1);
  }
  for (const topic of ledger.topics) {
    const shared = overlap(key, `${topic.key} ${topic.trend || ""}`);
    if (shared.length >= 2) out({ verdict: "REFUSED", reason: "TOPIC_TOO_CLOSE", topic: topic.key, shared }, 1);
  }
  const topic = {
    key: wanted,
    trend,
    evidenceUrl,
    checkedOn,
    episode,
    addedAt: new Date().toISOString(),
  };
  ledger.topics.push(topic);
  ledger.updatedAt = topic.addedAt;
  await writeFile(LEDGER, `${JSON.stringify(ledger, null, 2)}\n`);
  out({ verdict: "ADDED", topic });
}

out({ error: `unknown command: ${command}` }, 1);
