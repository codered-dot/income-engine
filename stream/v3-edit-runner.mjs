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

const ASS_PALETTES = {
  white_cyan_impact: { primary: '&H00FFFFFF', outline: '&H0020120B', back: '&H80000000' },
  yellow_red_alert: { primary: '&H0000E6FF', outline: '&H000A0A14', back: '&H88000000' },
  lime_white_tactical: { primary: '&H00FFFFFF', outline: '&H000E1A0A', back: '&H80000000' },
  ice_gold_clean: { primary: '&H00FFF9F4', outline: '&H001C1410', back: '&H80000000' },
  coral_cream_sharp: { primary: '&H00EEF8FF', outline: '&H000A0E1C', back: '&H80000000' }
};

function toAssTime(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = (sec % 60).toFixed(2).padStart(5, '0');
  return `${h}:${String(m).padStart(2, '0')}:${s}`;
}

function buildAssScript({ cues, width, height, marginL, marginR, marginV, fontSize, paletteId }) {
  const pal = ASS_PALETTES[paletteId] || ASS_PALETTES.white_cyan_impact;
  const header = [
    '[Script Info]', 'ScriptType: v4.00+', `PlayResX: ${width}`, `PlayResY: ${height}`, 'WrapStyle: 2', '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Main,DejaVu Sans,${fontSize},${pal.primary},&H000000FF,${pal.outline},${pal.back},-1,0,0,0,100,100,0,0,1,5,2,2,${marginL},${marginR},${marginV},1`,
    '', '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text'
  ];
  const events = cues.map((q) => `Dialogue: 0,${toAssTime(q.absStart)},${toAssTime(q.absEnd)},Main,,0,0,0,,{\\t(0,80,\\fscx110\\fscy110)\\t(80,180,\\fscx100\\fscy100)}${String(q.text).toUpperCase()}`);
  return header.concat(events).join('\n') + '\n';
}

