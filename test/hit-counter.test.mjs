import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { countsFromRelease, HIT_KEYS } from "../scripts/hit-counter.mjs";
import { beaconUrl, beaconTag, HIT_BEACONS } from "../migrate/lib/hit-beacon.mjs";

describe("hit counter", () => {
  test("six beacons are wired to the money pages and the two checkers", () => {
    const names = Object.values(HIT_BEACONS).sort();
    assert.deepEqual(names, [...HIT_KEYS].sort());
    for (const name of names) {
      assert.equal(beaconUrl(name), `https://github.com/codered-dot/income-engine/releases/download/hits/${name}.gif`);
      const tag = beaconTag(name);
      assert.ok(tag.includes(`data-hit-beacon="${name}"`));
      assert.ok(tag.includes(beaconUrl(name)));
      assert.ok(tag.includes('mode:"no-cors"'));
      assert.ok(!tag.includes("cookie"));
    }
  });

  test("countsFromRelease reads download_count for every beacon", () => {
    const release = {
      assets: [
        { name: "hire.gif", download_count: 7, browser_download_url: "https://example.test/hire.gif" },
        { name: "check.gif", download_count: "3" },
        { name: "other.gif", download_count: 99 },
      ],
    };
    const doc = countsFromRelease(release, "2026-12-16T12:00:00.000Z");
    assert.equal(doc.version, 1);
    assert.equal(doc.source, "github-release-assets");
    assert.equal(doc.repo, "codered-dot/income-engine");
    assert.equal(doc.tag, "hits");
    assert.equal(doc.generatedAt, "2026-12-16T12:00:00.000Z");
    assert.equal(doc.counts.hire, 7);
    assert.equal(doc.counts.check, 3);
    assert.equal(doc.counts["hire-de"], 0);
    assert.equal(doc.total, 10);
    assert.equal(doc.urls.hire, "https://example.test/hire.gif");
    assert.ok(doc.urls["ai-readiness-check"].endsWith("/hits/ai-readiness-check.gif"));
  });

  test("countsFromRelease handles a missing release", () => {
    const doc = countsFromRelease(null, "2026-12-16T12:00:00.000Z");
    assert.equal(doc.total, 0);
    for (const key of HIT_KEYS) assert.equal(doc.counts[key], 0);
  });
});
