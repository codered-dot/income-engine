#!/usr/bin/env node
/**
 * Skill 5 — vertical-reframe-and-safe-zones.
 * Short 1080x1920, Long 1920x1080. >= 95% active pixels (no black bars).
 * All added text inside the universal safe box; Short text must avoid the
 * TikTok lower-right button column (x 780-960, y 840-1260).
 */
import { existsSync } from "node:fs";
import { fail, loadEpisode, result, runGate } from "../../lib/gate.mjs";
import { measureVideo } from "../../lib/media.mjs";
import { SAFE_ZONES, checkBoxes } from "../../lib/evidence.mjs";

const SKILL = "vertical-reframe-and-safe-zones";
const DIMS = { short: { width: 1080, height: 1920 }, long: { width: 1920, height: 1080 } };

runGate(SKILL, (args) => {
  const ep = loadEpisode(args.episode);
  const errors = [];
  const evidence = {};
  for (const kind of ["short", "long"]) {
    const cut = kind === "short" ? ep.cutShort : ep.cutLong;
    if (!cut) {
      errors.push(fail("CUT_MISSING", `${kind}: cut JSON is missing`));
      continue;
    }
    const want = DIMS[kind];
    if (Number(cut.width) !== want.width || Number(cut.height) !== want.height) {
      errors.push(fail("WRONG_FRAME_SIZE", `${kind}: ${cut.width}x${cut.height}, need ${want.width}x${want.height}`));
    }
    const layout = cut.layout;
    if (!layout || typeof layout !== "object") {
      errors.push(fail("LAYOUT_EVIDENCE_MISSING", `${kind}: no safe-zone layout evidence`));
    } else {
      const boxes = Array.isArray(layout.boxes) ? layout.boxes : [];
      if (!boxes.length) errors.push(fail("TEXT_BOXES_MISSING", `${kind}: no text box evidence`));
      for (const e of checkBoxes(boxes, kind)) errors.push(fail(e.code, `${kind}: text box outside safe zone or inside TikTok column`, e));
      if (layout.tiktok_column_avoided !== true) errors.push(fail("TIKTOK_COLUMN_NOT_AVOIDED", `${kind}: layout does not prove the TikTok column is clear`));
      if (layout.safe_zone && (layout.safe_zone.xMin !== SAFE_ZONES[kind].xMin || layout.safe_zone.xMax !== SAFE_ZONES[kind].xMax || layout.safe_zone.yMin !== SAFE_ZONES[kind].yMin || layout.safe_zone.yMax !== SAFE_ZONES[kind].yMax)) {
        errors.push(fail("SAFE_ZONE_MISMATCH", `${kind}: declared safe zone does not match the universal box`, layout.safe_zone));
      }
    }
    const file = ep.media[kind];
    if (!file || !existsSync(file)) {
      errors.push(fail("MEDIA_MISSING", `${kind}: delivered file is missing`));
      continue;
    }
    try {
      const video = measureVideo(file);
      if (video.activeAvg < 0.95) errors.push(fail("ACTIVE_PIXELS_BELOW_95PCT", `${kind}: active pixels ${(video.activeAvg * 100).toFixed(1)}% < 95% (black bars or dead frame)`, { active_avg: video.activeAvg, active_min: video.activeMin }));
      evidence[kind] = { width: cut.width, height: cut.height, active_avg: video.activeAvg, active_min: video.activeMin, boxes: layout?.boxes || [] };
    } catch (err) {
      errors.push(fail("MEASUREMENT_FAILED", `${kind}: ${String(err?.message || err).slice(0, 200)}`));
    }
  }
  return result(SKILL, errors, evidence);
});
