# Platform algorithms — what we learned and what we changed (December 2026)

Research date: 17 December 2026. Sources are official docs where they exist and
clearly labelled third-party inference where they do not. Every change below is
implemented in the repo gates and metadata generator, not just written down.

## Shorts and Longs: how distribution works

- **YouTube Shorts** is a recommendation surface, not a subscriber feed. The
  viewer decides in the first seconds; the hook, the first frame and the loop
  matter more than the description. Shorts and Longs have separate titles,
  descriptions and hashtags. YouTube's October 2026 update on "inauthentic"
  content rejects mass-produced repetition; our answer is a genuinely edited,
  transformative clip with unique source moments, varied camera/speed, grade,
  original score and beat captions.
  - https://support.google.com/youtube/blog/470890423
  - https://support.google.com/youtube/answer/16559650
  - https://support.google.com/youtube/answer/6390658 (hashtags: first 3 show
    above the title; more than 60 on one video ⇒ all ignored)
  - https://support.google.com/youtube/answer/12340300 (title best practice:
    lead with the subject/keyword, promise a concrete outcome, no misleading
    hook)
  - https://support.google.com/youtube/answer/10059070?p=search_and_discovery_tips_for_shorts
- **Shorts halo:** viewers who watch a Short can be shown related Long content
  (and vice versa). So every episode ships one Short and one Long from the same
  subject, with matching trend terms and a Long that is chaptered and chapter
  metadata kept out of the description (timestamps/CHAPTERS are refused).
- **TikTok:** recommendation transparency says the For You feed weighs user
  interactions (watch time, completion, likes, comments, shares), video
  information (captions, sounds, hashtags as content labels) and device/region
  settings. The first 3 seconds decide completion; captions, beat-synced cuts
  and sound design raise watch time. Hashtags: platform max 5; use 3–5 specific
  ones (third-party studies agree 3–5, max 5). TikTok has no title field; the
  first caption line is the hook and keyword. The default cover is the first
  frame, so it must never be black.
  - https://www.tiktok.com/transparency/en/recommendation-system
  - https://www.tiktok.com/community-guidelines/en/content-creation (sound/
    caption/hashtag labelling)
- **Dailymotion:** official recommendation transparency describes ranking by
  predicted watch time/engagement and content quality; hashtags were expanded
  (updated 12 October 2026) to at most 15, each 2–25 characters, word/sentence
  form. We use up to 10 in the description and keep tags to 8.
  - https://faq.dailymotion.com/hc/en-us/articles/360020678520-How-does-Dailymotion-s-recommendation-system-work
  - https://faq.dailymotion.com/hc/en-us/articles/10103924121987-Hashtags-on-Dailymotion
- **Rumble:** no official ranking doc. Third-party monitoring/help inference:
  search and category pages are literal; titles and tags are keyword-match
  signals; early view velocity after upload matters. We write literal titles
  ("{subject} Top {count} Clips: Fast Highlights Today") and 10 trend-specific
  tags (no hashtag system).
  - https://rumble.com/ (public search/category pages)
  - third-party creator guides on Rumble SEO/tags, treated as inference only
- **Odysee:** LBRY claim search; tags are search keywords (up to 5 tags), and
  trending is driven by tips/support and early watch engagement more than raw
  view count. We use 5 specific tags (no hashtag system) and keep the same
  Short+Long hook/caption quality.
  - https://odysee.com/ (public search/trending pages)
  - third-party Odysee creator guides, treated as inference only

## What changed in our code on 17 December 2026

1. **Hook and editing** — 3.0 s hook of three 1.0 s cuts, body cuts 2.0–2.5 s on
   a 120 BPM grid, varied speed 0.9–1.25x and camera moves per cut, shared
   colour grade, original synthesized 120 BPM score/SFX, burned beat-timed
   captions (`stream/plan.mjs`, `stream/edit.mjs`, `stream/captions.mjs`,
   `stream/sound-design.mjs`).
2. **Titles** — new per-platform hooks in `loop/platform-rules-2026.json`; all
   titles lead with the subject, say what the viewer gets, differ per platform
   and kind; Shorts append `#Shorts`; old "the N clips everyone watched today"
   templates are no longer candidates (old measured rows classify as `other`, so
   the new hook is the default until new data is measured).
3. **Hashtags** — from 3–5 to: YouTube Shorts 10 (max 12, first 3 visible and
   `#Shorts` first), YouTube Long 12 (max 15), TikTok 5 (platform max, incl. one
   gaming/category label), Dailymotion 10 (max 15), Rumble 0 hashtags + 10 tags,
   Odysee 0 hashtags + 5 tags. Every token is tied to today's exact trend, the
   subject, or the category; broad filler only fills the last slots. Fresh radar
   and scraped trend terms come first (`loop/platform-meta.mjs`).
4. **Descriptions** — truthful edit disclosure line, real trend metric with URL
   and date, credits with attribution, no per-clip view count, no CHAPTERS, no
   timestamp lines, no narration/TTS claims, `/start/` line at end
   (`stream/seo.mjs`, `loop/platform-meta.mjs`).
5. **Captions** — burned captions on beat (not sidecar files), 3 hook words plus
   cut-aligned body captions; hooks per category so non-gaming topics get
   relevant hook words (`stream/captions.mjs`).
6. **Timing** — all cuts and captions on a 120 BPM beat grid; Short 39.0 s
   (2-pass ABR 8200k slow, ≤50 MB); Long chaptered 8–20 s cuts ≥555 s. Publish
   timing keeps the platform cadence and the per-platform playbook bandit;
   playbook hour bands now compete with real v2 measurements.
7. **Gates** — `stream/verify.mjs`, `stream/guard.mjs`, `loop/rules.mjs` enforce
   the new proof; metadata gates reject non-ASCII, view counts, CHAPTERS,
   narration/voice claims and hashtag counts above the platform ceiling.
