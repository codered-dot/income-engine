/**
 * Wikimedia Commons licence-clear pool parser: HD video only, CC BY/BY-SA/CC0/PD
 * only, NC/ND refused, attribution fields kept.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { licenceAllowed, parseCommonsPage, commonsQueriesFor, commonsCapacity } from "../stream/commons.mjs";

function page(over = {}) {
  return {
    pageid: 100004395,
    title: "File:HOUSTON TEXAS WINTER SNOW STORM OF 2021.webm",
    imageinfo: [{
      mime: "video/webm", width: 1920, height: 1080, size: 30_000_000,
      url: "https://upload.wikimedia.org/wikipedia/commons/a/ab/storm.webm",
      descriptionurl: "https://commons.wikimedia.org/wiki/File:HOUSTON_TEXAS_WINTER_SNOW_STORM_OF_2021.webm",
      timestamp: "2021-02-16T00:00:00Z",
      extmetadata: {
        LicenseShortName: { value: "CC BY 3.0" },
        LicenseUrl: { value: "https://creativecommons.org/licenses/by/3.0" },
        Artist: { value: '<a href="/wiki/User:Foo">Fish &amp; Trips</a>' },
        UsageTerms: { value: "Creative Commons Attribution 3.0" },
      },
      ...over,
    }],
  };
}

test("licence gate accepts CC BY / BY-SA / CC0 / public domain and refuses NC/ND or unknown", () => {
  assert.equal(licenceAllowed("CC BY 3.0"), true);
  assert.equal(licenceAllowed("CC BY-SA 4.0"), true);
  assert.equal(licenceAllowed("CC0"), true);
  assert.equal(licenceAllowed("Public domain"), true);
  assert.equal(licenceAllowed("CC BY-NC 4.0"), false);
  assert.equal(licenceAllowed("CC BY-ND 4.0"), false);
  assert.equal(licenceAllowed("All rights reserved"), false);
  assert.equal(licenceAllowed(""), false);
});

test("parseCommonsPage returns a credited HD clip with licence URL and page", () => {
  const row = parseCommonsPage(page());
  assert.equal(row.key, "commons-100004395");
  assert.equal(row.source, "wikimedia_commons");
  assert.equal(row.creator, "Fish & Trips");
  assert.equal(row.licence, "CC BY 3.0");
  assert.equal(row.licence_url, "https://creativecommons.org/licenses/by/3.0");
  assert.match(row.page, /commons\.wikimedia\.org\/wiki\/File:/);
  assert.equal(row.views, null);
  assert.equal(row.width, 1920);
  assert.equal(row.permission_note.includes("transformative"), true);
});

test("parseCommonsPage refuses images, SD video, NC licences and huge files", () => {
  assert.equal(parseCommonsPage(page({ mime: "image/jpeg" })), null);
  assert.equal(parseCommonsPage(page({ width: 1280, height: 720 })), null);
  assert.equal(parseCommonsPage(page({ extmetadata: { LicenseShortName: { value: "CC BY-NC 4.0" }, Artist: { value: "X" } } })), null);
  assert.equal(parseCommonsPage(page({ size: 200 * 1024 * 1024 })), null);
  assert.equal(parseCommonsPage({ pageid: 1, title: "File:x.webm" }), null);
});

test("query plan and capacity use topic words and strip filler", () => {
  const qs = commonsQueriesFor("winter storm forecast january 2027", ["winter", "storm", "weather"]);
  assert.ok(qs.length >= 2 && qs.length <= 4);
  assert.ok(qs.includes("winter storm forecast january 2027"));
  assert.ok(qs.some((q) => /winter storm/i.test(q)));
  assert.equal(commonsCapacity([{ seconds: 30 }, { seconds: 20 }]), 46);
});
