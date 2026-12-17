> **SUPERSEDED for new renders by `plans/VIDEO-STUDIO-LAW.md` (17 December 2026).** The 15 December raw/no-text/no-audio law below stays as history and for legacy episodes only. New renders use unique source moments, 3 s hook, tight beat cuts, dynamic zoom/pan/speed, colour grade, original in-repo sound design, burned beat-timed captions, and no TTS/narration/third-party music.

# Video rules — permanent, from Master

Master's order of 15 December 2026 replaces the audio-text layer of every earlier
instruction in this repository. Where an older plan, note or file disagrees with
this section, this section wins.

## The law of 15 December 2026: raw gameplay, the game's own sound, no text

Master watched the Path of Exile 2 episode and rejected it. The voice was bad, it
said things that were not true ("we took this clip from Twitch", view counts), the
subtitles came out as "japanese letter, japanese letter, japanese letter", and the
music was a repeated loop. He ordered the whole audio-text layer taken out.

- **Picture = raw gameplay only.** No title cards, no stat cards, no lower thirds,
  no burned-in subtitles, no captions, no transliterated text, no on-screen words
  at all except what the game itself renders. The thumbnail carries no text either.
- **Sound = the game's own original audio.** Nothing louder, nothing mixed over
  it. No TTS, no voice-over, no music bed, no sound effect, no generated audio of
  any kind. If a source's audio is unusable, the video goes out in silence.
- No auto-caption track, no subtitle sidecar, no `.ass`, `.srt` or `.vtt` file.
- A small speed change (1.02x) may keep the picture and the sound in step, with
  the pitch held by `atempo`. That is not a new sound: it is the same track.
- Everything else stays as it was: one Short (9:16) and one Long (over 8
  minutes) per episode, 1080p floor, a real trend of the day with the source URL
  and the date checked, licence-clear credited footage, CodeRed identity, never
  Master's real name, no botting, no spend, no paid API.

## Every run produces TWO videos
1. One Short, vertical 9:16, 1080x1920, 36-45 s.
2. One Long, horizontal 16:9, 1080p minimum, 9-20 min (Master's floor is "over 8 minutes"; the engine builds 9:15 or more).
BOTH go to ALL FIVE platforms in the same run: YouTube, Rumble, Dailymotion, TikTok, Odysee.
That is TEN live links per run: one Short link and one Long link on each of the five platforms.

## Rhythm
Two runs a day, at randomised times (base 06:00 and 18:00 UTC, plus a random 0-50 minute offset).
Never a fixed interval: fixed intervals read as a bot. No repeat subject inside 14 days.

## How each video is made
- The peak moment of the loudest clip plays first. No spoken hook, no text hook.
- Every cut is a real cut: punch-in on each clip, 1.02x with the pitch kept, a
  light colour grade. Never a bare cut, never a still.
- The Short is a split screen, two moving clips of the game; its sound is the top
  clip's own track, at full level, and nothing else.
- The Long is one chapter per clip, 9 minutes or more of clips that play. Chapter
  titles live in the description, not on the picture.
- Silence is cut from a clip before it is used: the loud windows are the ones kept.
- Subject comes from a real trend of the day, with its evidence URL and the date checked.
- Footage: real clips only. Each clip keeps source page, creator, licence or permission note, checked date.
  Credit every clip and creator in the description and in `credits.txt`.
- 1080p floor. Master quality: "cinema grade".

## Publishing rules
- A published video is never deleted, replaced or re-uploaded. Fixes go only into the NEXT videos.
- No duplicate uploads: a hash ledger decides.
- CodeRed identity everywhere, username coderedengine. Never Master's real name.
- No botting, no fake views, no engagement pods. Legal only.
- Send the live link of every upload the moment it exists.

## Standing order, 2026-12-14: this is a gaming and streaming clipper channel
- Nature and space stock subjects are out. No more stock-footage comparisons.
- The subject is a game that is hot now: Twitch top games by viewers, Steam Charts by players and jump.
- The footage is real clips from the last 24 hours: Twitch clips, with Reddit (r/gaming,
  r/LivestreamFail) as the second source.
- Every clip keeps its page, creator, view count and post time. That evidence goes in the run report.

## What was removed on 15 December 2026, so nobody adds it back
- `stream/edit.mjs`: the Piper voice (`speak`), the caption cues (`cuesFrom`), the
  `.ass` writer (`buildStreamAss`), the music bed (`makeMusic`), the sidechain
  ducking and the three-input mix, and the `subtitles=` filter on the final
  encode and on the thumbnail. The final encode now has one input and no
  filter graph.
- `stream/captions.mjs`: deleted. Nothing in the stream engine writes a caption.
- `stream/plan.mjs`: no narration lines, no spoken numbers, no on-screen hook.
- `stream/verify.mjs`: the speech-share rules (S3, L3), the hook-pixel rule (S4)
  and the caption-count rule (S7) are gone. New rules measure that the sound is
  the clip's own track, that nothing generated was mixed in, and that there is no
  caption file, no subtitle track and no declared burned text.
- `loop/engine.mjs` (old engine) and its workflow `engine.yml`: paused. That
  engine rendered TTS, burned captions and a hook card; it no longer runs.
- `plans/notes-video-source.txt`: Master's 14 December note asked for TTS,
  captions and sound effects. That part is superseded by this file.
