#!/usr/bin/env node
/**
 * Skill 8 — high-ctr-thumbnail-engineering.
 * Model answer 2026-12-17 thumbnail brief:
 *   - Long 1280x720 JPEG, Short 1080x1920 JPEG, each < 2 MB.
 *   - 3-variant plan A/B/C: A "ZERO MARGIN" white at t_peak, B "FINAL SECOND"
 *     #FFE600 at t_peak-0.4, C "NO WAY OUT" white at 1.35x tight crop.
 *   - Text 1-3 ASCII words, font >= 136 px Long / >= 156 px Short, contrast
 *     >= 7:1, exactly 2 focal elements (subject + badge).
 *   - Badge height >= 22% of canvas; readable at 168x94 with automated OCR.
 *   - Every platform gets its own thumbnail copy.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fail, loadEpisode, result, runGate } from "../../lib/gate.mjs";
import { measureThumbnail } from "../../lib/media.mjs";
import { verifyThumbnailFile, jpegDimensions } from "../../../../loop/thumbnails.mjs";

const SKILL = "high-ctr-thumbnail-engineering";
const MIN_CONTRAST = 7.0;
const MAX_FOCAL = 2;
const MIN_FONT_PX = { short: 156, long: 136 };
const MODELS = {
  A: { text: "ZERO MARGIN", color: "#FFFFFF", frame: "peak_action", zoom: 1.0 },
  B: { text: "FINAL SECOND", color: "#FFE600", frame: "peak_minus_0.4s", zoom: 1.0 },
  C: { text: "NO WAY OUT", color: "#FFFFFF", frame: "peak_action", zoom: 1.35 },
};
const PLATFORMS = ["youtube", "tiktok", "rumble", "odysee", "dailymotion"];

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

    // --- 3-variant plan A/B/C, each re-verified on disk (OCR + geometry) ---
    const variants = t.variants || {};
    const variantEvidence = {};
    for (const [id, model] of Object.entries(MODELS)) {
      const v = variants[id];
      const vRel = v?.path || `thumbs/${kind}-variant-${id}.jpg`;
      const vFile = join(ep.dir, vRel);
      if (!v) errors.push(fail("THUMBNAIL_VARIANT_MISSING", `${kind}: variant ${id} is missing`));
      if (!existsSync(vFile)) {
        errors.push(fail("THUMBNAIL_VARIANT_FILE_MISSING", `${kind}: variant ${id} file missing (${vRel})`));
        continue;
      }
      const check = verifyThumbnailFile(vFile, kind, model.text, { ...model, id });
      if (!check.ok) {
        for (const f of check.failures) errors.push(fail("THUMBNAIL_VARIANT_FAILED", `${kind} variant ${id}: ${f}`));
      }
      const textValue = String(check.text?.value || "").trim();
      if (textValue.toUpperCase() !== model.text) errors.push(fail("THUMBNAIL_TEXT_MISMATCH", `${kind} variant ${id}: text "${textValue}", expected "${model.text}"`));
      if (check.text?.color && String(check.text.color).toUpperCase() !== model.color) errors.push(fail("THUMBNAIL_COLOR_MISMATCH", `${kind} variant ${id}: colour ${check.text.color}, expected ${model.color}`));
      const dims = jpegDimensions(vFile);
      if (dims?.width !== m.width || dims?.height !== m.height) errors.push(fail("THUMBNAIL_VARIANT_SIZE", `${kind} variant ${id}: ${dims?.width}x${dims?.height}, need ${m.width}x${m.height}`));
      const ratio = Number(check.legible_at_168x94?.text_box_height_ratio ?? 0);
      if (ratio < 0.22) errors.push(fail("THUMBNAIL_TEXT_BOX_TOO_SMALL", `${kind} variant ${id}: badge height ratio ${(ratio * 100).toFixed(1)}% < 22%`));
      if (check.legible_at_168x94?.ocr?.ok !== true || !check.legible_at_168x94?.ocr?.clean) {
        errors.push(fail("THUMBNAIL_OCR_FAILED", `${kind} variant ${id}: automated 168x94 OCR did not read "${model.text}"`));
      }
      if (id === "B") {
        const near = Number(v.frame_at ?? NaN);
        const peak = Number(t.frame_at ?? NaN);
        if (!(Number.isFinite(near) && Number.isFinite(peak) && Math.abs(near - (peak - 0.4)) <= 0.06)) {
          errors.push(fail("THUMBNAIL_B_TIMESTAMP_OFF", `${kind}: variant B frame_at ${v.frame_at} must be peak - 0.4 s (${Number.isFinite(peak) ? (peak - 0.4).toFixed(2) : "?"})`));
        }
      }
      if (id === "C" && Math.abs(Number(v.zoom ?? 0) - 1.35) > 0.001) errors.push(fail("THUMBNAIL_C_ZOOM_OFF", `${kind}: variant C zoom ${v.zoom}, need 1.35`));
      variantEvidence[id] = {
        file: vRel, text: textValue, color: check.text?.color, frame_at: v.frame_at, zoom: v.zoom,
        bytes: check.bytes, font_px: check.text?.font_px, contrast: check.contrast,
        text_box_height_ratio: ratio, ocr: check.legible_at_168x94?.ocr || null,
      };
    }

    // --- primary text / badge / focal evidence ---
    const text = t.text || null;
    if (!text) {
      errors.push(fail("THUMBNAIL_TEXT_MISSING", `${kind}: no 1-3 word hook text evidence`));
    } else {
      const words = Number(text.words ?? String(text.value || "").trim().split(/\s+/).filter(Boolean).length);
      if (words < 1 || words > 3) errors.push(fail("THUMBNAIL_TEXT_WORD_COUNT", `${kind}: text has ${words} words, need 1-3`));
      if (String(text.value || "").trim().toUpperCase() !== "ZERO MARGIN") errors.push(fail("THUMBNAIL_TEXT_MISMATCH", `${kind}: primary text "${text.value}", expected "ZERO MARGIN"`));
      const fontPx = Number(text.font_px ?? (Number(text.font_pt) > 0 ? Number(text.font_pt) / 0.75 : 0));
      if (fontPx < MIN_FONT_PX[kind]) errors.push(fail("THUMBNAIL_FONT_TOO_SMALL", `${kind}: font ${fontPx}px < ${MIN_FONT_PX[kind]}px`));
      if (Number(text.contrast || 0) < MIN_CONTRAST) errors.push(fail("THUMBNAIL_CONTRAST_LOW", `${kind}: text contrast ${text.contrast || 0}:1 < ${MIN_CONTRAST}:1`));
    }
    const focal = Number(t.focal_elements ?? NaN);
    if (!Number.isFinite(focal) || focal !== MAX_FOCAL) errors.push(fail("THUMBNAIL_FOCAL_ELEMENTS", `${kind}: focal elements ${Number.isFinite(focal) ? focal : "unknown"}, need exactly ${MAX_FOCAL} (subject + badge)`));
    const sharp = Number(t.sharpness ?? 0);
    if (sharp < 4) errors.push(fail("THUMBNAIL_BLURRY", `${kind}: sharpness ${sharp} < 4 (blurry mid-motion frame)`));
    if (t.legible_at_168x94?.ok !== true || t.legible_at_168x94?.ocr?.ok !== true) {
      errors.push(fail("THUMBNAIL_NOT_LEGIBLE_AT_168x94", `${kind}: primary thumbnail has no passing 168x94 OCR evidence`));
    }
    if (Number(t.legible_at_168x94?.text_box_height_ratio ?? 0) < 0.22) {
      errors.push(fail("THUMBNAIL_TEXT_BOX_TOO_SMALL", `${kind}: primary badge height ratio ${t.legible_at_168x94?.text_box_height_ratio} < 22%`));
    }

    // --- per-platform copies ---
    const platformEvidence = {};
    for (const p of PLATFORMS) {
      const prel = t.platforms?.[p];
      const pfile = prel ? join(ep.dir, prel) : null;
      if (!prel || !pfile || !existsSync(pfile)) {
        errors.push(fail("THUMBNAIL_PLATFORM_COPY_MISSING", `${kind}: ${p} has no own thumbnail file`));
        continue;
      }
      const bytes = readFileSync(pfile).length;
      const pd = jpegDimensions(pfile);
      if (pd?.width !== m.width || pd?.height !== m.height) errors.push(fail("THUMBNAIL_PLATFORM_SIZE", `${kind}:${p} copy ${pd?.width}x${pd?.height} != ${m.width}x${m.height}`));
      platformEvidence[p] = { file: prel, bytes };
    }

    evidence[kind] = {
      file: rel, width: m.width, height: m.height, bytes: m.bytes,
      legible_at_168x94: m.legibleAt168x94,
      text: text ? { value: text.value, words: text.words, font_px: text.font_px, contrast: text.contrast } : null,
      focal_elements: Number.isFinite(focal) ? focal : null, sharpness: sharp,
      variants: variantEvidence,
      platforms: platformEvidence,
    };
  }
  return result(SKILL, errors, { thumbnails: evidence });
});
