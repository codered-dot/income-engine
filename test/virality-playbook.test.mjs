import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  loadViralityPlaybooks,
  sweetSpot,
  validatePlatformCopy,
  selectPlatformTopics,
  dispatchPlatforms,
  checkEpisodePlaybook,
  antiTemplateTupleHash,
  validateAntiTemplateRotation,
  selectAntiTemplateFingerprint,
  PLATFORM_KEYS,
} from "../loop/virality-playbook.mjs";

const playbooks = loadViralityPlaybooks();

test("playbook JSON encodes all six platforms, Q3/Q4/Q6/Q9/Q10/Q12 answers and no open_questions", () => {
  assert.deepEqual(Object.keys(playbooks.platforms), PLATFORM_KEYS);
  assert.equal("open_questions" in playbooks, false);
  assert.deepEqual(playbooks.global.banned_tags, ["#fyp", "#foryou", "#viral"]);
  assert.deepEqual(sweetSpot("youtube_shorts", "short", playbooks), { min_seconds: 37, max_seconds: 43 });
  assert.deepEqual(sweetSpot("youtube_long", "long", playbooks), { min_seconds: 615, max_seconds: 765 });
  assert.deepEqual(sweetSpot("tiktok", "short", playbooks), { min_seconds: 36, max_seconds: 42 });
  assert.deepEqual(sweetSpot("rumble", "short", playbooks), { min_seconds: 36, max_seconds: 45 });
  assert.deepEqual(sweetSpot("rumble", "long", playbooks), { min_seconds: 570, max_seconds: 720 });
  assert.deepEqual(sweetSpot("odysee", "long", playbooks), { min_seconds: 545, max_seconds: 690 });
  assert.deepEqual(sweetSpot("dailymotion", "long", playbooks), { min_seconds: 545, max_seconds: 630 });
  assert.equal(playbooks.platforms.dailymotion.paused, true);
  assert.equal(playbooks.platforms.dailymotion.upload_enabled, false);
  assert.equal(playbooks.platforms.dailymotion.unpause_criteria.length, 3);
  assert.equal(playbooks.platforms.youtube_long.signal_weights_percent.ctr_x_first_30s_hold, 30);
  assert.equal(playbooks.platforms.tiktok.metadata.hashtags.min, 4);
  assert.equal(playbooks.platforms.tiktok.metadata.hashtags.max, 5);
  assert.equal(playbooks.platforms.youtube_long.hook.mini_payoff_by_s, 22);
  assert.equal(playbooks.platforms.youtube_long.thumbnail.clean_corner.x_gt, 1580);
  assert.equal(playbooks.platforms.odysee.lbc.bid_minimum_lbc_from_earned_rewards_only, 0.001);
  for (const p of PLATFORM_KEYS) assert.ok(Array.isArray(playbooks.platforms[p].suppression_triggers));
  // Q3 exact vocabularies + rotation
  const allowed = playbooks.anti_template.allowed_values;
  assert.deepEqual(Object.keys(allowed.lut_id), ["teal_amber_crisp", "cyber_slate_punch", "high_contrast_cobalt", "warm_arcade_grade", "neutral_hdr_sharp"]);
  assert.deepEqual(Object.keys(allowed.caption_palette_id), ["white_cyan_impact", "yellow_red_alert", "lime_white_tactical", "ice_gold_clean", "coral_cream_sharp"]);
  assert.deepEqual(Object.keys(allowed.synth_key), ["C_minor", "D_minor", "E_minor", "F_minor", "G_minor", "A_minor"]);
  assert.deepEqual(allowed.synth_bpm_allowed, [114, 120, 126, 132, 138, 144]);
  assert.deepEqual(Object.keys(allowed.hook_cut_pattern_id), ["climax_first_3cut", "countdown_flash_3cut", "split_compare_3cut", "zoom_forensic_3cut", "escalating_rush_3cut"]);
  assert.match(playbooks.anti_template.rotation_rule.vs_t_minus_1, />= 3 of 4/);
  assert.match(playbooks.anti_template.rotation_rule.vs_t_minus_2_to_5, />= 2 of 4/);
  assert.match(playbooks.anti_template.rotation_rule.exact_tuple_cooldown, /last 10 episodes/);
  // Q4 unified limits
  assert.deepEqual(playbooks.global.metadata_limits.youtube_shorts, { title_min: 28, title_max: 50, title_max_hashtags: 1, desc_max: 1200, hashtag_min: 3, hashtag_max: 4, tag_min: 5, tag_max: 10, chapters_required: false });
  assert.deepEqual(playbooks.global.metadata_limits.youtube_long, { title_min: 48, title_max: 58, title_max_hashtags: 0, desc_first_2_lines_max: 150, desc_max: 4800, hashtag_min: 0, hashtag_max: 2, tags_chars_min: 350, tags_chars_max: 450, chapters_required: true });
  assert.equal(playbooks.global.metadata_limits.tiktok.desc_max, 2200);
  assert.equal(playbooks.global.metadata_limits.rumble.category, "Gaming");
  assert.equal(playbooks.global.metadata_limits.rumble.licensing, "non_exclusive");
  assert.deepEqual(playbooks.global.metadata_limits.odysee.required_tags, ["gaming", "gameplay", "{game_slug}", "{genre}", "{topic_angle}"]);
  assert.equal(playbooks.global.metadata_limits.dailymotion.channel, "videogames");
  // Q6 / Q9 / Q10 / Q12
  assert.equal(playbooks.global.long_duration.canonical_long_duration_s, 576);
  assert.deepEqual(playbooks.global.long_duration.accepted_range_s, [574, 578]);
  assert.equal(playbooks.global.long_duration.weekly_bandit_stretch_duration_s.target_s, 618);
  assert.equal(playbooks.global.operating_model.operating_model, "hybrid_platform_gated_master");
  assert.equal(playbooks.global.operating_model.per_platform_subject_gating.primary_platforms_floor.youtube_shorts, 52);
  assert.equal(playbooks.global.operating_model.per_platform_subject_gating.alt_platforms_floor.odysee, 32);
  assert.equal(playbooks.global.caption_safe_zones_q6.short_9_16.caption_box_px.y_min, 1120);
  assert.equal(playbooks.global.caption_safe_zones_q6.short_9_16.caption_box_px.y_max, 1280);
  assert.equal(playbooks.global.caption_safe_zones_q6.short_9_16.ass_style_margins.MarginR, 200);
  assert.equal(playbooks.global.caption_safe_zones_q6.long_16_9.ass_style_margins.FontSize, 60);
  assert.deepEqual(playbooks.global.g9_updated_bounds, { short_y_allowed_band: [1080, 1320], short_x_allowed_band: [70, 890], long_y_allowed_band: [840, 975], long_x_allowed_band: [160, 1760] });
  assert.equal(playbooks.global.loops_parameter_per_platform.tiktok.loop_bridge_window_s, 0.55);
  assert.equal(playbooks.global.loops_parameter_per_platform.rumble_short.end_to_start_audio_crossfade_ms, 150);
  assert.equal(playbooks.global.long_zoom_shake.shared_canonical_long_master.end_zoom, 1.12);
  assert.equal(playbooks.global.long_zoom_shake.shared_canonical_long_master.shake_amplitude_px, 0);
  assert.deepEqual(playbooks.global.long_zoom_shake.odysee_dedicated_override_if_enabled.effective_zoom_range, [1.0, 1.072]);
  assert.equal(playbooks.global.topic_acceptance.max_clips_per_broadcaster, 11);
  assert.equal(playbooks.global.topic_acceptance.broadcasters_min, 12);
  assert.equal(playbooks.global.topic_acceptance.dhash_hamming_min, 8);
});

