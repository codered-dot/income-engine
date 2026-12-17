#!/usr/bin/env node
/**
 * Skill 4 — transformative-visual-storytelling.
 * A muted viewer must understand the payoff. Short needs >= 2 visual
 * elements, Long >= 5, from: burned captions, progress counter, zoom/pan,
 * speed ramp, colour grade, contextual action labels. Caption cards are 1-4
 * words; no floating paragraphs.
 */
import { fail, loadEpisode, result, runGate } from "../../lib/gate.mjs";
import { visualElements } from "../../lib/evidence.mjs";

const SKILL = "transformative-visual-storytelling";
const MIN = { short: 2, long: 5 };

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
    const elements = visualElements(cut, kind);
    if (elements.length < MIN[kind]) {
      errors.push(fail("VISUAL_ELEMENTS_BELOW_BAR", `${kind}: ${elements.length} visual element(s), need ${MIN[kind]}`, { elements }));
    }
    const cards = cut.text?.caption_cards;
    if (!Array.isArray(cards) || cards.length === 0) {
      errors.push(fail("CAPTION_CARDS_MISSING", `${kind}: no caption card evidence`));
    } else {
      const longCards = cards.filter((c) => String(c.text || "").trim().split(/\s+/).filter(Boolean).length > 4);
      if (longCards.length) errors.push(fail("CAPTION_CARD_TOO_LONG", `${kind}: ${longCards.length} caption card(s) exceed 4 words`, longCards.slice(0, 3)));
    }
    const progress = Number(cut.text?.captions?.progress_cues || 0);
    if (progress < 1) errors.push(fail("PROGRESS_COUNTER_MISSING", `${kind}: no progress/score counter overlay`));
    if (!elements.includes("burned_captions")) errors.push(fail("CAPTIONS_MISSING", `${kind}: no burned captions`));
    if (!elements.includes("zoom_pan_motion")) errors.push(fail("ZOOM_PAN_MISSING", `${kind}: no zoom/pan motion`));
    evidence[kind] = { elements, count: elements.length, required: MIN[kind], progress_cues: progress, caption_cards: Array.isArray(cards) ? cards.length : 0 };
  }
  return result(SKILL, errors, evidence);
});
