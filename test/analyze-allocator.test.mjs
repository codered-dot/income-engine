import { test } from "node:test";
import assert from "node:assert/strict";
import { allocateDisjoint76 } from "../scripts/analyze-clips.mjs";

function poolOf80() {
  const clips = [];
  for (let i = 0; i < 80; i += 1) {
    const creator = (i % 20) + 1;
    const vodOffset = Math.floor(i / 20) * 100 + (i % 20) * 17;
    clips.push({
      clip_id: `clip_${String(i + 1).padStart(3, "0")}`,
      clip_key: `clip_${String(i + 1).padStart(3, "0")}`,
      broadcaster_id: `cc_creator_${creator}`,
      broadcaster_name: `CC Creator ${creator}`,
      vod_id: `vod_${creator}`,
      vod_offset_s: vodOffset,
      duration_s: 12.03,
      width: 1920,
      height: 1080,
      crop_area_ratio_16_9: 0.99,
      crop_area_ratio_9_16: 1.0,
      keyframe_dhash_hex: (i * 2654435761 >>> 0).toString(16).padStart(16, "0"),
      entry_dhash_hex: null,
      mid_dhash_hex: null,
      exit_dhash_hex: null,
    });
  }
  return clips;
}

test("allocateDisjoint76 packs 76 disjoint clips from an 80-clip pool with 17s segments", () => {
  const pool = poolOf80();
  const alloc = allocateDisjoint76(pool, { shortCount: 22, longCount: 54, minBroadcasters: 12, maxPerBroadcaster: 11 });
  assert.equal(alloc.all_clips.length, 76);
  assert.equal(alloc.short_clips.length, 22);
  assert.equal(alloc.long_clips.length, 54);
  assert.ok(alloc.distinct_broadcasters >= 12);
  const ids = new Set(alloc.all_clips.map((c) => c.clip_id));
  assert.equal(ids.size, 76);
});
