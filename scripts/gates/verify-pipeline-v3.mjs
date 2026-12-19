import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { parseCliArgs } from '../../os/core/cli-args.mjs';
import { hammingDistanceHex, SHORT_CLIP_COUNT, LONG_CLIP_COUNT, MIN_DISTINCT_BROADCASTER_EPISODE, MAX_CLIPS_PER_BROADCASTER, assertAllocationReadiness } from '../analyze-clips.mjs';
import { emitPublishSamples } from './emit-publish-samples.mjs';
import { verifyTopicCoherence, verifyPerPlatformIndependence } from './topic-coherence.mjs';
import { verifySameDayTrendsGate } from './verify-same-day-trends.mjs';

function resolveEpisodeDir(epArg) {
  if (!epArg) return null;
  if (fs.existsSync(epArg) && fs.statSync(epArg).isDirectory()) return epArg;
  for (const candidate of [`os/state/runs/${epArg}`, `runs/${epArg}`, `out/${epArg}`]) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return `os/state/runs/${epArg}`;
}

function readJsonIfExists(p) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; }
}

function runFfmpegSync(bin, args) {
  return spawnSync(bin, args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
}

function probeMedia(filePath) {
  const r = runFfmpegSync('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', filePath]);
  const info = JSON.parse(r.stdout || '{}');
  const vs = (info.streams || []).find((s) => s.codec_type === 'video');
  const [num, den] = String(vs?.r_frame_rate || '30/1').split('/').map(Number);
  return { width: Number(vs?.width || 0), height: Number(vs?.height || 0), fps: den ? num / den : 30, duration_s: Number(info.format?.duration || 0), bitrate_bps: Number(info.format?.bit_rate || 0), size_bytes: fs.statSync(filePath).size };
}

function countHookSceneCuts(filePath, windowSec = 3.2) {
  const r = runFfmpegSync('ffmpeg', ['-v', 'info', '-i', filePath, '-t', String(windowSec), '-vf', "select='gt(scene,0.14)',showinfo", '-f', 'null', '-']);
  const combined = `${r.stdout || ''}\n${r.stderr || ''}`;
  return combined.split(/\r?\n/).map((l) => /pts_time:([0-9.]+)/.exec(l)).filter((m) => m && Number(m[1]) <= 3.15).map((m) => Number(m[1]));
}

function measureLoudnessEbur128(filePath) {
  const r = runFfmpegSync('ffmpeg', ['-v', 'info', '-i', filePath, '-t', '120', '-af', 'ebur128=peak=true', '-f', 'null', '-']);
  const combined = `${r.stdout || ''}\n${r.stderr || ''}`;
  const matchesI = Array.from(combined.matchAll(/I:\s*(-?[0-9.]+)\s*LUFS/g));
  const matchesTp = Array.from(combined.matchAll(/Peak:\s*(-?[0-9.]+)\s*dBFS/g));
  return { lufs: matchesI.length ? Number(matchesI[matchesI.length - 1][1]) : -99, true_peak_db: matchesTp.length ? Number(matchesTp[matchesTp.length - 1][1]) : 0 };
}

function checkBlackBorders(filePath, expectedW, expectedH) {
  const r = runFfmpegSync('ffmpeg', ['-v', 'info', '-ss', '1.5', '-i', filePath, '-t', '2', '-vf', 'cropdetect=limit=24:round=2:skip=0', '-f', 'null', '-']);
  const combined = `${r.stdout || ''}\n${r.stderr || ''}`;
  const matches = Array.from(combined.matchAll(/crop=([0-9]+):([0-9]+):([0-9]+):([0-9]+)/g));
  if (!matches.length) return true;
  const last = matches[matches.length - 1];
  return Number(last[1]) >= expectedW - 12 && Number(last[2]) >= expectedH - 12;
}

