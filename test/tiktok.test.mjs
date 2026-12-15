/**
 * TikTok video-id identity: the read-back accepts only an id that is new
 * against the ledger and the pre-upload content-manager snapshot.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { newestTikTokId, pickNewIds, videoTimeFromId } from "../loop/browser/tiktok.mjs";

const idAt = (seconds, tail = 1) => (BigInt(seconds) << 32n | BigInt(tail)).toString();

test("an id already in the ledger or the snapshot is never new", () => {
  const oldId = "7719262752207818006";
  assert.deepEqual(pickNewIds([oldId, "1112223334445556667"], [oldId, "1112223334445556667"]), []);
});

test("only the new id is returned", () => {
  const oldId = "7719262752207818006";
  const freshId = idAt(1797309600, 7);
  assert.deepEqual(pickNewIds([oldId], [oldId, freshId]), [freshId]);
});

test("two new ids: the newest by the id's own timestamp wins", () => {
  const older = idAt(1797309000, 9);
  const newer = idAt(1797309600, 2);
  assert.ok(videoTimeFromId(newer) > videoTimeFromId(older));
  assert.equal(newestTikTokId([older, newer]), newer);
  assert.equal(newestTikTokId([newer, older]), newer);
});

test("the old hot-spring id is refused when the ledger already holds it", () => {
  const ledger = ["7719262752207818006"];
  const contentManagerIds = ["7719262752207818006"];
  assert.equal(newestTikTokId(pickNewIds(ledger, contentManagerIds)), null);
});
