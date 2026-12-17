# AI Studio — Gemini 4 Hydrogen: answer to video quality prompt pack, 2026-12-17

A) One-Paragraph Verdict

The 2026-12-17 PUBG slot failed primarily on visual repetition, dead-air pacing, broken packaging, and burst upload cadence: repeating 4 clips 6 times in the Short (33.3% unique frames), shipping 19.25 s static spans and 6.9 s audio lulls in the Long, letting YouTube auto-generate Chinese-text/webcam thumbnails while custom thumbnails were withheld, clipping Long audio to +2.5 dBTP, and firing uploads 0.0-2.7 min apart. For the next run (after the mandatory 240-min same-channel cooldown expires), select queue item #1 (clip-2026-12-17-rob-run; game identity UNVERIFIED pending trend-queue payload) if and only if it passes the 3-criteria pool/action/trend rubric below, and fall back deterministically to the first passing item (clip-2026-12-17-rainbow-six-siege if rob-run and always-on lack pool data) while failing closed if YouTube custom thumbnail upload permission or any visual/audio/anti-duplication gate fails.

B) Numbered Priority List for the Pipeline

PUBG Weakness Impact Ranking (Views & Retention):

Non-Transformative Repetition & Dead Air (Highest Impact): Short 6x repetition of 4 clips (33.3% unique source frames) + Long 19.25 s static spans / mechanical 20 s chapters / 72.7% avg Short active pixels crush 3 s hold (<70%) and trigger duplicate-content suppression.

Broken Packaging & Auto-Generated Thumbnails: Missing custom thumbnails forced Chinese lobby/webcam split-screens on YouTube; 61-char YT Short title, 634-char TikTok wall, and duplicate Rumble/Odysee titles kill CTR (<5%).

Burst Upload Cadence & Zero Deduplication: 0.0-2.7 min same-channel bursts and missing pHash baseline trigger spam throttling and self-cannibalize impressions.

Audio Clipping & Lulls: Long peaked at +2.5 dBTP (48 clipped samples) with 45 lulls up to 6.9 s; Short sat under target at -17.1 LUFS with zero SFX/score.

Missing Retention Mechanics: Zero burned captions, zero story-beat arc, and zero progress counter weaken mid-roll completion and AVD.

Top 3 Mandatory Fixes in Next Render + Banned Pattern:

Fix 1: Distinct-source assembly (>=19 unique clips in Short, >=22 non-overlapping clips/windows in Long), full-bleed 9:16 active framing, zero static spans >1.2 s (Short) / >2.0 s (Long).

Fix 2: Fail-closed custom thumbnail generation (1080x1920 Short, 1280x720 Long, 168x94 legibility pass) + platform-specific ASCII copy within strict character/word bars.

Fix 3: Continuous 5-layer in-repo synthesized audio bed + two-pass -14 LUFS / <= -1.0 dBTP brickwall limiting + hard >=240 min same-channel spacing.

Pattern That Must Never Ship Again: Looping a small clip set 6x in a Short paired with >1.2 s static lobby/webcam frames, burst uploads under 4 h, and auto-generated non-ASCII thumbnails.

Next-Subject Selection Rubric (Q2) & Ordered Pipeline Priorities:

Apply 3-Criteria Rubric to Queue (rob-run -> always-on -> rainbow-six-siege -> fortnite -> overwatch):

Criterion 1 (Pool Viability): >=19 distinct high-motion clips for Short AND >=22 non-overlapping source windows totaling >=555 s for Long, pHash Hamming distance >12 from all prior uploads.

Criterion 2 (Visual Clarity): Active pixels >=88% (Long) / >=90% (Short), zero mandatory webcam/chat clutter inside crop zone, median clip motion high enough to keep static spans <=1.2 s (Short).

Criterion 3 (Trend & Cadence Readiness): Positive 24 h trend signal in trend queue AND >=240 min elapsed since last upload on each target channel.

Default If Data Missing: Pick #1 clip-2026-12-17-rob-run if it passes Criteria 1-3. If rob-run (and always-on, whose subject is also UNVERIFIED) arrives without trend/pool metadata, skip to the first queue subject with verified viable pool data—defaulting to #3 clip-2026-12-17-rainbow-six-siege. If zero subjects pass Criterion 1, abort fail-closed.