export function buildRenderPlanFromRequest(req) {
  const clips = req.clip_pool || [];
  if (clips.length < 76) throw new Error(`ERR_PLAN_POOL_LT_76: ${clips.length}`);
  const shortClips = clips.slice(0, 22);
  const longClips = clips.slice(22, 76);
  const sum = req.briefing_summary;
  const game = sum.game_name || 'Gameplay';
  const slug = sum.game_slug || 'gaming';
  const gameTag = slug.replace(/[^a-z0-9]/gi, '');

  const hookShort = shortClips.slice(0, 3).map((c, idx) => ({
    clip_id: c.clip_id, in_s: Math.max(0, Number(c.motion_peak_sec || 2) - 1.0), out_s: Math.max(1.0, Number(c.motion_peak_sec || 2)),
    duration_s: 1.0, speed: idx === 1 ? 1.15 : 1.0, zoom: Number((1.14 + idx * 0.06).toFixed(2)),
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

async function assembleRealMaster({ cuts, clipMap, outPath, refOutPath, assPath, segDir, width, height, fps, bitrateKbps, minRateKbps, maxRateKbps, bufSizeKbps, lutExpr, paletteId, marginL, marginR, marginV, fontSize }) {
  await fsp.mkdir(segDir, { recursive: true });
  const listLines = [];
  const absCues = [];
  let absCursor = 0;
  for (let i = 0; i < cuts.length; i += 1) {
    const cut = cuts[i];
    const clip = clipMap.get(cut.clip_id);
    if (!clip || !clip.local_path || !fs.existsSync(clip.local_path)) throw new Error(`ERR_MISSING_CLIP_MEDIA: ${cut.clip_id}`);
    const segFile = path.join(segDir, `seg_${String(i).padStart(3, '0')}.mkv`);
    const r = cut.safe_crop_rect || { x: 0, y: 0, w: clip.width || 1920, h: clip.height || 1080 };
    const vf = `crop=${r.w}:${r.h}:${r.x}:${r.y},scale=${width}:${height}:flags=lanczos,fps=${fps},${lutExpr},format=yuv420p`;
    execFileSync('ffmpeg', [
      '-y', '-v', 'error', '-ss', String(cut.in_s), '-t', String(cut.duration_s), '-i', clip.local_path,
      '-vf', vf, '-af', 'aresample=48000,aformat=channel_layouts=stereo',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '14', '-c:a', 'pcm_s16le', segFile
    ], { stdio: 'inherit' });
    listLines.push(`file '${path.resolve(segFile).replace(/'/g, "'\\''")}'`);
    for (const q of cut.captions || []) {
      absCues.push({ absStart: absCursor + q.start_rel_s, absEnd: Math.min(absCursor + cut.duration_s - 0.05, absCursor + q.end_rel_s), text: q.text });
    }
    absCursor += cut.duration_s;
  }
  const listPath = path.join(segDir, 'concat.txt');
  await fsp.writeFile(listPath, listLines.join('\n') + '\n', 'utf8');
  await fsp.writeFile(assPath, buildAssScript({ cues: absCues, width, height, marginL, marginR, marginV, fontSize, paletteId }), 'utf8');
  const escAss = assPath.replace(/\\/g, '/').replace(/:/g, '\\:');
  const resolvedRef = refOutPath || outPath.replace(/\.mp4$/i, '_ref.mkv');
  const filterComplex = `[0:v]ass='${escAss}',format=yuv420p[vmain]`;
  execFileSync('ffmpeg', [
    '-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', listPath,
    '-filter_complex', filterComplex,
    '-map', '[vmain]', '-map', '0:a',
    '-af', 'loudnorm=I=-14.0:TP=-1.5:LRA=7.0,alimiter=limit=0.78:level=disabled:asc=true',
    '-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', 'high', '-b:v', `${bitrateKbps}k`,
    '-minrate', `${minRateKbps}k`, '-maxrate', `${maxRateKbps}k`, '-bufsize', `${bufSizeKbps}k`,
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', outPath
  ], { stdio: 'inherit' });
  // Lossless VMAF reference: re-run the identical filtergraph for the first 20 s as a separate
  // single-output pass (the split/trim multi-output form produced truncated references).
  execFileSync('ffmpeg', [
    '-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', listPath,
    '-t', '20', '-vf', `ass='${escAss}',format=yuv420p`,
    '-an', '-c:v', 'ffv1', '-level', '3', '-g', '1', resolvedRef
  ], { stdio: 'inherit' });
}

function extractBrightThumb({ videoPath, outThumbPath, fallbackSec = 4.5 }) {
  for (const t of [fallbackSec, 12.0, 2.0, 22.0]) {
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-ss', String(t), '-i', videoPath, '-frames:v', '1', '-vf', 'scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,eq=contrast=1.12:saturation=1.18', '-q:v', '3', outThumbPath], { stdio: 'ignore' });
    const stats = execFileSync('ffmpeg', ['-v', 'info', '-i', outThumbPath, '-vf', 'signalstats,metadata=print:file=-', '-f', 'null', '-'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const m = /lavfi\.signalstats\.YAVG=([0-9.]+)/.exec(stats);
    const yavg = m ? Number(m[1]) : 100;
    const size = fs.statSync(outThumbPath).size;
    if (yavg >= 35 && yavg <= 220 && size >= 10240 && size < 2000000) return;
  }
}

export async function renderDryOrLiveMaster({ episodeId, runDir = `os/state/runs/${episodeId}`, mediaDir = `tmp/${episodeId}`, dryRun = false }) {
  const req = JSON.parse(await fsp.readFile(`${runDir}/prompt-pack-request.json`, 'utf8'));
  const plan = JSON.parse(await fsp.readFile(`${runDir}/render-plan.json`, 'utf8'));
  const cutShort = JSON.parse(await fsp.readFile(`${runDir}/cut-short.json`, 'utf8'));
  const cutLong = JSON.parse(await fsp.readFile(`${runDir}/cut-long.json`, 'utf8'));
  await fsp.mkdir(mediaDir, { recursive: true });
  const lutId = req.briefing_summary?.required_anti_template?.lut_id || 'high_contrast_cobalt';
  const paletteId = req.briefing_summary?.required_anti_template?.caption_palette_id || 'white_cyan_impact';
  const lutExpr = LUT_FILTERS[lutId] || LUT_FILTERS.high_contrast_cobalt;
  const shortPath = path.join(mediaDir, 'short.mp4');
  const longPath = path.join(mediaDir, 'long.mp4');
  const shortRefPath = path.join(mediaDir, 'short_ref.mkv');
  const longRefPath = path.join(mediaDir, 'long_ref.mkv');
  const hasLocalClipFiles = (req.clip_pool || []).slice(0, 76).every((c) => c.local_path && fs.existsSync(c.local_path));

  if (!hasLocalClipFiles && !dryRun) throw new Error('ERR_MISSING_LOCAL_VERIFIED_CLIP_FILES_FOR_LIVE_RENDER');

  if (!hasLocalClipFiles) {
    execFileSync('ffmpeg', [
      '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1080x1920:rate=60:duration=40',
      '-f', 'lavfi', '-i', 'anoisesrc=color=pink:amplitude=0.04:duration=40,aresample=48000',
      '-filter_complex', `[0:v]${lutExpr},format=yuv420p,split=2[vmain][vref_raw];[vref_raw]trim=duration=20,setpts=PTS-STARTPTS[vref]`,
      '-map', '[vmain]', '-map', '1:a',
      '-af', 'loudnorm=I=-14.0:TP=-1.5:LRA=7.0,alimiter=limit=0.78:level=disabled:asc=true',
      '-c:v', 'libx264', '-b:v', '6500k', '-minrate', '6000k', '-maxrate', '8000k', '-bufsize', '12000k', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-shortest', shortPath,
      '-map', '[vref]', '-an', '-c:v', 'ffv1', '-level', '3', '-g', '1', shortRefPath
    ], { stdio: 'inherit' });
    for (const p of ['youtube_shorts', 'youtube_long', 'tiktok', 'rumble', 'odysee', 'dailymotion']) {
      execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=1:duration=1', '-frames:v', '1', '-q:v', '3', path.join(mediaDir, `thumb-${p}.jpg`)], { stdio: 'ignore' });
    }
    return { shortPath, longPath, shortRefPath, longRefPath, plan_id: plan.episode_id, lut_used: lutExpr, mode: 'synthetic_dry_run' };
  }

  const clipMap = new Map((req.clip_pool || []).map((c) => [c.clip_id, c]));
  await assembleRealMaster({
    cuts: cutShort.cuts, clipMap, outPath: shortPath, refOutPath: shortRefPath, assPath: path.join(mediaDir, 'short.ass'),
    segDir: path.join(mediaDir, 'segs_short'), width: 1080, height: 1920, fps: 60,
    bitrateKbps: 6500, minRateKbps: 6000, maxRateKbps: 8500, bufSizeKbps: 13000,
    lutExpr, paletteId, marginL: 90, marginR: 200, marginV: 640, fontSize: 68
  });
  await assembleRealMaster({
    cuts: cutLong.cuts, clipMap, outPath: longPath, refOutPath: longRefPath, assPath: path.join(mediaDir, 'long.ass'),
    segDir: path.join(mediaDir, 'segs_long'), width: 1920, height: 1080, fps: 30,
    bitrateKbps: 8500, minRateKbps: 7500, maxRateKbps: 11500, bufSizeKbps: 17000,
    lutExpr, paletteId, marginL: 180, marginR: 180, marginV: 120, fontSize: 58
  });

  const thumbOffsets = { youtube_shorts: 5.0, youtube_long: 15.0, tiktok: 10.0, rumble: 35.0, odysee: 55.0, dailymotion: 75.0 };
  for (const [p, t] of Object.entries(thumbOffsets)) {
    extractBrightThumb({ videoPath: p === 'youtube_shorts' || p === 'tiktok' ? shortPath : longPath, outThumbPath: path.join(mediaDir, `thumb-${p}.jpg`), fallbackSec: t });
  }
  await fsp.rm(path.join(mediaDir, 'segs_short'), { recursive: true, force: true }).catch(() => {});
  await fsp.rm(path.join(mediaDir, 'segs_long'), { recursive: true, force: true }).catch(() => {});
  return { shortPath, longPath, shortRefPath, longRefPath, plan_id: plan.episode_id, lut_used: lutExpr, mode: 'live_cc_render' };
}