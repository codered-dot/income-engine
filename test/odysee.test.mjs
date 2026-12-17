/**
 * Odysee claim identity. The publisher may accept only a claim id that is new
 * against the channel snapshot and the ledger; an id the ledger already holds
 * can never come back as a new link.
 *
 * These tests run without a browser: they cover claim discovery (upload page,
 * channel page and public lighthouse search, including the late scan after the
 * timeout) and URL mapping (the link is built from the claim's own name and id,
 * and a claim for another file is a hard error, never a success).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  buildClaimUrl,
  chooseNewest,
  claimDateFromHtml,
  claimFromResolveBody,
  claimIdFromUrl,
  claimIdsOverlap,
  claimLinkForVideo,
  claimNameFromUrl,
  claimProblemForVideo,
  claimsFromPublishBody,
  extractClaims,
  lighthouseClaimsFromBody,
  parseClaimUrl,
  pickNewClaims,
  pollNewClaim,
} from "../loop/browser/odysee.mjs";
import { FAILED_QUEUE_REASONS } from "../loop/upload-queue.mjs";

const LEDGER_IDS = [
  "clip-2026-12-15-path-of-exile-2-short",
  "cheetah-vs-leopard-the-spots-and-the-tear-marks:a?view=shorts",
  "clip-2026-12-15-path-of-exile-2-long:9",
  "clip-2026-12-15-hollow-knight-silksong-short:d?view=shorts",
];

const R2_SHORT_NAME = "clip-2026-12-15-path-of-exile-2-r2-short";
const R2_LONG_NAME = "clip-2026-12-15-path-of-exile-2-r2-long";
const R2_SHORT_ID = "73d0a70c660f396b92eb7edf7a96ef9c91efb18e";
const R2_LONG_ID = "65f832afc19c81b1e1f155f181d77c6fd47bb374";
const R2_CHANNEL = "https://odysee.com/@coderedengine:9";

test("claimIdFromUrl strips the query string and keeps the claim suffix", () => {
  assert.equal(claimIdFromUrl("https://odysee.com/@coderedengine:9/clip-2026-12-15-hollow-knight-silksong-short:d?view=shorts"), "clip-2026-12-15-hollow-knight-silksong-short:d");
  assert.equal(claimIdFromUrl("clip-2026-12-15-path-of-exile-2-long:9"), "clip-2026-12-15-path-of-exile-2-long:9");
});

test("parseClaimUrl keeps the claim's own name and id separate", () => {
  assert.deepEqual(parseClaimUrl(`${R2_CHANNEL}/${R2_SHORT_NAME}:${R2_SHORT_ID}`), {
    name: R2_SHORT_NAME,
    claimId: R2_SHORT_ID,
    segment: `${R2_SHORT_NAME}:${R2_SHORT_ID}`,
    url: `${R2_CHANNEL}/${R2_SHORT_NAME}:${R2_SHORT_ID}`,
  });
  assert.equal(claimNameFromUrl(`${R2_CHANNEL}/${R2_LONG_NAME}:7`), R2_LONG_NAME);
  assert.equal(parseClaimUrl(`${R2_CHANNEL}/${R2_LONG_NAME}:7`).claimId, "7");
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

test("lighthouse search yields both episode claims and keeps which source found them", () => {
  const claims = lighthouseClaimsFromBody(
    JSON.stringify([
      { channel_claim_id: "9fcefc3f33c014974a46a52563549439ef75af1d", claimId: R2_LONG_ID, name: R2_LONG_NAME },
      { channel_claim_id: "9fcefc3f33c014974a46a52563549439ef75af1d", claimId: R2_SHORT_ID, name: R2_SHORT_NAME },
    ]),
  );
  assert.equal(claims.length, 2);
  const short = claims.find((claim) => claim.name === R2_SHORT_NAME);
  assert.equal(short.claimId, R2_SHORT_ID);
  assert.equal(short.source, "lighthouse search");
  assert.equal(short.url, `${R2_CHANNEL}/${R2_SHORT_NAME}:${R2_SHORT_ID}`);
});

test("discovery polls lighthouse and accepts the Short claim for the Short row, not the Long claim", async () => {
  const lighthouseBody = JSON.stringify([
    { claimId: R2_LONG_ID, name: R2_LONG_NAME },
    { claimId: R2_SHORT_ID, name: R2_SHORT_NAME },
  ]);
  let t = 0;
  const scans = [];
  const chosen = await pollNewClaim({
    scan: async ({ late, elapsed }) => {
      scans.push({ late, elapsed });
      // The upload page and the channel page show nothing; lighthouse has both claims.
      return lighthouseClaimsFromBody(lighthouseBody);
    },
    knownIds: ["some-old-claim:0"],
    expectedName: R2_SHORT_NAME,
    waitMs: 100,
    lateMs: 200,
    pollMs: 50,
    now: () => t,
    sleep: async (ms) => {
      t += ms;
    },
  });
  assert.ok(chosen, "the Short claim must be found");
  assert.equal(chosen.name, R2_SHORT_NAME);
  assert.equal(chosen.claimId, R2_SHORT_ID);
  assert.equal(chosen.source, "lighthouse search");
  assert.equal(chosen.late, false);
  assert.equal(scans.length, 1);
});

test("a claim found after the primary timeout is a success, never NO_NEW_ID", async () => {
  const lighthouseBody = JSON.stringify([{ claimId: R2_SHORT_ID, name: R2_SHORT_NAME }]);
  let t = 0;
  const scans = [];
  const chosen = await pollNewClaim({
    scan: async ({ late, elapsed }) => {
      scans.push({ late, elapsed });
      if (elapsed < 150) return [];
      return lighthouseClaimsFromBody(lighthouseBody);
    },
    knownIds: ["some-old-claim:0"],
    expectedName: R2_LONG_NAME,
    waitMs: 100,
    lateMs: 200,
    pollMs: 50,
    now: () => t,
    sleep: async (ms) => {
      t += ms;
    },
  });
  // The lighthouse answer is for the Short claim, not this Long row.
  assert.equal(chosen, null, "a claim for another file must never be accepted");
  assert.ok(scans.some((entry) => entry.late && entry.elapsed >= 100), "late scan ran after the timeout");

  // Now the real test: the claim for this row appears in the late scan.
  let u = 0;
  const lateScans = [];
  const lateChosen = await pollNewClaim({
    scan: async ({ late, elapsed }) => {
      lateScans.push({ late, elapsed });
      if (elapsed < 150) return [];
      return lighthouseClaimsFromBody(JSON.stringify([{ claimId: R2_SHORT_ID, name: R2_SHORT_NAME }]));
    },
    knownIds: ["some-old-claim:0"],
    expectedName: R2_SHORT_NAME,
    waitMs: 100,
    lateMs: 200,
    pollMs: 50,
    now: () => u,
    sleep: async (ms) => {
      u += ms;
    },
  });
  assert.ok(lateChosen, "a claim found after the timeout must be returned, not NO_NEW_ID");
  assert.equal(lateChosen.claimId, R2_SHORT_ID);
  assert.equal(lateChosen.name, R2_SHORT_NAME);
  assert.equal(lateChosen.source, "lighthouse search");
  assert.equal(lateChosen.late, true);
  assert.ok(lateChosen.waitedMs >= 100);
  assert.ok(lateScans.some((entry) => entry.late && entry.elapsed >= 100));
});

test("a claim found on the channel page is accepted and keeps its source", async () => {
  const chosen = await pollNewClaim({
    scan: async () =>
      extractClaims(`${R2_CHANNEL}/${R2_SHORT_NAME}:${R2_SHORT_ID}`, "channel page"),
    knownIds: ["some-old-claim:0"],
    expectedName: R2_SHORT_NAME,
    waitMs: 100,
    lateMs: 0,
    pollMs: 50,
    now: () => 0,
    sleep: async () => {},
  });
  assert.ok(chosen);
  assert.equal(chosen.claimId, R2_SHORT_ID);
  assert.equal(chosen.source, "channel page");
  assert.equal(chosen.late, false);
});

test("the link is built from the claim's own name and id, not from page order", () => {
  const shortVideo = { kind: "short", name: `${R2_SHORT_NAME}.mp4` };
  const longVideo = { kind: "long", name: `${R2_LONG_NAME}.mp4` };
  const shortClaim = {
    name: R2_SHORT_NAME,
    claimId: R2_SHORT_ID,
    url: `${R2_CHANNEL}/${R2_SHORT_NAME}:7`,
  };
  const longClaim = {
    name: R2_LONG_NAME,
    claimId: R2_LONG_ID,
    url: `${R2_CHANNEL}/${R2_LONG_NAME}:${R2_LONG_ID}`,
  };
  assert.equal(claimLinkForVideo(shortClaim, shortVideo), `${R2_CHANNEL}/${R2_SHORT_NAME}:${R2_SHORT_ID}`);
  assert.equal(claimLinkForVideo(longClaim, longVideo), `${R2_CHANNEL}/${R2_LONG_NAME}:${R2_LONG_ID}`);
  assert.equal(buildClaimUrl({ name: R2_LONG_NAME, claimId: R2_LONG_ID }), `${R2_CHANNEL}/${R2_LONG_NAME}:${R2_LONG_ID}`);
});

test("a Long row with the Short claim URL is a hard error, not a success", () => {
  const shortVideo = { kind: "short", name: `${R2_SHORT_NAME}.mp4` };
  const longVideo = { kind: "long", name: `${R2_LONG_NAME}.mp4` };
  const shortClaim = { name: R2_SHORT_NAME, claimId: R2_SHORT_ID, url: `${R2_CHANNEL}/${R2_SHORT_NAME}:${R2_SHORT_ID}` };
  const longClaim = { name: R2_LONG_NAME, claimId: R2_LONG_ID, url: `${R2_CHANNEL}/${R2_LONG_NAME}:${R2_LONG_ID}` };

  // The exact bug from run 49518130686: the Long row points at the Short claim.
  assert.throws(
    () => claimLinkForVideo(shortClaim, longVideo),
    (err) => err?.name === "Stop" && err?.reason === "CLAIM_NAME_MISMATCH",
  );
  // The Short row must also refuse a Long claim.
  assert.throws(
    () => claimLinkForVideo(longClaim, shortVideo),
    (err) => err?.name === "Stop" && err?.reason === "CLAIM_NAME_MISMATCH",
  );
  // The URL's own name must agree with the claim name and the row's file.
  assert.match(
    claimProblemForVideo(longVideo, {
      name: R2_LONG_NAME,
      claimId: R2_LONG_ID,
      url: `${R2_CHANNEL}/${R2_SHORT_NAME}:${R2_SHORT_ID}`,
    }),
    /disagrees with URL name|does not match/,
  );
  // The matching pair is accepted.
  assert.equal(claimProblemForVideo(shortVideo, shortClaim), null);
  assert.equal(claimProblemForVideo(longVideo, longClaim), null);
});

test("a slug-only preview link with no claim id is never accepted as a new claim", async () => {
  const preview = extractClaims(`https://odysee.com/@coderedengine:9/${R2_SHORT_NAME}`);
  assert.deepEqual(preview, [], "a link without a claim id is not a claim identity");
  const raw = [{ id: R2_SHORT_NAME, name: R2_SHORT_NAME, claimId: "", url: `${R2_CHANNEL}/${R2_SHORT_NAME}` }];
  assert.deepEqual(pickNewClaims(raw, ["some-old-claim:0"]), []);
  let t = 0;
  const chosen = await pollNewClaim({
    scan: async () => raw,
    knownIds: ["some-old-claim:0"],
    expectedName: R2_SHORT_NAME,
    waitMs: 100,
    lateMs: 0,
    pollMs: 50,
    now: () => t,
    sleep: async (ms) => {
      t += ms;
    },
  });
  assert.equal(chosen, null, "the poll must wait for a real claim id, not fail on the preview link");
});

test("the public resolve API yields the exact claim name with its canonical short id", () => {
  const body = JSON.stringify({
    jsonrpc: "2.0",
    result: {
      [`lbry://@coderedengine:9/${R2_LONG_NAME}`]: { error: { name: "NOT_FOUND" } },
      [`lbry://@coderedengine:9/${R2_SHORT_NAME}`]: {
        name: R2_SHORT_NAME,
        claim_id: R2_SHORT_ID,
        canonical_url: `lbry://@coderedengine#9/${R2_SHORT_NAME}#7`,
        signing_channel: { name: "@coderedengine", claim_id: "9fcefc3f33c014974a46a52563549439ef75af1d" },
      },
    },
  });
  const claim = claimFromResolveBody(body, R2_SHORT_NAME);
  assert.equal(claim.id, `${R2_SHORT_NAME}:7`);
  assert.equal(claim.claimId, "7");
  assert.equal(claim.fullClaimId, R2_SHORT_ID);
  assert.equal(claim.url, `${R2_CHANNEL}/${R2_SHORT_NAME}:7`);
  assert.equal(claim.source, "odysee resolve API");
  assert.equal(claimFromResolveBody(body, R2_LONG_NAME), null, "another claim name is never returned");
  const otherChannel = JSON.stringify({ result: { x: { name: R2_SHORT_NAME, claim_id: R2_SHORT_ID, canonical_url: `lbry://@else#1/${R2_SHORT_NAME}#7`, signing_channel: { name: "@else" } } } });
  assert.equal(claimFromResolveBody(otherChannel, R2_SHORT_NAME), null, "a claim on another channel is refused");
});

test("a claim already in the ledger with its full id is filtered from lighthouse and page links", () => {
  const known = [R2_SHORT_ID, `${R2_CHANNEL}/${R2_SHORT_NAME}:${R2_SHORT_ID}`];
  const lighthouse = lighthouseClaimsFromBody(JSON.stringify([{ claimId: R2_SHORT_ID, name: R2_SHORT_NAME }]));
  const page = extractClaims(`${R2_CHANNEL}/${R2_SHORT_NAME}:7`);
  assert.deepEqual(pickNewClaims([...lighthouse, ...page], known), []);
});

test("a bare full claim id that starts with the same hex digit does not block a new short claim suffix", () => {
  // The ledger holds full 40-char ids such as 7fd62396... for the Dota 2 long.
  // A new GTA V long claim with canonical suffix :7 is a different claim.
  const dotaFullId = "7fd623960c591781d6203fa073ea054fdc9c5cb4";
  const known = [dotaFullId, `${R2_CHANNEL}/clip-2026-12-15-dota-2-long:${dotaFullId}`];
  const gtaLongName = "clip-2026-12-16-grand-theft-auto-v-long";
  const fromResolve = [{
    id: `${gtaLongName}:7`,
    name: gtaLongName,
    claimId: "7",
    fullClaimId: "74aeaf239bf7f7ad5b0d6751c60152f320ad4e1f",
    url: `${R2_CHANNEL}/${gtaLongName}:7`,
    source: "odysee resolve API",
  }];
  const fresh = pickNewClaims(fromResolve, known);
  assert.deepEqual(fresh.map((claim) => claim.id), [`${gtaLongName}:7`], "the :7 long claim is new, not a Dota 2 id prefix");
  // The Dota 2 long itself is still filtered, by its named URL entry and by exact full id.
  const dota = extractClaims(`${R2_CHANNEL}/clip-2026-12-15-dota-2-long:${dotaFullId}`);
  assert.deepEqual(pickNewClaims(dota, known), []);
  assert.deepEqual(pickNewClaims(extractClaims(`${R2_CHANNEL}/clip-2026-12-15-dota-2-long:7`), known), [], "short suffix matches the named full-id entry");
});

const VI_SHORT_NAME = "clip-2026-12-16-grand-theft-auto-vi-short";
const VI_SHORT_FULL_ID = "3952e051a177bebff03e032e26d94730175a317c";

test("a channel-less confirming claim link on the uploads page keeps its claim id; a slug without id is still rejected", () => {
  const bare = extractClaims(
    `/${VI_SHORT_NAME}:${VI_SHORT_FULL_ID} "https://odysee.com/${VI_SHORT_NAME}:${VI_SHORT_FULL_ID}" /$/uploads /@coderedengine:9/clip-2026-12-16-grand-theft-auto-vi-long:1`,
    "upload page",
  );
  const short = bare.find((claim) => claim.name === VI_SHORT_NAME);
  assert.ok(short, "the channel-less Confirming card link must be read");
  assert.equal(short.claimId, VI_SHORT_FULL_ID);
  assert.equal(short.source, "upload page");
  assert.equal(short.url, `https://odysee.com/${VI_SHORT_NAME}:${VI_SHORT_FULL_ID}`);
  assert.deepEqual(extractClaims(`https://odysee.com/${VI_SHORT_NAME}`), [], "a slug with no id is not a claim");
  assert.deepEqual(extractClaims(`/${VI_SHORT_NAME}`), [], "a channel-less slug with no id is not a claim");
  assert.deepEqual(extractClaims("https://odysee.com/$/uploads"), [], "the uploads page is not a claim");
});

test("the publish answer gives the claim id while the claim is still confirming", () => {
  const sdk = {
    jsonrpc: "2.0",
    result: {
      outputs: [
        {
          name: VI_SHORT_NAME,
          claim_id: VI_SHORT_FULL_ID,
          permanent_url: `lbry://@coderedengine#9/${VI_SHORT_NAME}#${VI_SHORT_FULL_ID}`,
        },
        {
          name: "@coderedengine",
          claim_id: "9fcefc3f33c014974a46a52563549439ef75af1d",
          permanent_url: "lbry://@coderedengine#9",
        },
      ],
      signing_channel: { name: "@coderedengine", claim_id: "9fcefc3f33c014974a46a52563549439ef75af1d" },
    },
  };
  const claims = claimsFromPublishBody(JSON.stringify(sdk), VI_SHORT_NAME);
  assert.equal(claims.length, 1, "only the uploaded name, never the channel");
  assert.equal(claims[0].name, VI_SHORT_NAME);
  assert.equal(claims[0].claimId, VI_SHORT_FULL_ID);
  assert.equal(claims[0].url, `${R2_CHANNEL}/${VI_SHORT_NAME}:${VI_SHORT_FULL_ID}`);
  assert.equal(claims[0].source, "publish response");
  assert.deepEqual(claimsFromPublishBody("not json", VI_SHORT_NAME), []);
  assert.deepEqual(
    claimsFromPublishBody(JSON.stringify({ result: { outputs: [{ name: "other", claim_id: "abc123" }] } }), VI_SHORT_NAME),
    [],
    "another claim name is never returned",
  );
  assert.equal(claimIdsOverlap(VI_SHORT_FULL_ID, "3"), true, "full id overlaps its short prefix");
  assert.equal(claimIdsOverlap("3", VI_SHORT_FULL_ID), true);
  assert.equal(claimIdsOverlap(VI_SHORT_FULL_ID, "4"), false, "another claim id does not overlap");
  assert.equal(claimIdsOverlap("", "3"), false);
});

test("a confirming page link is not accepted until its public resolve answer exists", async () => {
  const pending = {
    id: `${VI_SHORT_NAME}:${VI_SHORT_FULL_ID}`,
    name: VI_SHORT_NAME,
    claimId: VI_SHORT_FULL_ID,
    url: `https://odysee.com/${VI_SHORT_NAME}:${VI_SHORT_FULL_ID}`,
    source: "upload page",
  };
  const resolved = {
    id: `${VI_SHORT_NAME}:3`,
    name: VI_SHORT_NAME,
    claimId: "3",
    fullClaimId: VI_SHORT_FULL_ID,
    url: `${R2_CHANNEL}/${VI_SHORT_NAME}:3`,
    source: "odysee resolve API",
  };
  let t = 0;
  const seen = [];
  let confirmCalls = 0;
  const chosen = await pollNewClaim({
    scan: async () => [pending],
    knownIds: ["some-old-claim:0"],
    expectedName: VI_SHORT_NAME,
    waitMs: 100,
    lateMs: 100,
    pollMs: 50,
    now: () => t,
    sleep: async (ms) => {
      t += ms;
    },
    onFresh: (candidates) => seen.push(...candidates),
    confirm: async (candidate) => {
      assert.equal(candidate.claimId, VI_SHORT_FULL_ID);
      confirmCalls += 1;
      if (confirmCalls < 3) return null;
      return resolved;
    },
  });
  assert.ok(chosen, "the confirmed claim is returned, not NO_NEW_ID");
  assert.equal(confirmCalls, 3, "the poll kept looking while the claim was confirming");
  assert.equal(chosen.claimId, "3", "the confirmed resolve answer supplies the canonical id");
  assert.equal(chosen.source, "odysee resolve API");
  assert.equal(chosen.waitedMs, 100);
  assert.ok(seen.some((claim) => claim.claimId === VI_SHORT_FULL_ID), "the pending hint is kept as evidence");

  // If the claim never becomes public, the poll returns null so upload can
  // raise the retryable ODYSEE_CONFIRMING reason instead of NO_NEW_ID.
  let u = 0;
  const never = await pollNewClaim({
    scan: async () => [pending],
    knownIds: ["some-old-claim:0"],
    expectedName: VI_SHORT_NAME,
    waitMs: 50,
    lateMs: 50,
    pollMs: 50,
    now: () => u,
    sleep: async (ms) => {
      u += ms;
    },
    confirm: async () => null,
  });
  assert.equal(never, null);
});

test("ODYSEE_CONFIRMING is retryable, not a terminal failed-queue reason", () => {
  assert.equal(FAILED_QUEUE_REASONS.has("ODYSEE_CONFIRMING"), false);
  assert.equal(FAILED_QUEUE_REASONS.has("NO_VIDEO_ID_AFTER_UPLOAD"), true);
});