test("banned tags are rejected for every platform", () => {
  const tiktok = { caption_hook: "x".repeat(70), hashtags: ["#gaming", "#fps", "#clutch", "#fyp"] };
  const r = validatePlatformCopy("tiktok", "short", tiktok, {}, playbooks);
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.includes("#fyp")));

  const yt = { title: "ROB RUN: Zero Margin Left #Shorts", hashtags: ["#Shorts", "#Gaming", "#foryou"], tags: ["gaming", "rob run", "fps", "clutch", "gameplay"] };
  const y = validatePlatformCopy("youtube_shorts", "short", yt, {}, playbooks);
  assert.equal(y.ok, false);
  assert.ok(y.failures.some((f) => f.includes("#foryou")));
  const ytBanned = validatePlatformCopy("youtube_shorts", "short", { title: "ROB RUN: Zero Margin Left #Shorts", hashtags: ["#Shorts", "#Gaming", "#RobRun"], tags: ["gaming", "rob run", "fps", "clutch", "gameplay"] }, {}, playbooks);
  assert.equal(ytBanned.ok, true, ytBanned.failures.join("; "));
});

test("YouTube Shorts Q4 title, hashtags, tags, cues and thumbnail limits", () => {
  const good = {
    title: "ROB RUN: Zero Margin #Shorts",
    description: "22 raw ROB RUN cuts with zero repeats.",
    hashtags: ["#Shorts", "#RobRun", "#Gaming"],
    tags: ["rob run", "raw gameplay", "shorts", "fps", "clutch"],
    cues: [{ text: "WAIT FOR THIS", start: 0, end: 1, y: 1200 }],
    thumbnail: { bytes: 180000, badge_text: "ZERO MARGIN" },
  };
  const ok = validatePlatformCopy("youtube_shorts", "short", good, {}, playbooks);
  assert.equal(ok.ok, true, ok.failures.join("; "));

  const longTitle = validatePlatformCopy("youtube_shorts", "short", { ...good, title: "x".repeat(51) }, {}, playbooks);
  assert.equal(longTitle.ok, false);
  assert.ok(longTitle.failures.some((f) => f.includes("title 51 chars outside 28-50")));

  const twoTitleTags = validatePlatformCopy("youtube_shorts", "short", { ...good, title: "ROB RUN: Zero Margin Left #Gaming #Shorts" }, {}, playbooks);
  assert.equal(twoTitleTags.ok, false);
  assert.ok(twoTitleTags.failures.some((f) => f.includes("title has 2 hashtags")));

  const otherTitleTag = validatePlatformCopy("youtube_shorts", "short", { ...good, title: "ROB RUN: Zero Margin Left #Shorts", tags: good.tags, hashtags: good.hashtags }, {}, playbooks);
  assert.equal(otherTitleTag.ok, true);
  const tagInside = validatePlatformCopy("youtube_shorts", "short", { ...good, title: "ROB RUN: Zero Margin #Gaming" }, {}, playbooks);
  assert.equal(tagInside.ok, false);
  assert.ok(tagInside.failures.some((f) => f.includes("only allowed as optional #Shorts")));

  const badCue = validatePlatformCopy("youtube_shorts", "short", { ...good, cues: [{ text: "THIS CAPTION HAS SIX WORDS HERE", start: 0, end: 1, y: 1200 }] }, {}, playbooks);
  assert.equal(badCue.ok, false);
  assert.ok(badCue.failures.some((f) => f.includes("outside 1-4")));

  const badBand = validatePlatformCopy("youtube_shorts", "short", { ...good, cues: [{ text: "ZERO MARGIN", start: 0, end: 1, y: 1500 }] }, {}, playbooks);
  assert.equal(badBand.ok, false);
  assert.ok(badBand.failures.some((f) => f.includes("outside 1120-1280")));

  const badThumb = validatePlatformCopy("youtube_shorts", "short", { ...good, thumbnail: { bytes: 2100000, badge_text: "ZERO MARGIN" } }, {}, playbooks);
  assert.equal(badThumb.ok, false);
  assert.ok(badThumb.failures.some((f) => f.includes("> 2000000")));
});

