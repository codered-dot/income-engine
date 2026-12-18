import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { HARD_RULES, OFFER_BOOK, PLATFORMS, PROOF_INDEX, SERVICE_CATALOG } from '../lib/catalog.mjs';
import {
  LEGACY_DELETED_PATHS,
  REPO_ROOT,
  SKILL_NAMES,
  SKILLS_ROOT,
  loadGoldenPack,
  loadJson
} from '../lib/fixtures.mjs';

test('all 13 skill directories exist with SKILL.md (<300 lines), gate.mjs, and adversarial.test.mjs', () => {
  assert.equal(SKILL_NAMES.length, 13);
  for (const skill of SKILL_NAMES) {
    const skillMdPath = path.join(SKILLS_ROOT, skill, 'SKILL.md');
    const gatePath = path.join(SKILLS_ROOT, skill, 'scripts', 'gate.mjs');
    const testPath = path.join(SKILLS_ROOT, skill, 'evals', 'adversarial.test.mjs');
    assert.equal(fs.existsSync(skillMdPath), true, `Missing ${skillMdPath}`);
    assert.equal(fs.existsSync(gatePath), true, `Missing ${gatePath}`);
    assert.equal(fs.existsSync(testPath), true, `Missing ${testPath}`);
    const lines = fs.readFileSync(skillMdPath, 'utf8').split('\n').length;
    assert.ok(lines < 300, `${skill}/SKILL.md has ${lines} lines (must be < 300)`);
  }
});

test('all 6 superseded legacy draft files are absent from repository tree', () => {
  for (const relPath of LEGACY_DELETED_PATHS) {
    const full = path.join(REPO_ROOT, relPath);
    assert.equal(fs.existsSync(full), false, `Superseded draft file still exists: ${relPath}`);
  }
});

test('every SKILL.md repeats all 10 Hard Rules verbatim', () => {
  for (const skill of SKILL_NAMES) {
    const content = fs.readFileSync(path.join(SKILLS_ROOT, skill, 'SKILL.md'), 'utf8');
    for (const rule of HARD_RULES) {
      assert.ok(content.includes(rule), `${skill}/SKILL.md missing verbatim rule: ${rule}`);
    }
  }
});

test('every SKILL.md stays free of placeholder tokens and includes gate command + self-review', () => {
  for (const skill of SKILL_NAMES) {
    const content = fs.readFileSync(path.join(SKILLS_ROOT, skill, 'SKILL.md'), 'utf8');
    assert.ok(!/\bTODO\b|\bTBD\b|\bsame as above\b/i.test(content), `${skill}/SKILL.md contains placeholder`);
    assert.ok(content.includes(`skills/freelance/${skill}/scripts/gate.mjs`), `${skill}/SKILL.md missing gate command`);
    assert.ok(/Self-Review/i.test(content), `${skill}/SKILL.md missing Self-Review contract`);
  }
});

test('reference JSON files stay in exact sync with lib/catalog.mjs', () => {
  const proofRef = loadJson('verified-proof-matching/references/proof-index.json');
  assert.deepEqual(proofRef.items, PROOF_INDEX);

  const catalogRef = loadJson('deterministic-scope-and-margin-pricing/references/service-catalog.json');
  assert.deepEqual(catalogRef.services, SERVICE_CATALOG);

  const offerRef = loadJson('platform-and-gig-offer-packaging/references/offer-book.json');
  assert.deepEqual(offerRef.offers, OFFER_BOOK);

  const channelsRef = loadJson('tos-safe-job-discovery/references/channels.json');
  assert.deepEqual(channelsRef.channels, PLATFORMS);

  const rulebookRef = loadJson('compliance-and-tos-guardrail/references/platform-rulebook.json');
  assert.deepEqual(rulebookRef.hardRules, HARD_RULES);
});

test('golden-pack.json covers every single one of the 13 skills', () => {
  const pack = loadGoldenPack();
  for (const skill of SKILL_NAMES) {
    assert.ok(pack.skills[skill], `golden-pack.json missing entry for ${skill}`);
  }
});
