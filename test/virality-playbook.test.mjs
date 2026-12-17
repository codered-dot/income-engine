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
  checkEpisodePlaybook,
  PLATFORM_KEYS,
} from "../loop/virality-playbook.mjs";

const playbooks = loadViralityPlaybooks();

test("playbook JSON encodes all six platforms and explicit briefing values", () => {
  assert.deepEqual(Object.keys(playbooks.platforms), PLATFORM_KEYS);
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
  assert.ok(playbooks.open_questions.length >= 5);
  assert.ok(playbooks.open_questions.some((q) => /schema/i.test(q)));
});

test("banned tags are rejected for every platform", () => {
  const tiktok = { caption_hook: "x".repeat(70), hashtags: ["#gaming", "#fps", "#clutch", "#fyp"] };
  const r = validatePlatformCopy("tiktok", "short", tiktok, {}, playbooks);
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.includes("#fyp")));

  const yt = { title: "A short title #Shorts", hashtags: ["#Shorts", "#Gaming", "#foryou"] };
  const y = validatePlatformCopy("youtube_shorts", "short", yt, {}, playbooks);
  assert.equal(y.ok, false);
  assert.ok(y.failures.some((f) => f.includes("#foryou")));
});

test("YouTube Shorts title, hashtags, cues and thumbnail limits", () => {
  const good = {
    title: "ROB RUN: Zero Margin #Shorts",
    hashtags: ["#Shorts", "#Gaming", "#RobRun"],
    cues: [{ text: "WAIT FOR THIS", start: 0, end: 1, y: 1200 }],
    thumbnail: { bytes: 180000, badge_text: "ZERO MARGIN" },
  };
  const ok = validatePlatformCopy("youtube_shorts", "short", good, {}, playbooks);
  assert.equal(ok.ok, true, ok.failures.join("; "));

  const longTitle = validatePlatformCopy("youtube_shorts", "short", { ...good, title: "x".repeat(51) }, {}, playbooks);
  assert.equal(longTitle.ok, false);
  assert.ok(longTitle.failures.some((f) => f.includes("title 51 chars > 50")));

  const twoTitleTags = validatePlatformCopy("youtube_shorts", "short", { ...good, title: "ROB RUN #Gaming #Shorts" }, {}, playbooks);
  assert.equal(twoTitleTags.ok, false);
  assert.ok(twoTitleTags.failures.some((f) => f.includes("title has 2 hashtags")));

  const badCue = validatePlatformCopy("youtube_shorts", "short", { ...good, cues: [{ text: "THIS CAPTION HAS SIX WORDS HERE", start: 0, end: 1, y: 1200 }] }, {}, playbooks);
  assert.equal(badCue.ok, false);
  assert.ok(badCue.failures.some((f) => f.includes("outside 1-4")));

  const badBand = validatePlatformCopy("youtube_shorts", "short", { ...good, cues: [{ text: "ZERO MARGIN", start: 0, end: 1, y: 1500 }] }, {}, playbooks);
  assert.equal(badBand.ok, false);
  assert.ok(badBand.failures.some((f) => f.includes("outside 1150-1350")));

  const badThumb = validatePlatformCopy("youtube_shorts", "short", { ...good, thumbnail: { bytes: 2100000, badge_text: "ZERO MARGIN" } }, {}, playbooks);
  assert.equal(badThumb.ok, false);
  assert.ok(badThumb.failures.some((f) => f.includes("> 2000000")));
});

test("YouTube Long title, description, tags and thumbnail rules", () => {
  const title = "How Patch 2.4 Broke ROB RUN Ranked (Frame Proof)";
  assert.ok(title.length >= 48 && title.length <= 58, `fixture title length ${title.length}`);
  const desc = "Short search intent first line.\nSecond line mission note.\n\nTimeline:\n00:00 Act 1\n02:10 Act 2\n04:20 Act 3\n06:30 Act 4\n\n#RobRun #Gaming";
  const tags = Array.from({ length: 25 }, (_, i) => `rob run gameplay modifier ${String(i).padStart(2, "0")}`).join(",").slice(0, 380).split(",").filter(Boolean);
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

  const noStamps = validatePlatformCopy("youtube_long", "long", { ...good, description: "Line one.\nLine two.\n#RobRun" }, {}, playbooks);
  assert.equal(noStamps.ok, false);
  assert.ok(noStamps.failures.some((f) => f.includes("chapter timestamps")));

  const badCorner = validatePlatformCopy("youtube_long", "long", { ...good, thumbnail: { ...good.thumbnail, focal_in_corner: true } }, {}, playbooks);
  assert.equal(badCorner.ok, false);
  assert.ok(badCorner.failures.some((f) => f.includes("protected bottom-right")));
});

test("TikTok caption and hashtag count rules", () => {
  const good = {
    caption_hook: "How ROB RUN pros survive 1hp clutch moments in the new patch today",
    hashtags: ["#gaming", "#robrun", "#fpsmechanics", "#patchbug", "#clutch"],
    thumbnail: { badge_text: "ONE HP CLUTCH" },
  };
  assert.ok(good.caption_hook.length >= 60 && good.caption_hook.length <= 120);
  const ok = validatePlatformCopy("tiktok", "short", good, {}, playbooks);
  assert.equal(ok.ok, true, ok.failures.join("; "));

  const shortCaption = validatePlatformCopy("tiktok", "short", { ...good, caption_hook: "too short" }, {}, playbooks);
  assert.equal(shortCaption.ok, false);
  assert.ok(shortCaption.failures.some((f) => f.includes("outside 60-120")));

  const sixTags = validatePlatformCopy("tiktok", "short", { ...good, hashtags: ["#a", "#b", "#c", "#d", "#e", "#f"] }, {}, playbooks);
  assert.equal(sixTags.ok, false);
  assert.ok(sixTags.failures.some((f) => f.includes("outside 4-5")));
});