test("YouTube Long Q4 title, description, chapters, attribution, tags and thumbnail rules", () => {
  const title = "How Patch 2.4 Broke ROB RUN Ranked (Frame Proof)";
  assert.ok(title.length >= 48 && title.length <= 58, `fixture title length ${title.length}`);
  const desc = "Short search intent first line.\nSecond line mission note.\n\n00:00 Act 1\n02:10 Act 2\n04:20 Act 3\n06:30 Act 4\n08:39 Act 5\n\nCC BY-SA 4.0 clip attribution: ROB RUN broadcasters\n\n#RobRun #Gaming";
  const tags = Array.from({ length: 12 }, (_, i) => `rob run gameplay modifier ${String(i).padStart(2, "0")} frame`);
  const tagChars = tags.join(",").length;
  assert.ok(tagChars >= 350 && tagChars <= 450, `fixture tags chars ${tagChars}`);
  const good = {
    title,
    description: desc,
    hashtags: ["#RobRun", "#Gaming"],
    tags,
    thumbnail: { bytes: 900000, width: 1920, height: 1080, badge_text: "PATCH BROKEN?" },
  };
  const ok = validatePlatformCopy("youtube_long", "long", good, {}, playbooks);
  assert.equal(ok.ok, true, ok.failures.join("; "));

  const shortTitle = validatePlatformCopy("youtube_long", "long", { ...good, title: "Too short title" }, {}, playbooks);
  assert.equal(shortTitle.ok, false);
  assert.ok(shortTitle.failures.some((f) => f.includes("outside 48-58")));

  const noStamps = validatePlatformCopy("youtube_long", "long", { ...good, description: "Line one.\nLine two.\nCC BY-SA 4.0 attribution\n#RobRun #Gaming" }, {}, playbooks);
  assert.equal(noStamps.ok, false);
  assert.ok(noStamps.failures.some((f) => f.includes("chapter timestamps")));

  const noAttribution = validatePlatformCopy("youtube_long", "long", { ...good, description: "Line one.\nLine two.\n00:00 A\n02:10 B\n04:20 C\n06:30 D\n08:39 E\n#RobRun #Gaming" }, {}, playbooks);
  assert.equal(noAttribution.ok, false);
  assert.ok(noAttribution.failures.some((f) => f.includes("CC BY-SA 4.0")));

  const badTags = validatePlatformCopy("youtube_long", "long", { ...good, tags: tags.slice(0, 5) }, {}, playbooks);
  assert.equal(badTags.ok, false);
  assert.ok(badTags.failures.some((f) => f.includes("tags 5 outside 10-16")));

  const badCorner = validatePlatformCopy("youtube_long", "long", { ...good, thumbnail: { ...good.thumbnail, focal_in_corner: true } }, {}, playbooks);
  assert.equal(badCorner.ok, false);
  assert.ok(badCorner.failures.some((f) => f.includes("protected bottom-right")));
});

