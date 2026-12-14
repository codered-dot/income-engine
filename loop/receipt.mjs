/**
 * The publish receipt: the proof that an upload had a reason.
 *
 * Every upload must carry six facts before it leaves the runner:
 *   1. query     the phrase people search, taken from the topic step
 *   2. evidence  the URL the topic step used to prove that demand is real
 *   3. title     the title that goes on the platform
 *   4. duration  length of the file in seconds
 *   5. sha256    the hash of the exact bytes that go out
 *   6. uploads24h  how many uploads this platform took in the last 24 hours
 *
 * A missing fact stops the upload. The record is printed and appended to
 * loop/publish-log.jsonl, one JSON line per video, so a later read can say why
 * a video travelled or did not. The log holds no secret: only the facts above,
 * the title, the URL and the time.
 */
import { appendFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";

export const RECEIPT_FIELDS = ["query", "evidence", "title", "duration", "sha256", "uploads24h"];

// Hooks that ask a question instead of saying what the viewer gets. A title
// with one of these was published before the rule and is never edited, so this
// only refuses the next ones.
const RIDDLE = [
  /what the record shows/i,
  /closer than you think/i,
  /the part nobody mentions/i,
  /in half a minute/i,
];

const plain = (text) => String(text ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * The title must lead with the phrase people search, then say what they get.
 * Returns null when the title is good, or the reason it is not.
 */
export function titleProblem(title, query) {
  const rawTitle = String(title ?? "").trim();
  const rawQuery = String(query ?? "").trim();
  if (!rawQuery) return "QUERY_MISSING: the receipt needs the phrase people search";
  if (!rawTitle) return "TITLE_MISSING";
  const lead = plain(rawTitle);
  const asked = plain(rawQuery);
  if (!lead.startsWith(asked)) {
    return `TITLE_DOES_NOT_LEAD_WITH_QUERY: the title must start with "${rawQuery}", then the hook`;
  }
  const at = rawTitle.toLowerCase().indexOf(rawQuery.toLowerCase());
  const hook = rawTitle.slice(at + rawQuery.length).replace(/^[\s:—–|-]+/, "").trim();
  if (plain(hook).length < 8) return "HOOK_MISSING: the part after the query is empty or too short";
  if (RIDDLE.some((pattern) => pattern.test(hook))) {
    return `HOOK_IS_A_RIDDLE: "${hook}" does not say what the viewer gets`;
  }
  return null;
}

/** Uploads this platform took in the last 24 hours, before the one now. */
export function uploadsInLast24h(ledger, platform, now = new Date()) {
  const since = now.getTime() - 24 * 3600 * 1000;
  return (ledger.records || []).filter((row) => {
    if (row.platform !== platform || !row.ok || !row.at) return false;
    const at = Date.parse(row.at);
    return Number.isFinite(at) && at >= since && at <= now.getTime();
  }).length;
}

/** Build the record, or throw with the exact names that are missing. */
export function buildReceipt(input) {
  const missing = [];
  if (!String(input.query ?? "").trim()) missing.push("query");
  const evidence = String(input.evidence ?? "").trim();
  if (!/^https?:\/\/\S+/i.test(evidence)) missing.push("evidence");
  if (!String(input.title ?? "").trim()) missing.push("title");
  const duration = Number(input.duration);
  if (!Number.isFinite(duration) || duration <= 0) missing.push("duration");
  if (!/^[a-f0-9]{64}$/i.test(String(input.sha256 ?? ""))) missing.push("sha256");
  if (!Number.isFinite(Number(input.uploads24h)) || Number(input.uploads24h) < 0) missing.push("uploads24h");
  if (missing.length) {
    const err = new Error(`RECEIPT_INCOMPLETE: ${missing.join(", ")}`);
    err.missing = missing;
    throw err;
  }
  return {
    at: (input.at || new Date()).toISOString ? (input.at || new Date()).toISOString() : String(input.at),
    platform: input.platform,
    kind: input.kind || "short",
    item: input.item || "",
    query: String(input.query).trim(),
    demand: String(input.demand ?? "").trim() || null,
    evidence,
    title: String(input.title).trim(),
    duration: Number(duration.toFixed(2)),
    sha256: String(input.sha256).toLowerCase(),
    bytes: Number(input.bytes || 0),
    uploads24h: Number(input.uploads24h),
  };
}

/** The six lines a person reads before the bytes move. */
export function receiptText(record) {
  return [
    `RECEIPT ${record.platform || "?"} ${record.item || ""}`.trimEnd(),
    `  query: ${record.query}`,
    `  demand: ${record.demand || "(not recorded)"}`,
    `  evidence: ${record.evidence}`,
    `  title: ${record.title}`,
    `  duration: ${record.duration} s`,
    `  sha256: ${record.sha256}`,
    `  uploads in last 24h: ${record.uploads24h}`,
  ].join("\n");
}

/** One JSON line per video, kept in the repo as the private record. */
export async function appendReceipt(file, record) {
  // Callers pass a file: URL. dirname() wants a plain path, and handing it a URL
  // threw after the upload had already gone out: every real publish was reported
  // as a failure, and the report hid the one thing that had worked.
  const path = file instanceof URL ? fileURLToPath(file) : String(file);
  await mkdir(dirname(path), { recursive: true });
  await appendFile(path, `${JSON.stringify(record)}\n`);
}