Enforce Zero Source Overlap: Lock Short clip IDs/timecodes before assembling Long so Long cannot reuse any frame window used in Short.

Verify YouTube Thumbnail OAuth Scope Pre-Render: Check thumbnails.set permission before starting upload; fail closed on YouTube if withheld (do not fall back to auto-generated frames).

Keep Dailymotion Paused: Generate and store Dailymotion deliverables in artifact bundle; block upload step until appeal clearance flag flips true.

Run Two-Pass Audio + Perceptual Hash Gates Before Upload: Reject any file failing -14 LUFS +/-1, TP <= -1.0 dBTP, 0 clipped samples, 0 lulls >2.5 s, or pHash <= 12.

C) Exact Edit Recipe, Caption Cues, and Sound Design
1. Hook A/B Choice (Strictly ASCII, Zero Speech Claims, Zero Fake Numbers)

Option A (PICK - Default): ZERO MARGIN LEFT (3 words, 16 chars). Selected because it communicates immediate mechanical survival pressure across any genre (rob-run, tactical FPS, battle royale, hero shooter) without fake stats or clickbait slop.

Option B (Test Variant): HOLD THE LINE (3 words, 13 chars). Strong for defensive clutches; weaker for speed/escape runs.

Option C (Test Variant): ONE SECOND LATE (3 words, 15 chars). High urgency for near-misses; misfires if the clip is a clean sweep.

2. Safe-Zone Bounding Boxes & Font Rules (ASS / drawtext)

Short (1080x1920, top 14% y<269 clear, bottom 20% y>1536 clear, right 160 px TikTok column x>920 clear):

Progress Counter Box: x=80, y=288, w=240, h=64. Format: [01/22] updating on every cut. Font: Bold ASCII Sans, 40 px, #FFFFFF on #000000 (alpha=0.80).

Caption Box: x=100, y=1260, w=800, h=220 (1260+220=1480 <= 1536; 100+800=900 <= 920). Font: Bold ASCII Sans, 72 px, uppercase, 3 px black outline + #000000 (alpha=0.85) rounded box.

Long (1920x1080, top 8% y<86 clear, bottom 12% y>950 clear):

Progress Counter Box: x=72, y=88, w=280, h=64. Format: [01/54] updating on every cut. Font: Bold ASCII Sans, 40 px, #FFFFFF on #000000 (alpha=0.80).

Caption Box: x=360, y=800, w=1200, h=130 (800+130=930 <= 950). Font: Bold ASCII Sans, 68 px, uppercase, #FFFFFF on #000000 (alpha=0.85) box.

3. Short Executable Edit Recipe (40.0 s, 120 BPM = 0.5 s/beat, 22 cuts from 22 distinct clips)

Canvas & Grade: Center/action-track full-bleed 1080x1920 crop (setsar=1, zero black bars, zero split-screen). Apply eq=contrast=1.08:saturation=1.14:brightness=0.01,unsharp=5:5:0.6:5:5:0.0.

Speed & Motion Rotation Rule (never repeat identical state on adjacent cuts):

State A: 1.00x + slow push-in (1.00 -> 1.06 zoom).

State B: 1.12x (setpts=PTS/1.12) + lateral pan across 8% crop margin.

State C: 0.94x (setpts=PTS/0.94, impact peak only) + micro settle (1.04 -> 1.00).

State D: 1.06x (setpts=PTS/1.06) + tight 1.02 focal lock.

Cut Map & Beat Grid (0.0 - 40.0 s):

Beat 1 - Hook (0.0 - 3.0 s, 3 cuts x 1.0 s, Clips S01-S03):

0.0-1.0 s [01/22] (State A): Peak climax near-miss/elimination.

1.0-2.0 s [02/22] (State B): Immediate threat entry.

2.0-3.0 s [03/22] (State D): High-speed dodge/counter.

Beat 2 - Context (3.0 - 11.0 s, 4 cuts x 2.0 s, Clips S04-S07):

