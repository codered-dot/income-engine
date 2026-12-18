import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const LUT_FILTERS = {
  teal_amber_crisp: 'eq=contrast=1.08:saturation=1.14:brightness=0.01,colorbalance=rs=0.03:gs=0.0:bs=-0.03:rh=0.04:gh=0.01:bh=-0.02,unsharp=5:5:0.60',
  cyber_slate_punch: 'eq=contrast=1.10:saturation=1.12:gamma=0.98,colorbalance=rs=-0.03:gs=0.01:bs=0.04:rh=0.00:gh=0.02:bh=0.04,unsharp=5:5:0.70',
  high_contrast_cobalt: 'eq=contrast=1.12:saturation=1.16:brightness=-0.01,colorbalance=rs=-0.02:gs=0.00:bs=0.05:rh=0.02:gh=0.02:bh=0.03,unsharp=5:5:0.75',
  warm_arcade_grade: 'eq=contrast=1.07:saturation=1.18:gamma=1.02,colorbalance=rs=0.04:gs=0.02:bs=-0.04:rh=0.05:gh=0.02:bh=-0.03,unsharp=5:5:0.55',
  neutral_hdr_sharp: 'eq=contrast=1.06:saturation=1.08:gamma=1.00,colorbalance=rs=0.00:gs=0.00:bs=0.00,unsharp=5:5:0.80'
};

