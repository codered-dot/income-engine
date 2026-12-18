import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

test('persist commit -> rebase --autostash -> push survives concurrent remote commit', async () => {
  const work = await fsp.mkdtemp(path.join(os.tmpdir(), 'codered-persist-'));
  const remote = path.join(work, 'remote.git');
  const mainRepo = path.join(work, 'main');
  const otherRepo = path.join(work, 'other');

  try {
    execFileSync('bash', ['-c', `
      set -euo pipefail
      git init --bare "${remote}"
      git clone "${remote}" "${mainRepo}"
      cd "${mainRepo}"
      git config user.name "codered-engine"
      git config user.email "engine@users.noreply.github.com"
      git checkout -b main || true
      echo "init" > README.md
      git add README.md
      git commit -m "init"
      git push -u origin main

      git clone -b main "${remote}" "${otherRepo}"
      cd "${otherRepo}"
      git config user.name "watch-checks"
      git config user.email "watch@users.noreply.github.com"
      echo "ok" > watch.txt
      git add watch.txt
      git commit -m "watch-checks concurrent commit"
      git push origin main

      cd "${mainRepo}"
      mkdir -p os/state/runs/ep_test
      echo '{"ok":true}' > os/state/runs/ep_test/video-metrics.json
      echo '{"seq":1}' >> published_ledger.jsonl
      git add os/state/runs published_ledger.jsonl
      if ! git diff --cached --quiet; then
        git commit -m "auto: live state [skip ci]"
      fi
      PUSHED=false
      for attempt in 1 2 3 4 5; do
        git pull --rebase --autostash origin main
        if git push origin main; then PUSHED=true; break; fi
        sleep 1
      done
      [ "$PUSHED" = "true" ]
    `], { stdio: 'pipe' });

    const log = execFileSync('git', ['log', '--oneline', '-n', '3'], { cwd: mainRepo, encoding: 'utf8' });
    assert.match(log, /auto: live state/);
    assert.match(log, /watch-checks concurrent commit/);
  } finally {
    await fsp.rm(work, { recursive: true, force: true });
  }
});