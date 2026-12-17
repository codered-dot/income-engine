# AI Studio — Gemini 4 Hydrogen (Extra High): pre-run virality briefing and per-platform algorithm playbook, 2026-12-17

codered VIDEO Sub-Agent: Virality Intelligence, Platform Algorithm Engine & Self-Learning Control Loop

Root-Cause Diagnosis of the Near-Zero View Cliff:
The pipeline’s drop from ~2,600 views to near zero aligns with October 1, 2026 and 2025–2026 enforcement shifts across YouTube and TikTok:

YouTube Shorts Originality Update (Oct 1, 2026): YouTube updated Shorts recommendations to demote channels that "primarily aggregate or re-upload other creators' clips" and explicitly ruled out minor technical edits (speed changes, mirroring, borders, zoom/pan, bulk caption templates) as insufficient transformation[1][2].

YouTube "Inauthentic Content" Enforcement (July 2025 / July 2026): Generic, repetitive, template-driven edits face suppressed distribution and monetization exclusion[3][4].

TikTok "Not Eligible for Recommendation" Gate: Automated perceptual hashing + webcam/stream-UI detection flags unedited or lightly edited Twitch clip reels as Unoriginal Content, locking them out of the For You feed (0–200 views)[5][6].

Engineering Solution Within Hard Rules (Raw Gameplay Only, No VO, No Narration, No Licensed Music):
Convert every episode from a passive Twitch clip dump into a Forensic / Analytical Visual Breakdown using: (a) deterministic facecam/stream-overlay cropping so no source streamer branding triggers repost classifiers, (b) narrative-driven 1–4 word analytical captions + data telemetry badges (reaction timers, kill-feed counters, mechanic callouts), (c) structured chapter arcs (Long) and open-loop escalation/forensic slow-mo replays (Short), and (d) episode-level visual/synth fingerprint rotation so consecutive uploads are never template-identical.

1. Pre-Run VIRALITY BRIEFING System

Run node scripts/briefing/collect-briefing.mjs in GitHub Actions before clip selection. Every external signal must store exact evidence_url, checked_at_utc (ISO-8601), HTTP status, and raw numeric metrics. Stale cached signals (> 6 hours old) fail closed.

1.1 Exact Keyless Data Collection Spec (Per Source & Platform)
Source / Platform	Exact Keyless Endpoint / Scrape Target	Parameters & Headers	Extracted Fields & Signals
Virlo (TikTok + IG Short-Form Velocity)	https://virlo.ai/trending
https://virlo.ai/trending/{YYYY-MM-DD}
https://virlo.ai/research-agents/gaming-esports
https://virlo.ai/research-agents/faceless-gaming	Standard browser User-Agent; parse SSR HTML / __NEXT_DATA__ JSON payload[7][8][9]	topic_name, category (filter Gaming & tech), views_per_hour, momentum_label (rising / steady), outlier_hooks[], example_urls[][9]
Google Trends (Search Surge)	https://trends.google.com/trending/rss?geo=US
https://trends.google.com/trending/rss?geo=GB
https://trends.google.com/trending/rss?geo=DE	Keyless XML RSS parse (<item>, <ht:approx_traffic>, <pubDate>, <ht:news_item_url>)[10][11]	query_term, approx_traffic (e.g. 20000+), pub_date_utc, matching game/studio/tournament entity, evidence_url
Wikipedia Pageviews (Cultural Spike)	https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia.org/all-access/all-agents/{Article_Slug}/daily/{start_8d_YYYYMMDD}/{end_today_YYYYMMDD}	Required User-Agent: codered-briefing/1.0 (ops@yourdomain.org); no key[12][13]	views_last_24h, baseline_7d_mean, baseline_7d_std, computed 
𝑍
-score
=
𝑉
24
ℎ
−
𝜇
7
𝑑
max
⁡
(
𝜎
7
𝑑
,
100
)
Z-score=
max(σ
7d
	​

,100)
V
24h
	​

−μ
7d
	​

	​


Hacker News (Indie / Tech / Engine Viral)	https://hn.algolia.com/api/v1/search_by_date?tags=story&numericFilters=created_at_i>{unix_48h}&hitsPerPage=50&query={game_or_gaming_term}	Keyless REST JSON[14]	objectID, title, url, points, num_comments, created_at_i, points_per_hour (catches indie breakouts, anti-cheat drama, engine exploits)
YouTube Search & Autocomplete (Demand & Gap)	1) https://suggestqueries.google.com/complete/search?client=youtube&ds=yt&q={game}+
2) https://www.youtube.com/results?search_query={encoded_query}&sp=EgIIAg%253D%253D (Today) & sp=EgIIAw%253D%253D (This Week)
3) Own channel via YouTube Data API v3 (videos.list)	Parse ytInitialData JSON inside <script> tag for Search; Accept-Language: en-US,en;q=0.9[14]	autocomplete_modifiers[] (clips, update, bug, nerf, clutch), top-20 results' videoId, viewCount, publishedTimeText, lengthText, isShorts, median_competitor_vph
Twitch Clips (Supply & Broadcaster Entropy)	Primary (free Twitch Dev App Token): POST https://id.twitch.tv/oauth2/token -> GET https://api.twitch.tv/helix/games/top?first=25 + GET https://api.twitch.tv/helix/clips?game_id={id}&started_at={iso_48h}&first=100
Keyless fallback: POST https://gql.twitch.tv/gql (Client-ID: kimne78kx3ncx6brgo4mv6wki5h1ko, query ClipsCards__Game)[15][16][17]	App token requires zero spend; GQL fallback works completely keyless[16][18]	clip_id, url, broadcaster_id, broadcaster_name, view_count, duration, created_at, language, title, vod_offset, Shannon broadcaster entropy 
𝐻
𝑏
H
b
	​


TikTok (Sound / Tag / Search Momentum)	1) https://www.tiktok.com/tag/{game_slug} (parse <script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">)
2) https://ads.tiktok.com/business/creativecenter/inspiration/popular/hashtag/pc/en (SSR hydration for Games industry)[19][20]	Rate-limit 1 req / 3s with jitter; inspect itemList / hashtag trend slope	tag_view_count, recent_video_play_counts[], share_to_view_ratio, comment_to_view_ratio, median_duration_sec, trending tag IDs
Rumble (Gaming & Viral Demand)	https://rumble.com/browse/gaming
https://rumble.com/videos?sort=views&date=today
https://rumble.com/shorts	Parse HTML video cards (video-item, view badge, duration, timestamp, title)[21][22]	top_gaming_views_24h, shorts_vs_long_ratio, high-velocity keywords (uncut, rage, cheater, tournament, drama)
Odysee (Search Gap & LBC Stake Velocity)	https://lighthouse.odysee.tv/search?s={query}&size=20&from=0&claimType=file&mediaType=video&time_filter=today&include=channel,thumbnail_url,title,duration,release_time
View count: https://api.odysee.com/file/view_count?claim_id={id1},{id2}[23][24]	Keyless JSON; avoid spamming api.na-backend.odysee.com/api/v1/proxy (strict 429 rate-limit)[25]	result_count_today, competing_titles[], views_24h, supply_gap_score (high YouTube/Twitch demand vs low Odysee today supply = easy search capture)
Dailymotion (EU Velocity & Unpause Monitor)	https://api.dailymotion.com/videos?search={query}&sort=trending&flags=no_live&created_after={unix_72h}&fields=id,title,views_total,views_last_hour,views_last_day,duration,tags,channel,created_time&limit=25[26][27]	Keyless public REST API (api.dailymotion.com)[26][28]	views_last_hour, views_last_day, top_tags[], median_duration, gaming_velocity_index (collect even while Dailymotion publishing is paused)
1.2 Trend Heat Scoring Formula (
𝐻
total
∈
[
0
,
100
]
H
total
	​

∈[0,100]
)