3.0-5.0 s [04/22] (A), 5.0-7.0 s [05/22] (B), 7.0-9.0 s [06/22] (D), 9.0-11.0 s [07/22] (A). Establish objective & map pressure.

Beat 3 - Escalation (11.0 - 25.0 s, 7 cuts on grid, Clips S08-S14):

11.0-12.5 s [08/22] (1.5 s, B), 12.5-15.0 s [09/22] (2.5 s, C), 15.0-16.5 s [10/22] (1.5 s, D), 16.5-19.0 s [11/22] (2.5 s, A), 19.0-20.5 s [12/22] (1.5 s, B), 20.5-23.0 s [13/22] (2.5 s, C), 23.0-25.0 s [14/22] (2.0 s, D).

Beat 4 - Climax Escalation (25.0 - 36.0 s, 6 cuts, Clips S15-S20):

25.0-26.5 s [15/22] (1.5 s, A), 26.5-28.5 s [16/22] (2.0 s, B), 28.5-30.0 s [17/22] (1.5 s, D), 30.0-32.0 s [18/22] (2.0 s, C), 32.0-34.0 s [19/22] (2.0 s, B), 34.0-36.0 s [20/22] (2.0 s, A).

Beat 5 - Payoff & Loop (36.0 - 40.0 s, 2 cuts, Clips S21-S22):

36.0-38.5 s [21/22] (2.5 s, C): Decisive payoff moment.

38.5-40.0 s [22/22] (1.5 s, B): Motion-matched exit sweep cutting back seamlessly to 0.0 s Frame 0 of Clip S01.

Exact Short Caption Cues (1-4 words, ASCII):

0.0-1.5 s: ZERO MARGIN LEFT

1.5-3.0 s: NO WAY OUT

3.0-6.0 s: THE SETUP

7.0-10.5 s: PRESSURE BUILDS

11.0-14.5 s: CLOSING IN FAST

16.5-20.0 s: WATCH THIS ANGLE

21.5-24.5 s: NO ROOM FOR ERROR

25.0-28.5 s: SECOND WAVE HITS

30.0-33.5 s: LOCKED ON TARGET

34.0-35.8 s: FINAL STAND

36.0-38.5 s: CLEAN FINISH

38.5-40.0 s: RUN IT BACK

4. Long Executable Edit Recipe (576.0 s = 9m 36s, 120 BPM, 54 cuts <= 12.0 s each, >=22 distinct sources)

(Note: To satisfy both Long >= 555 s and max cut <= 12.0 s, cut count MUST be 47-54; see Gate F.)

Canvas & Grade: 1920x1080, setsar=1, same eq + unsharp grade, rotate States A/B/D on body cuts (reserve State C 0.94x only for <1.0 s peak-impact bursts so active motion stays high). Max 8 non-overlapping cuts per source file; 0 source-window overlap with Short.

Cut & Story Act Structure (54 cuts = 576.0 s):

Hook (0.0 - 3.0 s, 3 cuts x 1.0 s, Clips L01-L03): Rapid-fire cold open of three peak late-video moments.

Act I - Context & Opening Pressure (3.0 - 111.0 s, 9 cuts x 12.0 s, Cuts [04/54]-[12/54]): Initial spawns, positioning, first engagements.

Act II - Escalation (111.0 - 327.0 s, 19 cuts: 12 x 12.0 s + 6 x 11.0 s + 1 x 6.0 s? Keep all 8.0-12.0 s: 15 x 12.0 s + 4 x 9.0 s = 216.0 s, Cuts [13/54]-[31/54]): Multi-threat chains, resource pinch, rotations.

Act III - Peak Intensity (327.0 - 519.0 s, 17 cuts: 13 x 11.0 s + 4 x 12.25? No, strict <=12.0 s: 12 x 11.5 s + 5 x 10.8? Keep on 0.5 s beat grid: 10 x 12.0 s + 6 x 10.5 s + 1 x 9.0 s = 120+63+9 = 192.0 s, Cuts [32/54]-[48/54]): Highest action density and close-quarters chains.

