# Trend plan — 17 December 2026 (daily radar, cross-topic, free sources)

Master's order of 17 December 2026: before every run, pull the day's real trends
for each platform separately from free sources (no paid APIs), across news, tech,
sports, entertainment, viral moments, seasonal events — not gaming only. Pick
real trends and edit prepared footage about that topic, copyright-safe.

## 1. The daily radar (runs before every auto run)

Tool: `stream/trend-radar.mjs` (our own code; Skills Law). Called by
`loop/auto.mjs` before its work (`refreshRadar`), writes
`stream/trends/radar-<day>.json` (and a copy `radar.json`). A source failure is
recorded per source and never hides the other sources.

Free, keyless sources, per platform:

| Platform | Free source | What it gives |
| --- | --- | --- |
| Virlo (TikTok/Instagram proxy) | `https://virlo.ai/trending` + `/trending/{news,sports,pop-culture,memes,gaming-tech,lifestyle,politics}` | ranked topics by desk, views an hour, region, status |
| YouTube | `https://www.youtube.com/results?search_query=...` (public HTML `videoRenderer`) | real current videos per top topic, channel, views text, publish age |
| Google Trends | `https://trends.google.com/trending/rss?geo=US` | US search trends, approx. traffic, news links |
| Wikipedia | `https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/<y>/<m>/<d>` | top viewed articles (yesterday's complete day) |
| Hacker News | `https://hacker-news.firebaseio.com/v0/topstories.json` + items | tech/news stories, points, comments |
| Dailymotion | `https://api.dailymotion.com/videos?search=...&sort=visited&fields=...` | real videos and view totals for top topics |
| Odysee | `https://api.na-backend.odysee.com/api/v1/proxy?m=claim_search` | trending claims |
| TikTok direct | `https://www.tiktok.com/explore` | login wall for keyless access; recorded as blocker; Virlo is the proxy |
| Rumble direct | `https://rumble.com/` | Cloudflare challenge; recorded as blocker; Google Trends + Virlo viral/memes are the proxy |

Every pick carries: topic, category, source, metric, source URL, cross-signals,
hashtags, keywords, the copyright rule and the media plan. Categories are
news, tech, sports, entertainment, viral, seasonal, politics, lifestyle and
gaming.

## 2. Snapshot 2026-12-17 (real, from the live radar)

Snapshot file: `stream/trends/radar-2026-12-17.json`. Sources that answered on
2026-12-17: Virlo (101 topics across 7 desks), Google Trends US (10 items),
Wikipedia top (25 articles), Hacker News (12 stories), YouTube search (24
videos over 6 queries), Dailymotion (15 videos over 3 queries), Odysee (8
trending claims). Blockers: TikTok direct login wall, Rumble Cloudflare.
TikTok proxy and Rumble proxy recorded with reasons.

Top real picks (all with evidence URLs in the snapshot):

| Desk | Topic | Metric read 17 Dec 2026 |
| --- | --- | --- |
| news | Punch the monkey's death sparks memorial posts | 261K views/hour on TikTok/Instagram (Virlo) |
| tech | IShowSpeed vs Robot / Humanoid Robot Battles | 590K views/hour (Virlo) |
| sports | Diego Lopes shocks UFC335 | 428K views/hour (Virlo) |
| entertainment | RDJ Walk of Fame family moment | 803K views/hour (Virlo) |
| viral | G20 Summit Memes | 296K views/hour (Virlo); top Google Trends/YouTube searches echo it |
| seasonal | Meme-worthy Christmas Grinch cycles | 27K views/hour (Virlo); Google Trends also has "stratospheric warming forecast january 2027" (500+) |
| politics | G20: Xi Jinping and US protocol moments in Miami | 217K views/hour (Virlo) |
| lifestyle | Disneyland power outage and 'happiest place on earth' moment | 17K views/hour (Virlo) |
| gaming | Game Awards 2026 - GTA6 Domination & 8-Award Sweep | 265K views/hour (Virlo) |

Other cross-platform evidence in the snapshot: Wikipedia top included Avengers:
Doomsday (1,499,071 views on 16 Dec), Ah Meng, Killing of JonBenét Ramsey, Dune:
Part Three; Google Trends top included al-riyadh vs al-ittihad, troy aikman joe
buck injury/feud, stratospheric warming forecast january 2027; HN top included
Bill C-22 (Canada), Anna's Archive, Own Your Phone, Windscribe.

## 3. Footage and copyright safety

- **Gaming subjects:** prepared credited Twitch highlight pools via
  `loop/pool.mjs` (1080p clips from the last 24 h, each kept with creator, clip
  page, licence note; ≥19 distinct fresh clips now required for unique-moment
  Short).
- **Non-gaming subjects:** licence-clear Wikimedia Commons video pools via
  `stream/commons.mjs` (`--list` to inspect, `--build` to download and build a
  pool). Commons is keyless and free; the tool accepts only HD (≥1920×1080 or
  1080×1920) `video/*` files under CC BY, CC BY-SA, CC0 or public domain; NC/ND
  are refused. Every clip keeps title, creator (Artist), licence, licence URL,
  file page, sha256, probe size/seconds.
- **Why this is copyright-safe:** licence-clear source + attribution in
  `credits.txt` and description + genuinely transformative edit (3 s hook, tight
  beat cuts, speed/pan/zoom, grade, original score/SFX, burned beat-timed
  captions) + each source window used once + no reused-content pattern. Twitch
  highlights stay creator-owned credited highlights; no open licence is claimed
  for them. Published videos are never deleted or replaced.
- **Prepared non-gaming example validated live:** `winter storm forecast january
  2027` has 37 unique licence-clear HD videos on Commons (list run 17 Dec 2026),
  including NOAA/GOES public-domain satellite videos and CC BY 3.0/4.0 storm
  footage; the pool builder stopped early at ≥19 clips and ≥620 s unique
  capacity. The tech topic had 0 HD Commons videos, so picks are tried in order
  and unusable ones are recorded.

## 4. How a run picks a trend

1. `loop/auto.mjs` refreshes the daily radar before any work.
2. When no prepared pool/episode is due, `loop/pool.mjs` (`buildPoolFromQueue`)
   first tries the top 3 non-gaming radar picks (news, tech, sports,
   entertainment, viral, seasonal...) with `buildCommonsPool`. Insufficient
   Commons picks are recorded and the next pick is tried; if none can be built,
   the gaming Twitch queue continues. In every case the radar evidence is in
   `stream/trends/radar-<day>.json`.
3. `loop/platform-meta.mjs` reads the radar topic matching the subject (plus
   queue/terms files) and puts exact-trend hashtags first, with real evidence
   and metric in descriptions.
4. `stream/edit.mjs` renders under `plans/VIDEO-STUDIO-LAW.md`; `stream/verify.mjs`
   and `loop/rules.mjs` gate the result. Nothing uploads unless the gate passes.

## 5. Next runs

- Next auto run pulls 18 December (or current day) trends before work, removes
  the PUBG refusal once the re-encoded under-50 MB master is in Releases, and
  publishes the withheld PUBG slot on its already-due queue row (13:10:01.232Z
  earliest allowed, timing rules unchanged).
- When the next render gap opens, the pool builder tries non-gaming radar picks
  first with Commons footage; if none has enough licence-clear HD videos, the
  next gaming subject builds a unique-moment pool (≥19 clips).
- Views are low; we do not promise a number. The measurable change is: no
  repeated footage, real hooks/captions/sound, trend-specific metadata across
  topics, more relevant hashtags within platform ceilings.
