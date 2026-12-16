// Keep the previous data/proposals/today.json before an autopilot run writes a
// new one. The archive name is the UTC date of the existing file's generatedAt,
// so a file from yesterday is kept as data/proposals/archive/YYYY-MM-DD.json.
import fs from 'node:fs';
import path from 'node:path';

export function archiveExistingToday({ proposalsFile, now = new Date().toISOString(), log = () => {} }) {
  if (!proposalsFile || !fs.existsSync(proposalsFile)) return null;
  const raw = fs.readFileSync(proposalsFile, 'utf8');
  let data;
  try { data = JSON.parse(raw); } catch { return null; }
  const fromFile = typeof data.generatedAt === 'string' ? data.generatedAt.slice(0, 10) : '';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(fromFile) ? fromFile : String(now).slice(0, 10);
  const archiveDir = path.join(path.dirname(proposalsFile), 'archive');
  fs.mkdirSync(archiveDir, { recursive: true });
  const target = path.join(archiveDir, `${date}.json`);
  fs.writeFileSync(target, raw);
  log(target);
  return target;
}