Act IV - Payoff & Clean Exit (519.0 - 576.0 s, 6 cuts: 3 x 10.0 s + 3 x 9.0 s = 57.0 s, Cuts [49/54]-[54/54]): Final decisive clutches resolving directly to end frame with zero trailing dead air.

Chapter Title Format (for Rumble / Odysee / Dailymotion Timeline: only; NO timestamps on YouTube Long):
Group 54 cuts into 5 act milestones:

00:00 - Three-Clip Cold Open

00:03 - Opening Drop Pressure

01:51 - Mid-Match Escalation

05:27 - Peak Clash Chains

08:39 - Final Payoff Sequence

Long Burned Caption Cues (1-4 words, ASCII, key beat transitions + hook):

0.0-1.5 s: ZERO MARGIN LEFT

1.5-3.0 s: FIFTY FOUR CUTS

3.0-6.5 s: ACT ONE BEGINS

51.0-54.5 s: FIRST CONTACT

111.0-114.5 s: PRESSURE CLIMBS

219.0-222.5 s: NO SAFE COVER

327.0-330.5 s: PEAK INTENSITY

423.0-426.5 s: ONE HP LEFT (Only if HUD verifies low HP; otherwise use RAZOR THIN EDGE!) -> Use RAZOR THIN EDGE (zero unverified health claims!).

519.0-522.5 s: FINAL ACT

564.0-568.5 s: DECISIVE PAYOFF

572.0-575.5 s: LOCKED IN

5. Fallback Rule When Clip Pool < 24 or Clips < 20 s

Pool 19-23 clips: Short still takes 19-22 distinct clips (0 repeats, 36-40 s). Long extracts non-overlapping action windows (>=15 s source gap between windows, pHash > 12, max 4 windows per file, >=22 distinct windows total).

Clips < 20 s: Trim to highest-motion 8.0-12.0 s windows for Long (1.0-2.5 s for Short). Never slow down below 0.90x to pad time. If total unique non-overlapping Long footage < 555 s, fail closed on Long (publish Short only if Short passes >=19 clips).

Pool < 19 clips: Fail closed (abort both Short and Long; log INSUFFICIENT_POOL and advance queue).

6. Original 5-Layer Sound Design & Mastering (-14 LUFS +/-1, TP <= -1.0 dBTP, 0 clips, 0 lulls >2.5 s)

(100% original in-repo DSP + raw gameplay audio; zero third-party samples, zero narration, zero TTS.)

raw_game_diegetic: Raw game audio, highpass=f=80, sidechain-ducked -4 dB on cut impacts; mix target -16 LUFS.

sub_pulse_bass: In-repo synthesized 55 Hz / 110 Hz muted saw/sine eighth-note pulse at 120 BPM (0.25 s interval, guaranteeing zero silence lull > 0.25 s); mix target -22 LUFS.

perc_clock_grid: In-repo synthesized crisp filtered-noise tick on every 0.5 s beat + soft sub kick on beats 1 & 3; mix target -24 LUFS.

synth_tension_pad: In-repo bandpass-swept harmonic drone (160 Hz - 1.1 kHz, rising cutoff per act) gluing cuts smoothly; mix target -25 LUFS.

cut_accent_sfx: In-repo 200 ms reverse-noise riser into beat + 60->30 Hz sub punch (-9 dBFS transient) at 0.00 s (Hook Impact), every cut in Short, and every 10-12 s / act transition in Long.

Mastering Chain: Sum -> glue compressor (ratio=2.5:1, attack=10ms, release=80ms) -> two-pass loudnorm=I=-14.0:TP=-1.0:LRA=7.0:linear=true -> brickwall limiter (alimiter=limit=0.891:attack=1:release=50) -> post-render ebur128 + astats gate.

D) Full Per-Platform Metadata Matrix

(String-replace tokens: {GAME}, {GAME_TAG}, {CLIP_COUNT}, {HOOK}, {CREATOR}, {ENTRY_PAGE_LINE}. All ASCII. Zero view counts, zero speech/music claims, zero clickbait slop. Enforced length guard: if {GAME} > 19 chars, use {HOOK}="Zero Margin" on YT Short/Long titles.)