function checkThumbNonBlack(thumbPath) {
  if (!fs.existsSync(thumbPath)) return { ok: false, reason: `missing ${thumbPath}` };
  const size = fs.statSync(thumbPath).size;
  if (size < 10240 || size >= 2000000) return { ok: false, reason: `thumb size=${size} out of [10240, 2000000)` };
  const r = runFfmpegSync('ffmpeg', ['-v', 'info', '-i', thumbPath, '-vf', 'signalstats,metadata=print:file=-', '-f', 'null', '-']);
  const m = /lavfi\.signalstats\.YAVG=([0-9.]+)/.exec(`${r.stdout || ''}\n${r.stderr || ''}`);
  const yavg = m ? Number(m[1]) : 0;
  if (yavg < 35 || yavg > 220) return { ok: false, reason: `thumb YAVG=${yavg} out of [35..220]` };
  return { ok: true, size, yavg };
}

export async function runVerifyPipeline({ stage = 'pre-render', episodeDir, dryRun = false, requireRealPool = true }) {
  if (!episodeDir) throw new Error('ERR_USAGE: provide --stage pre-render|pre-publish --episode <id_or_dir>');
  const epId = path.basename(episodeDir);
  const briefing = readJsonIfExists(path.join(episodeDir, 'virality-briefing.json'));
  const req = readJsonIfExists(path.join(episodeDir, 'prompt-pack-request.json'));
  const renderPlan = readJsonIfExists(path.join(episodeDir, 'render-plan.json'));
  const captionPlan = readJsonIfExists(path.join(episodeDir, 'caption-plan.json'));
  const chapterPlan = readJsonIfExists(path.join(episodeDir, 'chapter-plan.json'));
  const hookCuts = readJsonIfExists(path.join(episodeDir, 'hook-cuts.json'));
  const gates = {};

  if (requireRealPool && req?.dry_run_fixture_mode === true) {
    throw new Error('ERR_SYNTHETIC_FIXTURE_MODE_FORBIDDEN_FOR_REAL_POOL_GO');
  }

  const g1Errors = [];
  if (!briefing) g1Errors.push('missing virality-briefing.json');
  else {
    try {
      const schemaPath = fs.existsSync('schemas/virality-briefing-v3.schema.json') ? 'schemas/virality-briefing-v3.schema.json' : 'schemas/virality-briefing.schema.json';
      const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
      const ajv = new Ajv2020({ allErrors: true });
      addFormats(ajv);
      const v = ajv.compile(schema);
      if (!v(briefing)) g1Errors.push(`schema_invalid: ${ajv.errorsText(v.errors)}`);
    } catch (e) { g1Errors.push(`schema_load_err: ${e.message}`); }
    const freshSources = new Set((briefing.global_evidence_sources || []).filter((s) => s.http_status >= 200 && s.http_status < 300 && (Date.now() - Date.parse(s.checked_at_utc)) <= 24 * 3600000).map((s) => s.source_name));
    if (freshSources.size < 4) g1Errors.push(`fresh_global_sources=${freshSources.size} < 4`);
  }
  gates.G1 = { pass: g1Errors.length === 0, errors: g1Errors };

  const g2Errors = [], g3Errors = [], g11Errors = [], g12Errors = [];
  const pPlans = renderPlan?.platform_plans || {};
  const pAllocs = req?.platform_allocations || {};
  const pEntries = Object.entries(pPlans);
  const expShort = Number(req?.constraints?.short_clip_count || SHORT_CLIP_COUNT);
  const expLong = Number(req?.constraints?.long_clip_count || LONG_CLIP_COUNT);

  if (!pEntries.length) g2Errors.push('missing platform_plans');
  try {
    assertAllocationReadiness({
      allocations: pAllocs,
      skipped: req?.briefing_summary?.skipped_platforms || {},
      shortCount: expShort,
      longCount: expLong
    });
  } catch (err) {
    g2Errors.push(String(err.message || err));
  }
  const planKeys = Object.keys(pPlans).sort();
  const allocKeys = Object.keys(pAllocs).sort();
  if (planKeys.join(',') !== allocKeys.join(',')) g2Errors.push(`platform_plans/allocation mismatch plans=${planKeys.join(',')} allocations=${allocKeys.join(',')}`);
  for (const [p, pPlan] of pEntries) {
    const sCuts = readJsonIfExists(path.join(episodeDir, `cut-${p}-short.json`))?.cuts || [];
    const lCuts = readJsonIfExists(path.join(episodeDir, `cut-${p}-long.json`))?.cuts || [];
    if (sCuts.length !== expShort) g2Errors.push(`${p}: short cuts ${sCuts.length} !== ${expShort}`);
    if (lCuts.length !== expLong) g2Errors.push(`${p}: long cuts ${lCuts.length} !== ${expLong}`);
    const allCuts = [...sCuts, ...lCuts];
    if (requireRealPool && allCuts.some((c) => String(c.clip_id).startsWith('dry_'))) {
      g2Errors.push(`${p}: synthetic dry_* clip_id detected in real-pool gate`);
    }
    if (new Set(allCuts.map((c) => c.clip_id)).size !== allCuts.length) g2Errors.push(`${p}: intra-platform duplicate clip_id`);
    for (let i = 0; i < allCuts.length; i += 1) {
      for (let j = i + 1; j < allCuts.length; j += 1) {
        if (allCuts[i].keyframe_dhash_hex && allCuts[j].keyframe_dhash_hex && hammingDistanceHex(allCuts[i].keyframe_dhash_hex, allCuts[j].keyframe_dhash_hex) < 8) {
          g2Errors.push(`${p}: dHash_collision ${allCuts[i].clip_id} vs ${allCuts[j].clip_id}`);
          break;
        }
      }
      if (g2Errors.length > 5) break;
    }

    const alloc = pAllocs[p] || {};
    const clipMap = new Map([...(alloc.short_clips || []), ...(alloc.long_clips || [])].map((c) => [c.clip_id, c]));
    const bCounts = new Map();
    for (const c of allCuts) {
      bCounts.set(c.broadcaster_id || 'unknown', (bCounts.get(c.broadcaster_id || 'unknown') || 0) + 1);
      const srcClip = clipMap.get(c.clip_id);
      if (requireRealPool && srcClip && srcClip.visual_audit_passed !== true) {
        g12Errors.push(`${p}: clip ${c.clip_id} missing visual_audit_passed=true`);
      }
      const needSrc = Number(c.duration_s || 0) * Number(c.speed || 1.0);
      if (srcClip && Number(srcClip.duration_s || 0) > 0 && needSrc > Number(srcClip.duration_s) + 0.25) {
        g12Errors.push(`${p}: clip ${c.clip_id} would loop (need=${needSrc.toFixed(2)}s > clip=${srcClip.duration_s}s)`);
      }
    }
    if (bCounts.size < MIN_DISTINCT_BROADCASTER_EPISODE) g3Errors.push(`${p}: distinct_broadcasters=${bCounts.size} < ${MIN_DISTINCT_BROADCASTER_EPISODE}`);
    for (const [b, cnt] of bCounts) if (cnt > MAX_CLIPS_PER_BROADCASTER) g3Errors.push(`${p}: broadcaster ${b} count=${cnt} > ${MAX_CLIPS_PER_BROADCASTER}`);

    const sRes = verifyTopicCoherence({
      platform: p, format: 'short', topic: pPlan.topic, clips: alloc.short_clips || [],
      metadata: pPlan.short_plan.metadata,
      captions: [...pPlan.short_plan.hook_3s.map((h) => ({ text: h.caption })), ...pPlan.short_plan.body_segments.flatMap((b) => b.captions)],
      thumbnailSpec: pPlan.short_plan.thumbnail_spec
    });
    if (!sRes.ok) g11Errors.push(...sRes.errors);
    const lRes = verifyTopicCoherence({
      platform: p, format: 'long', topic: pPlan.topic, clips: alloc.long_clips || [],
      metadata: pPlan.long_plan.metadata,
      captions: [...pPlan.long_plan.hook_3s.map((h) => ({ text: h.caption })), ...pPlan.long_plan.chapters.flatMap((ch) => ch.segments.flatMap((s) => s.captions))],
      thumbnailSpec: pPlan.long_plan.thumbnail_spec
    });
    if (!lRes.ok) g11Errors.push(...lRes.errors);
  }
  const indep = verifyPerPlatformIndependence({ platformPackages: Object.values(pAllocs) });
  if (!indep.ok) g2Errors.push(...indep.errors);
  gates.G2 = { pass: g2Errors.length === 0, errors: g2Errors };
  gates.G3 = { pass: g3Errors.length === 0, errors: g3Errors };
  gates.G11 = { pass: g11Errors.length === 0, errors: g11Errors };
  gates.G12 = { pass: g12Errors.length === 0, errors: g12Errors };
  const g13 = verifySameDayTrendsGate({ platformPlans: pPlans, skipped: req?.briefing_summary?.skipped_platforms || {} });
  gates.G13 = { pass: g13.ok, errors: g13.errors };

  const g4Errors = [];
  const hist = readJsonIfExists('state/episode-history.json') || [];
  const recent = (Array.isArray(hist) ? hist : (hist.episodes || [])).slice(-5);
  const curFp = briefing?.anti_template_fingerprint;
  if (!curFp) g4Errors.push('missing anti_template_fingerprint');
  else if (recent.length > 0) {
    const prev = recent[recent.length - 1].anti_template_fingerprint || {};
    const diffs = ['lut_id', 'caption_palette_id', 'synth_key', 'hook_cut_pattern_id'].filter((k) => prev[k] && prev[k] !== curFp[k]).length;
    if (Object.keys(prev).length >= 4 && diffs < 3) g4Errors.push(`rotation_vs_t1_diffs=${diffs} < 3`);
  }
  gates.G4 = { pass: g4Errors.length === 0, errors: g4Errors };

  const g5Errors = [];
  if (!captionPlan || !chapterPlan || !hookCuts || !renderPlan) g5Errors.push('missing caption/chapter/hook/render-plan');
  else {
    if ((chapterPlan.chapters || []).length !== 5) g5Errors.push(`chapters=${chapterPlan.chapters?.length} !== 5`);
    if ((hookCuts.short_hook_3s || []).length < 3 || (hookCuts.long_hook_3s || []).length < 3) g5Errors.push('hook_3s < 3');
    for (const cue of captionPlan.cues || []) {
      const wc = String(cue.text || '').trim().split(/\s+/).filter(Boolean).length;
      if (wc < 1 || wc > 4) g5Errors.push(`caption_words=${wc} out of [1..4]: ${cue.text}`);
    }
  }
  gates.G5 = { pass: g5Errors.length === 0, errors: g5Errors };

  const stageGates = ['G1', 'G2', 'G3', 'G4', 'G5', 'G11', 'G12', 'G13'];
  if (stage === 'pre-publish') {
    const mediaDir = `tmp/${epId}`;
    const g6Errors = [], g7Errors = [], g8Errors = [], g9Errors = [], g10Errors = [];
    for (const [p] of pEntries) {
      const sMp4 = path.join(mediaDir, `${p}_short.mp4`);
      const lMp4 = path.join(mediaDir, `${p}_long.mp4`);
      const metrics = readJsonIfExists(path.join(episodeDir, `video-metrics-${p}.json`));
      if (!fs.existsSync(sMp4)) g6Errors.push(`missing ${sMp4}`);
      else {
        const sm = probeMedia(sMp4);
        if (sm.width !== 1080 || sm.height !== 1920 || sm.duration_s < 36 || sm.duration_s > 45 || sm.bitrate_bps < 6000000) g6Errors.push(`${p}_short failed bar`);
        if (countHookSceneCuts(sMp4).length < 3) g7Errors.push(`${p}_short hook cuts < 3`);
        const ld = measureLoudnessEbur128(sMp4);
        if (ld.lufs < -15.5 || ld.lufs > -12.5 || ld.true_peak_db > -1.0) g8Errors.push(`${p}_short LUFS/TP fail: ${JSON.stringify(ld)}`);
        if (!checkBlackBorders(sMp4, 1080, 1920)) g9Errors.push(`${p}_short black border`);
      }
      if (!fs.existsSync(lMp4)) g6Errors.push(`missing ${lMp4}`);
      else {
        const lm = probeMedia(lMp4);
        if (lm.width < 1920 || lm.height < 1080 || lm.duration_s < 540 || lm.bitrate_bps < 8000000) g6Errors.push(`${p}_long failed bar`);
        if (countHookSceneCuts(lMp4).length < 3) g7Errors.push(`${p}_long hook cuts < 3`);
        const ld = measureLoudnessEbur128(lMp4);
        if (ld.lufs < -15.5 || ld.lufs > -12.5 || ld.true_peak_db > -1.0) g8Errors.push(`${p}_long LUFS/TP fail: ${JSON.stringify(ld)}`);
        if (!checkBlackBorders(lMp4, 1920, 1080)) g9Errors.push(`${p}_long black border`);
      }
      if (!dryRun) {
        if (!metrics || !metrics.ok || Number(metrics.short?.vmaf || 0) < 88 || Number(metrics.long?.vmaf || 0) < 88 || Number(metrics.short?.speech_prob_max ?? 1) >= 0.05 || Number(metrics.long?.speech_prob_max ?? 1) >= 0.05) {
          g8Errors.push(`${p}: video-metrics-${p}.json failed VMAF>=88 or speech_prob<0.05`);
        }
      }
      for (const f of ['short', 'long']) {
        const tr = checkThumbNonBlack(path.join(mediaDir, `thumb-${p}-${f}.jpg`));
        if (!tr.ok) g10Errors.push(`${p}/${f}: ${tr.reason}`);
      }
    }
    try {
      await emitPublishSamples({ episodeDir, mediaDir });
    } catch (err) {
      g10Errors.push(`samples_emit_failed: ${String(err.message || err)}`);
    }
    gates.G6 = { pass: g6Errors.length === 0, errors: g6Errors };
    gates.G7 = { pass: g7Errors.length === 0, errors: g7Errors };
    gates.G8 = { pass: g8Errors.length === 0, errors: g8Errors };
    gates.G9 = { pass: g9Errors.length === 0, errors: g9Errors };
    gates.G10 = { pass: g10Errors.length === 0, errors: g10Errors };
    stageGates.push('G6', 'G7', 'G8', 'G9', 'G10');
  }

  const failed = stageGates.filter((g) => !gates[g]?.pass);
  const summary = { episode_dir: episodeDir, stage, real_pool_verified: Boolean(requireRealPool && req?.dry_run_fixture_mode !== true), passed_count: stageGates.length - failed.length, total_count: stageGates.length, all_pass: failed.length === 0, gates };
  await fsp.mkdir(episodeDir, { recursive: true });
  await fsp.writeFile(path.join(episodeDir, stage === 'pre-render' ? '04-pre-render-gates.json' : '05-pre-publish-proof.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');
  if (!summary.all_pass) throw new Error(`ERR_VERIFY_PIPELINE_FAILED_${stage}: ${JSON.stringify(failed)}`);
  return summary;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const { flags, positionals } = parseCliArgs(process.argv);
  const stage = String(flags.stage || 'pre-render');
  const epArg = flags.episode || flags['episode-id'] || flags.dir || positionals[0];
  if (!epArg) { console.error('Usage: node scripts/gates/verify-pipeline-v3.mjs --stage pre-render|pre-publish --episode <id_or_dir>'); process.exit(2); }
  const dryRun = Boolean(flags['dry-run']);
  const requireRealPool = flags['require-real-pool'] !== undefined ? Boolean(flags['require-real-pool']) : !dryRun;
  const res = await runVerifyPipeline({ stage, episodeDir: resolveEpisodeDir(String(epArg)), dryRun, requireRealPool });
  console.log(JSON.stringify(res, null, 2));
}
