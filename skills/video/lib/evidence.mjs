/**
 * Shared evidence helpers for the VIDEO gates: safe zones, word counts,
 * banned slop tokens and visual-element counting.
 */
export const SAFE_ZONES = {
  // Model answer 2026-12-17 exact safe-zone boxes.
  short: {
    width: 1080, height: 1920,
    xMin: 0, xMax: 920, yMin: 269, yMax: 1536,
    tiktokColumn: { xMin: 920, xMax: 1080, yMin: 0, yMax: 1920 },
  },
  long: {
    width: 1920, height: 1080,
    xMin: 0, xMax: 1920, yMin: 86, yMax: 950,
    tiktokColumn: null,
  },
};

export const BANNED_SLOP = [
  "delve", "robust", "elevate", "unleash", "game-changer", "game changer",
  "revolutionary", "cutting-edge", "next-level", "must-watch", "you won't believe",
  "epic gameplay", "insane moments", "mind-blowing", "jaw-dropping", "unlock the power",
];

export function wordCount(text) {
  return (String(text || "").match(/\S+/g) || []).length;
}

export function hasBannedSlop(text) {
  const lower = String(text || "").toLowerCase();
  return BANNED_SLOP.filter((p) => lower.includes(p));
}

export function hasClickbaitPunctuation(text) {
  return /[!?]{2,}/.test(String(text || ""));
}

export function boxInside(box, zone) {
  return box && box.xMin >= zone.xMin && box.xMax <= zone.xMax && box.yMin >= zone.yMin && box.yMax <= zone.yMax;
}

export function boxOverlaps(a, b) {
  if (!a || !b) return false;
  return a.xMin < b.xMax && a.xMax > b.xMin && a.yMin < b.yMax && a.yMax > b.yMin;
}

export function checkBoxes(boxes, kind) {
  const zone = SAFE_ZONES[kind];
  const errors = [];
  for (const box of boxes || []) {
    if (!boxInside(box, zone)) errors.push({ code: "TEXT_OUTSIDE_SAFE_ZONE", box, zone });
    if (zone.tiktokColumn && boxOverlaps(box, zone.tiktokColumn)) errors.push({ code: "TEXT_IN_TIKTOK_COLUMN", box, tiktokColumn: zone.tiktokColumn });
  }
  return errors;
}

/** Count the transformative visual elements present in one cut. */
export function visualElements(cut, kind) {
  const edit = cut?.edit || {};
  const text = cut?.text || {};
  const segs = kind === "short" ? cut?.segments || [] : [...(cut?.hook || []), ...(cut?.segments || [])];
  const elements = [];
  if (Array.isArray(text.burned_in) && text.burned_in.length > 0) elements.push("burned_captions");
  if (Number(text.captions?.progress_cues || 0) > 0) elements.push("progress_counter");
  if (Number(edit.motion_variety || new Set(segs.map((s) => s.motion)).size) >= 2) elements.push("zoom_pan_motion");
  if (Number(edit.speed_variety || new Set(segs.map((s) => s.speed)).size) >= 2) elements.push("speed_ramp");
  if (String(cut?.grade || "").includes("eq=")) elements.push("colour_grade");
  if (segs.some((s) => s.action?.state_change)) elements.push("contextual_action_labels");
  return elements;
}

export function segmentsOf(cut, kind) {
  if (!cut) return [];
  return kind === "short" ? cut.segments || [] : [...(cut.hook || []), ...(cut.segments || [])];
}

/** Clip keys used by one segment. Legacy split-screen cuts carry left/right. */
export function clipKeysOf(seg) {
  const keys = [];
  if (seg?.clip) keys.push(seg.clip);
  if (Array.isArray(seg?.clipsUsed)) keys.push(...seg.clipsUsed);
  if (seg?.left?.clipKey) keys.push(seg.left.clipKey);
  if (seg?.left?.key) keys.push(seg.left.key);
  if (seg?.right?.clipKey) keys.push(seg.right.clipKey);
  if (seg?.right?.key) keys.push(seg.right.key);
  return [...new Set(keys.filter(Boolean))];
}

export function patternInterruptMax(cut, kind) {
  const segs = segmentsOf(cut, kind);
  if (!segs.length) return null;
  let max = 0;
  for (const s of segs) max = Math.max(max, Number(s.seconds || 0));
  return Number(max.toFixed(3));
}