Platform	Title	Caption / Description	Tags / Hashtags
YouTube Short	{GAME}: {HOOK} #Shorts (guard <48 chars; e.g. Rainbow Six Siege: Zero Margin Left #Shorts = 43)	{CLIP_COUNT} distinct {GAME} raw gameplay cuts locked to a 120 BPM pace with original in-repo synthesized audio and SFX. Zero commentary, pure mechanical execution from {CREATOR}. Every frame pushes forward with zero repeated clips.

#Shorts #{GAME_TAG} #Gaming #RawGameplay

{ENTRY_PAGE_LINE} (<=500 chars)	4 hashtags (#Shorts, #{GAME_TAG}, #Gaming, #RawGameplay)
YouTube Long	{GAME} Raw Cuts: {HOOK} ({CLIP_COUNT} Clips) (guard 42-58 chars; e.g. 50 chars)	{CLIP_COUNT} non-repeating {GAME} raw gameplay segments cut to a 120 BPM pace with original in-repo synthesized audio and SFX. Sourced from {CREATOR} highlights across four escalation acts with zero dead air and no timestamps.

#{GAME_TAG} #Gaming #RawGameplay #NoCommentary #GameplayEdit #HighTempo

{ENTRY_PAGE_LINE} (<=500 chars, no timestamps)	6 hashtags (#{GAME_TAG}, #Gaming, #RawGameplay, #NoCommentary, #GameplayEdit, #HighTempo)
TikTok	(uses on-screen hook ZERO MARGIN LEFT)	Hook (60-120 chars): {CLIP_COUNT} distinct {GAME} moments, zero repeats, 120 BPM pace. Watch how fast the pressure climbs. (94-104 chars)
Full Caption: {CLIP_COUNT} distinct {GAME} moments, zero repeats, 120 BPM pace. Watch how fast the pressure climbs. #{GAME_TAG} #Gaming #RawGameplay #Clutch	4 hashtags (#{GAME_TAG}, #Gaming, #RawGameplay, #Clutch)
Rumble Short	{GAME} Short Cuts: {HOOK} Across {CLIP_COUNT} Rapid Clips (55-75 chars)	(165 words) This raw {GAME} short-form edit packs {CLIP_COUNT} distinct gameplay moments from {CREATOR} into a continuous 120 BPM sequence with zero repeated clips and zero dead air. Every segment starts inside the action window, cutting strictly between 1.0 and 2.5 seconds across full-bleed vertical framing so the focal target stays clear from the opening frame to the final reset.

Rather than looping a handful of clips, the edit builds through four distinct beats: an immediate three-clip opening hook, rapid positioning context, rising multi-angle pressure, and a clean closing payoff that loops seamlessly back into frame zero. Subtle speed and camera-motion rotation keeps consecutive cuts visually distinct without distracting overlays or static lobby screens.

Audio uses only the raw diegetic gameplay mix paired with an original in-repo synthesized pulse, rhythmic tick grid, tension pad, and beat-locked cut accents, mastered to -14 LUFS with true peaks capped at -1.0 dBTP. Watch the top-left cut counter advance across all {CLIP_COUNT} moments as the pace tightens into the final second.	0 hashtags; 6 tags: {GAME}, raw gameplay, short cuts, {CREATOR}, high tempo, gaming highlights
Rumble Long	{GAME} Full Sequence: {HOOK} Inside {CLIP_COUNT} Action Chapters (55-75 chars)	(187 words) This extended {GAME} compilation sequences {CLIP_COUNT} non-repeating raw gameplay segments from {CREATOR} into a high-tempo 16:9 showcase built without static lobby stalls or audio lulls. Every chapter stays under twelve seconds and transitions on a 120 BPM grid, rotating subtle crop motion and playback cadence so each confrontation reads clearly from start to finish.

Opening with a three-second cold hook pulled from late-session intensity, the sequence steps through early positioning pressure, escalating mid-match engagements, tight-angle clutches, and a decisive final act. All segments are sourced from windows kept strictly separate from our vertical cut, ensuring a fresh viewing path across the full runtime.

Original in-repo synthesized bass pulse, rhythmic percussive ticks, and transient cut accents reinforce the raw diegetic game sound at a steady -14 LUFS with true peaks limited to -1.0 dBTP and zero clipped samples.

Timeline:
00:00 - Three-Clip Cold Open
00:03 - Opening Drop Pressure
01:51 - Mid-Match Escalation
05:27 - Peak Clash Chains
08:39 - Final Payoff Sequence	0 hashtags; 4 tags: {GAME}, raw gameplay, full sequence, {CREATOR}
Odysee Short	{GAME} Fast Cut Reel: {HOOK} Through {CLIP_COUNT} Unique Clips (55-75 chars)	(164 words) Built exclusively from {CLIP_COUNT} unique {GAME} gameplay clips recorded by {CREATOR}, this vertical reel removes every pause between engagements to maintain non-stop forward momentum. Each cut runs on a half-second beat grid in full-bleed 9:16 framing, keeping action centered away from platform interface margins while tracking progression in the top-left corner.

The pacing moves deliberately from a three-cut opening hook into setup context, sustained escalation, and a clean closing strike engineered to loop back into the first frame. Alternating subtle push-ins, lateral pans, and slight tempo shifts keeps every transition crisp while preserving clear target readability throughout the sequence.

Sound design pairs raw in-game transients with an original synthesized sub pulse, rhythmic clock layer, filtered pad, and beat-aligned impact hits generated in-repo. Normalized to -14 LUFS with true peaks held below -1.0 dBTP, the mix stays punchy across mobile speakers and headphones alike with zero commentary and zero repeated source footage.	0 hashtags; 6 tags: {GAME}, vertical gaming, raw cuts, {CREATOR}, gameplay reel, 120 bpm
Odysee Long	{GAME} Extended Run: {HOOK} Over {CLIP_COUNT} Raw Gameplay Cuts (55-75 chars)	(186 words) Across {CLIP_COUNT} distinct {GAME} gameplay cuts contributed by {CREATOR}, this full-length 16:9 edit eliminates dead air, idle menus, and repeated segments in favor of sustained tactical momentum. Every chapter runs twelve seconds or less and advances across four escalating acts while a live cut counter tracks progress in the upper-left corner.

The video opens with three rapid-fire peak clips before settling into early map control, multi-angle pressure chains, and late-round survival plays. Every source window is reserved exclusively for this widescreen release, avoiding any overlap with short-form cuts while keeping visual activity high from the first second to the final resolution.

Sound relies solely on raw game audio reinforced by an in-repo synthesized rhythmic bed, harmonic tension sweep, and cut-impact accents, cleanly mastered to -14 LUFS and capped at -1.0 dBTP with zero clipped samples.

Timeline:
00:00 - Three-Clip Cold Open
00:03 - Opening Drop Pressure
01:51 - Mid-Match Escalation
05:27 - Peak Clash Chains
08:39 - Final Payoff Sequence	0 hashtags; 4 tags: {GAME}, extended gameplay, raw cuts, {CREATOR}
Dailymotion Short (PAUSED)	{GAME} Rapid Reel: {HOOK} Across {CLIP_COUNT} Distinct Moments (55-75 chars)	(170 words, <=3000 chars) Experience {CLIP_COUNT} distinct {GAME} moments from {CREATOR} condensed into one continuous vertical cut with zero repeated clips and zero idle frames. Every transition hits on a 120 BPM tempo inside full-bleed 9:16 framing, locking viewer focus onto the active engagement zone while keeping all screen edges clear for clean playback.

The edit opens with three rapid peak-action cuts inside the first three seconds, then steps through setup, rising threat density, and a sharp closing payoff engineered to loop back into frame zero. Subtle camera pans and slight speed variations differentiate consecutive engagements without cluttering the frame.

Audio blends raw gameplay sound with an original in-repo synthesized pulse, rhythmic grid, atmospheric pad, and transient cut hits mastered to -14 LUFS at -1.0 dBTP true peak ceiling, delivering crisp clarity with zero narration.

#{GAME_TAG} #Gaming #RawGameplay #ShortForm #HighTempo #GameplayCuts	6 hashtags (#{GAME_TAG}, #Gaming, #RawGameplay, #ShortForm, #HighTempo, #GameplayCuts)
Dailymotion Long (PAUSED)	{GAME} Widescreen Edit: {HOOK} With {CLIP_COUNT} Action Cuts (55-75 chars)	(194 words, <=3000 chars) Featuring {CLIP_COUNT} non-overlapping {GAME} gameplay clips from {CREATOR}, this widescreen edit cuts out static downtime to deliver continuous action across four structured acts. Each chapter stays capped at twelve seconds on a 120 BPM pace, pairing crisp color grading and subtle motion shifts with a clean top-left progression counter.

Starting with a three-second cold open of late-round highlights, the timeline moves systematically from early positioning into heavy mid-game pressure, rapid-fire exchanges, and a clean final resolution. None of the source segments overlap with our vertical release, providing an independent long-form viewing experience.

An original in-repo synthesized bass pulse, percussive tick layer, filtered tension pad, and impact accents back the raw gameplay audio at -14 LUFS integrated loudness and -1.0 dBTP max true peak with zero clipping.

Timeline:
00:00 - Three-Clip Cold Open
00:03 - Opening Drop Pressure
01:51 - Mid-Match Escalation
05:27 - Peak Clash Chains
08:39 - Final Payoff Sequence

#{GAME_TAG} #Gaming #RawGameplay #Widescreen #GameplayEdit #NoCommentary	6 hashtags (#{GAME_TAG}, #Gaming, #RawGameplay, #Widescreen, #GameplayEdit, #NoCommentary)
E) Thumbnail Engineering Brief

Global Rules (Short 1080x1920 JPEG <2 MB; Long 1280x720 JPEG <2 MB):

Exactly 2 Focal Elements: (1) One clean, unobstructed primary gameplay action subject (character/crosshair/muzzle flash/objective) + (2) One solid-black-backed ASCII hook text badge. Reject any frame containing webcam boxes, chat overlays, split-screens, lobby menus, or non-ASCII/Chinese HUD text.

Exact Hook Text: ZERO MARGIN (2 words, 11 chars ASCII — fits larger glyph sizes and remains crisper at 168x94 than 3 words).

Colour Treatment: Crop tightly around action peak -> contrast +18%, saturation +22%, gamma 1.04, subtle dark radial vignette (-15% edge luminance) so subject edge separation pops.

Contrast Target: #FFFFFF or #FFE600 bold uppercase Sans (Montserrat Black / Liberation Sans Bold) inside #000000 (opacity 0.96) box with 16 px padding and 4 px #FF2E2E left/bottom accent bar (>=17.4:1 contrast, beating >=7:1).

Layout Geometry:

Long (1280x720): Subject placed Right (x=600..1240, y=40..680) aiming/facing Left toward text. Hook text badge placed Left (x=64, y=180..540, max width 520 px) at 136-144 px (>=90 pt), letter-spacing +4 px. At 168x94 downscale, glyph height is 18.8 px (>18 px readability floor).

Short (1080x1920): Subject placed Upper-Center (x=90..990, y=310..1080), clear of top 14%. Hook text badge placed Lower-Center (x=90..990, y=1120..1460), clear of bottom 20%, at 156 px (>=90 pt).

168x94 Legibility Gate (Mandatory Pre-Upload Check): Downscale final JPEG with Lanczos to 168x94; verify text box occupies >=22% canvas height, contrast >=7:1, and automated OCR reads ZERO MARGIN (or test variant) cleanly. Reject if OCR fails.

3-Variant Test Plan:

Variant A (Control): ZERO MARGIN (#FFFFFF on #000000 + #FF2E2E stripe), exact peak-action frame (t_peak).

Variant B (High-Alert Yellow): FINAL SECOND (#FFE600 on #000000), t_peak - 0.4 s near-miss tension frame.

Variant C (Tight Crosshair Crop): NO WAY OUT (#FFFFFF on #000000), 1.35x tighter zoom on primary target/action focal point.

Evaluate 48 h YouTube CTR (>=5%); lock top-performing layout template per {GAME}.

F) Gate Decisions
Gate Threshold	Decision	Exact Replacement / Engineering Rule
Active pixels >= 95%	CHANGE	Short >= 90%, Long >= 88%. Dark interiors, tactical smoke, and sniper ADS shadows in games like Rainbow Six Siege naturally sit at 88-93% active pixels; 95% causes false rejections on great gameplay.
-14 LUFS +/- 1	APPROVE	Keep -15.0 to -13.0 LUFS integrated.
TP <= -1.0 dBTP	APPROVE	Keep <= -1.0 dBTP and 0 clipped samples.
Lulls <= 2.5 s	APPROVE	Keep <= 2.5 s; continuous sub_pulse_bass guarantees <0.25 s.
Static spans <= 1.2 s	CHANGE	Short <= 1.2 s, Long <= 2.0 s. Holding a tight angle for 1.5 s before a flick shot is valid tension in Longs; keep 1.2 s strict on Shorts.
Long cut <= 12 s	APPROVE (Math Fix)	Keep <= 12.0 s, and change pipeline Long cut count floor from 30 to 47 (47-54 cuts) because 30 x 12 s = 360 s, which cannot reach >= 555 s.
Short cut <= 3.5 s	APPROVE	Keep <= 3.5 s (recipe targets 1.0-2.5 s).
Unique internal clips >= 40%	APPROVE (Tighten Short)	Keep >= 40% (>= 22/54) for Long; enforce >= 85% (19+ distinct clips) for Short.
pHash distance > 12	APPROVE	Keep > 12 Hamming bits across 8 sampled keyframes vs all published uploads.
4 h spacing (240 min)	APPROVE	Keep hard >= 240 min same-channel minimum gap.
48 h telemetry (70% 3s hold, 45% AVD, 5% CTR)	CHANGE	Gate on sample size >= 1000 impressions. Below 1000 impressions, use early-stage stop-loss (65% 3s hold / 35% Long AVD / 4.0% CTR) so small-sample algorithmic noise does not stall the charity engine.
Thumbnail text >= 90 pt, contrast >= 7:1	APPROVE	Enforce pixel floors (>= 136 px Long, >= 156 px Short), >= 7:1 contrast, and automated 168x94 OCR pass.
G) Next-Prompt Data Schema

Provide this compact JSON payload before the next render so hooks, titles, and thumbnails are selected with zero guesswork:

code
JSON
download
content_copy
expand_more
H) Open Risks and Questions for the Master

YouTube Custom Thumbnail API Permission (CRITICAL BLOCKER): On the 2026-12-17 PUBG slot, custom thumbnails were withheld due to API permission, causing YouTube to display Chinese-lobby/webcam auto-thumbnails. Under Permanent Law 4, if yt_custom_thumb_allowed == false, YouTube uploads MUST fail closed and halt. Has the Google Cloud OAuth scope / verified channel phone status for thumbnails.set been restored?

Unverified Queue Slugs (rob-run & always-on): Queue items #1 (clip-2026-12-17-rob-run) and #2 (clip-2026-12-17-always-on) lack game titles and source clip stats (UNVERIFIED). Confirm whether both should map to real trend-queue subjects before render or auto-skip to #3 (rainbow-six-siege).

Pipeline Cut-Count vs Duration Conflict (30-54 vs >=555 s): Confirm that Long cut minimum is raised from 30 to 47 (47-54 cuts) so <=12 s max cut length can mathematically reach >=555 s.

{ENTRY_PAGE_LINE} String & Length Check: Confirm the exact literal {ENTRY_PAGE_LINE} string injected into YouTube Short/Long descriptions so total description length remains <=500 characters.

Dailymotion Appeal Status: Confirm whether Dailymotion remains paused for the upcoming 5-run cycle.

edit
content_copy
more_vert
thumb_up
thumb_down
6:47 PM
·
1m54.9s
Google AI-Modelle können Fehler machen. Überprüfen Sie daher die Ausgaben.
info

Enable URL Context

close
You provided URL(s), but the URL Context tool is required to access their content. Please enable the URL Context tool and try your request again.
Enable URL Context
Use Arrow Up and Arrow Down to select a turn, Enter to jump to it, and Escape to return to the chat.
close
add_circle
key_off
widgets
mic
Run
Ctrl
keyboard_return