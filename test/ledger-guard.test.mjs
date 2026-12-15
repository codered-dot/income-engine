/**
 * The ledger guard: a foreign id already in the ledger must not block a clean
 * Short, and a clean Short must publish and receive a new id.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { alreadyPublished, appendCreatedRecord, sanitizeLedger } from "../loop/ledger-guard.mjs";
import { newestTikTokId, pickNewIds } from "../loop/browser/tiktok.mjs";

const BOGUS_ID = "7719262752207818006";
const NEW_ID = "7719397619537120534";
const CLEAN_SHORT = "48455dd97046b260b9b59ec84484d2e5ab0a0c8a0ccb43d75a8c4e0222bda2d2";

test("a bogus ledger id with another hash is dropped, not trusted, and a clean Short publishes with a new id", () => {
  const ledger = {
    records: [
      {
        sha256: CLEAN_SHORT,
        platform: "tiktok",
        item: "test-episode-short",
        kind: "short",
        id: BOGUS_ID,
        url: `https://www.tiktok.com/@coderedengine/video/${BOGUS_ID}`,
        at: "2026-12-15T03:17:24.508Z",
        ok: true,
        dryRun: false,
      },
      {
        sha256: "6f4fdbdba368107644ed65d2573b3dde719176aab2f7f35a5c928604aaf326bc",
        platform: "tiktok",
        item: "2026-12-15-hot-spring-short",
        kind: "short",
        id: BOGUS_ID,
        url: `https://www.tiktok.com/@coderedengine/video/${BOGUS_ID}`,
        at: "2026-12-15T00:16:30.251Z",
        ok: true,
        dryRun: false,
      },
    ],
  };

  // One foreign id was written against two different hashes. Neither row is
  // trusted, so the clean Short hash is free to publish.
  assert.notEqual(alreadyPublished(ledger, CLEAN_SHORT, "tiktok"), null, "the poisoned ledger would block before cleanup");
  const cleaned = sanitizeLedger(ledger);
  assert.equal(cleaned.ledger.records.some((row) => row.id === BOGUS_ID), false);
  assert.equal(alreadyPublished(cleaned.ledger, CLEAN_SHORT, "tiktok"), null);

  // The content manager still shows the foreign video, plus the new upload.
  const before = [BOGUS_ID];
  const after = [BOGUS_ID, NEW_ID];
  const fresh = pickNewIds(
    [...before, ...cleaned.ledger.records.filter((row) => row.platform === "tiktok").map((row) => row.id)],
    after,
  );
  assert.deepEqual(fresh, [NEW_ID]);
  assert.equal(newestTikTokId(fresh), NEW_ID);

  // Record only after the platform returned the id AND this run read it back.
  const row = {
    sha256: CLEAN_SHORT,
    platform: "tiktok",
    item: "clip-2026-12-15-counter-strike-short",
    kind: "short",
    id: NEW_ID,
    url: `https://www.tiktok.com/@coderedengine/video/${NEW_ID}`,
    at: "2026-12-15T06:00:00.000Z",
    ok: true,
    dryRun: false,
    readBack: true,
  };
  assert.throws(() => appendCreatedRecord(ledger, { ...row, readBack: false }), /same-run read-back/);
  assert.equal(ledger.records.some((r) => r.id === NEW_ID), false, "no ledger write without read-back");

  appendCreatedRecord(cleaned.ledger, row);
  const stored = cleaned.ledger.records.find((r) => r.id === NEW_ID);
  assert.equal(stored.sha256, CLEAN_SHORT);
  assert.equal(stored.id, NEW_ID);
  assert.notEqual(stored.id, BOGUS_ID);
});

test("conflicting rows that reuse one id with two hashes are dropped as untrusted", () => {
  const ledger = {
    records: [
      {
        sha256: "6f4fdbdba368107644ed65d2573b3dde719176aab2f7f35a5c928604aaf326bc",
        platform: "tiktok", id: BOGUS_ID,
        url: `https://www.tiktok.com/@coderedengine/video/${BOGUS_ID}`,
        ok: true,
      },
      {
        sha256: "62c65525d663f640023d336d9561ded5227b3bc94c361ad2f455948d48de2b7a",
        platform: "tiktok", id: BOGUS_ID,
        url: `https://www.tiktok.com/@coderedengine/video/${BOGUS_ID}`,
        ok: true,
      },
      {
        sha256: "c91ac7000005d28dfd969bdbce099d588cc143cb59b5e556e5fb35fd0a496ffa",
        platform: "tiktok", id: NEW_ID,
        url: `https://www.tiktok.com/@coderedengine/video/${NEW_ID}`,
        ok: true,
      },
    ],
  };
  const cleaned = sanitizeLedger(ledger);
  assert.equal(cleaned.ledger.records.some((row) => row.id === BOGUS_ID), false);
  assert.equal(cleaned.ledger.records.some((row) => row.id === NEW_ID), true);
  assert.equal(cleaned.dropped.length, 2);
});

test("an ok row with no id or url is converted to NO_NEW_ID by the report writer", async () => {
  const { enforceReport } = await import("../loop/report.mjs");
  const report = {
    episode: "test",
    rows: [
      { platform: "tiktok", kind: "short", ok: true },
      { platform: "tiktok", kind: "long", ok: true, id: NEW_ID, url: `https://www.tiktok.com/@coderedengine/video/${NEW_ID}`, state: "public" },
    ],
    links: [],
  };
  enforceReport(report);
  assert.equal(report.rows[0].ok, false);
  assert.equal(report.rows[0].reason, "NO_NEW_ID");
  assert.equal(report.rows[1].ok, true);
  assert.equal(report.links.length, 1);
  assert.equal(report.links[0].url, `https://www.tiktok.com/@coderedengine/video/${NEW_ID}`);
});