test("TikTok Q4 caption and hashtag count rules", () => {
  const good = {
    caption_hook: "How ROB RUN pros survive 1hp clutch moments in the new patch today",
    hashtags: ["#gaming", "#robrun", "#fpsmechanics", "#patchbug", "#clutch"],
    thumbnail: { badge_text: "ONE HP CLUTCH" },
  };
  assert.ok(good.caption_hook.length >= 40 && good.caption_hook.length <= 120);
  const ok = validatePlatformCopy("tiktok", "short", good, {}, playbooks);
  assert.equal(ok.ok, true, ok.failures.join("; "));

  const shortCaption = validatePlatformCopy("tiktok", "short", { ...good, caption_hook: "too short" }, {}, playbooks);
  assert.equal(shortCaption.ok, false);
  assert.ok(shortCaption.failures.some((f) => f.includes("outside 40-120")));

  const sixTags = validatePlatformCopy("tiktok", "short", { ...good, hashtags: ["#a", "#b", "#c", "#d", "#e", "#f"] }, {}, playbooks);
  assert.equal(sixTags.ok, false);
  assert.ok(sixTags.failures.some((f) => f.includes("outside 4-5")));

  const foryoupage = validatePlatformCopy("tiktok", "short", { ...good, hashtags: ["#gaming", "#robrun", "#foryoupage", "#clutch"] }, {}, playbooks);
  assert.equal(foryoupage.ok, false);
  assert.ok(foryoupage.failures.some((f) => f.includes("#foryoupage")));
});