For each candidate game/topic 
𝑔
g
 from Twitch Top 25 Games 
∪
∪
 Virlo Gaming Topics 
∪
∪
 Google Trends Gaming hits:

Clip Supply & Velocity (
𝑆
twitch
∈
[
0
,
100
]
S
twitch
	​

∈[0,100]
):
Let 
𝑁
48
N
48
	​

 = fresh clips (
age
≤
48
h
age≤48h
, 
8
s
≤
dur
≤
60
s
8s≤dur≤60s
, 
res
≥
1080
p
res≥1080p
).
Let 
𝑉
p75
V
p75
	​

 = 75th-percentile views / max(age_hours, 1) across 
𝑁
48
N
48
	​

.
Let 
𝐻
𝑏
=
−
∑
𝑘
=
1
𝐵
𝑝
𝑘
ln
⁡
(
𝑝
𝑘
)
/
ln
⁡
(
𝐵
)
H
b
	​

=−∑
k=1
B
	​

p
k
	​

ln(p
k
	​

)/ln(B)
 = normalized broadcaster entropy across the top 40 clips (prevents single-streamer copyright/aggregator dependency).

𝑆
twitch
=
min
⁡
(
100
,
35
⋅
min
⁡
(
1
,
𝑁
48
60
)
+
45
⋅
min
⁡
(
1
,
ln
⁡
(
1
+
𝑉
p75
)
ln
⁡
(
1
+
5000
)
)
+
20
⋅
𝐻
𝑏
)
S
twitch
	​

=min(100,35⋅min(1,
60
N
48
	​

	​

)+45⋅min(1,
ln(1+5000)
ln(1+V
p75
	​

)
	​

)+20⋅H
b
	​

)

Short-Form Social Heat (
𝑆
social
∈
[
0
,
100
]
S
social
	​

∈[0,100]
):
Let 
𝑀
virlo
M
virlo
	​

 = Virlo views_per_hour normalized (min(1, vph / 50000) 
×
60
×60
, +15 bonus if momentum === "rising").
Let 
𝑀
tt
M
tt
	​

 = TikTok tag 48h share-to-view median (min(25, (shares / max(views,1)) * 2500)).

𝑆
social
=
min
⁡
(
100
,
𝑀
virlo
+
𝑀
tt
)
S
social
	​

=min(100,M
virlo
	​

+M
tt
	​

)

Search & External Breakout (
𝑆
search
∈
[
0
,
100
]
S
search
	​

∈[0,100]
):

𝑆
search
=
min
⁡
(
100
,
35
⋅
𝐼
[
GoogleTrendsHit
]
+
25
⋅
min
⁡
(
1
,
max
⁡
(
0
,
𝑍
wiki
)
4.0
)
+
20
⋅
min
⁡
(
1
,
YT_suggest_velocity_hits
8
)
+
20
⋅
min
⁡
(
1
,
HN_points_48h
250
)
)
S
search
	​

=min(100,35⋅I[GoogleTrendsHit]+25⋅min(1,
4.0
max(0,Z
wiki
	​

)
	​

)+20⋅min(1,
8
YT_suggest_velocity_hits
	​

)+20⋅min(1,
250
HN_points_48h
	​

))

Alt-Platform Opportunity (
𝑆
alt
∈
[
0
,
100
]
S
alt
	​

∈[0,100]
):
Weighted sum of Rumble 24h gaming view velocity (
0..40
0..40
), Dailymotion views_last_hour (
0..30
0..30
), and Odysee Supply Gap (
0..30
0..30
: high Twitch heat paired with < 5 Odysee results in time_filter=today).

Penalties (
𝑃
sat
,
𝑃
cool
P
sat
	​

,P
cool
	​

):

Saturation Penalty (
𝑃
sat
∈
[
0
,
35
]
P
sat
	​

∈[0,35]
): Count YouTube search Today (EgIIAg%3D%3D) videos matching "{game}" clips OR highlights OR moments with > 10,000 views in < 24h. 
𝑃
sat
=
min
⁡
(
35
,
7
×
count
)
P
sat
	​

=min(35,7×count)
.

Channel Cooldown Penalty (
𝑃
cool
P
cool
	​

): 100 (hard veto) if game_id was published by codered in the last 48h; 25 if published in the last 5 days; 0 otherwise.

𝐻
total
(
𝑔
)
=
max
⁡
(
0
,
0.35
𝑆
twitch
+
0.30
𝑆
social
+
0.25
𝑆
search
+
0.10
𝑆
alt
−
𝑃
sat
−
𝑃
cool
)
H
total
	​

(g)=max(0,0.35S
twitch
	​

+0.30S
social
	​

+0.25S
search
	​

+0.10S
alt
	​

−P
sat
	​

−P
cool
	​

)
	​


(Note: weekly self-learning updates the four platform-derived coefficients 
[
0.35
,
0.30
,
0.25
,
0.10
]
[0.35,0.30,0.25,0.10]
 while keeping sum 
=
1.0
=1.0
.)

1.3 Translating Signals into Concrete Subject & Format Decisions

Never output generic titles like "Valorant Funny Moments #12". Map the dominant signal driver + Twitch clip title keyword clusters into a concrete narrative sub-angle and structural archetype:

Dominant Signal Signature	Narrative Angle Selected	Short Archetype (36–45s)	Long Archetype (9.5–13.5m)
HN / Wikipedia / YT Suggest hits "patch" | "nerf" | "bug" | "exploit" | "broken"	Forensic Meta / Patch-Break Breakdown (expose exact broken interaction or patch impact)	patch_bug_expose (0–3s shock frame -> 0.4x zoom slow-mo -> 3 analytical callout steps -> loop)	4_act_meta_evolution (Act 1: The Broken Interaction; Act 2: Exploits in Ranked; Act 3: Counter-Play; Act 4: Verdict Telemetry)
Virlo Rage-Gaming rising + Twitch clip titles high in "rage" | "fail" | "throw" | "karma"[7]	3-Tier Escalating Disaster / Instant Karma Arc	3_tier_escalation (BAD -> WORSE -> IMPOSSIBLE; escalating synth BPM + tension meter)	ranked_chaos_countdown (Bottom-to-top ranked fail forensics with millisecond error callouts)
Google Trends tournament/esports hit + high Twitch view_count variance	0.1% Reaction / Clutch Forensics	impossible_clutch_countdown (Open on 1v4 HUD counter -> 3 fast flash-cuts -> tick-tock clutch sequence)	tournament_clutch_chronicle (Side-by-side / zoomed POV tactical breakdown with reaction-time overlays)
High HN points_per_hour + Indie/New Release (< 14 days old)	Secret Strat / Unseen Mechanic Discovery	secret_mechanic_reveal ("99% MISS THIS" hook -> 3 rapid mechanic proofs -> replay zoom)	mechanic_deep_dive_compendium (Structured discovery chapters: Movement, Combat, Physics, Fails)
1.4 Minimum Evidence Gate to Accept a Topic (Fail-Closed)

A candidate topic g is REJECTED unless ALL 7 checks pass:

𝐻
total
(
𝑔
)
≥
62.0
H
total
	​

(g)≥62.0
 (if top candidate < 62.0, hold run or trigger fallback evergreen deep-dive only if >= 52.0 AND 
𝑃
sat
≤
7
P
sat
	​

≤7
; below 52.0 abort episode).

Independent Evidence Quorum: 
≥
2
≥2
 non-Twitch sources (from Virlo, Google Trends, Wikipedia, HN, YouTube Search, TikTok) have checked_at_utc within 
≤
6.0
h
≤6.0h
 and non-zero breakout evidence with valid HTTP 200 evidence_url.

