/**
 * Odysee discovery must search a term that actually returns claims. The full
 * episode slug is not that term; the subject slug is. These tests are
 * browser-free and prove the query order and the recorded query.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  lighthouseClaimsFromBody,
  lighthouseQueriesForEpisode,
  pollNewClaim,
} from "../loop/browser/odysee.mjs";

const LONG_NAME = "clip-2026-12-15-dota-2-long";
const LONG_ID = "7fd623960c591781d6203fa073ea054fdc9c5cb4";

test("lighthouse searches the subject slug first and keeps the full slug as fallback", () => {
  assert.deepEqual(lighthouseQueriesForEpisode("clip-2026-12-15-dota-2"), [
    "dota-2",
    "clip-2026-12-15-dota-2",
  ]);
  assert.deepEqual(lighthouseQueriesForEpisode("clip-2026-12-15-path-of-exile-2-r2"), [
    "path-of-exile-2-r2",
    "clip-2026-12-15-path-of-exile-2-r2",
  ]);
  assert.deepEqual(lighthouseQueriesForEpisode("dota-2"), ["dota-2"]);
  assert.deepEqual(lighthouseQueriesForEpisode(""), []);
});

test("lighthouse claims keep the query that found them", () => {
  const claims = lighthouseClaimsFromBody(
    JSON.stringify([{ name: LONG_NAME, claimId: LONG_ID }]),
    "dota-2",
  );
  assert.equal(claims.length, 1);
  assert.equal(claims[0].name, LONG_NAME);
  assert.equal(claims[0].claimId, LONG_ID);
  assert.equal(claims[0].query, "dota-2");
  assert.equal(claims[0].source, "lighthouse search");
});

test("a claim found by the subject query is a success and keeps its query", async () => {
  let t = 0;
  const chosen = await pollNewClaim({
    scan: async () =>
      lighthouseClaimsFromBody(
        JSON.stringify([{ name: LONG_NAME, claimId: LONG_ID }]),
        "dota-2",
      ),
    knownIds: [],
    expectedName: LONG_NAME,
    waitMs: 100,
    lateMs: 0,
    pollMs: 50,
    now: () => t,
    sleep: async (ms) => {
      t += ms;
    },
  });
  assert.ok(chosen, "the claim must be found, not NO_NEW_ID");
  assert.equal(chosen.name, LONG_NAME);
  assert.equal(chosen.claimId, LONG_ID);
  assert.equal(chosen.query, "dota-2");
});
