import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const workflowDir = path.resolve('.github/workflows');

test('workflow files contain no literal Google API key string', () => {
  const files = fs.readdirSync(workflowDir).filter((name) => /\.ya?ml$/i.test(name));
  assert.ok(files.length > 0, 'workflow directory has files');
  for (const name of files) {
    const content = fs.readFileSync(path.join(workflowDir, name), 'utf8');
    assert.equal(content.includes('AIza'), false, `${name} must not contain a literal AIza key`);
  }
});

test('workflows that run auto, trend harvest or pool harvest receive YOUTUBE_API_KEY from secrets', () => {
  for (const name of [
    'auto.yml',
    'harvest-cc-pool.yml',
    'dm-valorant-2026-12-16.yml',
    'yt-valorant-2026-12-16.yml'
  ]) {
    const content = fs.readFileSync(path.join(workflowDir, name), 'utf8');
    assert.match(content, /YOUTUBE_API_KEY:\s*\$\{\{\s*secrets\.YOUTUBE_API_KEY\s*\}\}/, `${name} wires YOUTUBE_API_KEY from secrets`);
  }
});