test("Rumble and Odysee Q4 tag/title rules", () => {
  const rumble = validatePlatformCopy("rumble", "short", { title: "ROB RUN Short Cuts: Zero Margin Left", tags: ["ROB RUN", "raw gameplay", "high tempo", "clips"], category: "Gaming", licensing: "non_exclusive" }, {}, playbooks);
  assert.equal(rumble.ok, true, rumble.failures.join("; "));
  const rumbleLong = validatePlatformCopy("rumble", "short", { title: "x".repeat(66), tags: ["a", "b", "c", "d"] }, {}, playbooks);
  assert.equal(rumbleLong.ok, false);
  assert.ok(rumbleLong.failures.some((f) => f.includes("title 66 chars outside 30-65")));
  const rumbleTags = validatePlatformCopy("rumble", "short", { title: "ROB RUN Short Cuts", tags: ["a", "b", "c"] }, {}, playbooks);
  assert.equal(rumbleTags.ok, false);
  assert.ok(rumbleTags.failures.some((f) => f.includes("outside 4-5")));
  const rumbleLic = validatePlatformCopy("rumble", "long", { title: "ROB RUN Long Cuts Zero Margin Here", tags: ["a", "b", "c", "d"], licensing: "exclusive" }, {}, playbooks);
  assert.equal(rumbleLic.ok, false);
  assert.ok(rumbleLic.failures.some((f) => f.includes("non_exclusive")));

  const odysee = validatePlatformCopy("odysee", "short", { title: "ROB RUN Gameplay Breakdown For Ranked Clutches", tags: ["gaming", "gameplay", "rob-run", "esports", "clutch"] }, {}, playbooks);
  assert.equal(odysee.ok, true, odysee.failures.join("; "));
  const tooMany = validatePlatformCopy("odysee", "short", { title: "ROB RUN Gameplay Breakdown For Ranked Clutches", tags: ["gaming", "gameplay", "rob-run", "fps", "clutch", "extra"] }, {}, playbooks);
  assert.equal(tooMany.ok, false);
  assert.ok(tooMany.failures.some((f) => f.includes("outside 5-5")));
  const missingRequired = validatePlatformCopy("odysee", "short", { title: "ROB RUN Gameplay Breakdown For Ranked Clutches", tags: ["esports", "shooter", "rob-run", "fps", "clutch"] }, {}, playbooks);
  assert.equal(missingRequired.ok, false);
  assert.ok(missingRequired.failures.some((f) => f.includes("missing required gaming")));
  const badSlug = validatePlatformCopy("odysee", "short", { title: "ROB RUN Gameplay Breakdown For Ranked Clutches", tags: ["gaming", "gameplay", "rob-run", "fps", "clutch"], claim_slug: "Bad Slug!" }, {}, playbooks);
  assert.equal(badSlug.ok, false);
  assert.ok(badSlug.failures.some((f) => f.includes("claim_slug")));
});

