# Quality audit — PUBG slot published 2026-12-17

Honest baseline. The published videos stay live and unchanged (never delete
or replace a published video). Every weakness is measured on the delivered
files, metadata or live pages.

## Published

- YouTube Short: https://www.youtube.com/watch?v=V-1jfrUwV10 (39.6 s, 1080x1920, 45.5 MB)
- YouTube Long: https://www.youtube.com/watch?v=yn_soDnnda8 (573.3 s, 1920x1080, 51.5 MB)
- Rumble: https://rumble.com/v7k2xba and https://rumble.com/v7k2xho
- TikTok: video/7720299728927329558 and video/7720300342990097686
- Odysee: clip-2026-12-16-pubg-battlegrounds-short:1 and -long:5
- Dailymotion: paused (appeal pending)
- YouTube custom thumbnails: withheld (`THUMBNAIL_PERMISSION_DENIED`; API scope
  lacks `youtube.readonly`).

## Measured weaknesses

### Short
- 12 segments from 4 distinct source clips, each clip repeated 6 times:
  33.3% unique source clips (bar: >=40%). Old split-screen reuse.
- Audio: -17.1 LUFS integrated (bar: -14 +/-1), true peak -1.1 dBTP,
  0 clipped samples.
- Active pixels average 72.7% (min 38.8%), below the 95% full-bleed bar;
  old template had black padding.
- No burned captions, no progress counter, no original sound-design layers.
- Edit plan had no 3 s three-cut hook and no beat-timed story beats.

### Long
- 30 chapters of exactly 20 s (bar: <=12 s pattern interrupt). Legacy
  chapters had 10-20 s windows; new plan caps at 8-12 s.
- 22 static video spans over 1.2 s; longest 19.25 s at 40.5-59.75 s.
- 45 audio lulls over 1.2 s; longest 6.9 s at 222.5-229.4 s.
- Audio: -15.4 LUFS (bar -14 +/-1), true peak +2.5 dBTP (bar <= -1),
  48 clipped samples (bar 0). The old master clipped after loudnorm.
- Active pixels average 83.3% (min 4.7%), below 95%.
- No burned captions, no progress counter, no original sound-design layers.
- Cadence ledger shows same-channel upload gaps of 0.0-2.7 min inside bursts
  (bar: >=4 h). 48 upload telemetry rows older than 48 h are missing (audit
  flag, not a block on the next upload).

### Metadata
- YouTube Short title 61 chars (bar: <48).
- TikTok caption 634 chars (bar: hook 60-120 chars + 3-5 hashtags).
- Rumble/Odysee/Dailymotion descriptions 72-79 words (bar: 150-300).
- Rumble/Odysee Short and Long titles duplicated.
- No "Timeline:" chapter timestamps on Rumble/Odysee/Dailymotion Long.
- No ASCII hook discipline; Rumble/Odysee must use tags, not hashtags.

### Thumbnails
- YouTube auto thumbnail: split-screen lobby/gameplay with Chinese text.
- Long auto thumbnail: webcam/chat/gameplay.
- No 1280x720 Long cover, no 1-3 word hook text, no contrast/legibility
  evidence, no 168x94 check.

## Fixes now in the pipeline

- Full-bleed vertical reframe: 9:16 pan/crop from 16:9, no split-screen,
  no black bars; safe-zone boxes and TikTok column avoidance.
- Plan: Short 36-45 s with 3 s three-cut hook and 16+ body cuts; Long >=555 s
  with 8-12 s chapters, max 8 per clip, 3 s hook, zero repeated source
  windows across Short and Long; unique-moment audit refuses repeats.
- Captions: ASS burned beat-timed captions, 1-4 words per card, hook cues,
  progress counter, all on the 120 BPM grid.
- Sound: original synthesized score/SFX with >=4 layers, cut accents, final
  loudnorm -14 LUFS and limiter; hard gates on loudness, true peak and clips.
- Metadata: platform-native validator for five platforms (lengths, hashtags,
  tags, 150-300 word Rumble/Odysee/Dailymotion descriptions, "Timeline:"
  timestamps only on Long Rumble/Odysee/Dailymotion, timestamp-free YouTube).
- Thumbnails: generated Long 1280x720 (<2 MB) and Short 1080x1920 with 1-3
  ASCII hook words, >=90 pt, contrast >=7:1, 2 focal elements, variants and
  five platform copies; sharpness and 168x94 legibility are gated.
- Duplication: 192-bit perceptual hash compared with the last 100 published
  clips (Hamming >12), plus source-window overlap checks; PUBG baseline is
  recorded in `loop/fingerprints.json`.
- Cadence: 5 runs/day, min gap 240 min; gate 10 checks the next upload's gap
  and the schedule, with `--audit-history` for historical gaps/telemetry.
- Ten fail-closed gates run in `stream/edit.mjs` and `stream/verify.mjs`.
  A valid synthetic episode passes 10/10; a poisoned fixture fails 10/10

  with machine-readable errors.

## Next quality step

Run `bridge/out/2026-12-17-video-quality-prompt.md` in Google AI Studio
(Gemini 4 Hydrogen, Extra High). Execute only the model's explicit answers.
