import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

export function buildShardPlan(catalogEntries, shardYears = 2) {
  const withYear = catalogEntries.filter((e) => e.draw_date && e.source_url);
  if (withYear.length === 0) return [];
  const years = [...new Set(withYear.map((e) => Number(e.draw_date.slice(0, 4))))].sort((a, b) => a - b);
  const shards = [];
  for (let i = 0; i < years.length; i += shardYears) {
    const chunkYears = years.slice(i, i + shardYears);
    const startYear = chunkYears[0];
    const endYear = chunkYears[chunkYears.length - 1];
    const items = withYear.filter((e) => {
      const y = Number(e.draw_date.slice(0, 4));
      return y >= startYear && y <= endYear;
    });
    shards.push({
      shard_id: `shard_${startYear}_${endYear}`,
      start_year: startYear,
      end_year: endYear,
      draw_count: items.length,
      first_draw: items[0].draw_date,
      last_draw: items[items.length - 1].draw_date,
      entries: items,
    });
  }
  return shards;
}

export function mergeShardManifests(manifestPaths, outManifestPath) {
  const allParts = [];
  const allDraws = [];
  let globalOffset = 0.0;
  let partIdx = 1;

  const loaded = manifestPaths.map((p) => JSON.parse(fs.readFileSync(p, 'utf8')));
  loaded.sort((a, b) => {
    const da = a.draws?.[0]?.draw_date ?? '9999-99-99';
    const db = b.draws?.[0]?.draw_date ?? '9999-99-99';
    return da.localeCompare(db);
  });

  for (const m of loaded) {
    const partRename = new Map();
    for (const part of m.parts || []) {
      const newFile = `parts/archive_part_${String(partIdx).padStart(4, '0')}.mp4`;
      partRename.set(part.part_file, newFile);
      allParts.push({
        ...part,
        part_index: partIdx,
        original_part_file: part.part_file,
        part_file: newFile,
      });
      partIdx += 1;
    }
    for (const d of m.draws || []) {
      const dur = Number(d.duration_sec || 0);
      allDraws.push({
        ...d,
        part_file: partRename.get(d.part_file) || d.part_file,
        global_start_sec: Number(globalOffset.toFixed(4)),
        global_end_sec: Number((globalOffset + dur).toFixed(4)),
      });
      globalOffset += dur;
    }
  }

  const merged = {
    schema_version: '1.0.0',
    total_draws: allDraws.length,
    total_duration_sec: Number(globalOffset.toFixed(4)),
    parts: allParts,
    draws: allDraws,
  };
  fs.mkdirSync(path.dirname(outManifestPath), { recursive: true });
  fs.writeFileSync(outManifestPath, JSON.stringify(merged, null, 2));
  return merged;
}

function runPython(args) {
  const py = process.env.PYTHON_BIN || 'python3';
  const res = spawnSync(py, ['-m', 'qd.cli', ...args], { stdio: 'inherit' });
  if (res.status !== 0) {
    throw new Error(`Python command failed with exit ${res.status}: qd.cli ${args.join(' ')}`);
  }
}

function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      catalog: { type: 'string', default: 'artifacts/data/video_catalog.json' },
      'out-dir': { type: 'string', default: 'artifacts/shards' },
      'shard-years': { type: 'string', default: '2' },
      'start-year': { type: 'string' },
      'end-year': { type: 'string' },
      'max-clips': { type: 'string' },
      'allow-archival-fallback': { type: 'boolean', default: true },
    },
  });

  const cmd = positionals[0];
  if (!cmd) {
    console.error('Usage: node orchestrator/cli.mjs <plan-shards|run-shard|merge-manifests> [options]');
    process.exit(1);
  }

  if (cmd === 'plan-shards') {
    const raw = JSON.parse(fs.readFileSync(values.catalog, 'utf8'));
    const entries = Array.isArray(raw) ? raw : raw.catalog || [];
    const shards = buildShardPlan(entries, Number(values['shard-years']));
    fs.mkdirSync(values['out-dir'], { recursive: true });
    for (const s of shards) {
      fs.writeFileSync(path.join(values['out-dir'], `${s.shard_id}.json`), JSON.stringify(s.entries, null, 2));
    }
    const summary = shards.map(({ entries: _e, ...rest }) => rest);
    fs.writeFileSync(path.join(values['out-dir'], 'shard_plan.json'), JSON.stringify(summary, null, 2));
    console.log(JSON.stringify(summary, null, 2));
    return;
  }

  if (cmd === 'run-shard') {
    const raw = JSON.parse(fs.readFileSync(values.catalog, 'utf8'));
    let entries = Array.isArray(raw) ? raw : raw.catalog || [];
    if (values['start-year']) {
      const sy = Number(values['start-year']);
      entries = entries.filter((e) => Number(e.draw_date.slice(0, 4)) >= sy);
    }
    if (values['end-year']) {
      const ey = Number(values['end-year']);
      entries = entries.filter((e) => Number(e.draw_date.slice(0, 4)) <= ey);
    }
    fs.mkdirSync(values['out-dir'], { recursive: true });
    const filteredCatalog = path.join(values['out-dir'], 'shard_catalog.json');
    fs.writeFileSync(filteredCatalog, JSON.stringify(entries, null, 2));

    const pyArgs = ['build-archive', '--catalog', filteredCatalog, '--out-dir', values['out-dir']];
    if (values['allow-archival-fallback']) pyArgs.push('--allow-archival-fallback');
    if (values['max-clips']) pyArgs.push('--max-clips', values['max-clips']);
    runPython(pyArgs);
    return;
  }

  if (cmd === 'merge-manifests') {
    const dir = values['out-dir'];
    const manifests = fs.readdirSync(dir)
      .filter((f) => f.endsWith('_manifest.json') || f === 'archive_manifest.json')
      .map((f) => path.join(dir, f));
    const merged = mergeShardManifests(manifests, path.join(dir, 'merged_archive_manifest.json'));
    console.log(JSON.stringify({ total_draws: merged.total_draws, parts: merged.parts.length }, null, 2));
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
