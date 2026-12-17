# VIDEO-STUDIO-LAW — permanent, from Master

Master's order of 17 December 2026 (15:20 Berlin). This law replaces the
audio-text part of the 15 December law (`plans/video-rules.md`) for every new
render. Where an older plan, note or file disagrees with this document, this
document wins for new renders.

Scope: every sub-agent, every render, every platform, every topic (gaming and
non-gaming), Short and Long.

## 1. Edit quality: no source moment is ever shown twice in one clip

**Found in the real published PUBG files (audit of 17 December 2026):**

- Short `clip-2026-12-16-pubg-battlegrounds-short.mp4` (39.6 s, 58,977,775
  bytes, 11,914 kb/s): cut JSON reused the same 4 source clips six times each
  (top `twitch:3035460903` + bottom `twitch:214848387` for the first six
  segments, top `twitch:590729236` + bottom `twitch:1145669858` for the last
  six). Only 12 fixed 3.3 s split-screen segments; the first ~20 s was a lobby
  clip repeated, the next ~20 s a static match-results screen repeated.
- The old split-screen layout put the top panel at 1080×1152 and cut off about
  47% of the wide source. Constant 1.02x speed, tiny grade, no hook, no
  captions, no sound design, no beat cutting.
- Short master was 58.98 MB, over the 50,000,000-byte ceiling.
- Long (9:33.3, 573.3 s, 1920×1080): only 614 kb/s video and 95 kb/s audio,
  30 chapters of ~20 s, one cut per 20 s, static menus/lobby/results screens
  inside, constant 1.02x, no hook, no captions, no sound design, mean audio
  -21.6 dB with peaks at 0.0 dB.
- Metadata: generic titles ("... the 30 clips everyone watched today"), only
  3–5 hashtags, Rumble and Odysee had none, tags were ~7 generic words,
  descriptions said "Raw gameplay only", and PUBG never published.

**The law for every new render:**

1. **One source moment, once.** Every cut gets its own disjoint source window.
   The allocator (`stream/plan.mjs`: `allocateUniqueWindows`, `pickWindow`,
   `assertUniqueMoments`) allocates every window once across the Short and the
   Long. If the same source clip is used in both, its windows are disjoint.
   No source moment plays twice in one clip and none overlaps between Short and
   Long. The render refuses (`NO_UNIQUE_WINDOW`, `POOL_TOO_SMALL_FOR_UNIQUE_SHORT`,
   `UNIQUE MOMENT GATE REFUSED`) instead of repeating footage. A pool needs at
   least 19 distinct clips for the Short.
2. **Strong 3-second hook.** Three 1.0 s cuts from three different clips, the
   first with a bright, usable frame, punch-in/whip/pulse motion, on the beat,
   with three hook words ("WAIT / FOR / IT" gaming, "WHAT / JUST / HAPPENED"
   news, "NEW / TECH / NOW", "GAME / ON / NOW", "VIRAL / MOMENT / ALERT",
   "SEASON / PICK / NOW", "TRENDING / RIGHT / NOW").
3. **Tight cutting on a 120 BPM grid.** Short = 3 s hook + 16 body cuts of
   2.0–2.5 s = 39.0 s, every cut on the 0.5 s beat. Long = 3 s hook + chapters
   8–20 s, at least 555 s, beat-aligned; chapters are metadata, never burned
   chapter cards.
4. **Dynamic camera and speed.** Every cut carries its own motion
   (`push_in`, `punch_in`, `pull_out`, `pan_left`, `pan_right`, `snap_zoom`,
   `whip_right`, `pulse`, `drift_left`, `drift_up`, `tilt_zoom`) and its own
   speed (0.9x–1.25x for the Short body, varied speeds for the Long). Speed
   changes keep the creators' pitch (`atempo`). Shorts pan the wide source
   across a 9:16 crop instead of losing half the width in a fixed crop.
5. **Colour grade.** Every cut passes the shared grade:
   `eq=contrast=1.08:saturation=1.18:gamma=0.98,colorbalance=rs=0.035:gs=0.01:bs=-0.025,unsharp=5:5:0.7:3:3:0.3`
   then the final encode marks BT.709 and yuv420p.
6. **Sound design, built in-repo.** The creators' clip audio stays in the mix,
   mixed with our own synthesized 120 BPM score/SFX (`stream/sound-design.mjs`:
   kick, snare, hat, bass, pad, riser, impact, whoosh built from oscillators and
   seeded noise; no samples) and loudness-normalised to -14 LUFS with a limiter.
   Allowed generated layer names are only `original_synth_score` and
   `original_sfx` (`original_*`). No TTS, no narration, no voice-over, no
   third-party music or sound pack.
