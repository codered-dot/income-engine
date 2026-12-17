> **SUPERSEDED for new renders by `plans/VIDEO-STUDIO-LAW.md` (17 December 2026).** The 15 December raw/no-text/no-audio law below stays as history and for legacy episodes only. New renders use unique source moments, 3 s hook, tight beat cuts, dynamic zoom/pan/speed, colour grade, original in-repo sound design, burned beat-timed captions, and no TTS/narration/third-party music. Trend radar and cross-topic rules: `plans/TREND-PLAN-2026-12-17.md`; platform algorithms: `plans/PLATFORM-ALGORITHM-2026-12.md`; Skills Law: `plans/SKILLS-LAW.md`.

# The stream-clip engine

A gaming and streaming clipper channel. Every run makes two videos from one
trend: a Short (9:16, 36-45 s) and a Long (16:9, 9 min or more). Both go to the
five platforms. The law is in `plans/video-rules.md`; Master's own note is in
`plans/notes-video-source.txt`.

Nature and space stock subjects are out. The subject is a game that is hot now,
and the footage is real clips from the last 24 hours.

## The law of 15 December 2026

- **Picture is raw gameplay.** No title cards, no stat cards, no captions, no
  subtitles, no text drawn on the frame. Only the game's own UI shows. The
  thumbnail carries no text either.
- **Sound is the game's own track.** No TTS, no voice-over, no music, no sound
  effect, no generated audio, nothing mixed over it. A clip with unusable audio
  goes out silent.
- No caption file and no subtitle track is ever written.

This engine has no voice, caption or music stage. `stream/captions.mjs` is gone,
and `clipper/lib/music.mjs` is not imported here.

## Commands

```bash
# 1. The trend: Twitch top games by viewers and the Steam chart, both keyless.
node stream/trends.mjs --day 2026-12-15

# 1b. The scout: the same read across Twitch, Steam, YouTube, TikTok, Instagram,
#     Riot and Hacker News, with the URL and the time of every number. It skips
#     any subject used inside 14 days and picks the best unused game.
node stream/scout.mjs --day 2026-12-15

# 2. The highlights: the most viewed clips of that game in the last 24 h.
#    Reddit (r/LivestreamFail, r/gaming) is read as the second source.
#    --game-id picks any game of the trend list; --trend gives the scout evidence.
node stream/clips.mjs --day 2026-12-15 --trend stream/trends/2026-12-15-scout.json --game-id 32399 --first 100 --max 40

# 3. The two videos, the thumbnail, the SEO block, the ledger. No audio added.
node stream/edit.mjs --pool stream/pools/2026-12-15-counter-strike.json --trend stream/trends/2026-12-15-scout.json

# 4. The gate: 17 measured rules across both files, plus the output guard.
node stream/verify.mjs --episode stream/episodes/<slug>

# 4b. The guard alone (read-only, exit 4 on failure).
node stream/guard.mjs --episode stream/episodes/<slug>

# 5. The web-ready copies: Short under 20 MB, Long in parts under 24 MB, index.
node stream/web.mjs --episode stream/episodes/<slug>

# 6. Media: mp4 files live in GitHub Releases, not git.
node stream/fetch-media.mjs <slug>         # download this episode's mp4s
node stream/release-media.mjs --episode stream/episodes/<slug>   # upload new masters
```

ffmpeg and ffprobe come from the environment, as in `formats/`: `FFMPEG`,
`FFPROBE`. There is no Piper and no `PIPER_MODEL` any more.

## What the engine reads, and what it writes

| Path | What it holds |
| --- | --- |
| `stream/trends/<day>.json` | The trend evidence: the top ten games, viewers, Steam rank and jump, the URL of each reader, the time it was read. |
| `stream/pools/<day>-<game>.json` | The clips: page, creator, view count, post time, licence note, sha256, the ledger gate. |
| `stream/skips.json` | Every game that was not queued, with the reason. |
| `stream/episodes/<slug>/` | `record.json`, `cut-short.json`, `cut-long.json`, `credits.txt`, `seo.json`, `thumb-1280x720.jpg`, `verify.json`, `report.json`. The mp4 masters and `web/` copies are not in git: they are assets in the GitHub Release tagged `media/<slug>`, listed in `stream/episodes/manifest.json`. Run `node stream/fetch-media.mjs <slug>` to download them. |

## What each clip gets

Four changes, all of them picture or timing, none of them sound:

- a punch-in on every cut, 1.02x speed with `atempo` so the game's own audio
  keeps its pitch, and a light colour grade;
- the loud window first, so the clip opens on its action;
- silence cut out: the engine measures the audio energy in 0.1 s frames and keeps
  the loud windows, so dead air and quiet setup are dropped;
- on the Short, a split screen: the stream clip on top, a second moving gameplay
  clip from the same game under it. Its sound is the top clip's track only.

Nothing is added to the sound. The final encode has one input, one filter-free
copy of the joined cut, and the audio is re-encoded as it is.

## Rights

The clips stay the property of their creators. Each one is used as a credited
highlight: the creator, the view count and the clip page go in `credits.txt`, in
the description of both videos and in the run report. The engine never claims an
open licence it does not have, and it never says "CC" for a Twitch clip.

## Metadata

`stream/seo.mjs` is the only module that writes `seo.json`. It builds a plain
ASCII title of 70 characters or less with no streamer handle and no pipe, a short
description with the real trend numbers (Twitch viewers, Steam rank, the date
read, the evidence URL) and one credits line of streamer names, and ASCII tags
without handles. It also exports `checkSeoMeta`, which fails an episode on a
non-ASCII title, a per-clip view count, a CHAPTERS block or timestamp, a per-clip
URL list, a streamer handle in title or tags, or any word about captions,
subtitles, narration, voice-over or music. Licences and clip pages stay in
`credits.txt`.

## The gate

`stream/verify.mjs` measures both files and writes `verify.json`. Ten rules for
the Short (size and length, the sound is the clip's own track, no caption file or
burned text, split screen, hash and speed, audio length, credits, clip age and
ledger, clean metadata through `checkSeoMeta`) and seven for the Long (size,
length, own sound, clips, chapter times in the cut, hash, credits). The sound
rule reads the audio fingerprint that `edit.mjs` wrote into the cut and compares
it with the delivered file; the text rule looks for caption files and subtitle
streams. A failure exits 4.

## The output guard

`stream/guard.mjs` runs in the render path before output can reach the repository.
It mirrors the publisher's refusal rules and exits 4 when:

- `verify.json` reports any generated speech or generated audio on a track (for
example `short.speechSeconds` or `long.speechSeconds` above zero, or a
truthy generated/voice/narration/TTS field);
- any title is not plain ASCII;
- a caption file, subtitle track, burned caption or text layer is declared or
present in the folder.

`stream/edit.mjs` calls the guard before it writes the ledger or subject log.
`stream/verify.mjs` calls the guard and records `G1`, `G2` and `G3` in
`verify.json`; `stream/from-queue.mjs` and `stream/run.mjs` stop on a non-zero
exit. The guard also checks an older `verify.json` on disk, so legacy
`speechSeconds` evidence cannot be washed away by a rerun. The publisher's own
`loop/rules.mjs` stays unchanged.

A folder refused by the publisher is recorded in `stream/trends/queue.json`
under `refused_episodes` with `do_not_publish: true` and its reason. The folder
is left untouched. If its subject is still current, the queue gives it a new
episode slug with a suffix such as `-r2`; the old folder is never overwritten.

Publishing is still a hand step in the browser. This engine hands over files and
metadata; it does not upload, and it never touches a published video.
