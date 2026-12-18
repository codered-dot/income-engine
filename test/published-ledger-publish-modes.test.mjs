/**
 * Every publish mode the publisher can write must be valid in the published
 * ledger schema, and an unknown mode must be refused.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const schema = JSON.parse(fs.readFileSync("os/schemas/published_ledger_entry.schema.json", "utf8"));
const ajv = new Ajv2020({ allErrors: true });
addFormats(ajv);
const validate = ajv.compile(schema);

const base = {
  schema_version: "2026.12.1",
  seq: 1,
  prev_hash: "sha256:" + "0".repeat(64),
  entry_hash: "sha256:" + "a".repeat(64),
  episode_id: "ep_20261218_live01",
  run_id: "50244835866",
  platform: "tiktok",
  format: "short",
  publish_mode: "api_published",
  external_video_id: "hpq_20261218_ep_20261218_live01_tiktok_short",
  external_url: "https://www.tiktok.com/tiktokstudio/upload",
  video_sha256: "b".repeat(64),
  thumbnail_sha256: "c".repeat(64),
  clip_keys: Array.from({ length: 22 }, (_, i) => `clip_${i}`),
  provenance_hashes: Array.from({ length: 22 }, () => "d".repeat(64)),
  title: "Valorant 22 raw gameplay moments without commentary",
  attribution_text: "CC BY-SA 4.0 attribution for every clip in this cut",
  published_at_utc: "2026-12-18T07:30:00.000Z",
  status: "staged_human"
};

const modes = ["api_published", "browser_studio", "rumble_studio_drop_bundle", "odysee_staged_human_upload", "tiktok_staged_human_upload"];

test("published ledger schema accepts every publish_mode the publisher writes", () => {
  for (const mode of modes) {
    const ok = validate({ ...base, publish_mode: mode });
    assert.equal(ok, true, `${mode}: ${JSON.stringify(validate.errors)}`);
  }
});

test("published ledger schema refuses an unknown publish_mode", () => {
  const ok = validate({ ...base, publish_mode: "made_up_mode" });
  assert.equal(ok, false);
});
