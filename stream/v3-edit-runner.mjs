import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { verifyTopicCoherence, verifyPerPlatformIndependence } from '../scripts/gates/topic-coherence.mjs';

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

function buildSinglePlatformPackage({ episodeId, platform, alloc }) {
  const shortClips = alloc.short_clips || [];
  const longClips = alloc.long_clips || [];
  if (shortClips.length < 22 || longClips.length < 54) {
    throw new Error(`ERR_PLATFORM_POOL_TOO_SMALL_${platform}: short=${shortClips.length} long=${longClips.length}`);
  }
  const topic = alloc.topic;
  const topicName = topic.topic_name;
  const slug = topic.topic_slug;
  const tagWord = topicName.replace(/[^a-z0-9]/gi, '');
  const upperTopic = topicName.toUpperCase().slice(0, 14);

  const hookShort = shortClips.slice(0, 3).map((c, idx) => ({
    clip_id: c.clip_id, in_s: Math.max(0, Number(c.motion_peak_sec || 2) - 1.0), out_s: Math.max(1.0, Number(c.motion_peak_sec || 2)),
    duration_s: 1.0, speed: idx === 1 ? 1.15 : 1.0, zoom: Number((1.14 + idx * 0.06).toFixed(2)),
    caption: idx === 0 ? `${upperTopic} #1` : (idx === 1 ? 'FRAME PROOF' : 'NEXT MOMENT')
  }));
  const bodyShort = shortClips.slice(3, 22).map((c, i) => {
    const dur = i === 18 ? 1.9 : 1.95;
    const inS = Math.max(0, Number(c.motion_peak_sec || 2) - (dur * 0.5));
    return {
      clip_id: c.clip_id, in_s: Number(inS.toFixed(2)), out_s: Number((inS + dur).toFixed(2)), duration_s: dur,
      speed_keyframes: [{ at_rel_s: 0, speed: 1.0 }],
      zoom_pan: { start_zoom: 1.02, end_zoom: 1.14, focus_x_norm: 0.5, focus_y_norm: 0.48 },
      telemetry_badge: `${upperTopic} ${i + 4}/22`,
      captions: [{ start_rel_s: 0.2, end_rel_s: 1.4, text: i % 2 === 0 ? upperTopic : 'PEAK MOMENT', style: 'metric' }]
    };
  });

  const hookLong = longClips.slice(0, 3).map((c, idx) => ({
    clip_id: c.clip_id, in_s: 0.5, out_s: 1.5, duration_s: 1.0, speed: 1.0, zoom: Number((1.12 + idx * 0.04).toFixed(2)),
    caption: idx === 0 ? `${upperTopic} ACT 1` : (idx === 1 ? 'RAW 1080P' : 'FULL PROOF')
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
        telemetry_badge: `${upperTopic} • #${offset + 3}`,
        captions: [{ start_rel_s: 5.5, end_rel_s: 7.0, text: '0.5X DETAIL', style: 'metric' }]
      };
    });
    return { chapter_index: chIdx + 1, title: `Act ${chIdx + 1}: ${topicName} Sequence`, start_s: startS, synth_energy: ['ambient_pulse', 'medium_pulse', 'driving_arp', 'sub_tension', 'climax_drop'][chIdx], segments };
  });

  const allAttr = (clips) => clips.slice(0, 12).map((c) => c.attribution_text).filter(Boolean).join(' | ').slice(0, 3000);
  const tsBlock = chapters.map((ch) => `${String(Math.floor(ch.start_s / 60)).padStart(2, '0')}:${String(Math.floor(ch.start_s % 60)).padStart(2, '0')} ${ch.title}`).join('\n');

  const shortMetaByPlatform = {
    youtube: { title: `${topicName}: 22 Real Highlights in 40s`.slice(0, 50), description: `22 verified ${topicName} raw moments.\n\nAttribution: ${allAttr(shortClips)}\n\n#${tagWord} #RawFootage #Shorts`, hashtags: [`#${tagWord}`, '#RawFootage', '#Shorts'], tags: [slug, `${topicName.toLowerCase()} highlights`, 'shorts', 'codered'] },
    tiktok: { title: `${topicName} 22 raw highlights in 1080p`, description: `${topicName} 22 raw moments from today's trend #${tagWord} #${slug.replace(/-/g, '')} #rawfootage #highlights`, hashtags: [`#${tagWord}`, `#${slug.replace(/-/g, '')}`, '#rawfootage', '#highlights'], tags: [slug, topicName.toLowerCase(), 'rawfootage', 'highlights'] },
    rumble: { title: `${topicName} Unfiltered Short Highlights`, description: `22 verified ${topicName} moments.\n\nAttribution: ${allAttr(shortClips)}`, hashtags: [`#${tagWord}`, '#rawfootage', '#highlights', '#codered'], tags: [slug, topicName.toLowerCase(), 'raw', 'highlights'], category: 'Gaming', licensing: 'non_exclusive' },
    odysee: { claim_slug: `${slug}-short-${episodeId}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 60), title: `${topicName} Raw Highlights (1080p)`, description: `Verified ${topicName} raw clips.\n\nAttribution: ${allAttr(shortClips)}`, hashtags: ['#rawfootage', `#${tagWord}`, '#highlights', '#ccbysa', '#1080p'], tags: [slug, topicName.toLowerCase(), 'rawfootage', 'highlights', '1080p'] }
  };
  const longMetaByPlatform = {
    youtube: { title: `${topicName}: 5-Act Raw Breakdown & Moments`.slice(0, 58), description: `54 unique verified ${topicName} clips across 5 acts.\n\n${tsBlock}\n\nCC BY-SA / CC-BY Attribution:\n${allAttr(longClips)}\n\n#${tagWord} #Breakdown`, hashtags: [`#${tagWord}`, '#Breakdown'], tags: [slug, `${topicName.toLowerCase()} breakdown`, `${topicName.toLowerCase()} 1080p`, `${topicName.toLowerCase()} raw`, 'cc by sa footage', 'coderedengine'] },
    tiktok: { title: `${topicName} full 5-act showcase (no commentary, 1080p)`, description: `${topicName} full 5-act raw showcase #${tagWord} #${slug.replace(/-/g, '')} #1080p #showcase`, hashtags: [`#${tagWord}`, `#${slug.replace(/-/g, '')}`, '#1080p', '#showcase'], tags: [slug, topicName.toLowerCase(), '1080p', 'showcase'] },
    rumble: { title: `${topicName} Full Uncut 5-Act Showcase`, description: `54 unique ${topicName} moments, raw footage only.\n\n${tsBlock}\n\nAttribution: ${allAttr(longClips)}`, hashtags: [`#${tagWord}`, '#uncut', '#rawfootage', '#codered'], tags: [slug, topicName.toLowerCase(), 'uncut', 'raw'], category: 'Gaming', licensing: 'non_exclusive' },
    odysee: { claim_slug: `${slug}-long-${episodeId}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 60), title: `${topicName} 5-Act Technical & Visual Showcase`, description: `54 coherent ${topicName} raw moments.\n\n${tsBlock}\n\nAttribution: ${allAttr(longClips)}`, hashtags: ['#rawfootage', `#${tagWord}`, '#showcase', '#ccbysa', '#1080p'], tags: [slug, topicName.toLowerCase(), 'showcase', '1080p', 'ccbysa'] }
  };

  const shortThumbSpec = { source_clip_id: shortClips[2].clip_id, frame_sec: 1.5, crop_zoom: 1.15, badge_text_2_4_words: `${upperTopic}` };
  const longThumbSpec = { source_clip_id: longClips[0].clip_id, frame_sec: 4.0, crop_zoom: 1.18, badge_text_2_4_words: `${upperTopic}` };
  const shortCaptions = [...hookShort.map((h) => ({ text: h.caption })), ...bodyShort.flatMap((b) => b.captions)];
  const longCaptions = [...hookLong.map((h) => ({ text: h.caption })), ...chapters.flatMap((ch) => ch.segments.flatMap((s) => s.captions))];

  const scCheck = verifyTopicCoherence({ platform, format: 'short', topic, clips: shortClips, metadata: shortMetaByPlatform[platform], captions: shortCaptions, thumbnailSpec: shortThumbSpec });
  if (!scCheck.ok) throw new Error(`ERR_SHORT_TOPIC_COHERENCE_${platform}: ${scCheck.errors.join(' | ')}`);
  const lcCheck = verifyTopicCoherence({ platform, format: 'long', topic, clips: longClips, metadata: longMetaByPlatform[platform], captions: longCaptions, thumbnailSpec: longThumbSpec });
  if (!lcCheck.ok) throw new Error(`ERR_LONG_TOPIC_COHERENCE_${platform}: ${lcCheck.errors.join(' | ')}`);

  return {
    platform, topic, platform_evidence: alloc.platform_evidence,
    short_plan: { target_duration_s: 40.0, hook_3s: hookShort, body_segments: bodyShort, loop_bridge: { tail_caption: 'SPOT FRAME 1?', crossfade_audio_ms: 180 }, cover_frame: { clip_id: shortClips[2].clip_id, rel_s: 0.8, badge_text: upperTopic }, metadata: shortMetaByPlatform[platform], thumbnail_spec: shortThumbSpec },
    long_plan: { target_duration_s: 576.0, hook_3s: hookLong, chapters, metadata: longMetaByPlatform[platform], thumbnail_spec: longThumbSpec }
  };
}

export function buildRenderPlanFromRequest(req) {
  const epId = req.briefing_summary?.episode_id || 'ep_run';
  const allocs = req.platform_allocations || {};
  const platformPlans = {};
  const packagesForIndep = [];
  for (const [p, alloc] of Object.entries(allocs)) {
    platformPlans[p] = buildSinglePlatformPackage({ episodeId: epId, platform: p, alloc });
    packagesForIndep.push(alloc);
  }
  const indep = verifyPerPlatformIndependence({ platformPackages: packagesForIndep });
  if (!indep.ok) throw new Error(`ERR_PLATFORM_INDEPENDENCE: ${indep.errors.join(' | ')}`);
  const primary = platformPlans.youtube || Object.values(platformPlans)[0];
  return {
    schema_version: '2026.12.3', episode_id: epId, platform_plans: platformPlans,
    short_plan: primary.short_plan, long_plan: primary.long_plan,
    platform_metadata: {
      youtube_shorts: (platformPlans.youtube || primary).short_plan.metadata,
      youtube_long: (platformPlans.youtube || primary).long_plan.metadata,
      tiktok: (platformPlans.tiktok || primary).short_plan.metadata,
      tiktok_long: (platformPlans.tiktok || primary).long_plan.metadata,
      rumble: (platformPlans.rumble || primary).short_plan.metadata,
      rumble_long: (platformPlans.rumble || primary).long_plan.metadata,
      odysee: (platformPlans.odysee || primary).short_plan.metadata,
      odysee_long: (platformPlans.odysee || primary).long_plan.metadata
    }
  };
}

export async function emitPlanArtifacts({ req, plan, outDir }) {
  await fsp.mkdir(path.join(outDir, 'pool'), { recursive: true });
  const allocs = req.platform_allocations || {};
  const buildCutsForPlan = (pPlan, clips) => {
    const cmap = new Map(clips.map((c) => [c.clip_id, c]));
    const toCut = (seg, idx, format, chIdx = null, isHook = false) => {
      const c = cmap.get(seg.clip_id) || {};
      return {
        index: idx + 1, format, chapter_index: chIdx, is_hook_cut: isHook,
        clip_id: seg.clip_id, clip_key: c.clip_key || seg.clip_id, broadcaster_id: c.broadcaster_id || 'unknown',
        topic_slug: c.topic_slug, topic_name: c.topic_name, source_title: c.source_title,
        vod_id: c.vod_id || '', vod_offset_s: Number(c.vod_offset_s || 0),
        in_s: seg.in_s, out_s: seg.out_s, duration_s: Number((seg.out_s - seg.in_s).toFixed(3)),
        safe_crop_rect: format === 'short' ? c.safe_crop_rect_9_16 : c.safe_crop_rect_16_9,
        crop_area_ratio: format === 'short' ? (c.crop_area_ratio_9_16 ?? 1) : (c.crop_area_ratio_16_9 ?? 1),
        keyframe_dhash_hex: c.keyframe_dhash_hex, entry_dhash_hex: c.entry_dhash_hex, mid_dhash_hex: c.mid_dhash_hex, exit_dhash_hex: c.exit_dhash_hex,
        captions: seg.captions || (seg.caption ? [{ start_rel_s: 0.05, end_rel_s: 0.85, text: seg.caption, style: 'impact' }] : [])
      };
    };
    const sc = [...pPlan.short_plan.hook_3s.map((h, i) => toCut(h, i, 'short', 0, true)), ...pPlan.short_plan.body_segments.map((s, i) => toCut(s, i + 3, 'short', 1, false))];
    const lc = [...pPlan.long_plan.hook_3s.map((h, i) => toCut(h, i, 'long', 0, true)), ...pPlan.long_plan.chapters.flatMap((ch) => ch.segments.map((s, i) => toCut(s, i, 'long', ch.chapter_index, false)))];
    return { shortCuts: sc, longCuts: lc };
  };

  let primaryShort = [], primaryLong = [], allCuts = [], allCaptions = [], primaryPlan = null;
  for (const [p, pPlan] of Object.entries(plan.platform_plans || {})) {
    const clips = allocs[p]?.all_clips || req.clip_pool || [];
    const { shortCuts, longCuts } = buildCutsForPlan(pPlan, clips);
    await fsp.writeFile(path.join(outDir, `cut-${p}-short.json`), JSON.stringify({ episode_id: plan.episode_id, platform: p, topic: pPlan.topic, target_duration_s: 40.0, cuts: shortCuts }, null, 2) + '\n', 'utf8');
    await fsp.writeFile(path.join(outDir, `cut-${p}-long.json`), JSON.stringify({ episode_id: plan.episode_id, platform: p, topic: pPlan.topic, target_duration_s: 576.0, cuts: longCuts }, null, 2) + '\n', 'utf8');
    if (!primaryPlan || p === 'youtube') { primaryPlan = pPlan; primaryShort = shortCuts; primaryLong = longCuts; }
    allCuts.push(...shortCuts, ...longCuts);
    allCaptions.push(...shortCuts.flatMap((c) => c.captions.map((q) => ({ platform: p, format: 'short', clip_id: c.clip_id, y_band: [1120, 1280], x_band: [90, 880], ...q }))), ...longCuts.flatMap((c) => c.captions.map((q) => ({ platform: p, format: 'long', clip_id: c.clip_id, y_band: [860, 960], x_band: [180, 1740], ...q }))));
  }

  const chapterPlan = (primaryPlan?.long_plan?.chapters || []).map((ch) => ({ chapter_index: ch.chapter_index, title: ch.title, start_s: ch.start_s, synth_energy: ch.synth_energy, clip_count: ch.segments.length }));
  const hookCuts = { short_hook_3s: primaryPlan?.short_plan?.hook_3s || [], long_hook_3s: primaryPlan?.long_plan?.hook_3s || [] };
  const poolCuts = { episode_id: plan.episode_id, short_count: primaryShort.length, long_count: primaryLong.length, clips: Object.values(allocs).flatMap((a) => a.all_clips), cuts: allCuts };

  await Promise.all([
    fsp.writeFile(path.join(outDir, 'render-plan.json'), JSON.stringify(plan, null, 2) + '\n', 'utf8'),
    fsp.writeFile(path.join(outDir, 'cut-short.json'), JSON.stringify({ episode_id: plan.episode_id, target_duration_s: 40.0, cuts: primaryShort }, null, 2) + '\n', 'utf8'),
    fsp.writeFile(path.join(outDir, 'cut-long.json'), JSON.stringify({ episode_id: plan.episode_id, target_duration_s: 576.0, cuts: primaryLong }, null, 2) + '\n', 'utf8'),
    fsp.writeFile(path.join(outDir, 'pool.json'), JSON.stringify(poolCuts, null, 2) + '\n', 'utf8'),
    fsp.writeFile(path.join(outDir, 'pool', 'cuts.json'), JSON.stringify(poolCuts, null, 2) + '\n', 'utf8'),
    fsp.writeFile(path.join(outDir, 'caption-plan.json'), JSON.stringify({ short_safe_zone: { x: [90, 880], y: [1120, 1280] }, long_safe_zone: { x: [180, 1740], y: [860, 960] }, cues: allCaptions }, null, 2) + '\n', 'utf8'),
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
  const filterComplex = `[0:v]ass='${escAss}',format=yuv420p,split=2[vmain][vref_raw];[vref_raw]trim=duration=20,setpts=PTS-STARTPTS[vref]`;
  execFileSync('ffmpeg', [
    '-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', listPath,
    '-filter_complex', filterComplex,
    '-map', '[vmain]', '-map', '0:a',
    '-af', 'loudnorm=I=-14.0:TP=-1.5:LRA=7.0,alimiter=limit=0.78:level=disabled:asc=true',
    '-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', 'high', '-b:v', `${bitrateKbps}k`,
    '-minrate', `${minRateKbps}k`, '-maxrate', `${maxRateKbps}k`, '-bufsize', `${bufSizeKbps}k`,
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', outPath,
    '-map', '[vref]', '-an', '-c:v', 'ffv1', '-level', '3', '-g', '1', resolvedRef
  ], { stdio: 'inherit' });
}

function extractBrightThumbFromVideo({ videoPath, outThumbPath, fallbackSec = 4.5 }) {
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
  await fsp.mkdir(mediaDir, { recursive: true });
  const lutId = req.briefing_summary?.required_anti_template?.lut_id || 'high_contrast_cobalt';
  const paletteId = req.briefing_summary?.required_anti_template?.caption_palette_id || 'white_cyan_impact';
  const lutExpr = LUT_FILTERS[lutId] || LUT_FILTERS.high_contrast_cobalt;
  const rendered = { episode_id: episodeId, platforms: {}, mode: 'live_cc_render' };

  for (const [p, pPlan] of Object.entries(plan.platform_plans || {})) {
    const alloc = req.platform_allocations?.[p];
    const clips = alloc?.all_clips || [];
    const hasLocal = clips.slice(0, 76).every((c) => c.local_path && fs.existsSync(c.local_path));
    if (!hasLocal && !dryRun) throw new Error(`ERR_MISSING_LOCAL_CLIPS_FOR_${p}`);

    const shortPath = path.join(mediaDir, `${p}_short.mp4`);
    const longPath = path.join(mediaDir, `${p}_long.mp4`);
    const shortRefPath = path.join(mediaDir, `${p}_short_ref.mkv`);
    const longRefPath = path.join(mediaDir, `${p}_long_ref.mkv`);
    const thumbShort = path.join(mediaDir, `thumb-${p}-short.jpg`);
    const thumbLong = path.join(mediaDir, `thumb-${p}-long.jpg`);

    if (!hasLocal) {
      rendered.mode = 'synthetic_dry_run';
      const cutBoxes = "drawbox=x=0:y=0:w=iw:h=ih:color=blue:t=fill:enable='between(t,0.4,0.9)',drawbox=x=0:y=0:w=iw:h=ih:color=red:t=fill:enable='between(t,1.1,1.7)',drawbox=x=0:y=0:w=iw:h=ih:color=green:t=fill:enable='between(t,2.0,2.5)'";
      execFileSync('ffmpeg', [
        '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1080x1920:rate=5:duration=40',
        '-f', 'lavfi', '-i', 'anoisesrc=color=pink:amplitude=0.04:duration=40,aresample=48000',
        '-filter_complex', `[0:v]${lutExpr},${cutBoxes},format=yuv420p,split=2[vmain][vref_raw];[vref_raw]trim=duration=20,setpts=PTS-STARTPTS[vref]`,
        '-map', '[vmain]', '-map', '1:a', '-af', 'loudnorm=I=-14.0:TP=-1.5:LRA=7.0,alimiter=limit=0.78:level=disabled:asc=true',
        '-c:v', 'libx264', '-preset', 'ultrafast', '-b:v', '6500k', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-shortest', shortPath,
        '-map', '[vref]', '-an', '-c:v', 'ffv1', '-level', '3', '-g', '1', shortRefPath
      ], { stdio: 'inherit' });
      execFileSync('ffmpeg', [
        '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=2:duration=576',
        '-f', 'lavfi', '-i', 'anoisesrc=color=pink:amplitude=0.04:duration=576,aresample=48000',
        '-filter_complex', `[0:v]${lutExpr},${cutBoxes},format=yuv420p,split=2[vmain][vref_raw];[vref_raw]trim=duration=20,setpts=PTS-STARTPTS[vref]`,
        '-map', '[vmain]', '-map', '1:a', '-af', 'loudnorm=I=-14.0:TP=-1.5:LRA=7.0,alimiter=limit=0.78:level=disabled:asc=true',
        '-c:v', 'libx264', '-preset', 'ultrafast', '-b:v', '8500k', '-minrate', '8500k', '-maxrate', '8500k', '-bufsize', '17000k', '-x264-params', 'nal-hrd=cbr', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-shortest', longPath,
        '-map', '[vref]', '-an', '-c:v', 'ffv1', '-level', '3', '-g', '1', longRefPath
      ], { stdio: 'inherit' });
      execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=1:duration=1', '-frames:v', '1', '-q:v', '3', thumbShort], { stdio: 'ignore' });
      execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=1:duration=1', '-frames:v', '1', '-q:v', '3', thumbLong], { stdio: 'ignore' });
    } else {
      const cutShort = JSON.parse(await fsp.readFile(`${runDir}/cut-${p}-short.json`, 'utf8'));
      const cutLong = JSON.parse(await fsp.readFile(`${runDir}/cut-${p}-long.json`, 'utf8'));
      const clipMap = new Map(clips.map((c) => [c.clip_id, c]));
      await assembleRealMaster({
        cuts: cutShort.cuts, clipMap, outPath: shortPath, refOutPath: shortRefPath, assPath: path.join(mediaDir, `${p}_short.ass`),
        segDir: path.join(mediaDir, `segs_${p}_short`), width: 1080, height: 1920, fps: 60,
        bitrateKbps: 6500, minRateKbps: 6000, maxRateKbps: 8500, bufSizeKbps: 13000,
        lutExpr, paletteId, marginL: 90, marginR: 200, marginV: 640, fontSize: 68
      });
      await assembleRealMaster({
        cuts: cutLong.cuts, clipMap, outPath: longPath, refOutPath: longRefPath, assPath: path.join(mediaDir, `${p}_long.ass`),
        segDir: path.join(mediaDir, `segs_${p}_long`), width: 1920, height: 1080, fps: 30,
        bitrateKbps: 8500, minRateKbps: 7500, maxRateKbps: 11500, bufSizeKbps: 17000,
        lutExpr, paletteId, marginL: 180, marginR: 180, marginV: 120, fontSize: 58
      });
      extractBrightThumbFromVideo({ videoPath: shortPath, outThumbPath: thumbShort, fallbackSec: 5.0 });
      extractBrightThumbFromVideo({ videoPath: longPath, outThumbPath: thumbLong, fallbackSec: 15.0 });
      await fsp.rm(path.join(mediaDir, `segs_${p}_short`), { recursive: true, force: true }).catch(() => {});
      await fsp.rm(path.join(mediaDir, `segs_${p}_long`), { recursive: true, force: true }).catch(() => {});
    }
    rendered.platforms[p] = { shortPath, longPath, shortRefPath, longRefPath, thumbShort, thumbLong, topic: pPlan.topic };
  }
  await fsp.writeFile(path.join(runDir, '05a-rendered-platforms.json'), JSON.stringify(rendered, null, 2) + '\n', 'utf8');
  return rendered;
}