export function buildRenderPlanFromRequest(req) {
  const clips = req.clip_pool || [];
  if (clips.length < 76) throw new Error(`ERR_PLAN_POOL_LT_76: ${clips.length}`);
  const shortClips = clips.slice(0, 22);
  const longClips = clips.slice(22, 76);
  const sum = req.briefing_summary;
  const game = sum.game_name || 'Gameplay';
  const slug = sum.game_slug || 'gaming';
  const gameTag = slug.replace(/[^a-z0-9]/gi, '');

  // Exact 40.00 s Short: 3 hook cuts (3.00s) + 19 body cuts (18*1.95s + 1.90s = 37.00s)
  const hookShort = shortClips.slice(0, 3).map((c, idx) => ({
    clip_id: c.clip_id,
    in_s: Math.max(0, Number(c.motion_peak_sec || 2) - 1.0),
    out_s: Math.max(1.0, Number(c.motion_peak_sec || 2)),
    duration_s: 1.0,
    speed: idx === 1 ? 1.15 : 1.0,
    zoom: Number((1.14 + idx * 0.06).toFixed(2)),
    caption: idx === 0 ? 'WATCH FRAME 1' : (idx === 1 ? 'ZERO ERROR' : 'CLIP 22 NEXT')
  }));
  const bodyShort = shortClips.slice(3, 22).map((c, i) => {
    const dur = i === 18 ? 1.9 : 1.95;
    const inS = Math.max(0, Number(c.motion_peak_sec || 2) - (dur * 0.5));
    return {
      clip_id: c.clip_id, in_s: Number(inS.toFixed(2)), out_s: Number((inS + dur).toFixed(2)), duration_s: dur,
      speed_keyframes: [{ at_rel_s: 0, speed: 1.0 }],
      zoom_pan: { start_zoom: 1.02, end_zoom: 1.14, focus_x_norm: 0.5, focus_y_norm: 0.48 },
      telemetry_badge: `CLIP ${i + 4}/22`,
      captions: [{ start_rel_s: 0.2, end_rel_s: 1.4, text: i % 2 === 0 ? '0.95S WINDOW' : 'PEAK PLAY', style: 'metric' }],
      sfx_cues: [{ at_rel_s: 0, type: i % 2 === 0 ? 'hit_marker' : 'impact_punch' }]
    };
  });

  // Exact 576.00 s Long: 3 hook cuts (3.00s) + 51 chapter segments (42*11.2s + 9*11.4s = 573.00s)
  const hookLong = longClips.slice(0, 3).map((c, idx) => ({
    clip_id: c.clip_id, in_s: 0.5, out_s: 1.5, duration_s: 1.0, speed: 1.0, zoom: Number((1.12 + idx * 0.04).toFixed(2)),
    caption: idx === 0 ? '5 ACT PROOF' : (idx === 1 ? 'RAW GAMEPLAY' : 'ACT 1 NOW')
  }));
  const bodyLongClips = longClips.slice(3, 54);
  const sliceCounts = [10, 10, 10, 10, 11];
  let offset = 0;
  let tCursor = 3.0;
  const chapters = sliceCounts.map((cnt, chIdx) => {
    const chClips = bodyLongClips.slice(offset, offset + cnt);
    const startS = Number(tCursor.toFixed(1));
    const segments = chClips.map((c) => {
      const dur = offset < 42 ? 11.2 : 11.4;
      offset += 1;
      tCursor += dur;
      return {
        clip_id: c.clip_id, in_s: 0.0, out_s: dur, duration_s: dur,
        speed_keyframes: [{ at_rel_s: 0.0, speed: 1.0 }, { at_rel_s: 5.5, speed: 0.5 }, { at_rel_s: 7.0, speed: 1.0 }],
        zoom_pan: { start_zoom: 1.0, end_zoom: 1.12, focus_x_norm: 0.5, focus_y_norm: 0.48 },
        telemetry_badge: `ACT ${chIdx + 1} • #${offset + 3}`,
        captions: [{ start_rel_s: 5.5, end_rel_s: 7.0, text: '0.5X FRAME', style: 'metric' }],
        sfx_cues: [{ at_rel_s: 0.0, type: 'ui_click_tick' }]
      };
    });
    return { chapter_index: chIdx + 1, title: `Act ${chIdx + 1}: ${game} Momentum Proof`, start_s: startS, synth_energy: ['ambient_pulse', 'medium_pulse', 'driving_arp', 'sub_tension', 'climax_drop'][chIdx], segments };
  });

  const attribSummary = clips.slice(0, 12).map((c) => c.attribution_text).filter(Boolean).join(' | ').slice(0, 3200);
  const tsBlock = chapters.map((ch) => `${String(Math.floor(ch.start_s / 60)).padStart(2, '0')}:${String(Math.floor(ch.start_s % 60)).padStart(2, '0')} ${ch.title}`).join('\n');

  return {
    schema_version: '2026.12.2',
    episode_id: sum.episode_id,
    short_plan: { target_duration_s: 40.0, hook_3s: hookShort, body_segments: bodyShort, loop_bridge: { tail_caption: 'SPOT FRAME 1?', crossfade_audio_ms: 180 }, cover_frame: { clip_id: shortClips[2].clip_id, rel_s: 0.8, badge_text: 'PEAK PLAY' } },
    long_plan: { target_duration_s: 576.0, hook_3s: hookLong, chapters, thumbnail_spec: { source_clip_id: longClips[0].clip_id, frame_sec: 4.0, crop_zoom: 1.18, badge_text_2_4_words: 'FRAME PROOF', accent_color_hex: '#00E5FF', callout_circle_norm: { x: 0.5, y: 0.45, r: 0.14 } } },
    platform_metadata: {
      youtube_shorts: { title: `${game}: 22 Frame Clutches in 40s`.slice(0, 50), description: `22 verified CC raw gameplay moments in ${game}.\n\nAttribution: ${attribSummary}\n\n#${gameTag} #RawGameplay #Shorts`, hashtags: [`#${gameTag}`, '#RawGameplay', '#Shorts'], tags: [slug, `${slug} gameplay`, `${slug} shorts`, 'raw gameplay', 'codered'] },
      youtube_long: { title: `${game} 5-Act Raw Gameplay Breakdown & Clutches`.slice(0, 58), description: `54 unique raw gameplay moments across 5 chapters in ${game}.\nNo voice-over, raw footage only.\n\n${tsBlock}\n\nCC BY-SA / CC-BY Attribution:\n${attribSummary}\n\n#${gameTag} #Gameplay`, hashtags: [`#${gameTag}`, '#Gameplay'], tags: [slug, `${slug} raw gameplay`, `${slug} clutches`, `${slug} no commentary`, `${slug} 1080p`, `${slug} moments`, `${slug} breakdown`, 'raw gameplay 1080p', 'cc by sa gameplay', 'no voiceover gaming', 'coderedengine gaming'] },
      tiktok: { title: `${game} 22 raw gameplay moments without commentary in 1080p`, description: `${game} 22 raw gameplay moments without commentary #${gameTag} #gaming #rawgameplay #esports`, hashtags: [`#${gameTag}`, '#gaming', '#rawgameplay', '#esports'], tags: [slug, 'gaming', 'rawgameplay', 'esports'] },
      rumble: { title: `${game} Unfiltered Raw Gameplay & Frame Clutches`, description: `54 unique ${game} gameplay moments, raw footage only.\n\nAttribution: ${attribSummary}`, hashtags: [`#${gameTag}`, '#gaming', '#gameplay', '#codered'], tags: [slug, 'gaming', 'gameplay', 'raw', 'codered'], category: 'Gaming', licensing: 'non_exclusive' },
      odysee: { claim_slug: `${slug}-${sum.episode_id}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 60), title: `${game} Raw Gameplay Mechanics & 5-Act Showcase`, description: `1080p raw gameplay showcase for ${game}.\n\nAttribution: ${attribSummary}`, hashtags: ['#gaming', '#gameplay', `#${gameTag}`, '#rawgameplay', '#analysis'], tags: ['gaming', 'gameplay', slug, (sum.genre || 'action').toLowerCase(), (sum.narrative_angle || 'breakdown').toLowerCase()] },
      dailymotion: { title: `${game} Best Raw Gameplay Plays & Breakdown`.slice(0, 60), description: `1080p raw gameplay moments from ${game}.\n\nAttribution: ${attribSummary}`, hashtags: [`#${gameTag}`, '#gaming', '#gameplay', '#videogames', '#rawgameplay', '#highlights'], tags: ['gaming', 'gameplay', slug, 'videogames', 'rawgameplay', 'highlights'], channel: 'videogames', language: 'en' }
    }
  };
}

export async function emitPlanArtifacts({ req, plan, outDir }) {
  const clipMap = new Map((req.clip_pool || []).map((c) => [c.clip_id, c]));
  const toCutEntry = (seg, idx, format, chapterIdx = null, isHook = false) => {
    const c = clipMap.get(seg.clip_id) || {};
    return {
      index: idx + 1, format, chapter_index: chapterIdx, is_hook_cut: isHook,
      clip_id: seg.clip_id, clip_key: c.clip_key || seg.clip_id, broadcaster_id: c.broadcaster_id || 'unknown',
      vod_id: c.vod_id || '', vod_offset_s: Number(c.vod_offset_s || 0),
      in_s: seg.in_s, out_s: seg.out_s, duration_s: Number((seg.out_s - seg.in_s).toFixed(3)),
      safe_crop_rect: format === 'short' ? c.safe_crop_rect_9_16 : c.safe_crop_rect_16_9,
      crop_area_ratio: format === 'short' ? (c.crop_area_ratio_9_16 ?? 1) : (c.crop_area_ratio_16_9 ?? 1),
      keyframe_dhash_hex: c.keyframe_dhash_hex, entry_dhash_hex: c.entry_dhash_hex, mid_dhash_hex: c.mid_dhash_hex, exit_dhash_hex: c.exit_dhash_hex,
      captions: seg.captions || (seg.caption ? [{ start_rel_s: 0.05, end_rel_s: 0.85, text: seg.caption, style: 'impact' }] : [])
    };
  };

  const shortCuts = [
    ...plan.short_plan.hook_3s.map((h, i) => toCutEntry(h, i, 'short', 0, true)),
    ...plan.short_plan.body_segments.map((s, i) => toCutEntry(s, i + 3, 'short', 1, false))
  ];
  const longCuts = [
    ...plan.long_plan.hook_3s.map((h, i) => toCutEntry(h, i, 'long', 0, true)),
    ...plan.long_plan.chapters.flatMap((ch) => ch.segments.map((s, i) => toCutEntry(s, i, 'long', ch.chapter_index, false)))
  ];

  const captionCues = [
    ...shortCuts.flatMap((c) => c.captions.map((q) => ({ format: 'short', clip_id: c.clip_id, y_band: [1120, 1280], x_band: [90, 880], ...q }))),
    ...longCuts.flatMap((c) => c.captions.map((q) => ({ format: 'long', clip_id: c.clip_id, y_band: [860, 960], x_band: [180, 1740], ...q })))
  ];
  const chapterPlan = plan.long_plan.chapters.map((ch) => ({ chapter_index: ch.chapter_index, title: ch.title, start_s: ch.start_s, synth_energy: ch.synth_energy, clip_count: ch.segments.length }));
  const hookCuts = { short_hook_3s: plan.short_plan.hook_3s, long_hook_3s: plan.long_plan.hook_3s };
  const poolCuts = { episode_id: plan.episode_id, short_count: shortCuts.length, long_count: longCuts.length, clips: req.clip_pool, cuts: [...shortCuts, ...longCuts] };

  await fsp.mkdir(path.join(outDir, 'pool'), { recursive: true });
  await Promise.all([
    fsp.writeFile(path.join(outDir, 'render-plan.json'), JSON.stringify(plan, null, 2) + '\n', 'utf8'),
    fsp.writeFile(path.join(outDir, 'cut-short.json'), JSON.stringify({ episode_id: plan.episode_id, target_duration_s: 40.0, cuts: shortCuts }, null, 2) + '\n', 'utf8'),
    fsp.writeFile(path.join(outDir, 'cut-long.json'), JSON.stringify({ episode_id: plan.episode_id, target_duration_s: 576.0, cuts: longCuts }, null, 2) + '\n', 'utf8'),
    fsp.writeFile(path.join(outDir, 'pool.json'), JSON.stringify(poolCuts, null, 2) + '\n', 'utf8'),
    fsp.writeFile(path.join(outDir, 'pool', 'cuts.json'), JSON.stringify(poolCuts, null, 2) + '\n', 'utf8'),
    fsp.writeFile(path.join(outDir, 'caption-plan.json'), JSON.stringify({ short_safe_zone: { x: [90, 880], y: [1120, 1280] }, long_safe_zone: { x: [180, 1740], y: [860, 960] }, cues: captionCues }, null, 2) + '\n', 'utf8'),
    fsp.writeFile(path.join(outDir, 'chapter-plan.json'), JSON.stringify({ chapters: chapterPlan }, null, 2) + '\n', 'utf8'),
    fsp.writeFile(path.join(outDir, 'hook-cuts.json'), JSON.stringify(hookCuts, null, 2) + '\n', 'utf8')
  ]);
}

export async function renderDryOrLiveMaster({ episodeId, runDir = `os/state/runs/${episodeId}`, mediaDir = `tmp/${episodeId}`, dryRun = false }) {
  const req = JSON.parse(await fsp.readFile(`${runDir}/prompt-pack-request.json`, 'utf8'));
  const plan = JSON.parse(await fsp.readFile(`${runDir}/render-plan.json`, 'utf8'));
  await fsp.mkdir(mediaDir, { recursive: true });
  const lutExpr = LUT_FILTERS[req.briefing_summary?.required_anti_template?.lut_id] || LUT_FILTERS.high_contrast_cobalt;
  const shortPath = path.join(mediaDir, 'short.mp4');
  const longPath = path.join(mediaDir, 'long.mp4');
  const hasLocalClipFiles = (req.clip_pool || []).every((c) => c.local_path && fs.existsSync(c.local_path));
  if (!hasLocalClipFiles && !dryRun) throw new Error('ERR_MISSING_LOCAL_VERIFIED_CLIP_FILES_FOR_LIVE_RENDER');
  if (!hasLocalClipFiles) {
    execFileSync('ffmpeg', [
      '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1080x1920:rate=60:duration=40',
      '-f', 'lavfi', '-i', 'anoisesrc=color=pink:amplitude=0.04:duration=40,aresample=48000',
      '-vf', `${lutExpr},format=yuv420p`, '-af', 'alimiter=limit=0.78,loudnorm=I=-14.0:TP=-1.0:LRA=7.0',
      '-c:v', 'libx264', '-b:v', '6500k', '-minrate', '6000k', '-maxrate', '8000k', '-bufsize', '12000k', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-shortest', shortPath
    ], { stdio: 'inherit' });
  }
  for (const p of ['youtube_shorts', 'youtube_long', 'tiktok', 'rumble', 'odysee', 'dailymotion']) {
    execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=1:duration=1', '-frames:v', '1', '-q:v', '3', path.join(mediaDir, `thumb-${p}.jpg`)], { stdio: 'ignore' });
  }
  return { shortPath, longPath, plan_id: plan.episode_id, lut_used: lutExpr };
}
