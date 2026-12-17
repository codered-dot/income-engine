# Answer review checklist (after the AI Studio run)

Do not edit the model answer. Check it, then give it back to the pipeline.

- [ ] Q1-Q10 are all answered in order.
- [ ] Q2 picks one subject from the queue, or gives a decision rubric.
- [ ] Q3 caption cues are 1-4 words, ASCII, with timestamps 0-3 s hook.
- [ ] Q4 edit recipe has numeric cut lengths, chapter lengths <= 12 s and
      safe-zone boxes.
- [ ] Q5 sound design defines >= 4 original layers, -14 LUFS +/- 1 and
      TP <= -1 dBTP.
- [ ] Q6 thumbnails give 1-3 ASCII words, 2 focal elements and pixel text
      size >= 90 pt.
- [ ] Q7 metadata obeys every length, hashtag and timestamp rule. Check:
      YouTube Short title < 48; YouTube Long title 42-58; Rumble/Odysee/
      Dailymotion titles 55-75; TikTok hook 60-120; Long descriptions
      150-300 words with "Timeline:" only for Rumble/Odysee/Dailymotion;
      YouTube descriptions timestamp-free; no view counts, no speech-claim
      words, no slop.
- [ ] Q8 gate values are numeric or explicitly unchanged.
- [ ] Every claim that cannot be checked is marked UNVERIFIED.
- [ ] Save the raw answer to `bridge/out/2026-12-17-ai-studio-answer.md`.
