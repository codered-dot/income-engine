# VIDEO prompt pack — virality briefing open questions (2026-12-17)

Master runs this by hand. The pipeline executes only what the model answers.
Do not invent answers in code while these questions are open.

## Provider choice

- Provider: **Google AI Studio** — https://aistudio.google.com/prompts/new_chat
- Account: project Google account (manual sign-in only).
- Model: **Gemini 4 Hydrogen**; switch to **Gemini 4 Neon** if the account lists it.
- Thinking level: **Extra High (xhigh)**; if not shown, **High**.
- Manual only: paste the prompt yourself. No spend, no botting, no login bypass.

## Context to attach or paste before the prompt

- `plans/AI-STUDIO-VIRALITY-BRIEFING-2026-12-17.md` (the captured answer; sections 3.1, 4.1 and 4.3 had their literal JSON/code bodies stripped before capture).
- `plans/AI-STUDIO-VIDEO-QUALITY-ANSWER-2026-12-17.md` (the answer already implemented on 2026-12-17).
- `plans/VIRALITY-LAW.md`.
- `schemas/virality-briefing.schema.json` (derived placeholder schema).
- `loop/virality-playbooks-2026.json` (encoded rules plus `open_questions`).
- `stream/episodes/clip-2026-12-17-rob-run/` proof artifacts (seo.json, cut files, report.json, quality-gates.json).

## Prompt

=== PROMPT START ===

You are the codered VIDEO architect. The previous answer `AI-STUDIO-VIRALITY-BRIEFING-2026-12-17.md` was captured with several literal blocks missing and several parameters left open. We implemented only the explicit text. Answer every numbered question below as strict JSON or exact values. Do not change the standing laws: raw gameplay only, no voice-over/narration/music (in-repo synthesized score/SFX only), licence-clear footage with CC BY-SA attribution, 1080p minimum, unique moments across Short/Long/runs, never delete/replace published videos, per-platform title/caption/description/hashtags/thumbnail, no black thumbnails, codered identity, never Master's real name, no botting, no spend, legal only, fail closed.

Questions:

Q1 — Briefing JSON schema. Section 3.1 (`schemas/virality-briefing.schema.json`) was stripped from the captured markdown. Output the exact JSON Schema (draft 2020-12) for the completed per-platform virality briefing, matching the fields named in sections 1.1–1.4 and gate G1 of your briefing and the collector output fields in `scripts/briefing/collect-briefing.mjs`. Include required fields for each platform, candidates, evidence items, heat score, weights, timestamps, HTTP status, category, selected subject and `upload_enabled`.

Q2 — Prompt-pack request and response schemas. Sections 4.1 (`prompt-pack-request.json` from `scripts/analyze-clips.mjs`) and 4.3 (`render-plan-response.schema.json`) were stripped. Output both exact schemas and the exact per-clip telemetry field list (astats, scenedetect, signalstats, edge-crop heuristics, motion_peak_sec, audio_peak_sec, safe crop/facecam rectangles, dHash values).

Q3 — Anti-template attributes. Gate G4 compares `[lut_id, caption_palette_id, synth_key, hook_cut_pattern_id]` against the last five runs. The repo has no `.cube` LUT files and no vocabularies for these four IDs. Give the exact allowed values for each attribute, the rotation rule, the record format for `state/episode-history.json`, and how to apply them in ffmpeg/ASS/synth without breaking the raw-gameplay law (e.g. are LUT IDs names for the existing ffmpeg `eq` grade presets, or should real LUT files be added?).

Q4 — Metadata conflict between the quality answer and the virality briefing. Pick the authoritative rule for each item and give exact final limits:
  a. YouTube Shorts: quality answer uses title ending `#Shorts` + 4 hashtags; virality briefing says 3 hashtags in description and optional <=1 title hashtag.
  b. YouTube Long: quality answer title 42–58 chars, description <=500 chars, footer 6 hashtags, tags 61 chars, no timestamps; briefing says title 48–58 chars, first two lines <=150 chars, mandatory chapter timestamps, 0–2 footer hashtags, tags 350–450 chars.
  c. Rumble: quality answer uses 6 (Short) / 4 (Long) tags; briefing says 4–5 tags.
  d. Odysee: quality answer uses 6 (Short) / 4 (Long) tags; briefing says max 5 tags with exactly `gaming, gameplay, {game_slug}, {genre}, {topic_angle}`.
  e. Dailymotion: quality answer titles are 61–63 chars and 6 hashtags; briefing says title <=60 chars and 6–8 tags with `category=games`, `language=en`.
  Return an exact per-platform template or limit table that satisfies BOTH where possible, or state which answer wins.