Clean Clip Pool Size: 
≥
48
≥48
 raw candidate Twitch clips fetched (age <= 48h, expandable to 72h only for non-daily titles) so that exactly 40 clean clips survive deduplication, duration (8s..60s), resolution (>= 1080p), and facecam-crop verification.

Disjoint Capacity: Short clips selected (
3..6
3..6
 clips totaling 36–45s after trim) and Long clips selected (
24..34
24..34
 clips totaling >= 540s after trim) have zero shared clip_id, zero shared vod_id overlapping timestamps (vod_offset ± duration), and zero perceptual hash collisions (Hamming distance 
≥
12
≥12
 on 64-bit dHash keyframes).

Broadcaster Diversity: Top 40 pool contains 
≥
10
≥10
 unique broadcaster_ids; no single broadcaster exceeds 15% (6 clips) of the episode pool.

Zero Watermark / Zero Re-upload Source: Reject any clip whose title/metadata contains TikTok/Reels/Shorts repost markers or baked competing-platform watermarks.

Cooldown Clear: Zero uploads for game_id in past 48h; zero identical narrative_angle on the same game in past 14 days.

2. Per-Platform Algorithm Playbook (December 2026 Specification)

Calibration Note: Platforms do not publish proprietary ML neural weights[29][30]. Weights below are calibrated operational scores (summing to 100%) derived from 2025–2026 official platform announcements, API definitions, and empirical creator datasets—used directly inside codered’s scoring and self-learning optimizer.

2.1 YouTube Shorts (9:16, 1080x1920)

2026 Reality & Signals: Since March 31, 2025 (extended across all formats August 24, 2026), YouTube counts a view from frame 1 (including replays), while engagedViews (non-replay intentional watches) drives ranking quality & monetization[31][32][33]. Since October 1, 2026, the Shorts recommender explicitly boosts original Shorts and throttles channels that aggregate/re-upload lightly edited clips[1][34].

Operational Signal Weights:

Viewed vs Swiped Away (Stayed to Watch %): 35% (target 
≥
75
%
≥75%
; breakout 
≥
82
%
≥82%
)[29][32]

Completion + Engaged Rewatch / Loop Rate: 30% (target 
≥
98
%
≥98%
 average % viewed)[35][36]

Channel Originality & Anti-Aggregator Signal: 20% (Oct 1, 2026 priority signal; measures editorial transformation & non-template uniqueness)[1][2]

Shares + Likes + Comments + Sub Conversions: 10%

Topic / Search Intent Match: 5%

Length Sweet Spot: 37s–43s (strictly inside 36–45s). Avoid 44.9s bloat; cut dead frames ruthlessly so average watch duration exceeds 100% via end-to-start looping.

Hook & Retention (Raw Gameplay, No VO):

0.00s–0.90s: Cut 1 — Climax visual peak frame (explosion/impossible shot/0.1s HP bar) + bold 2–3 word curiosity hook ("0.1% SURVIVED THIS") + synthesized sub-drop impact (60 Hz).

0.90s–1.95s: Cut 2 — Contrast frame (calm setup or enemy POV) + 1.15x zoom punch + timer/counter badge ("00:01.4").

1.95s–2.95s: Cut 3 — Micro-escalation tease ("WAIT FOR #3") + rising synth sweep into Clip 1 payoff.

3.0s–36.0s: Pattern interrupt every 2.5s–3.2s (speed ramp 0.45x slow-mo on key hitbox/frame -> 1.25x snap -> dynamic crop zoom tracking the crosshairs/UI).

Loop / Rewatch Tactic: Start at t = 0.00s mid-motion out of a black-flash or whoosh (3 frames), and end at t = dur - 0.35s with the pre-climax windup + caption "LOOK CLOSER..." leading back into t = 0.00s seamlessly (continuous synth drone tail wraps across the seam).

Caption & Audio Rules:

Burned ASS captions: 1–4 words/cue, synced to synth beat & gameplay impact transients (NOT verbatim streamer chatter). Placed in y = 1150..1350 px (60%–70% vertical) to stay clear of top search pill (y < 220) and bottom title/channel/sound overlay (y > 1480) and right-edge action rail (x > 920).

Audio: -14.0 LUFS integrated (±0.5), -1.0 dBTP true peak. Band-notch/attenuate distracting streamer mic frequencies (300 Hz–2.5 kHz ducked -6 dB when streamer speaks over non-relevant context) while boosting game SFX transients (60–180 Hz & 4–8 kHz) + original in-repo synth bass/riser/impact stems.

Metadata & Hashtags:

