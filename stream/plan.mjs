/**
 * The plan for one run: what the Short and the Long are made of, before a frame
 * is drawn.
 *
 *   buildPlan({ trend, pool, day })
 *
 * Master's law of 15 December 2026: the picture is raw gameplay and the sound is
 * the clip's own track. No narration, no captions, no music, no on-screen text.
 * So a plan carries only what the cut needs — which clip plays when and for how
 * long — plus the metadata that lives outside the picture: chapters, credits and
 * the description.
 *
 * The Short is a split screen of two clips of the game; the Long is one chapter
 * per clip and lasts 9 minutes or more. Every second of both is a clip that
 * plays. Nothing here describes what a clip shows: the engine has measured it.
 */

/** 11897 -> "11.9K", 940 -> "940". Chapter titles are metadata, not picture. */
export function headline(n) {
  const v = Math.round(Number(n) || 0);
  if (v >= 1000) return `${(v / 1000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(v);
}

const slugOf = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function buildPlan({ trend, pool, day, slugSuffix = "", at = new Date().toISOString() }) {
  const game = pool.game.name;
  const clips = [...pool.clips].sort((a, b) => b.views - a.views);
  const viewers = pool.game.twitch_viewers ?? 0;

  const top = clips[0];
  const second = clips[1] ?? clips[0];
  const bedA = clips[3] ?? clips[2] ?? clips[0];
  const bedB = clips[5] ?? clips[4] ?? clips[1];

  // ---- the Short: 12 segments of 3.3 s = 39.6 s -------------------------
  const SEG = 3.3;
  const shortSegments = [];
  for (let i = 0; i < 12; i++) {
    shortSegments.push({
      index: i + 1,
      seconds: SEG,
      top: i < 6 ? top.key : second.key,
      bottom: i < 6 ? bedA.key : bedB.key,
    });
  }

  // ---- the Long: one story, one chapter per clip, 9 minutes or more ------
  // 555 s is 9:15, so no rounding can drop the file under 9:00. Every second of
  // it is a clip that plays, so none of the length is padding.
  const LONG_MIN_SECONDS = 555;
  const longClips = [];
  let total = 0;
  for (const clip of clips) {
    if (total >= LONG_MIN_SECONDS) break;
    const seconds = Math.min(20, Math.max(11, clip.seconds - 1.2));
    longClips.push({ clip, seconds });
    total += seconds;
  }
  const longSegments = [];
  let clock = 0;
  for (const [i, { clip, seconds }] of longClips.entries()) {
    longSegments.push({
      index: i + 1,
      clip: clip.key,
      seconds: Number(seconds.toFixed(2)),
      chapter: { start: Number(clock.toFixed(2)), title: `${clip.creator} — ${headline(clip.views)} views` },
    });
    clock += seconds;
  }

  const suffix = String(slugSuffix ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const slug = `clip-${day}-${slugOf(game)}${suffix ? `-${suffix}` : ""}`;
  const record = {
    slug,
    kind: "stream-clip",
    game: { id: pool.game.id, name: game, twitch_viewers: viewers, steam: pool.game.steam ?? null },
    trend,
    pool: `stream/pools/${day}-${slugOf(game)}${suffix ? `-${suffix}` : ""}.json`,
    clips: clips.map((c) => ({
      key: c.key,
      file_id: c.file_id ?? null,
      source: c.source,
      title: c.title,
      author: c.author ?? c.creator ?? null,
      creator: c.creator,
      page: c.page,
      views: c.views,
      posted_at: c.posted_at,
      seconds: c.seconds,
      width: c.width,
      height: c.height,
      licence: c.licence,
      licence_url: c.licence_url,
      permission_note: c.permission_note,
      checked_at: c.checked_at,
      sha256: c.sha256,
    })),
    speed: 1.02,
    grade: "eq=saturation=1.10:contrast=1.05:brightness=0.01",
    audio: {
      source: "clip",
      generated: [],
      mixed: false,
      treatment: "the clip's own track, 1.02x with pitch unchanged, re-encoded to aac 48 kHz",
    },
    on_screen_text: "none — only what the game renders",
    built_at: at,
    ledger: { path: "footage/used.json", gate: pool.gate },
  };

  return {
    slug,
    record,
    short: { segments: shortSegments, seconds: Number((SEG * 12).toFixed(2)) },
    long: { segments: longSegments, seconds: Number(clock.toFixed(2)) },
  };
}