test("Dailymotion Q4 pause, title, tags, hashtags, language and channel rules", () => {
  const good = {
    title: "ROB RUN Best Plays & Meta Breakdown | December 2026",
    tags: ["gaming", "rob run", "gameplay", "fps", "clutch", "highlights"],
    hashtags: ["#rob", "#run", "#gaming", "#fps", "#clutch", "#highlights"],
    language: "en",
    channel: "videogames",
  };
  assert.ok(good.title.length <= 60);
  const ok = validatePlatformCopy("dailymotion", "long", good, { language: "en", channel: "videogames", uploadEnabled: false }, playbooks);
  assert.equal(ok.ok, true, ok.failures.join("; "));
  const upload = validatePlatformCopy("dailymotion", "long", good, { language: "en", channel: "videogames", uploadEnabled: true }, playbooks);
  assert.equal(upload.ok, false);
  assert.ok(upload.failures.some((f) => f.includes("paused")));
  const lang = validatePlatformCopy("dailymotion", "long", { ...good, language: "de" }, { language: "de", channel: "videogames" }, playbooks);
  assert.equal(lang.ok, false);
  assert.ok(lang.failures.some((f) => f.includes("need en")));
  const tags = validatePlatformCopy("dailymotion", "long", { ...good, tags: ["a", "b", "c", "d", "e"] }, { language: "en", channel: "videogames" }, playbooks);
  assert.equal(tags.ok, false);
  assert.ok(tags.failures.some((f) => f.includes("need exactly 6")));
  const longTitle = validatePlatformCopy("dailymotion", "long", { ...good, title: "x".repeat(61) }, { language: "en", channel: "videogames" }, playbooks);
  assert.equal(longTitle.ok, false);
  assert.ok(longTitle.failures.some((f) => f.includes("outside 42-60")));
  const wrongChannel = validatePlatformCopy("dailymotion", "long", good, { language: "en", channel: "games" }, playbooks);
  assert.equal(wrongChannel.ok, false);
  assert.ok(wrongChannel.failures.some((f) => f.includes("need videogames")));
});

test("cross-platform Jaccard uniqueness rejects near-identical titles", () => {
  const copy = { title: "ROB RUN Zero Margin Clutch Today", tags: ["ROB RUN", "raw gameplay", "high tempo", "clips"] };
  const r = validatePlatformCopy("rumble", "short", copy, {
    comparisonTitles: { tiktok: "ROB RUN Zero Margin Clutch Today" },
  }, playbooks);
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.includes("Jaccard")));

  const distinct = validatePlatformCopy("rumble", "short", copy, {
    comparisonTitles: { tiktok: "Completely Different Hook About Patch 2.4 Frame Trap" },
  }, playbooks);
  assert.equal(distinct.ok, true, distinct.failures.join("; "));
});

test("Q3 anti-template tuple hash and rotation rule", () => {
  const fp = { lut_id: "high_contrast_cobalt", caption_palette_id: "white_cyan_impact", synth_key: "F_minor", synth_bpm: 132, hook_cut_pattern_id: "countdown_flash_3cut" };
  assert.equal(antiTemplateTupleHash(fp), antiTemplateTupleHash({ ...fp }));
  const hash = antiTemplateTupleHash(fp);
  const first = selectAntiTemplateFingerprint([], { seed: "ep-1", playbooks });
  assert.match(first.tuple_hash, /^[a-f0-9]{64}$/);
  assert.equal(first.tuple_hash, antiTemplateTupleHash(first));
  const second = selectAntiTemplateFingerprint([{ published_at_utc: "2026-12-17T20:20:00Z", anti_template_fingerprint: first }], { seed: "ep-2", playbooks });
  const check = validateAntiTemplateRotation(second, [{ published_at_utc: "2026-12-17T20:20:00Z", anti_template_fingerprint: first }], playbooks);
  assert.equal(check.ok, true, check.failures.join("; "));
  assert.ok(check.diff_last >= 3);
  assert.ok(Math.abs(second.synth_bpm - first.synth_bpm) >= 6);
  const history = [
    { published_at_utc: "2026-12-17T20:20:00Z", anti_template_fingerprint: { ...fp, tuple_hash: hash } },
  ];
  const bad = validateAntiTemplateRotation({ ...fp, synth_bpm: 126, tuple_hash: antiTemplateTupleHash({ ...fp, synth_bpm: 126 }) }, history, playbooks);
  assert.equal(bad.ok, false);
  assert.match(bad.failures.join("; "), /differs in 0\/4 attributes from t-1/);
});