test("Rumble and Odysee tag/title rules", () => {
  const rumble = validatePlatformCopy("rumble", "short", { title: "ROB RUN Short Cuts: Zero Margin Left", tags: ["ROB RUN", "raw gameplay", "high tempo", "clips"] }, {}, playbooks);
  assert.equal(rumble.ok, true, rumble.failures.join("; "));
  const rumbleLong = validatePlatformCopy("rumble", "short", { title: "x".repeat(66), tags: ["a", "b", "c", "d"] }, {}, playbooks);
  assert.equal(rumbleLong.ok, false);
  assert.ok(rumbleLong.failures.some((f) => f.includes("title 66 chars > 65")));
  const rumbleTags = validatePlatformCopy("rumble", "short", { title: "ROB RUN Short Cuts", tags: ["a", "b", "c"] }, {}, playbooks);
  assert.equal(rumbleTags.ok, false);
  assert.ok(rumbleTags.failures.some((f) => f.includes("outside 4-5")));

  const odysee = validatePlatformCopy("odysee", "short", { title: "ROB RUN Gameplay Breakdown", tags: ["gaming", "gameplay", "rob-run", "fps", "clutch"] }, {}, playbooks);
  assert.equal(odysee.ok, true, odysee.failures.join("; "));
  const tooMany = validatePlatformCopy("odysee", "short", { title: "ROB RUN Gameplay Breakdown", tags: ["gaming", "gameplay", "rob-run", "fps", "clutch", "extra"] }, {}, playbooks);
  assert.equal(tooMany.ok, false);
  assert.ok(tooMany.failures.some((f) => f.includes("> 5")));
  const missingRequired = validatePlatformCopy("odysee", "short", { title: "ROB RUN Gameplay Breakdown", tags: ["esports", "shooter", "rob-run", "fps", "clutch"] }, {}, playbooks);
  assert.equal(missingRequired.ok, false);
  assert.ok(missingRequired.failures.some((f) => f.includes("missing required gaming")));
});

test("Dailymotion is paused and checks title, tags, language, category", () => {
  const good = {
    title: "ROB RUN Best Plays & Meta Breakdown | December 2026",
    tags: ["gaming", "rob run", "gameplay", "fps", "clutch", "highlights"],
    language: "en",
    category: "gaming",
  };
  assert.ok(good.title.length <= 60);
  const ok = validatePlatformCopy("dailymotion", "long", good, { language: "en", category: "games", uploadEnabled: false }, playbooks);
  assert.equal(ok.ok, true, ok.failures.join("; "));
  const upload = validatePlatformCopy("dailymotion", "long", good, { language: "en", category: "games", uploadEnabled: true }, playbooks);
  assert.equal(upload.ok, false);
  assert.ok(upload.failures.some((f) => f.includes("paused")));
  const lang = validatePlatformCopy("dailymotion", "long", { ...good, language: "de" }, {}, playbooks);
  assert.equal(lang.ok, false);
  assert.ok(lang.failures.some((f) => f.includes("need en")));
  const tags = validatePlatformCopy("dailymotion", "long", { ...good, tags: ["a", "b", "c", "d", "e"] }, { language: "en" }, playbooks);
  assert.equal(tags.ok, false);
  assert.ok(tags.failures.some((f) => f.includes("outside 6-8")));
  const longTitle = validatePlatformCopy("dailymotion", "long", { ...good, title: "x".repeat(61) }, { language: "en" }, playbooks);
  assert.equal(longTitle.ok, false);
  assert.ok(longTitle.failures.some((f) => f.includes("title 61 chars > 60")));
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

test("selectPlatformTopics picks from each platform own evidence and honors gaming rules", () => {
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
});

test("selectPlatformTopics fails closed when a platform has no eligible candidate", () => {
  const result = selectPlatformTopics({
    platforms: {
      youtube_shorts: { candidates: [{ topic: "low heat", category: "news", heat_score: 40, eligible: true }] },
    },
  }, playbooks);
  assert.equal(result.ok, false);
  assert.equal(result.reason, "NO_ELIGIBLE_CANDIDATE");
  assert.ok(result.failures.some((f) => f.platform === "tiktok" && f.reason === "NO_ELIGIBLE_CANDIDATE"));
  assert.equal(result.picks.youtube_shorts, undefined);
  // eligible:true with heat below threshold is still rejected by the heat floor
  assert.ok(result.failures.some((f) => f.platform === "youtube_shorts"));
});

test("selectPlatformTopics allows same topic across platforms only when each own list has it", () => {
  const shared = (p) => ({ topic: "shared topic", category: "science", heat_score: 80, eligible: true, source: "wiki", evidence_url: "https://example.test/shared" });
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
          short: { title: "ROB RUN Zero Margin #Shorts", description: "", hashtags: ["#Shorts", "#RobRun", "#Gaming"], language: "en" },
          long: {
            title: "How Patch 2.4 Broke ROB RUN Ranked (Frame Proof)",
            description: "Short search first line.\nSecond line mission.\n\n00:00 One\n02:10 Two\n04:20 Three\n06:30 Four\n\n#RobRun #Gaming",
            hashtags: ["#RobRun", "#Gaming"],
            tags: [],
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
          short: { title: "ROB RUN Fast Cut Reel Breakdown", tags: ["gaming", "gameplay", "rob-run", "fps", "clutch"], language: "en" },
        },
        dailymotion: {
          long: {
            title: "ROB RUN Best Plays & Meta Breakdown | December 2026",
            tags: ["gaming", "rob run", "gameplay", "fps", "clutch", "highlights"],
            language: "en",
            category: "gaming",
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
