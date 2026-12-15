/**
 * Odysee claim identity. The publisher may accept only a claim id that is new
 * against the channel snapshot and the ledger; an id the ledger already holds
 * can never come back as a new link.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  chooseNewest,
  claimDateFromHtml,
  claimIdFromUrl,
  extractClaims,
  pickNewClaims,
} from "../loop/browser/odysee.mjs";

const LEDGER_IDS = [
  "clip-2026-12-15-path-of-exile-2-short",
  "cheetah-vs-leopard-the-spots-and-the-tear-marks:a?view=shorts",
  "clip-2026-12-15-path-of-exile-2-long:9",
  "clip-2026-12-15-hollow-knight-silksong-short:d?view=shorts",
];

test("claimIdFromUrl strips the query string and keeps the claim suffix", () => {
  assert.equal(claimIdFromUrl("https://odysee.com/@coderedengine:9/clip-2026-12-15-hollow-knight-silksong-short:d?view=shorts"), "clip-2026-12-15-hollow-knight-silksong-short:d");
  assert.equal(claimIdFromUrl("clip-2026-12-15-path-of-exile-2-long:9"), "clip-2026-12-15-path-of-exile-2-long:9");
});

test("an id already in the ledger is never returned as a new claim", () => {
  const channel = extractClaims(
    "https://odysee.com/@coderedengine:9/clip-2026-12-15-path-of-exile-2-long:9 " +
      "https://odysee.com/@coderedengine:9/clip-2026-12-15-hollow-knight-silksong-short:d?view=shorts",
  );
  assert.equal(pickNewClaims(channel, LEDGER_IDS).length, 0);
});

test("only the new claim survives the ledger + snapshot filter", () => {
  const snapshot = [
    { id: "clip-2026-12-15-path-of-exile-2-long:9", url: "https://odysee.com/@coderedengine:9/clip-2026-12-15-path-of-exile-2-long:9" },
    { id: "clip-2026-12-15-hollow-knight-silksong-short:d", url: "https://odysee.com/@coderedengine:9/clip-2026-12-15-hollow-knight-silksong-short:d" },
  ];
  const page = extractClaims(
    "https://odysee.com/@coderedengine:9/clip-2026-12-15-path-of-exile-2-long:9\n" +
      "https://odysee.com/@coderedengine:9/counter-strike-the-33-clips:ab12\n",
  );
  const fresh = pickNewClaims(page, [...LEDGER_IDS, ...snapshot.map((claim) => claim.id)]);
  assert.deepEqual(fresh.map((claim) => claim.id), ["counter-strike-the-33-clips:ab12"]);
});

test("with two new claims the newer own date wins", async () => {
  assert.equal(claimDateFromHtml('<meta property="og:updated_time" content="2026-12-15T03:00:00Z">'), Date.parse("2026-12-15T03:00:00Z"));
  assert.equal(claimDateFromHtml('{"uploadDate":"2026-12-15T04:00:00Z"}'), Date.parse("2026-12-15T04:00:00Z"));
  const page = {
    request: {
      get: async (url) => ({
        ok: () => true,
        text: async () =>
          url.includes("older")
            ? '<meta property="og:updated_time" content="2026-12-15T03:00:00Z">'
            : '<meta property="og:updated_time" content="2026-12-15T04:00:00Z">',
      }),
    },
  };
  const chosen = await chooseNewest(
    [
      { id: "older:1", url: "https://odysee.com/@coderedengine:9/older:1" },
      { id: "newer:2", url: "https://odysee.com/@coderedengine:9/newer:2" },
    ],
    page,
  );
  assert.equal(chosen.id, "newer:2");
});