7. **Burned captions timed to the beat.** Our own caption engine
   (`stream/captions.mjs`) writes an ASS script from clip titles and the hook
   word bank. Every cue starts and ends on a whole 120 BPM beat (`cuesOnBeat`).
   Short: 3 hook cues (one per second) + body chunks split across beats; Long:
   3 hook cues + a 3 s chapter caption at every chapter cut. Bold white/outlined
   text with an orange hook style, DejaVu Sans Bold bundled in
   `stream/assets/fonts/` (free licence in `LICENSE-DejaVu.txt`). Captions are
   burned into the final encode with libass; the ASS script lives under `work/`
   and is deleted. No sidecar caption file and no subtitle stream is ever kept.
8. **Delivered files.** Short 1080×1920 h264 high / AAC 48 kHz stereo, 36–45 s
   target 39 s, 2-pass ABR target 8200k max 12000k preset slow, audio 192k,
   master ≤ 50,000,000 bytes (the encoder lowers the target and re-encodes if
   needed). Long 1920×1080 h264 / AAC, ≥ 8 min and planned ≥ 555 s, 1-pass ABR
   target 1200k max 1800k preset medium, audio 128k, cap 99 MiB. Both use
   faststart. First frame must be bright (TikTok default cover).
9. **Truthful metadata.** No claim of narration, voice-over or TTS. Titles are
   plain ASCII, lead with the subject, promise a concrete outcome, and differ by
   platform and kind. Descriptions disclose the real edit (3 s hook, tight
   beat-aligned cuts, zoom/pan/speed, grade, original sound design, burned
   beat-timed captions), carry real trend evidence with URL and date, never list
   per-clip view counts, CHAPTERS blocks or timestamps, and end with the
   `/start/` line. Credits name every clip page, creator, licence and are reused
   nowhere as a raw dump.

## 2. Gates and enforcement

- `stream/plan.mjs` — unique-window allocation and uniqueness audit (LAW_VERSION 2,
  LAW_TAG `VIDEO-STUDIO-LAW-2026-12-17`).
- `stream/edit.mjs` — allocates unique moments, renders every cut with the new
  motion/speed/grade pipeline, synthesizes score, burns captions, writes cut
  evidence, SEO and platform metadata, deletes `work/`.
- `stream/verify.mjs` — measures the delivered files: S1–S11 (Short) and L1–L8
  (Long) plus G1–G3 (no generated speech/unlicensed audio, ASCII title, burned
  captions on beat with no sidecar file/subtitle stream). Checks frame size,
  codecs, duration, byte ceiling, credits, freshness, SEO, audio fingerprint,
  unique moments, hook, speeds/motions, grade, hash difference between Short and
  Long, chapter starts, caption beat grid.
- `stream/guard.mjs` — render-path output guard mirroring the publisher rules.
  Law-v2 promises are checked (original layers only, no TTS/voice, burned
  captions on beat, unique-moment proof, plain ASCII title, no sidecar caption
  file or subtitle track). Legacy pre-law verify objects keep the older checks
  so scheduled old episodes are not broken; legacy caption/burn/voice checks
  still refuse old-style output.
- `loop/rules.mjs` — publisher gate. Law-v2 verify blocks require
  `editLawCompliance`; legacy blocks keep the old rules. Sidecar caption files,
  non-ASCII titles, voice/narration claims, view counts and CHAPTERS blocks are
  refused, as are Short masters over 50,000,000 bytes and videos under 1080p.
  `editLawCompliance(verify)` requires the full edit proof (law tag, unique
  moments, 3 s hook, 3 hook cuts, speed variety, motion variety, grade, burned
  captions on beat, original sound design layers).

## 3. PUBG and published videos

- Never delete or replace a published video. Published videos stay untouched.
- PUBG was never published. The unreleased Short master is re-encoded under
  50,000,000 bytes (short target lowered, 2-pass, same 39 s picture and sound
  design), the release asset and manifest/cut/verify/upload-queue hashes are
  updated together, and only then is the PUBG refusal removed so the withheld
  queue slot publishes on the next window. Queue timing rules are unchanged
  (`earliestAllowedUtc` 2026-12-17T13:10:01.232Z stays).
- Legacy episodes (verify.json without `law_version: 2` + law tag) are
  grandfathered only for their existing files; every new render must carry
  `law_version: 2`.

## 4. Why this cannot regress

- The planner throws if a moment would repeat; verify and guard both fail if
  source windows overlap or if fewer than 15 distinct clips appear in the Short.
- Captions are only accepted when every cue is on the 120 BPM beat; a missing
  caption proof fails S4/L4/L8 and guard `CAPTION_REQUIRED`.
- Audio is accepted only with original synthesised layers and no speech
  flags; verify hashes the decoded PCM and compares it to the cut.
- The output guard and verify both refuse any `.ass/.srt/.vtt/.ssa/.sbv/.ttml`
  sidecar in the episode folder or any subtitle stream in either mp4.
- Docs: `plans/SKILLS-LAW.md`, `plans/PLATFORM-ALGORITHM-2026-12.md`,
  `plans/TREND-PLAN-2026-12-17.md`.
