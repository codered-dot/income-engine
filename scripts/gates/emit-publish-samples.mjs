import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { parseCliArgs } from '../../os/core/cli-args.mjs';

export const SAMPLE_PLATFORMS = ['youtube', 'tiktok', 'rumble', 'odysee'];
export const CONTACT_COLS = 8;
export const CONTACT_ROWS = 4;
export const CONTACT_FRAMES = CONTACT_COLS * CONTACT_ROWS;

function readJsonIfExists(p) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; }
}

function probeDuration(filePath, ffprobe) {
  const r = spawnSync(ffprobe, ['-v', 'error', '-show_format', '-of', 'json', filePath], { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`ERR_SAMPLE_FFPROBE_FAILED ${filePath}: ${(r.stderr || '').trim()}`);
  const dur = Number(JSON.parse(r.stdout || '{}').format?.duration || 0);
  if (!Number.isFinite(dur) || dur <= 0) throw new Error(`ERR_SAMPLE_BAD_DURATION ${filePath}`);
  return dur;
}

export async function emitPublishSamples({ episodeDir, mediaDir = `tmp/${path.basename(episodeDir)}`, ffmpeg = process.env.FFMPEG || 'ffmpeg', ffprobe = process.env.FFPROBE || 'ffprobe' }) {
  const plan = readJsonIfExists(path.join(episodeDir, 'render-plan.json'));
  if (!plan) throw new Error(`ERR_SAMPLE_MISSING_RENDER_PLAN ${episodeDir}`);
  const planPlatforms = Object.keys(plan.platform_plans || {});
  if (planPlatforms.length !== 4 || SAMPLE_PLATFORMS.some((p) => !planPlatforms.includes(p))) {
    throw new Error(`ERR_SAMPLE_PLATFORMS_NOT_4 ${JSON.stringify(planPlatforms)}`);
  }
  const samplesDir = path.join(episodeDir, 'samples');
  await fsp.mkdir(samplesDir, { recursive: true });
  const created = { contact_sheets: [], thumbnails: [], report: null };

  for (const p of SAMPLE_PLATFORMS) {
    const shortPath = path.join(mediaDir, `${p}_short.mp4`);
    if (!fs.existsSync(shortPath)) throw new Error(`ERR_SAMPLE_MISSING_VIDEO ${shortPath}`);
    for (const f of ['short', 'long']) {
      const srcThumb = path.join(mediaDir, `thumb-${p}-${f}.jpg`);
      if (!fs.existsSync(srcThumb)) throw new Error(`ERR_SAMPLE_MISSING_THUMB ${srcThumb}`);
      const dstThumb = path.join(samplesDir, `thumb-${p}-${f}.jpg`);
      await fsp.copyFile(srcThumb, dstThumb);
      created.thumbnails.push(dstThumb);
    }

    const duration = probeDuration(shortPath, ffprobe);
    const tmpDir = await fsp.mkdtemp(path.join(samplesDir, '.tiles-'));
    try {
      for (let i = 0; i < CONTACT_FRAMES; i += 1) {
        const t = Math.max(0, Math.min(duration - 0.1, duration * (i + 0.5) / CONTACT_FRAMES));
        const tilePath = path.join(tmpDir, `tile_${String(i).padStart(3, '0')}.png`);
        const r = spawnSync(ffmpeg, [
          '-y', '-v', 'error', '-ss', t.toFixed(3), '-i', shortPath, '-frames:v', '1',
          '-vf', 'scale=270:480:force_original_aspect_ratio=increase,crop=270:480', tilePath
        ], { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
        if (r.status !== 0 || !fs.existsSync(tilePath)) {
          throw new Error(`ERR_SAMPLE_FRAME_EXTRACT_FAILED ${p} frame=${i}: ${(r.stderr || '').trim()}`);
        }
      }
      const sheetPath = path.join(samplesDir, `contact-${p}-short.jpg`);
      const r2 = spawnSync(ffmpeg, [
        '-y', '-v', 'error', '-framerate', '1', '-i', path.join(tmpDir, 'tile_%03d.png'),
        '-vf', `tile=${CONTACT_COLS}x${CONTACT_ROWS},format=yuvj420p`, '-frames:v', '1', '-q:v', '2', sheetPath
      ], { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
      if (r2.status !== 0 || !fs.existsSync(sheetPath)) {
        throw new Error(`ERR_SAMPLE_CONTACT_SHEET_FAILED ${p}: ${(r2.stderr || '').trim()}`);
      }
      created.contact_sheets.push(sheetPath);
    } finally {
      await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  const req = readJsonIfExists(path.join(episodeDir, 'prompt-pack-request.json'));
  const proof = readJsonIfExists(path.join(episodeDir, '05-pre-publish-proof.json'));
  const allocs = req?.platform_allocations || {};
  const rows = SAMPLE_PLATFORMS.map((p) => {
    const alloc = allocs[p] || {};
    const topic = plan.platform_plans[p]?.topic || alloc.topic || {};
    return `| ${p} | \`${topic.topic_slug || 'unknown'}\` | ${(alloc.short_clips || []).length} | ${(alloc.long_clips || []).length} |`;
  });
  const lines = [
    `# ${plan.episode_id || path.basename(episodeDir)} — Pre-Publish Samples Report`,
    '',
    `- Generated: ${new Date().toISOString()}`,
    `- Episode: \`${plan.episode_id || path.basename(episodeDir)}\``,
    `- HOLD: publishing OFF; no upload, stage or live publish was performed.`,
    `- Pre-publish proof: ${proof ? `${proof.passed_count}/${proof.total_count} gates, all_pass=${proof.all_pass}` : 'not written yet'}`,
    '',
    '## Platform allocations',
    '',
    '| Platform | Topic | Short clips | Long clips |',
    '|---|---|---:|---:|',
    ...rows,
    '',
    '## Samples emitted',
    '',
    `- Contact sheets: ${created.contact_sheets.length} × (${CONTACT_COLS}×${CONTACT_ROWS} = ${CONTACT_FRAMES} evenly spaced frames from each platform short, cropped/scaled to 9:16).`,
    ...created.contact_sheets.map((f) => `  - \`${path.basename(f)}\``),
    `- Thumbnails: ${created.thumbnails.length} (short + long for each of 4 platforms).`,
    ...created.thumbnails.map((f) => `  - \`${path.basename(f)}\``),
    `- Report: \`${path.basename(path.join(samplesDir, 'REPORT.md'))}\``,
    '',
    'Inspect every frame for baked-in text, faces/crowds, credit rolls, cropped subjects and dark or cluttered thumbnails before lifting HOLD.',
    ''
  ];
  const reportPath = path.join(samplesDir, 'REPORT.md');
  await fsp.writeFile(reportPath, lines.join('\n'), 'utf8');
  created.report = reportPath;
  return created;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const { flags } = parseCliArgs(process.argv);
  const ep = String(flags.episode || flags['episode-id'] || '');
  if (!ep) { console.error('Usage: node scripts/gates/emit-publish-samples.mjs --episode <id>'); process.exit(2); }
  const res = await emitPublishSamples({ episodeDir: `os/state/runs/${ep}`, mediaDir: flags.media || `tmp/${ep}` });
  console.log(JSON.stringify({ ok: true, ...res }, null, 2));
}
