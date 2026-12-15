/**
 * The corrected Dota 2 Odysee Long row. The claim was already live; this test
 * proves the ledger now carries its real claim id and URL, and that the Short
 * row was not changed.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { sanitizeLedger, trustedRecord } from "../loop/ledger-guard.mjs";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const ledger = JSON.parse(readFileSync(resolve(ROOT, "loop/ledger.json"), "utf8"));

const HASH = "8232f40aac1e546769658a5aa60baea6e5e771bf616a0af8e9a5a1b54de5bebb";
const CLAIM_ID = "7fd623960c591781d6203fa073ea054fdc9c5cb4";
const CLAIM_URL = `https://odysee.com/@coderedengine:9/clip-2026-12-15-dota-2-long:${CLAIM_ID}`;

test("the Dota 2 Odysee Long row carries the real claim id and URL", () => {
  const rows = (ledger.records || []).filter(
    (row) => row.platform === "odysee" && row.item === "clip-2026-12-15-dota-2-long",
  );
  assert.equal(rows.length, 1, "exactly one Odysee Long row");
  const row = rows[0];
  assert.equal(row.id, CLAIM_ID);
  assert.equal(row.url, CLAIM_URL);
  assert.equal(row.sha256, HASH);
  assert.equal(row.readBack, true);
  assert.equal(row.claimQuery, "dota-2");
  assert.equal(trustedRecord(row), true);
  assert.ok(
    sanitizeLedger(ledger).ledger.records.some(
      (entry) => entry.platform === "odysee" && entry.id === CLAIM_ID,
    ),
    "the ledger guard keeps the corrected row",
  );
});

test("the Dota 2 Odysee Short row is unchanged and the Long is not duplicated", () => {
  const short = (ledger.records || []).find(
    (row) => row.platform === "odysee" && row.item === "clip-2026-12-15-dota-2-short",
  );
  assert.ok(short);
  assert.equal(short.id, "clip-2026-12-15-dota-2-short:0");
  assert.equal(
    (ledger.records || []).filter(
      (row) => row.platform === "odysee" && row.sha256 === HASH,
    ).length,
    1,
  );
});