test("Q10 hybrid dispatch publishes only platforms whose heat passes floor and upload_enabled", () => {
  const briefs = {
    youtube_shorts: { heat_score: 60, upload_enabled: true },
    youtube_long: { heat_score: 51.9, upload_enabled: true },
    tiktok: { heat_score: 52, upload_enabled: true },
    rumble: { heat_score: 35, upload_enabled: true },
    odysee: { heat_score: 31.9, upload_enabled: true },
    dailymotion: { heat_score: 80, upload_enabled: true },
  };
  const d = dispatchPlatforms(briefs, { youtube_shorts: true, youtube_long: true, tiktok: true, rumble: true, odysee: true, dailymotion: false }, playbooks);
  assert.equal(d.ok, true);
  assert.deepEqual(d.enabled_target_platforms.sort(), ["rumble", "tiktok", "youtube_shorts"]);
  assert.equal(d.skip_publish.youtube_long.reason, "SKIP_NO_PLATFORM_TREND");
  assert.equal(d.skip_publish.odysee.reason, "SKIP_NO_PLATFORM_TREND");
  assert.equal(d.skip_publish.dailymotion.skip_publish, true);
});

test("selectPlatformTopics picks from each platform own evidence and honors hybrid Q10 dispatch", () => {
  const candidate = (topic, heat, category, extra = {}) => ({
    topic,
    heat_score: heat,
    category,
    source: "google-trends",
    evidence_url: `https://example.test/${encodeURIComponent(topic)}`,
    checked_at_utc: "2026-12-17T19:00:00Z",
    eligible: true,
    ...extra,
  });
  const platforms = {};
  for (const p of PLATFORM_KEYS) {
    platforms[p] = {
      candidates: [
        candidate(`${p} non-gaming leader`, 80, "news"),
        candidate(`${p} gaming second`, 70, "gaming"),
      ],
    };
  }
  platforms.tiktok.candidates = [
    candidate("gaming leads tiktok", 90, "gaming"),
    candidate("news second tiktok", 70, "news"),
  ];
  platforms.dailymotion.candidates = [candidate("dailymotion trend topic", 75, "sports")];
  const result = selectPlatformTopics({ platforms }, playbooks);
  assert.equal(result.ok, true);
  assert.equal(result.picks.youtube_shorts.topic, "youtube_shorts non-gaming leader");
  assert.equal(result.picks.youtube_shorts.is_gaming, false);
  assert.equal(result.picks.tiktok.topic, "gaming leads tiktok");
  assert.equal(result.picks.tiktok.is_gaming, true);
  assert.equal(result.picks.dailymotion.topic, "dailymotion trend topic");
  assert.equal(result.picks.dailymotion.upload_enabled, false);
  assert.equal(result.upload_enabled.dailymotion, false);
  assert.equal(result.upload_enabled.tiktok, true);
  assert.equal(result.skip_publish.dailymotion.reason, "SKIP_NO_PLATFORM_TREND");
});

test("selectPlatformTopics skips a platform below floor and fails closed when no platform passes", () => {
  const result = selectPlatformTopics({
    platforms: {
      youtube_shorts: { candidates: [{ topic: "low heat", category: "news", heat_score: 40, eligible: true }] },
    },
  }, playbooks);
  assert.equal(result.ok, false);
  assert.equal(result.reason, "NO_ELIGIBLE_CANDIDATE");
  assert.ok(result.failures.some((f) => f.platform === "tiktok" && f.reason === "NO_ELIGIBLE_CANDIDATE"));
  assert.equal(result.picks.youtube_shorts, undefined);
  assert.ok(result.failures.some((f) => f.platform === "youtube_shorts"));

  const hybrid = selectPlatformTopics({
    platforms: {
      youtube_shorts: { candidates: [{ topic: "primary passes", category: "gaming", heat_score: 52, eligible: true }] },
      tiktok: { candidates: [{ topic: "alt below floor", category: "gaming", heat_score: 40, eligible: true }] },
    },
  }, playbooks);
  assert.equal(hybrid.ok, true);
  assert.equal(hybrid.picks.youtube_shorts.topic, "primary passes");
  assert.equal(hybrid.picks.tiktok, undefined);
  assert.equal(hybrid.skip_publish.tiktok.reason, "SKIP_NO_PLATFORM_TREND");
});