Title: <= 50 chars (prevents Shorts feed truncation), curiosity + entity front-loaded, zero hashtags in title (optional 1 if high search) — put 3 hashtags in description (#GameName, #Shorts, #TopicAngle).

Thumbnail / Cover Frame: Auto-select highest local-contrast action frame (t_cover) via ffmpeg edge-energy + luminance variance, inject a clean 2–3 word upper-safe-zone telemetry badge on the cover frame in the video stream (YouTube mobile lets Shorts pick a frame).

Posting Time & Cadence: Posting hour affects Shorts reach by only ~7%[32]; prioritize freshness (< 6h from trend spike) and enforce >= 6h gap between uploads (max 1 Short + 1 Long/day) to prevent spam-throttle.

Suppression Triggers: Re-uploaded unmodified Twitch UI (facecam box, sub ticker, chat overlay), template-identical visual/caption structure across consecutive videos[1][2], <1080p upscale blur, cross-platform TikTok/CapCut watermarks.

2.2 YouTube Long (16:9, 1920x1080+, >= 9 min)

2026 Reality & Signals: YouTube optimizes for Viewer Satisfaction (Valued Watch Time)—watch time validated by post-watch satisfaction surveys, likes, shares, zero "Not interested" dismissals, and Session Continuation[37][38]. Home/Suggested dominates discovery (80%+ of viral Long growth); Search seeds baseline views[36][39].

Operational Signal Weights:

CTR × First-30s Hold (browse/suggested packaging + hook validation): 30% (target CTR >= 6.0%; 30s retention >= 72%)[36][39]

Average View Duration & Valued Watch Time: 30% (target AVD >= 52% on 10–12m video = 5.5–6.5 min watched)[36][38]

Viewer Satisfaction & Engagement (Surveys, Likes, Comments, Low Dismissals): 20%[37][38]

Originality / Non-Repetitive Production Signal: 15% (July 2025/2026 Inauthentic Content protection)[4][40]

Topic / Search / Session Relevance: 5%

Length Sweet Spot: 10m15s–12m45s (615s–765s). Clears >= 9 min rule + mid-roll ad eligibility (>= 8 min) without bloating retention down like 25-minute clip dumps.

Hook & Retention (Raw Gameplay, No VO):

0.0s–3.0s: 3 rapid cuts teasing the #1 craziest moment from Act 4 ("0.09s FRAME TRAP") -> immediate hard cut to Act 1 title wipe (3.0s–4.5s).

4.5s–30.0s: Immediate Stakes — first full clip resolves a fast mini-payoff by 0:22, then reveals the 4-Act Roadmap HUD (0:25–0:29, 4 micro-cards showing what's coming in Acts 1–4) so viewers stay for Act 4.

Macro-Pacing (30s -> end): Divide into 4–5 named YouTube Chapters (120s–165s each). Every 18–25s, insert a visual reset: forensic 0.4x slow-mo replay of the decisive split-second with zoomed spotlight crop + analytical telemetry caption ("HITBOX MISS: 2 PX"), or a 2-clip side-by-side comparison ("PRO vs PUBLIC").

Loop / Rewatch & End-Screen Tactic: At dur - 15s, inject a seamless countdown recap / top-1 reveal (never put a dead "Thanks for watching" outro—viewers bail immediately, killing end retention and end-screen clicks). Place end-screen cards in the final 12s over live culminating gameplay inside safe right/left corners.

Caption & Audio Rules:

Burned ASS captions: 1–4 words per cue at bottom-center y = 860..940 px (80%–87% of 1080p), used as tactical annotations & reaction timestamps, NOT constant subtitles.

Audio: -14.0 LUFS, -1.0 dBTP. Use distinct per-Act original synthesized backing stems (subtle ambient pulse in Act 1, faster 128 BPM arpeggio in Act 3, minimal sub-bass tension in Act 4) so audio monotony never fatigues viewers over 10+ minutes.

Metadata & Hashtags:

Title: 48–58 chars max (untruncated on mobile/TV; TV is YouTube’s #1 screen in 2026[41]!). Put exact game + curiosity tension first, e.g., How Patch 2.4 Broke [Game] Ranked (Frame Proof).

Description: First 2 lines (<= 150 chars) expand search intent + charity/channel mission note; include exact Timestamps (00:00 etc.) for every chapter (mandatory for Google/YouTube Key Moments indexing); 0–2 hashtags max in description footer; populate tags[] up to 350–450 chars with autocomplete modifiers.

Thumbnail / CTR Rules (1920x1080 PNG/JPG < 2 MB):

Max 3 visual elements: (1) high-contrast zoomed action focal subject (saturation +20%, sharp edge mask), (2) visual tension cue (red/cyan arrow, target reticle, split-screen contrast), (3) 2–4 word badge ("PATCH BROKEN?" / "0.08s CLUTCH") that complements rather than repeats the title.

Keep bottom-right corner (x > 1580, y > 900) clean so YouTube’s duration timestamp pill (10:42) never covers focal text. Test readability downscaled to 160x90.

Posting Time & Cadence: Publish Long 1–2 hours before peak US/EU overlap (15:00–17:00 UTC), staggered at least 4 hours apart from the episode’s Short so subscriber notifications don’t collide.

Suppression Triggers: Generic/repetitive templates (Inauthentic Content July 2025/2026 rule)[3][4], reused Twitch stream overlays, dead 30-second intro logos, clickbait title/thumbnail mismatch causing <25% 30s retention.

2.3 TikTok (9:16, 1080x1920)

2026 Reality & Signals: TikTok evaluates every upload in a small 200–300 view test batch[6]. Since 2026 updates, Qualified Views (
≥
5
s
≥5s
 watch) + Completion Rate + Shares/Saves dominate FYP expansion, while TikTok’s automated visual/audio classifier strictly blocks compilations/reposts as Not Eligible for Recommendation[5][42][43].

Operational Signal Weights:

Completion Rate & Rewatches: 35% (target 
≥
70
%
≥70%
 completion on 36–43s)[6][44]

3-Second Hold & 5-Second Qualified View Rate: 25%[6][42]

Originality / Visual Uniqueness Check (Anti-Repost & Anti-Watermark): 20%[5]

DM Shares + Saves + Comments: 15% (shares/saves vastly outweigh likes)[44][45]

Search SEO (Caption Keywords + On-Screen OCR Text + Hashtags): 5%[43][46]

Length Sweet Spot: 36s–42s for maximum completion rate & FYP virality (note: TikTok Creator Rewards ad-payout requires >= 60s[47], which violates the pipeline’s ~36–45s Short spec; therefore optimize strictly for max FYP reach & follower/traffic funnel within 36–42s, while monitoring TikTok’s 2026 ban on non-original compilations in Rewards[48]).

Hook & Retention (Raw Gameplay, No VO):

0.0s–3.0s: 3 ultra-tight cuts (0.0–0.8s, 0.8–1.9s, 1.9–3.0s) + silent-readable on-screen hook (must work with phone muted![49]) using large contrast text ("WATCH HIS CROSSHAIR" / "HOW DID THIS HIT?").

Visual change every 2.0s–3.0s (zoom punch, 0.4x hit-stop freeze + red circle indicator, camera shake +-8 px on explosion/kill).

Loop / Rewatch Tactic: Use the Unresolved Visual Loop: end at t = dur - 0.5s on a zoomed slow-mo setup ("WAIT—DID YOU SEE FRAME 1?") that compels viewers to replay 0.0s–3.0s (1.2x+ average watch count).

Caption & Audio Rules:

Burned captions: 1–4 words at y = 1080..1260 px (56%–65% height), keeping left (x > 70), right (x < 910 for TikTok icons), and bottom (y < 1380 for caption block) completely clear.

Audio: -14.0 LUFS. Critical: TikTok’s perceptual classifier checks audio similarity against existing TikTok/Twitch uploads—always layer distinct original in-repo synth percussion/sub-bass + micro-SFX transients on top of cleaned gameplay audio, and vary synth key/BPM per run so audio hashes are 100% unique.

Metadata & Hashtags:

Caption: 60–120 chars, front-loaded with TikTok Search keywords (e.g., How [Game] pros survive 1hp clutches in Patch X).

Hashtags: Exactly 4–5 hashtags: 1 broad (#gaming), 2 game/niche (#valorantclips, #fpsmechanics), 1–2 topic-specific (#patchbug, #1v4clutch). BAN #fyp / #foryou spam (dilutes categorization in 2026[46][47]).

Thumbnail / Cover Frame: Select peak action frame t_cover with high-contrast 3-word cover text inside center band (y = 650..950 px) so profile grid visitors click through.

Posting Time & Cadence: Post inside local target audience evening peaks (17:00–21:00 EST = 22:00–02:00 UTC or 16:00–19:00 UTC EU/US bridge). Max 1–2 videos/day spaced >= 8h apart (mass posting triggers spam suppression[5]).

Suppression Triggers: Any visible Twitch/Kick/YouTube watermark or streamer webcam/chat box, duplicated uploads from prior channels, > 6 hashtags, >= 5s static screen/intro card.

2.4 Rumble (Long 16:9 >= 9m + Rumble Shorts 9:16 36–45s)

2026 Reality & Signals: Rumble hit 56M MAUs in Q1 2026 driven by US-skewed audiences and Rumble Shorts (~2M daily unique views by May 2026)[50]. Its discovery leans heavily on early watch-time velocity, Browse Category feeds (Gaming, Viral), search keyword exactness, and comment/Rumble+ debate density rather than complex YouTube-style satisfaction ML[22][51][52].

Operational Signal Weights:

Early Watch-Time Velocity (First 4–24h) & Average Duration: 35%

Title / Category / Exact Keyword Relevance: 25%

Likes (+ / - Ratio) & Comment Activity: 20%

Subscriber / "My Feed" Click-Through: 10%

Freshness (Recency Boost in Category Sort): 10%

Length Sweet Spot:

Long: 9m30s–12m00s (captures Rumble’s pre-roll + mid-roll ad inventory; US gaming/tech eCPMs range ~$3–$8 when brand-safe[51]).

Short: 36s–45s pushed explicitly to Rumble Shorts feed.

Hook & Retention (Raw Gameplay, No VO):

Rumble viewers tolerate raw, high-stakes, unfiltered gameplay (rage, cheater exposes, insane upsets, broken mechanics) far better than overly sanitized TV pacing, provided the first 3 seconds show immediate explosive action (3 fast cuts) and clear on-screen stakes ("CAUGHT CHEATING LIVE?" / "WORST PATCH EVER").

Loop / Rewatch Tactic: Shorts end on an immediate replay cut; Long ends with a high-tension bonus clip instead of an outro fade.

Caption & Audio Rules: Same 1–4 word burned analytical captions; keep US-centric punchy language; normalize -14.0 LUFS with crisp gun/impact/synth contrast.

Metadata & Hashtags:

Primary Category: Gaming (secondary Viral if applicable)[22].

Title: <= 65 chars, direct high-urgency phrasing ([Game] Players Are Furious Over THIS New Mechanic).

Tags: 4–5 comma-separated tags (no # needed in Rumble’s tag field; include 3 in description).

Licensing setting: Non-Exclusive / Video Management (Rumble Player) or Rumble Only ONLY if you do not publish the identical asset elsewhere; since codered multi-publishes across platforms, set Non-Exclusive / Standard Monetization (never claim Exclusive on multi-platform uploads to avoid legal/TOS breach!).

Thumbnail / CTR Rules (1920x1080): Bright high-contrast framing, red/yellow border highlight or crosshair callout, bold 2–3 word label; clean bottom-right duration zone.

Posting Time & Cadence: US Prime Time (18:00–23:00 UTC / 13:00–18:00 EST) aligns with Rumble’s overwhelmingly US user peak[52]. Max 1 Long + 1 Short/day.

Suppression Triggers: False Exclusive licensing claims, misleading political bait-tags on gaming videos (triggers flags/dislikes), excessive profanity/gore triggers that strip programmatic RAC ads[53].

2.5 Odysee (LBRY Protocol, 16:9 >= 9m + Shorts)

2026 Reality & Signals: Built on LBRY, Odysee relies heavily on exact-match title/tag search, upload recency, LBC effective_amount (claim bids + community supports), and organic watch-through/reactions (Fire/Slime)[54][55][56]. Zero-spend rule means $0 LBC staking, so exact-match long-tail SEO and supply-gap targeting (topics trending on Twitch/HN with near-zero fresh Odysee uploads) are the entire growth lever[54]!

Operational Signal Weights:

Exact-Match Title & Tag Keyword Relevance: 35%[54]

Upload Freshness / Recency: 25%[54]

LBC Claim Bid + Community Supports (effective_amount): 20% (zero spend = keep bid = 0.001 LBC minimum from earned rewards only, never buy; rely on earning Fire/supports via quality)[55][57]

View Velocity & Fire/Comment Ratio: 15%

Channel Authority / Repost Deduplication: 5%

Length Sweet Spot: 9m05s–11m30s (Long) and 36s–42s (Short; note Odysee’s desktop/Linux/privacy audience skews heavily toward Long deep-dives, indie/open-source/PC gaming, and unedited mechanical showcases[54]).

Hook & Retention (Raw Gameplay, No VO): 3 fast cuts in 0–3s -> clean, un-bloated gameplay with sharp analytical frame callouts (Odysee’s tech/PC-gamer audience dislikes hyperactive TikTok brain-rot zooms; tone down shake/zoom intensity by 40% on Odysee Long if generating platform-tailored pass, or maintain clean 1.05x–1.15x analytical crops).

Loop / Rewatch Tactic: Technical breakdown replay (1x -> 0.4x slow-mo -> 1x) drives voluntary rewatches.

Caption & Audio Rules: Clean monospace/sans-serif 1–4 word analytical captions (x centered, bottom 8% clear); -14 LUFS, minimalist ambient/retro-synth score.

Metadata & Hashtags:

LBRY Claim URL slug: exact kebab-case keywords (game-name-patch-2-4-bug-breakdown).

Title: Exact-match search phrase first ([Game Name] Patch 2.4 Gameplay & Broken Mechanics Breakdown).

Tags: Max 5 tags (Odysee enforces strict tag caps: always put gaming, gameplay, {game_slug}, {genre}, {topic_angle}).

Thumbnail / CTR Rules: Clean 16:9 1280x720 < 1.5 MB high-res frame with clear title-complementing badge; Odysee search grids display thumbnails smaller, so keep badge font 
≥
110
 pt
≥110 pt
 on 1080p canvas.

Posting Time & Cadence: 14:00–20:00 UTC (EU + US PC-gamer overlap); 1 Long + 1 Short/day (never duplicate upload same claim twice).

Suppression Triggers: Misleading tags (nsfw/crypto/politics tag stuffing on gaming claims), duplicate claim content hashes, >5 tags truncation/rejection.

2.6 Dailymotion (Currently Paused — Playbook + Automated Unpause Criteria)

2026 Reality & Signals: Dailymotion reports 400M monthly users heavily concentrated in Western Europe (FR/DE/UK/ES) & US, offering 70% creator ad-share for Partner-tier channels and far lower competition than YouTube[58][59][60]. However, self-serve non-Partner accounts face API limits (api.dailymotion.com legacy vs partner.api.dailymotion.com)[28], and raw third-party Twitch clip compilations face strict copyright/anti-reupload filters.

Operational Signal Weights:

Search / Tag / Category SEO & Title Relevance: 30%

Views Last Hour / Day Velocity & Completion Rate: 30% (views_last_hour is explicitly exposed in Dailymotion’s trending sort!)[26][27]

Publisher Trust / Partner Status & Originality: 20%[28]

HD/1080p Quality & Metadata Completeness (Lang, Channel, Tags): 15%[61][62]

Playlist & Embed Retention: 5%

Length Sweet Spot: 9m05s–10m30s (Long, 16:9 HD; Dailymotion performs best for concise 3–10 min topical edits and clean gaming highlights rather than 25-min dumps[63]).

Hook, Caption & Audio Rules: Clean 3-cut opening (0–3s); concise language-neutral / universally legible 1–4 word English captions (KO, 0.18s, BUG, 1v4) so FR/DE/UK European audiences understand every beat without friction; -14 LUFS clean audio.

Metadata & Hashtags:

Category/Channel: games (videogames).

Language tag: en (always explicitly set language=en via API[62]).

Tags: 6–8 clean tags (no # symbols in API tags array).

Title: <= 60 chars, clean news/highlight SEO ([Game] Best Plays & Meta Breakdown | [Month Year]).

Thumbnail / CTR Rules: Clean 16:9 1920x1080 high-contrast frame, max 2 words ("BROKEN META"), avoiding noisy American YouTube-face clickbait (European editorial taste prefers cleaner framing).

Posting Time & Cadence: 16:00–19:30 UTC (Western Europe evening prime time[59][63]).

Suppression Triggers: Missing language or channel=games, duplicate video fingerprinting, copyrighted broadcaster music/audio bleeding through gameplay clips, uploading Shorts/9:16 into desktop 16:9 feeds without vertical flagging.

Exact Unpause Criteria for Dailymotion (publish_enabled: true):
Keep upload_enabled.dailymotion = false until ALL 3 gates pass:

Channel has cleared >= 50% average retention on YouTube Long (>= 4m30s AVD) and 0 reused-content warnings over the last 10 consecutive episodes (proves transformative quality clears DM moderation).

Dailymotion Partner/API upload credentials pass automated POST /me/videos smoke check without 401/403 rate/partner lock[28].

Pre-run Dailymotion scraper confirms current topic has views_last_hour >= 50 across top-10 trending games results on api.dailymotion.com (proves active EU demand for the specific title).

3. Machine-Readable Briefing JSON Schema & Deterministic Fail-Closed Gates
3.1 Briefing JSON Schema (schemas/virality-briefing.schema.json)
code
JSON
download
content_copy
expand_more
3.2 Deterministic Pre-Render & Pre-Publish Checklist Gates (Fail-Closed)

Executed by node scripts/gates/verify-pipeline.mjs (never trust LLM self-reporting; hard process.exit(1) on any failure). Maps directly onto the 10 fail-closed gates split across Stage A (Pre-Render) and Stage B (Pre-Publish):

Gate #	Stage	Deterministic Check & Tooling	Exact Pass Threshold (Fail-Closed)
G1	Pre-Render	Evidence & Freshness Audit (JSON Schema + UTC diff + HTTP check)	AJV.validate(briefing) === true; max(now - checked_at_utc) <= 6.0h; >= 2 non-Twitch sources score >= 25; heat_score >= 62.0 (>= 52.0 fallback only if p_saturation <= 7).
G2	Pre-Render	Strict Disjoint & Zero-Repeat Check (Set intersection + VOD interval overlap + 64-bit dHash)	intersect(short_clip_ids, long_clip_ids).length === 0; vod_interval_overlap === 0; intra-video unique_clips === total_clips; pairwise keyframe dHash_hamming_distance >= 12.
G3	Pre-Render	Broadcaster Diversity & Anti-Facecam Verification (Metadata + OpenCV/FFmpeg edge/skin-box heuristic)	distinct_broadcasters >= 10; max_clips_per_broadcaster <= 6; every selected clip has safe_crop_rect removing detected webcam/overlay corner boxes (crop_area_ratio >= 0.65 of frame).
G4	Pre-Render	Anti-Template Diversity Gate (Compare against state/episode-history.json last 5 runs)	Current [lut_id, caption_palette_id, synth_key, hook_cut_pattern_id] differs by at least 3 of 4 attributes from episode[t-1] and at least 2 of 4 from episode[t-2..t-5].
G5	Pre-Render	Caption & Prompt Plan AST Validation (Before ffmpeg runs)	Every cue in Short & Long ASS plans satisfies 1 <= word_count <= 4, 0 profanity/banwords, 0 overlapping timestamps, Short >= 3 cuts inside [0.00, 3.00]s, Long >= 3 cuts inside [0.00, 3.00]s + >= 4 chapter markers.
G6	Pre-Publish	Container, Resolution, FPS & Duration Probe (ffprobe -v error -show_format -show_streams)	Short: 1080x1920, fps >= 59.94 or 30/60, 36.0 <= duration <= 45.0, bitrate >= 6 Mbps.
Long: >= 1920x1080, duration >= 540.0 (<= 900.0 cap), bitrate >= 8 Mbps. Zero frozen-frame runs >= 1.5s (freezedetect=n=0.003:d=1.5 hits === 0).
G7	Pre-Publish	3-Second Hook Scene-Cut Proof (ffmpeg -i video.mp4 -t 3.2 -vf "select='gt(scene,0.28)',showinfo")	Count of detected hard scene transitions inside t <= 3.00s is >= 3 (including t=0 entry + 2 rapid switches or 3 intra-3s cuts).
G8	Pre-Publish	Audio Integrity & Originality Mix (ffmpeg -af loudnorm=print_format=json + ebur128 + silence detect)	-15.5 <= integrated_lufs <= -12.5; true_peak_db <= -1.0; zero dead silence >= 0.8s (silencedetect=n=-45dB:d=0.8 hits === 0); original synth track RMS energy verified (>= -28 dBFS during transitions).
G9	Pre-Publish	Safe-Zone & Watermark / Black-Bar Audit (FFmpeg cropdetect + frame-border OCR/edge check)	black_border_pct <= 1.0% (cropdetect matches exact 1080x1920 / 1920x1080); ASS script PlayRes coordinates fall strictly inside platform safe margins (y in [1080, 1260] for 9:16; [860, 940] for 16:9); zero competing watermark templates detected.
G10	Pre-Publish	Per-Platform Metadata & Publish Safety Check	Every enabled platform payload satisfies exact max_title_chars, hashtag_min <= count <= hashtag_max, 0 banned_tags (#fyp, #foryou, #viral), unique per-platform title string (jaccard_similarity < 0.75 between YT/TikTok/Rumble/Odysee), valid thumbnail < 2 MB, and upload_enabled.dailymotion === false unless unpause flag verified.
4. Per-Run Prompt-Pack Protocol with Top Chatbot Model

Because a weaker local executor might make bad editorial choices, the pipeline sends one strictly typed JSON prompt pack to the top reasoning chatbot model per run, validates its JSON output against a strict schema, and compiles it deterministically into FFmpeg filtergraphs and PCM synth audio.

4.1 Pipeline -> Chatbot Request Payload (prompt-pack-request.json)

Before calling the model, a deterministic Node/FFmpeg pre-analyzer (scripts/analyze-clips.mjs) inspects the 40 downloaded Twitch .mp4 clips using ffmpeg (astats, scenedetect, signalstats, edge-crop heuristics) to produce real timestamp telemetry:

code
JSON
download
content_copy
expand_more
4.2 System + User Prompt Contract

System Prompt:

You are the codered Editorial & Retention Compiler. Output valid raw JSON only matching render-plan-response.schema.json.
Hard Rules:

Select clips exclusively from clip_pool[].clip_id. short_plan.segments and long_plan.chapters[].segments MUST share 0 clip_ids. No clip_id may appear twice in any plan (except forensic slow-mo replay sub-windows inside the SAME single segment block, or the 0–3s hook flash previews referencing clips inside THAT video only).

Zero narration / zero conversational filler. Captions must be 1–4 words of analytical telemetry, stakes, or kinetic emphasis ("0.14s REACTION", "HITBOX MISSED", "CLIP 3: INSANE", "WAIT FOR FRAME 18"), anchored to motion_peak_sec and audio_peak_sec.

Short (37–43s): Must define 3 explicit cuts inside [0.00, 3.00]s (total hook <= 3.0s), at least 1 speed ramp (<= 0.50x slow-mo or >= 1.25x ramp), dynamic zoom/pan keyframes, and an end-to-start visual/caption loop bridge.

Long (600–760s): Must define 3 fast cuts inside [0.00, 3.00]s, a 3.0s–28.0s immediate-stakes opener + roadmap badge, and 4–5 named chapters (120–170s each) with periodic analytical slow-mo highlights and zero dead outro.

Every platform metadata block must obey exact max_title_chars, hashtag_min..max, zero banned tags (#fyp, #foryou), and distinct per-platform phrasing.

4.3 Expected Chatbot Response Schema (render-plan-response.json)
code
JSON
download
content_copy
expand_more
4.4 Deterministic Compiler (Model Response -> FFmpeg + ASS + Synth Audio -> Final Renders)

Once Gate G5 validates render-plan-response.json, scripts/render/compile-episode.mjs executes 5 deterministic stages:

Stage 1 — De-Streamification & Facecam Stripping:

On 9:16 Shorts: crop using safe_gameplay_crop_9_16 (608x1080 centered on gameplay crosshair away from corner facecams) -> scale=1080:1920:flags=lanczos, setsar=1.

On 16:9 Long: if detected_facecam_rect exists, apply delogo / zoomed action crop (crop=iw*0.86:ih*0.86:... pushing facecam outside viewport) OR overlay an opaque Analytical Telemetry Panel (displaying Chapter Progress + Shot/Action Timer + Game Patch Tag) strictly over mask_rect so zero original streamer webcam/HUD branding persists.

Stage 2 — Speed Ramp, Zoom/Pan & Rotated Colour Grade (ffmpeg Filtergraph):

Split each segment into speed sub-intervals via trim + setpts=(PTS-STARTPTS)/{speed} (and matching audio atempo={speed}, chaining atempo=0.5,atempo=0.9 for 0.45x without pitch artifacts).

Apply animated crop zoom (crop=w='iw/(1+0.18*t/dur)':h='ih/(1+0.18*t/dur)':x='...':y='...', then scale=1080:1920:flags=lanczos — smoother and 4x faster than zoompan on 60fps streams!).

Apply lut3d=file=luts/{anti_template.lut_id}.cube + subtle unsharp=5:5:0.7.

Stage 3 — Beat-Timed ASS Captions & Telemetry HUD:

Generate .ass subtitle script (PlayResX: 1080, PlayResY: 1920 for Short; 1920x1080 for Long) applying anti_template.caption_palette_id, bold outline (Outline=5, Shadow=2), scale-pop animation (\t(0,80,\fscx112\fscy112)\t(80,180,\fscx100\fscy100)), strictly locked inside verified safe rectangles (MarginV=620 on 9:16; MarginV=120 on 16:9).

Top safe-zone persistent micro-badge (telemetry_badge) baked via drawbox/ass.

Stage 4 — Original In-Repo Synthesized Score & SFX Engine (scripts/audio/synth-engine.mjs):

Pure Node.js DSP writes raw 48kHz stereo float32 PCM WAV stems directly from synth_bpm and synth_key:

Sub-bass pulse & harmonic pad (detuned saw/triangle + 2-pole low-pass sweep modulated by chapters[].synth_energy).

Procedural SFX bank synthesized mathematically on the fly (whoosh_up = filtered pink noise sweep 200Hz->3kHz; hit_stop_sub = exponentially decaying 95Hz->38Hz sine kick + click transient; forensic_ping = FM bell 1174Hz).

Game Audio Cleanup + Sidechain Mix: Attenuate mid-range chatter band (equalizer=f=1100:t=q:w=1.5:g=-5) while keeping sub-bass & crisp game SFX intact; duck game audio -4 dB under sfx_cues using sidechaincompress; normalize final mix with two-pass loudnorm=I=-14.0:TP=-1.0:LRA=7.0.

Stage 5 — Deterministic Thumbnail Generator (scripts/render/make-thumbs.mjs):

Extract thumbnail_spec.frame_sec via ffmpeg, crop & zoom (1920x1080), apply eq=contrast=1.18:saturation=1.22, composite procedural SVG callout circle/arrow + badge_text_2_4_words (font size 140px, heavy stroke, top-left/center safe away from bottom-right duration pill), and output < 1.8 MB JPEG + separate TikTok/Shorts cover image.

5. Zero-Spend Self-Learning Loop (Weekly Weight & Format Optimizer)
5.1 Free Analytics Collection (scripts/analytics/sync-metrics.mjs)

Runs daily + triggers full weekly optimization every Sunday 02:00 UTC, committing updated weights directly into state/algo-weights.json inside the Git repo:

Platform	Free Data Source Used	Exact Metrics Collected
YouTube Long & Shorts	1) YouTube Data API v3 (videos.list)
2) YouTube Analytics API v2 (reports.query with ids=channel==MINE)
3) YouTube Reporting API v1 (channel_reach_basic_a1 daily bulk CSV — free since Jan 2026!)[64][65]	views, engagedViews[66], estimatedMinutesWatched, averageViewDuration, averageViewPercentage, likes, comments, shares, subscribersGained.
Retention / 3s Hold: Query dimensions=elapsedVideoTimeRatio&metrics=audienceWatchRatio&filters=video=={id} -> linearly interpolate exact retention at t = 3.0s (hold_3s_pct), t = 30.0s, t = 50%.
True CTR: From Reporting API channel_reach_basic_a1 -> video_thumbnail_impressions, video_thumbnail_impressions_ctr[64][65].
TikTok	Public web page JSON (__UNIVERSAL_DATA_FOR_REHYDRATION__) + own link/UTM traffic stats	playCount (at 24h / 72h / 7d), diggCount, commentCount, shareCount, collectCount (saves), share_rate = shares / max(views,1), 200_view_jail_flag (views_48h < 350). (Optional zero-cost boost: auto-ingest TikTok Studio exported CSV if dropped into analytics/imports/ for exact completion % & 3s hold).
Rumble	Public HTML/JSON counters on uploaded video URLs + own traffic stats	views_24h, views_7d, rumbles_up, rumbles_down, comments_count.
Odysee	https://api.odysee.com/file/view_count?claim_id={id} + own traffic stats	views_24h, views_7d, reactions_fire, comments_count, lbc_supports_received.
Dailymotion	https://api.dailymotion.com/video/{id}?fields=views_total,views_last_hour,views_last_day (once unpaused)	views_24h, views_7d, views_last_day[26].
5.2 Weekly Weight-Update Math (Zero Paid Tools)

Every Sunday, evaluate all episodes aged 72h..21d (giving algorithms time to settle). Compute a normalized Episode Success Score (
𝐸
𝑝
,
𝑖
∈
[
0
,
1
]
E
p,i
	​

∈[0,1]
) per platform 
𝑝
p
:

YouTube Long: 
𝐸
yt_long
=
0.30
clip
(
CTR
0.08
)
+
0.35
clip
(
AVP
0.55
)
+
0.20
clip
(
hold_30s
0.75
)
+
0.15
clip
(
ln
⁡
(
1
+
engagedViews
)
ln
⁡
(
1
+
10000
)
)
E
yt_long
	​

=0.30clip(
0.08
CTR
	​

)+0.35clip(
0.55
AVP
	​

)+0.20clip(
0.75
hold_30s
	​

)+0.15clip(
ln(1+10000)
ln(1+engagedViews)
	​

)

YouTube Shorts: 
𝐸
yt_shorts
=
0.35
clip
(
hold_3s
0.80
)
+
0.35
clip
(
AVP
1.05
)
+
0.30
clip
(
ln
⁡
(
1
+
engagedViews
)
ln
⁡
(
1
+
25000
)
)
E
yt_shorts
	​

=0.35clip(
0.80
hold_3s
	​

)+0.35clip(
1.05
AVP
	​

)+0.30clip(
ln(1+25000)
ln(1+engagedViews)
	​

)

TikTok / Rumble / Odysee: 
𝐸
𝑝
=
0.50
clip
(
ln
⁡
(
1
+
views_7d
)
ln
⁡
(
1
+
10000
)
)
+
0.50
clip
(
shares
+
2
⋅
saves
+
comments
max
⁡
(
views_7d
,
1
)
⋅
0.04
)
E
p
	​

=0.50clip(
ln(1+10000)
ln(1+views_7d)
	​

)+0.50clip(
max(views_7d,1)⋅0.04
shares+2⋅saves+comments
	​

)

Updating 3 Weight Vectors (state/algo-weights.json):

Briefing Source Weights (
𝑤
source
=
[
𝑤
twitch
,
𝑤
social
,
𝑤
search
,
𝑤
alt
]
w
source
	​

=[w
twitch
	​

,w
social
	​

,w
search
	​

,w
alt
	​

]
):
For each source 
𝑘
k
, compute Pearson correlation 
𝑟
𝑘
r
k
	​

 between 
𝑆
𝑘
S
k
	​

 at briefing time and weekly mean 
𝐸
ˉ
E
ˉ
 across platforms; update via Exponential Moving Average with bounded floor/ceiling:

𝑤
𝑘
(
𝑡
+
1
)
=
clip
(
𝑤
𝑘
(
𝑡
)
⋅
exp
⁡
(
0.25
⋅
𝑟
𝑘
)
,
0.05
,
0.55
)
∑
𝑗
clip
(
𝑤
𝑗
(
𝑡
)
⋅
exp
⁡
(
0.25
⋅
𝑟
𝑗
)
,
0.05
,
0.55
)
w
k
(t+1)
	​

=
∑
j
	​

clip(w
j
(t)
	​

⋅exp(0.25⋅r
j
	​

),0.05,0.55)
clip(w
k
(t)
	​

⋅exp(0.25⋅r
k
	​

),0.05,0.55)
	​


Archetype & Anti-Template Multi-Armed Bandit (UCB1 / Softmax):
Track success mean 
𝐸
ˉ
(
𝑎
)
E
ˉ
(a)
 and trial count 
𝑛
𝑎
n
a
	​

 for every narrative_angle, short_archetype, long_archetype, lut_id, caption_palette_id, and target_duration_bucket (37–39s vs 40–43s, 9.5–11m vs 11.5–13.5m). Update selection probability weekly via Boltzmann softmax:

𝑃
(
𝑎
)
=
exp
⁡
(
𝐸
ˉ
(
𝑎
)
/
𝜏
)
∑
𝑏
exp
⁡
(
𝐸
ˉ
(
𝑏
)
/
𝜏
)
,
𝜏
=
0.15
(
min 
10
%
 exploration floor per active archetype
)
P(a)=
∑
b
	​

exp(
E
ˉ
(b)/τ)
exp(
E
ˉ
(a)/τ)
	​

,τ=0.15(min 10% exploration floor per active archetype)

Weekly Per-Platform Signal Weight Shift:
If YouTube Long CTR correlates negatively with views while AVD correlates strongly (
𝑟
AVD
−
𝑟
CTR
>
0.25
r
AVD
	​

−r
CTR
	​

>0.25
), shift +0.03 weight from CTR toward AVD (clamped ±0.10 from baseline) inside platform_playbooks for the next week’s prompt-pack.

5.3 Underperformance State Machine (N Consecutive Flops Remediation)

Never delete or replace published videos. Instead, automatically diagnose the exact failure bottleneck and mutate future episodes via deterministic state transitions in state/channel-health.json:

Trigger Condition (
𝑁
N
 Consecutive Uploads on Format/Platform)	Automated Bottleneck Diagnosis	Mandatory Remediation Applied to Next Runs
N = 3: YT Shorts engagedViews < 150 AND hold_3s < 60%	Hook / First-3s Swipe-Away Failure	Switch pipeline_mode = "recovery_remediate". Force hook_cut_pattern_id = "climax_first_3cut", shorten hook cuts from 0.95s to 0.65s (4 micro-cuts inside 2.6s), enlarge hook caption size +20%, start with pure peak action frame (zero fade-in).
N = 3: YT Shorts engagedViews < 100 DESPITE hold_3s >= 70% (or TikTok views_48h < 250 for N = 3)	Classifier Suppression ("Reused / Unoriginal / Aggregator")[1][5]	HARD ANTI-AGGREGATOR ESCALATION: (1) Tighten facecam/HUD crop to full-bleed zoom 1.22x+, (2) enforce max 2 clips per Short in forensic slow-mo breakdown mode (40%+ of runtime spent in 0.45x annotated replay with telemetry box & comparative split-screen), (3) rotate to completely new synth synthesis timbre & caption_palette_id, (4) halve Short cadence to 1 every 48h for 7 days to let channel rolling originality score recover.
N = 3: YT Long impressions < 500 AND CTR < 3.5% (Reporting API channel_reach_basic_a1)	Packaging / Thumbnail / Title Rejection	Force thumbnail_spec mutation: ban dark/busy game screenshots; require split_compare high-contrast frame (brightness +15%), limit badge strictly to 2 bold words, and switch narrative_angle prompt constraint to pure curiosity-gap question titles (<= 48 chars).
N = 3: YT Long CTR >= 5.0% BUT AVD < 32% (< 3.5 min)	Retention Collapse / Mid-Video Fatigue	Reduce Long target duration from 12m to 9m15s–9m55s, force chapter resets every 95s (down from 150s), insert an automatic visual pattern reset (slow-mo callout or scoreboard card) every 14s, and shift synth_energy progression across chapters.
N = 5: Any single platform remains near-zero (< 100 views across 5 consecutive remediated runs)	Format / Account Cooldown Circuit-Breaker	Pause publishing to that specific format/platform (upload_enabled = false) for 7 days (mirroring the current Dailymotion pause) while still collecting Trend Briefings. Run 1 diagnostic test episode after 7 days with max_clip_age_hours <= 18h (ultra-fresh breaking patch/exploit only) + dual-frame split-screen forensic edit; keep paused if test fails < 300 views/72h, permanently shift pipeline budget/focus toward highest-performing healthy platforms (E_p >= 0.45).
language
1
searchenginejournal.com
2
fyreinteractive.co
3
google.com
4
makeviral.ai
5
slidycreator.com
6
blossai.com
7
virlo.ai
8
virlo.ai
9
virlo.ai
10
scrapingbee.com
11
feeder.co
12
wikimedia.org
13
wikimedia.org
14
githubusercontent.com
15
twitch.tv
16
sparkproxy.io
17
apipheny.io
18
stackoverflow.com
19
tiktok.com
20
searchapi.io
21
rumble.com
22
rumble.com
23
stackoverflow.com
24
searxng.org
25
odysee.com
26
stackoverflow.com
27
stackoverflow.com
28
github.com
29
trygoviral.com
30
youtube.com
31
viibeo.com
32
virlo.ai
33
adaptlypost.com
34
aituber.app
35
reaction9.com
36
youtubetoolshub.com
37
outlierkit.com
38
creatorsignal.io
39
notelm.ai
40
hypertube.io
41
medium.com
42
sproutsocial.com
43
virvid.ai
44
viibeo.com
45
inreels.ai
46
allyhub.com
47
posteverywhere.ai
48
thepasha.us
49
sociallyhive.com
50
quantisnow.com
51
rumbletraffic.com
52
streamscharts.com
53
cogniter.com
54
infineural.com
55
odyseewatchdog.com
56
odyseewatchdog.com
57
odyseewatchdog.com
58
ipweb.pro
59
temok.com
60
greenfroglabs.com
61
stackoverflow.com
62
github.com
63
semrush.com
64
github.com
65
google.com
66
google.com
chevron_right
info
TikTok algorithm 2026 "completion rate" "3-second" "hashtags" "Creator Rewards" gaming
"Virlo" gaming trends OR youtube OR tiktok scraper OR API
"Rumble" "gaming" OR "Rumble Shorts" category feed URL rumble.com/browse
"YouTube Shorts" algorithm ranking signals 2025 2026 "engaged views"
"api.dailymotion.com" "videos" fields views_total OR sort visited OR trending
"trends.google.com/trending/rss" OR "virlo.ai/trending" OR "wikimedia.org/api/rest_v1/metrics/pageviews"
"hn.algolia.com/api/v1/search" AND "suggestqueries.google.com/complete/search" youtube
"api.na-backend.odysee.com/api/v1/proxy" "claim_search"
"October 1, 2026" YouTube Shorts "Rene Ritchie" OR "Creator Insider" reused clips recommendation
"YouTube Analytics API" "impressions" OR "impressionsClickThroughRate" OR "engagedViews" 2025 2026
"api.twitch.tv/helix/clips" OR "gql.twitch.tv" clips top games
YouTube Long algorithm ranking signals 2026 CTR AVD satisfaction surveys
"TikTok" "__UNIVERSAL_DATA_FOR_REHYDRATION__" OR "Creative Center" trending hashtags gaming 2026
TikTok algorithm 2025 2026 "unoriginal" OR "reused" gameplay gaming clips ranking signals
"Odysee" OR "LBRY" algorithm ranking trending feed views 2025 2026
"YouTube Reporting API" reach metrics impressions CTR
"TikTok" "unoriginal content" OR "low quality" FYP ineligible gameplay clips 2025 2026
"Dailymotion" algorithm ranking signals video SEO 2025 2026
"lighthouse.odysee.tv/search" OR "api.odysee.com/file/view_count"
YouTube "inauthentic content" OR "reused content" policy 2025 2026 gameplay compilations
"Rumble" algorithm ranking signals views monetization 2025 2026
"Rumble" "Rumble Shorts" OR "leaderboard" OR gaming algorithm tags categories 2025 2026
odysee.com LBRY API "claim_search" order_by trending_group OR effective_amount
chevron_right
info
content_copy
more_vert
thumb_up
thumb_down
8:22 PM
·
2m57.6s
Google AI-Modelle können Fehler machen. Überprüfen Sie daher die Ausgaben.
Use Arrow Up and Arrow Down to select a turn, Enter to jump to it, and Escape to return to the chat.
close
add_circle
key_off
widgets
mic
Run
Ctrl
keyboard_return