Q5 — Long bitrate conflict. Gate G6 requires Long bitrate >= 8 Mbps, but the quality answer caps Long at 99 MiB for 576 s (~1.31 Mbps total) for GitHub Releases. Both cannot hold. State which rule wins, the exact bitrate, the file-size cap, and whether the G6 threshold changes.

Q6 — Short caption safe zone conflict. Quality answer places Short captions at y=1260..1480 (TikTok column kept clear); virality briefing says Short caption y=1150..1350 and G9 requires ASS captions inside y=1080..1260. Give the exact Short and Long caption box coordinates and safe margins that satisfy both.

Q7 — S_alt scaling curve. Section 1.2 gives S_alt bands (Rumble 0..40, Dailymotion 0..30, Odysee supply gap 0..30) but no exact curve. Give the exact formulas and caps.

Q8 — G9 watermark/frame-border audit. The repo has no frame-border OCR module or competing-watermark templates. Give the exact deterministic check or state that the metadata marker check is the approved implementation.

Q9 — Long target duration. Quality answer renders 576 s. Virality briefing sweet spots are 615–765 s (YouTube Long), 570–720 s (Rumble), 545–690 s (Odysee) and 545–630 s (Dailymotion). Give the canonical Long duration and per-platform override rule.

Q10 — Per-platform subjects vs one broadcast master. VIRALITY LAW says pull each platform's own trend and pick one subject per platform from that platform's own evidence; the current pipeline renders one Short + one Long master per subject and publishes the same master to all platforms. Specify the exact operating model: one master per platform-specific topic (separate episodes per platform), or one episode that may only be published to platforms whose own trend evidence supports that subject, or a hybrid. Include how many episodes per day and how playback/encoding per platform is handled.

Q11 — Dailymotion unpause verification. Give the exact machine-checkable flag/command that proves all three unpause gates before `upload_enabled.dailymotion` may become true, and where the proof is stored in the repo.

Q12 — Per-platform playbook parameters that were referenced but not valued: numeric playback zoom/shake reduction for Odysee Long, exact "loops" parameter for each platform, and exact analytics CSV import column names for TikTok Studio exports.

Q13 — Keyframe dHash minimum. Gate G2 requires pairwise 64-bit dHash Hamming distance >=12. The quality answer's QUALITY_GATES/phash check used a lower threshold and the proof pool has one pair at Hamming 7. State the authoritative minimum and whether all 76 selected cut keyframes must meet it.

Q14 — Broadcaster diversity cap. Gate G3 says no single broadcaster exceeds 15% (6 clips) of the episode pool and top 40 has >=10 broadcasters. The 76-distinct-clip law plus the live 88-clip rob-run pool has one broadcaster with 13 clips and another with 10 (out of 36 broadcasters). State the authoritative cap for the 76-clip episode and how to handle limited clean pools without violating zero-repeat law. Also confirm whether safe_crop_rect (crop_area_ratio >=0.65) must be stored in pool clips or can be derived from cut geometry.

Output valid JSON keyed `Q1`..`Q14`, then a short list of files the pipeline should change.

=== PROMPT END ===

## Steps

1. Open AI Studio, start a new chat, set model and thinking level.
2. Paste the prompt with the context files above.
3. Wait until the run button is back and the answer is stable for 3 seconds.
4. Save the full answer without edits as `bridge/out/2026-12-17-virality-open-questions-answer.md` (or bring it back in chat).
5. The executor will implement only the explicit answers and re-run the gate and tests.

## Current implementation status while blocked

- Implemented from explicit text: keyless all-category collectors, derived briefing schema + validator, heat formulas (with Q7 interpolation documented), per-platform playbook JSON/validator, analytics/weight update/state-machine module, G1–G10 gate script, baseline state files.
- Fail-closed gates currently fail on the proof draft for: Q4 metadata conflicts, Q5 Long bitrate, Q6 Short caption safe band, missing safe_crop_rect (G3), missing dHash/safe-crop fields, and the absent briefing JSON for the proof run.
- Nothing is published. The proof run is a local unpublished draft.