test("selectPlatformTopics allows same topic across platforms only when each own list has it", () => {
  const shared = () => ({ topic: "shared topic", category: "science", heat_score: 80, eligible: true, source: "wiki", evidence_url: "https://example.test/shared" });
  const result = selectPlatformTopics({
    platforms: {
      youtube_shorts: { candidates: [shared()] },
      youtube_long: { candidates: [shared()] },
      tiktok: { candidates: [{ topic: "tiktok own topic", category: "entertainment", heat_score: 81, eligible: true }] },
      rumble: { candidates: [shared()] },
      odysee: { candidates: [shared()] },
      dailymotion: { candidates: [shared()] },
    },
  }, playbooks);
  assert.equal(result.ok, true);
  assert.equal(result.picks.youtube_shorts.topic, "shared topic");
  assert.equal(result.picks.youtube_long.topic, "shared topic");
  assert.equal(result.picks.tiktok.topic, "tiktok own topic");
});

test("checkEpisodePlaybook validates seo.json platform copies and Jaccard", () => {
  const dir = mkdtempSync(join(tmpdir(), "virality-episode-"));
  try {
    const seo = {
      platforms: {
        youtube: {
          short: { title: "ROB RUN: Zero Margin #Shorts", description: "22 raw ROB RUN cuts with zero repeats.", hashtags: ["#Shorts", "#RobRun", "#Gaming"], tags: ["rob run", "raw gameplay", "shorts", "fps", "clutch"], language: "en" },
          long: {
            title: "How Patch 2.4 Broke ROB RUN Ranked (Frame Proof)",
            description: "Short search first line.\nSecond line mission.\n\n00:00 One\n02:10 Two\n04:20 Three\n06:30 Four\n08:39 Five\n\nCC BY-SA 4.0 clip attribution: ROB RUN broadcasters\n\n#RobRun #Gaming",
            hashtags: ["#RobRun", "#Gaming"],
            tags: Array.from({ length: 12 }, (_, i) => `rob run gameplay modifier ${String(i).padStart(2, "0")} frame`),
            language: "en",
          },
        },
        tiktok: {
          short: { caption_hook: "How ROB RUN pros survive one hp clutch moments in the new patch today", hashtags: ["#gaming", "#robrun", "#clutch", "#fps"], language: "en" },
        },
        rumble: {
          short: { title: "ROB RUN Short Cuts: Zero Margin Left", tags: ["ROB RUN", "raw gameplay", "high tempo", "clips"], language: "en" },
        },
        odysee: {
          short: { title: "ROB RUN Fast Cut Reel Breakdown For Ranked Clips", tags: ["gaming", "gameplay", "rob-run", "fps", "clutch"], language: "en" },
        },
        dailymotion: {
          long: {
            title: "ROB RUN Best Plays & Meta Breakdown | December 2026",
            tags: ["gaming", "rob run", "gameplay", "fps", "clutch", "highlights"],
            hashtags: ["#rob", "#run", "#gaming", "#fps", "#clutch", "#highlights"],
            language: "en",
            channel: "videogames",
          },
        },
      },
    };
    writeFileSync(join(dir, "seo.json"), JSON.stringify(seo, null, 2));
    const ok = checkEpisodePlaybook(dir, playbooks);
    assert.equal(ok.ok, true, ok.failures.join("; "));

    seo.platforms.rumble.short.title = "ROB RUN Zero Margin #Shorts";
    writeFileSync(join(dir, "seo.json"), JSON.stringify(seo, null, 2));
    const bad = checkEpisodePlaybook(dir, playbooks);
    assert.equal(bad.ok, false);
    assert.ok(bad.failures.some((f) => f.includes("rumble/short")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
