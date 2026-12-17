#!/usr/bin/env node
/**
 * Skill 8 — high-ctr-thumbnail-engineering.
 * Long: 1280x720 JPEG < 2 MB. Short: vertical 1080x1920 cover < 2 MB.
 * Text 1-3 words, font >= 90 pt, contrast >= 7:1, <= 3 focal elements,
 * readable at 168x94 px, not a blurry mid-motion frame.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fail, loadEpisode, result, runGate } from "../../lib/gate.mjs";
import { measureThumbnail } from "../../lib/media.mjs";

const SKILL = "high-ctr-thumbnail-engineering";
const MIN_FONT_PT = 90;
const MIN_CONTRAST = 7.0;
const MAX_FOCAL = 3;

runGate(SKILL, (args) => {
  const ep = loadEpisode(args.episode);
  const errors = [];
  const evidence = {};
  const thumbs = ep.seo?.thumbnails || {};
  for (const kind of ["short", "long"]) {
    const t = thumbs[kind];
    if (!t) {
      errors.push(fail("THUMBNAIL_EVIDENCE_MISSING", `${kind}: seo.thumbnails.${kind} is missing`));
      continue;
    }
    const rel = kind === "long"
      ? (t.platforms?.youtube || t.platforms?.rumble || t.platforms?.odysee || t.platforms?.dailymotion || t.path)
      : (t.platforms?.youtube || t.platforms?.tiktok || t.path);
    const file = rel ? join(ep.dir, rel) : null;
    if (!file || !existsSync(file)) {
      errors.push(fail("THUMBNAIL_FILE_MISSING", `${kind}: thumbnail file is missing (${rel || "no path"})`));
      continue;
    }
    const m = measureThumbnail(file);
    if (kind === "long" && (m.width !== 1280 || m.height !== 720)) errors.push(fail("LONG_THUMBNAIL_SIZE", `long: ${m.width}x${m.height}, need 1280x720`));
    if (kind === "short" && (m.width !== 1080 || m.height !== 1920)) errors.push(fail("SHORT_THUMBNAIL_SIZE", `short: ${m.width}x${m.height}, need 1080x1920`));
    if (m.bytes >= 2 * 1000 * 1000) errors.push(fail("THUMBNAIL_OVER_2MB", `${kind}: ${m.bytes} bytes >= 2 MB`));
    if (!m.legibleAt168x94.ok) errors.push(fail("THUMBNAIL_NOT_LEGIBLE_AT_168x94", `${kind}: downscaled luma variance ${m.legibleAt168x94.variance} is below 180`, m.legibleAt168x94));
    const text = t.text || null;
    if (!text) {
      errors.push(fail("THUMBNAIL_TEXT_MISSING", `${kind}: no 1-3 word hook text evidence`));
    } else {
      const words = Number(text.words ?? String(text.value || "").trim().split(/\s+/).filter(Boolean).length);
      if (words < 1 || words > 3) errors.push(fail("THUMBNAIL_TEXT_WORD_COUNT", `${kind}: text has ${words} words, need 1-3`));
      if (!text.value || !String(text.value).trim()) errors.push(fail("THUMBNAIL_TEXT_EMPTY", `${kind}: text value is empty`));
      if (Number(text.font_pt || text.font_size || 0) < MIN_FONT_PT) errors.push(fail("THUMBNAIL_FONT_TOO_SMALL", `${kind}: font ${text.font_pt || text.font_size || 0}pt < ${MIN_FONT_PT}pt`));
      if (Number(text.contrast || 0) < MIN_CONTRAST) errors.push(fail("THUMBNAIL_CONTRAST_LOW", `${kind}: text contrast ${text.contrast || 0}:1 < ${MIN_CONTRAST}:1`));
    }
    const focal = Number(t.focal_elements ?? NaN);
    if (!Number.isFinite(focal) || focal < 1 || focal > MAX_FOCAL) errors.push(fail("THUMBNAIL_FOCAL_ELEMENTS", `${kind}: focal elements ${Number.isFinite(focal) ? focal : "unknown"}, need 1-${MAX_FOCAL}`));
    const sharp = Number(t.sharpness ?? 0);
    if (sharp < 4) errors.push(fail("THUMBNAIL_BLURRY", `${kind}: sharpness ${sharp} < 4 (blurry mid-motion frame)`));
    evidence[kind] = {
      file: rel, width: m.width, height: m.height, bytes: m.bytes,
      legible_at_168x94: m.legibleAt168x94,
      text: text ? { value: text.value, words: text.words, font_pt: text.font_pt || text.font_size, contrast: text.contrast } : null,
      focal_elements: Number.isFinite(focal) ? focal : null, sharpness: sharp,
    };
  }
  return result(SKILL, errors, { thumbnails: evidence });
});
