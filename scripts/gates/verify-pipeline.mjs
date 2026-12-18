import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { parseCliArgs } from '../../os/core/cli-args.mjs';
import { hammingDistanceHex } from '../analyze-clips.mjs';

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

function probeMedia(filePath) {
  const raw = execFileSync('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', filePath], { encoding: 'utf8' });
  const info = JSON.parse(raw);
  const vs = (info.streams || []).find((s) => s.codec_type === 'video');
  const [num, den] = String(vs?.r_frame_rate || '30/1').split('/').map(Number);
  return {
    width: Number(vs?.width || 0),
    height: Number(vs?.height || 0),
    fps: den ? num / den : 30,
    duration_s: Number(info.format?.duration || 0),
    bitrate_bps: Number(info.format?.bit_rate || 0),
    size_bytes: fs.statSync(filePath).size
  };
}

function countHookSceneCuts(filePath, windowSec = 3.2) {
  const out = execFileSync('ffmpeg', [
    '-v', 'info', '-i', filePath, '-t', String(windowSec),
    '-vf', "select='gt(scene,0.14)',showinfo", '-f', 'null', '-'
  ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const times = [];
  for (const line of out.split(/\r?\n/)) {
    const m = /pts_time:([0-9.]+)/.exec(line);
    if (m && Number(m[1]) <= 3.15) times.push(Number(m[1]));
  }
  return times;
}

function measureLoudnessEbur128(filePath) {
  const out = execFileSync('ffmpeg', [
    '-v', 'info', '-i', filePath, '-t', '120', '-af', 'ebur128=peak=true', '-f', 'null', '-'
  ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const matchesI = Array.from(out.matchAll(/I:\s*(-?[0-9.]+)\s*LUFS/g));
  const matchesTp = Array.from(out.matchAll(/Peak:\s*(-?[0-9.]+)\s*dBFS/g));
  const lufs = matchesI.length ? Number(matchesI[matchesI.length - 1][1]) : -99;
  const tp = matchesTp.length ? Number(matchesTp[matchesTp.length - 1][1]) : 0;
  return { lufs, true_peak_db: tp };
}

function checkBlackBorders(filePath, expectedW, expectedH) {
  const out = execFileSync('ffmpeg', [
    '-v', 'info', '-ss', '1.5', '-i', filePath, '-t', '2', '-vf', 'cropdetect=limit=24:round=2:skip=0', '-f', 'null', '-'
  ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const matches = Array.from(out.matchAll(/crop=([0-9]+):([0-9]+):([0-9]+):([0-9]+)/g));
  if (!matches.length) return true;
  const last = matches[matches.length - 1];
  const cw = Number(last[1]), ch = Number(last[2]);
  return cw >= expectedW - 12 && ch >= expectedH - 12;
}

function checkThumbNonBlack(thumbPath) {
  if (!fs.existsSync(thumbPath)) return { ok: false, reason: `missing ${thumbPath}` };
  const size = fs.statSync(thumbPath).size;
  if (size < 10240 || size >= 2000000) return { ok: false, reason: `thumb size=${size} out of [10240, 2000000)` };
  const stats = execFileSync('ffmpeg', ['-v', 'info', '-i', thumbPath, '-vf', 'signalstats,metadata=print:file=-', '-f', 'null', '-'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const m = /lavfi\.signalstats\.YAVG=([0-9.]+)/.exec(stats);
  const yavg = m ? Number(m[1]) : 0;
  if (yavg < 35 || yavg > 220) return { ok: false, reason: `thumb YAVG=${yavg} out of [35..220]` };
  return { ok: true, size, yavg };
}

export async function runVerifyPipeline({ stage = 'pre-render', episodeDir, dryRun = false }) {
  if (!episodeDir) throw new Error('ERR_USAGE: provide --stage pre-render|pre-publish --episode <id_or_dir>');
  const epId = path.basename(episodeDir);
  const briefing = readJsonIfExists(path.join(episodeDir, 'virality-briefing.json')) || readJsonIfExists('state/virality-briefing.json');
  const cutShort = readJsonIfExists(path.join(episodeDir, 'cut-short.json'));
  const cutLong = readJsonIfExists(path.join(episodeDir, 'cut-long.json'));
  const poolCuts = readJsonIfExists(path.join(episodeDir, 'pool', 'cuts.json')) || readJsonIfExists(path.join(episodeDir, 'pool.json'));
  const captionPlan = readJsonIfExists(path.join(episodeDir, 'caption-plan.json'));
  const chapterPlan = readJsonIfExists(path.join(episodeDir, 'chapter-plan.json'));
  const hookCuts = readJsonIfExists(path.join(episodeDir, 'hook-cuts.json'));
  const renderPlan = readJsonIfExists(path.join(episodeDir, 'render-plan.json'));
  const gates = {};

  const g1Errors = [];
  if (!briefing) g1Errors.push('missing virality-briefing.json');
  else {
    try {
      const schema = JSON.parse(fs.readFileSync('schemas/virality-briefing.schema.json', 'utf8'));
      const ajv = new Ajv2020({ allErrors: true });
      addFormats(ajv);
      const v = ajv.compile(schema);
      if (!v(briefing)) g1Errors.push(`schema_invalid: ${ajv.errorsText(v.errors)}`);
    } catch (e) { g1Errors.push(`schema_load_err: ${e.message}`); }
    const freshSources = new Set((briefing.global_evidence_sources || []).filter((s) => s.http_status >= 200 && s.http_status < 300 && (Date.now() - Date.parse(s.checked_at_utc)) <= 6 * 3600000).map((s) => s.source_name));
    if (freshSources.size < 4) g1Errors.push(`fresh_global_sources=${freshSources.size} < 4`);
    if ((briefing.master_broadcast_decision?.heat_score || 0) < 52) g1Errors.push('heat_score < 52');
  }
  gates.G1 = { pass: g1Errors.length === 0, errors: g1Errors };

  const g2Errors = [];
  const sCuts = cutShort?.cuts || [];
  const lCuts = cutLong?.cuts || [];
  if (sCuts.length !== 22) g2Errors.push(`cut-short count ${sCuts.length} !== 22`);
  if (lCuts.length !== 54) g2Errors.push(`cut-long count ${lCuts.length} !== 54`);
  if (!poolCuts) g2Errors.push('missing pool/cuts.json');
  const allCuts = [...sCuts, ...lCuts];
  const idSet = new Set(allCuts.map((c) => c.clip_id));
  if (idSet.size !== allCuts.length) g2Errors.push(`duplicate_or_shared_clip_id: unique=${idSet.size} total=${allCuts.length}`);
  for (let i = 0; i < allCuts.length; i += 1) {
    for (let j = i + 1; j < allCuts.length; j += 1) {
      if (allCuts[i].keyframe_dhash_hex && allCuts[j].keyframe_dhash_hex && hammingDistanceHex(allCuts[i].keyframe_dhash_hex, allCuts[j].keyframe_dhash_hex) < 8) {
        g2Errors.push(`dHash_collision: ${allCuts[i].clip_id} vs ${allCuts[j].clip_id}`);
        break;
      }
    }
    if (g2Errors.length > 5) break;
  }
  gates.G2 = { pass: g2Errors.length === 0, errors: g2Errors };

  const g3Errors = [];
  const bCounts = new Map();
  for (const c of allCuts) {
    const b = c.broadcaster_id || 'unknown';
    bCounts.set(b, (bCounts.get(b) || 0) + 1);
    if (c.crop_area_ratio !== undefined && c.crop_area_ratio < 0.65) g3Errors.push(`crop_area_ratio < 0.65 on ${c.clip_id}`);
  }
  if (bCounts.size < 12) g3Errors.push(`distinct_broadcasters=${bCounts.size} < 12`);
  for (const [b, cnt] of bCounts) if (cnt > 11) g3Errors.push(`broadcaster_${b}_count=${cnt} > 11`);
  gates.G3 = { pass: g3Errors.length === 0, errors: g3Errors };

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
  if (!captionPlan || !chapterPlan || !hookCuts || !renderPlan) g5Errors.push('missing caption-plan/chapter-plan/hook-cuts/render-plan');
  else {
    if ((chapterPlan.chapters || []).length !== 5) g5Errors.push(`chapters=${chapterPlan.chapters?.length} !== 5`);
    if ((hookCuts.short_hook_3s || []).length < 3 || (hookCuts.long_hook_3s || []).length < 3) g5Errors.push('hook_3s < 3 cuts');
    for (const cue of captionPlan.cues || []) {
      const wc = String(cue.text || '').trim().split(/\s+/).filter(Boolean).length;
      if (wc < 1 || wc > 4) g5Errors.push(`caption_words=${wc} out of [1..4]: ${cue.text}`);
    }
  }
  gates.G5 = { pass: g5Errors.length === 0, errors: g5Errors };

  const stageGates = ['G1', 'G2', 'G3', 'G4', 'G5'];
  if (stage === 'pre-publish') {
    const mediaDir = `tmp/${epId}`;
    const shortMp4 = path.join(mediaDir, 'short.mp4');
    const longMp4 = path.join(mediaDir, 'long.mp4');
    const metrics = readJsonIfExists(path.join(episodeDir, 'video-metrics.json'));

    const g6Errors = [];
    let sMeta = null, lMeta = null;
    if (!fs.existsSync(shortMp4)) g6Errors.push(`missing ${shortMp4}`);
    else {
      sMeta = probeMedia(shortMp4);
      if (sMeta.width !== 1080 || sMeta.height !== 1920) g6Errors.push(`short res ${sMeta.width}x${sMeta.height} !== 1080x1920`);
      if (sMeta.duration_s < 36 || sMeta.duration_s > 45) g6Errors.push(`short dur=${sMeta.duration_s}s out of [36..45]`);
      if (sMeta.bitrate_bps < 6000000) g6Errors.push(`short bitrate=${sMeta.bitrate_bps} < 6000000`);
      if (sMeta.size_bytes > 64 * 1024 * 1024) g6Errors.push(`short size=${sMeta.size_bytes} > 64 MiB`);
    }
    if (!fs.existsSync(longMp4)) g6Errors.push(`missing ${longMp4}`);
    else {
      lMeta = probeMedia(longMp4);
      if (lMeta.width < 1920 || lMeta.height < 1080) g6Errors.push(`long res ${lMeta.width}x${lMeta.height} < 1920x1080`);
      if (lMeta.duration_s < 540) g6Errors.push(`long dur=${lMeta.duration_s}s < 540s`);
      if (lMeta.bitrate_bps < 8000000) g6Errors.push(`long bitrate=${lMeta.bitrate_bps} < 8000000`);
      if (lMeta.size_bytes > 1536 * 1024 * 1024) g6Errors.push(`long size=${lMeta.size_bytes} > 1536 MiB`);
    }
    gates.G6 = { pass: g6Errors.length === 0, errors: g6Errors, measured: { short: sMeta, long: lMeta } };

    const g7Errors = [];
    if (sMeta && countHookSceneCuts(shortMp4).length < 3) g7Errors.push('short hook scene cuts < 3 inside 3.15s');
    if (lMeta && countHookSceneCuts(longMp4).length < 3) g7Errors.push('long hook scene cuts < 3 inside 3.15s');
    gates.G7 = { pass: g7Errors.length === 0, errors: g7Errors };

    const g8Errors = [];
    if (!dryRun) {
      if (!metrics || !metrics.ok) g8Errors.push(`video-metrics.json missing or ok=false (${JSON.stringify(metrics?.failures || [])})`);
      if (Number(metrics?.short?.vmaf || 0) < 88) g8Errors.push(`short.vmaf=${metrics?.short?.vmaf} < 88`);
      if (Number(metrics?.long?.vmaf || 0) < 88) g8Errors.push(`long.vmaf=${metrics?.long?.vmaf} < 88`);
      if (Number(metrics?.short?.speech_prob_max ?? 1) >= 0.05) g8Errors.push(`short.speech_prob_max=${metrics?.short?.speech_prob_max} >= 0.05`);
      if (Number(metrics?.long?.speech_prob_max ?? 1) >= 0.05) g8Errors.push(`long.speech_prob_max=${metrics?.long?.speech_prob_max} >= 0.05`);
    }
    for (const [lbl, mp] of [['short', shortMp4], ['long', longMp4]]) {
      if (fs.existsSync(mp)) {
        const ld = measureLoudnessEbur128(mp);
        if (ld.lufs < -15.5 || ld.lufs > -12.5) g8Errors.push(`${lbl} LUFS=${ld.lufs} out of [-15.5, -12.5]`);
        if (ld.true_peak_db > -1.0) g8Errors.push(`${lbl} true_peak=${ld.true_peak_db} > -1.0`);
      }
    }
    gates.G8 = {
      pass: g8Errors.length === 0,
      errors: g8Errors,
      metrics_summary: metrics ? {
        short: { vmaf: metrics.short?.vmaf, speech_prob_max: metrics.short?.speech_prob_max },
        long: { vmaf: metrics.long?.vmaf, speech_prob_max: metrics.long?.speech_prob_max }
      } : null
    };

    const g9Errors = [];
    if (sMeta && !checkBlackBorders(shortMp4, 1080, 1920)) g9Errors.push('short black border > 1%');
    if (lMeta && !checkBlackBorders(longMp4, 1920, 1080)) g9Errors.push('long black border > 1%');
    for (const cue of captionPlan?.cues || []) {
      if (cue.format === 'short' && (cue.y_band?.[0] < 1080 || cue.y_band?.[1] > 1320)) g9Errors.push('short caption y_band out of [1080..1320]');
      if (cue.format === 'long' && (cue.y_band?.[0] < 840 || cue.y_band?.[1] > 975)) g9Errors.push('long caption y_band out of [840..975]');
    }
    gates.G9 = { pass: g9Errors.length === 0, errors: g9Errors };

    const g10Errors = [];
    const pm = renderPlan?.platform_metadata || {};
    if ((pm.youtube_shorts?.title || '').length > 50) g10Errors.push('yt_shorts title > 50');
    if ((pm.youtube_long?.title || '').length > 58) g10Errors.push('yt_long title > 58');
    for (const p of ['youtube_shorts', 'youtube_long', 'tiktok', 'rumble', 'odysee']) {
      const tr = checkThumbNonBlack(path.join(mediaDir, `thumb-${p}.jpg`));
      if (!tr.ok) g10Errors.push(`${p}: ${tr.reason}`);
    }
    gates.G10 = { pass: g10Errors.length === 0, errors: g10Errors };
    stageGates.push('G6', 'G7', 'G8', 'G9', 'G10');
  }

  const failed = stageGates.filter((g) => !gates[g]?.pass);
  const summary = { episode_dir: episodeDir, stage, passed_count: stageGates.length - failed.length, total_count: stageGates.length, all_pass: failed.length === 0, gates };
  const outFile = stage === 'pre-render' ? '04-pre-render-gates.json' : '05-pre-publish-proof.json';
  await fsp.mkdir(episodeDir, { recursive: true });
  await fsp.writeFile(path.join(episodeDir, outFile), JSON.stringify(summary, null, 2) + '\n', 'utf8');
  if (!summary.all_pass) throw new Error(`ERR_VERIFY_PIPELINE_FAILED_${stage}: ${JSON.stringify(failed)}`);
  return summary;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const { flags, positionals } = parseCliArgs(process.argv);
  const stage = String(flags.stage || 'pre-render');
  const epArg = flags.episode || flags['episode-id'] || flags.dir || positionals[0];
  if (!epArg) { console.error('Usage: node scripts/gates/verify-pipeline.mjs --stage pre-render|pre-publish --episode <id_or_dir>'); process.exit(2); }
  const res = await runVerifyPipeline({ stage, episodeDir: resolveEpisodeDir(String(epArg)), dryRun: Boolean(flags['dry-run']) });
  console.log(JSON.stringify(res, null, 2));
}