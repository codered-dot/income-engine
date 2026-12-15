#!/usr/bin/env node
/**
 * Append one counter event to the JSONL inbox that scripts/daily.mjs reads.
 *
 *   node scripts/inbox-write.mjs --event click --path /go/audit/
 *   node scripts/inbox-write.mjs --event visit --path /start/
 *
 * The server-side endpoint that accepts a beacon calls this writer (or the
 * exported appendEvent function). Only the event kind, path, optional tool and
 * timestamp are stored. No IP, user agent, referrer or cookie is written.
 */

import { appendFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = new URL("../", import.meta.url).pathname.replace(/\/$/, "");
export const INBOX = join(ROOT, "data/counters/inbox.jsonl");
const EVENTS = new Set(["visit", "check", "click"]);

function cleanPath(value) {
  const path = String(value || "/");
  if (!path.startsWith("/") || /[\r\n]/.test(path) || path.length > 300) {
    throw new Error("path must start with / and be a single line of at most 300 characters");
  }
  return path;
}

export function buildEvent({ event, path = "/", tool = null, at = new Date().toISOString() } = {}) {
  if (!EVENTS.has(event)) throw new Error("event must be one of visit, check, click");
  const cleanAt = String(at);
  if (Number.isNaN(Date.parse(cleanAt))) throw new Error("at must be an ISO date-time");
  const row = { event, path: cleanPath(path), at: new Date(cleanAt).toISOString() };
  if (tool !== null && tool !== undefined && String(tool).trim()) {
    const cleanTool = String(tool).trim();
    if (/[\r\n]/.test(cleanTool) || cleanTool.length > 80) {
      throw new Error("tool must be a single line of at most 80 characters");
    }
    row.tool = cleanTool;
  }
  return row;
}

export async function appendEvent(input, file = INBOX) {
  const row = buildEvent(input);
  await mkdir(dirname(file), { recursive: true });
  await appendFile(file, JSON.stringify(row) + "\n", "utf8");
  return row;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const args = process.argv.slice(2);
  const flag = (name) => {
    const i = args.indexOf(`--${name}`);
    return i > -1 ? args[i + 1] : null;
  };
  try {
    const row = await appendEvent(
      { event: flag("event"), path: flag("path") || "/", tool: flag("tool"), at: flag("at") || new Date().toISOString() },
      flag("file") || INBOX,
    );
    console.log(JSON.stringify({ ok: true, event: row }));
  } catch (error) {
    console.error(`inbox-write: ${error.message}`);
    process.exit(1);
  }
}
