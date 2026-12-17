import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const read = (rel) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');
const readJson = (rel) => JSON.parse(read(rel));
const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'income-stage11-'));
const sha256 = (text) => crypto.createHash('sha256').update(String(text || ''), 'utf8').digest('hex');

test('Stage 11: Middle package kit exists in English and German with exact €299 scope and reply drafts', () => {
  const en = read('delivery/middle-package-299/DELIVERABLES.en.md');
  const de = read('delivery/middle-package-299/DELIVERABLES.de.md');
  const runEn = read('delivery/middle-package-299/RUNBOOK.en.md');
  const runDe = read('delivery/middle-package-299/RUNBOOK.de.md');
  const repEn = read('delivery/middle-package-299/REPLIES.en.md');
  const repDe = read('delivery/middle-package-299/REPLIES.de.md');
  for (const text of [en, runEn, repEn]) {
    assert.match(text, /€299|299/);
    assert.match(text, /3 days/i);
    assert.match(text, /10 pages/i);
    assert.match(text, /one revision round/i);
    assert.match(text, /llms\.txt/);
    assert.match(text, /robots/);
    assert.match(text, /priority fixes/i);
    assert.match(text, /re-check/i);
  }
  for (const text of [de, runDe, repDe]) {
    assert.match(text, /299 €/);
    assert.match(text, /3 Tage/i);
    assert.match(text, /10 Seiten/i);
    assert.match(text, /Korrekturrunde/i);
    assert.match(text, /llms\.txt/);
    assert.match(text, /robots/);
    assert.match(text, /wichtigsten Korrekturen/i);
    assert.match(text, /Nachprüfung/i);
  }
  for (const text of [repEn, repDe]) {
    assert.match(text, /First reply|Erste Antwort/);
    assert.match(text, /Clarifying questions|Rückfragen/);
    assert.match(text, /Delivery message|Liefernachricht/);
    assert.match(text, /Follow-up|Nachfassen/);
    assert.match(text, /polite no|Absage/);
    assert.match(text, /cold email|Kaltakquise/i);
  }
  assert.ok(fs.existsSync(path.join(repoRoot, 'delivery/middle-package-299/run.mjs')));
  assert.ok(fs.existsSync(path.join(repoRoot, 'delivery/middle-package-299/sample-netlify/out/report.pdf')));
});

test('Stage 11: real Netlify sample has every Middle package deliverable page by page and the runner reproduces a full kit', () => {
  const sampleDir = path.join(repoRoot, 'delivery/middle-package-299/sample-netlify');
  const out = path.join(sampleDir, 'out');
  const report = readJson('delivery/middle-package-299/sample-netlify/out/report.json');
  assert.equal(report.site.url, 'https://www.netlify.com/');
  assert.equal(report.auditDate, '2026-12-16');
  assert.equal(report.score, 90);
  assert.equal(report.grade, 'A');
  assert.equal(report.maxScore, 100);
  assert.equal(report.checks.length, 11);
  assert.equal(report.pagesMeasured.length, 3);
  assert.equal(report.fixOrder.length, 2);
  assert.equal(report.checks.filter((c) => c.status === 'pass').length, 9);
  assert.equal(report.checks.find((c) => c.id === 'machine-interfaces').status, 'partial');
  assert.equal(report.checks.find((c) => c.id === 'performance-safety').status, 'fail');
  const pdf = fs.readFileSync(path.join(out, 'report.pdf'), 'latin1');
  assert.equal((pdf.match(/\/Type\s*\/Page\b/g) || []).length, 2);
  const llms = fs.readFileSync(path.join(out, 'llms.txt'), 'utf8');
  assert.match(llms, /^# Netlify/m);
  assert.match(llms, /^> /m);
  assert.ok((llms.match(/\[[^\]]+\]\(https?:\/\//g) || []).length >= 2);
  assert.match(llms, /https:\/\/www\.netlify\.com\/sitemap-index\.xml/);
  const robots = fs.readFileSync(path.join(out, 'robots-lines.txt'), 'utf8');
  assert.match(robots, /GPTBot/);
  assert.match(robots, /ClaudeBot/);
  assert.match(robots, /PerplexityBot/);
  assert.match(robots, /Google-Extended/);
  assert.match(robots, /already allowed/i);
  assert.match(robots, /Sitemap: https:\/\/www\.netlify\.com\/sitemap-index\.xml/);
  const checklist = fs.readFileSync(path.join(out, 'fix-checklist.md'), 'utf8');
  for (const item of report.fixOrder) assert.ok(checklist.includes(item.title), `checklist lists ${item.title}`);
  assert.match(checklist, /Middle package \(€299, 3 days\)/);
  const handoverEn = fs.readFileSync(path.join(out, 'handover.en.md'), 'utf8');
  const handoverDe = fs.readFileSync(path.join(out, 'handover.de.md'), 'utf8');
  assert.match(handoverEn, /Middle package \(€299, 3 days\)/);
  assert.match(handoverDe, /Mittleres Paket \(299 €, 3 Tage\)/);
  assert.match(handoverDe, /zweiseitige/);
  const sampleInput = readJson('delivery/middle-package-299/sample-netlify/input.json');
  assert.equal(sampleInput.auditDate, '2026-12-16');
  assert.equal(sampleInput.pages.length, 3);
  assert.equal(sampleInput.site.url, 'https://www.netlify.com/');

  const dir = tempDir();
  const fixture = path.join(dir, 'fixture');
  fs.mkdirSync(path.join(fixture, 'pages'), { recursive: true });
  fs.writeFileSync(path.join(fixture, 'pages', 'home.html'), '<!doctype html><html><head><title>Acme Test</title></head><body><header><nav>Home</nav></header><main><h1>Acme Test</h1><p>We help small teams fix public pages for AI search.</p><h2>What do you deliver?</h2><p>A scored report and exact files.</p></main><footer>Contact</footer></body></html>');
  fs.writeFileSync(path.join(fixture, 'robots.txt'), 'User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nAllow: /\n');
  fs.writeFileSync(path.join(fixture, 'sitemap.xml'), '<?xml version="1.0"?><urlset><url><loc>https://acme.example/</loc></url></urlset>');
  fs.writeFileSync(path.join(fixture, 'input.json'), JSON.stringify({
    auditDate: '2026-12-16',
    business: { name: 'Acme Test' },
    site: { url: 'https://acme.example/', robots: 'robots.txt', sitemap: 'sitemap.xml', markdownNegotiation: false, headers: {} },
    pages: [{ url: 'https://acme.example/', html: 'pages/home.html', title: 'Acme Test' }]
  }));
  const runOut = path.join(dir, 'out');
  const run = spawnSync(process.execPath, [path.join(repoRoot, 'delivery/middle-package-299/run.mjs'), path.join(fixture, 'input.json'), runOut], { cwd: repoRoot, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  const result = JSON.parse(run.stdout);
  assert.equal(result.ok, true);
  assert.equal(result.package, 'Middle package');
  assert.equal(result.priceEur, 299);
  assert.equal(result.deliveryDays, 3);
  assert.ok(result.score >= 0 && result.score <= 100);
  for (const name of ['report.pdf', 'report.md', 'report.json', 'llms.txt', 'robots-lines.txt', 'fix-checklist.md', 'handover.en.md', 'handover.de.md']) {
    assert.ok(fs.existsSync(path.join(runOut, name)), `runner writes ${name}`);
  }
  const fixtureRobots = fs.readFileSync(path.join(runOut, 'robots-lines.txt'), 'utf8');
  assert.match(fixtureRobots, /blocked|not explicitly allowed/i);
  assert.match(fixtureRobots, /User-agent: GPTBot/);
  assert.match(fixtureRobots, /Sitemap: https:\/\/acme\.example\/sitemap\.xml/);
  const fixtureLlms = fs.readFileSync(path.join(runOut, 'llms.txt'), 'utf8');
  assert.match(fixtureLlms, /^# Acme Test/m);
  assert.match(fixtureLlms, /^> /m);
});

test('Stage 11: freelancermap widened pass records an honest no-send refusal with proof and quota intact', () => {
  const proof = readJson('freelance/sent/2026-12-16-pass-refusal.json');
  assert.equal(proof.passAt, '2026-12-16T12:39:51.000Z');
  assert.equal(proof.platform, 'freelancermap');
  assert.equal(proof.search.queries, 20);
  assert.equal(proof.search.listingsSeen, 183);
  assert.equal(proof.quota.remainingApplicationsAfterD05, 9);
  assert.equal(proof.quota.dailySentOnPass, 0);
  assert.equal(proof.decision, 'no_send');
  assert.equal(proof.sentThisPass, false);
  assert.equal(proof.postRequestsThisPass, 0);
  assert.ok(proof.exactServiceCandidates.length >= 5);
  for (const ref of ['3035967', '3083593', '3082955', '3083761', '3081158']) {
    const c = proof.exactServiceCandidates.find((x) => x.ref === ref);
    assert.ok(c, `candidate ${ref} recorded`);
    assert.equal(c.decision, 'refused');
    assert.ok(Array.isArray(c.reasons) && c.reasons.length > 0);
  }
  assert.ok(proof.proof && proof.proof.refusalsLedger);
  assert.ok(proof.refusalCounts.freelancermapReasons.employment_or_leasing >= 100);
  const sentFiles = fs.readdirSync(path.join(repoRoot, 'freelance/sent')).filter((f) => /^2026-12-16-D\d+\.json$/.test(f));
  assert.deepEqual(sentFiles, ['2026-12-16-D05.json']);
  const today = readJson('data/proposals/today.json');
  assert.equal(today.outcomes.sent, 1);
  // today.json is rebuilt on every run; the 2026-12-16 slate is kept in the dated archive.
  const archived = readJson('data/proposals/archive/2026-12-16.json');
  assert.equal((archived.drafts || []).length, 5);
  assert.equal((archived.manualQueue || []).length, 2);
});

test('Stage 11: D05 reply watcher sends the stored German €299 answer once and confirms it on the conversation', async () => {
  const template = read('freelance/agent/replies/2026-12-16-D05.de.txt').trim();
  assert.match(template, /€299/);
  assert.match(template, /Mittlere Paket/);
  assert.match(template, /4 Werktage/);
  const dir = tempDir();
  fs.mkdirSync(path.join(dir, 'state'), { recursive: true });
  fs.copyFileSync(path.join(repoRoot, 'freelance/agent/state/live/actions.jsonl'), path.join(dir, 'state', 'actions.jsonl'));
  const proposalsFile = path.join(dir, 'today.json');
  fs.copyFileSync(path.join(repoRoot, 'data/proposals/today.json'), proposalsFile);
  const checkFile = path.join(dir, 'reply-check.json');
  const secret = 'SECRET-CLIENT-MESSAGE-NOT-FOR-REPO';
  let replied = false;
  let items = [{ id: 1, isMySelf: true, content: 'sent proposal text' }];
  let postCount = 0;
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      if (req.method === 'GET' && req.url === '/api/conversations/5360020') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ id: 5360020, replied, hasRejected: false, hasEverReplied: replied, items }));
        return;
      }
      if (req.method === 'POST' && req.url === '/api/conversations/5360020/reply') {
        postCount += 1;
        const body = Buffer.concat(chunks).toString('utf8');
        const match = body.match(/name="message"\r\n\r\n([\s\S]*?)\r\n--/);
        assert.ok(match, 'form contains message field');
        const message = match[1].replace(/\r\n/g, '\n').trim();
        assert.equal(message, template);
        items.push({ id: 2, isMySelf: true, content: message });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, id: 2 }));
        return;
      }
      res.writeHead(404); res.end('not found');
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const runWatch = (now) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [
      path.join(repoRoot, 'freelance/agent/reply-watch.mjs'),
      '--api-base', `http://127.0.0.1:${port}`,
      '--check-file', checkFile,
      '--proposals', proposalsFile,
      '--state-dir', path.join(dir, 'state'),
      '--now', now
    ], {
      cwd: repoRoot,
      env: { ...process.env, FREELANCERMAP_COOKIE: 'fcm-test=1' }
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (status) => resolve({ status, stdout, stderr }));
  });
  try {
    const noReply = await runWatch('2026-12-16T13:00:00.000Z');
    assert.equal(noReply.status, 0, noReply.stderr);
    assert.equal(postCount, 0, 'no reply means no POST');
    let check = JSON.parse(fs.readFileSync(checkFile, 'utf8'));
    assert.equal(check.replied, false);
    assert.equal(check.autoReply, null);
    assert.equal(check.quotePriceEur, 299);
    assert.match(check.note, /€299/);
    assert.match(check.note, /German/i);

    replied = true;
    items.push({ id: 3, isMySelf: false, content: secret });
    const first = await runWatch('2026-12-16T13:05:00.000Z');
    assert.equal(first.status, 0, first.stderr);
    assert.equal(postCount, 1, 'one POST after the client reply');
    check = JSON.parse(fs.readFileSync(checkFile, 'utf8'));
    assert.equal(check.replied, true);
    assert.equal(check.stateChange, true);
    assert.equal(check.recordedOutcome, 'replied');
    assert.equal(check.autoReply.status, 'confirmed');
    assert.equal(check.autoReply.platformConfirmed, true);
    assert.equal(check.autoReply.templateFile, 'freelance/agent/replies/2026-12-16-D05.de.txt');
    assert.equal(check.autoReply.exactTextSha256, sha256(template));
    assert.equal(check.autoReply.httpStatus, 200);
    assert.ok(!fs.readFileSync(checkFile, 'utf8').includes(secret), 'client message text is not committed in the check record');
    const afterFirst = JSON.parse(fs.readFileSync(proposalsFile, 'utf8'));
    assert.equal(afterFirst.outcomes.replied, 1);
    assert.equal(afterFirst.outcomes.records.filter((r) => r.draftId === 'D05').at(-1).status, 'replied');

    const second = await runWatch('2026-12-16T13:10:00.000Z');
    assert.equal(second.status, 0, second.stderr);
    assert.equal(postCount, 1, 'no second POST on the next run');
    check = JSON.parse(fs.readFileSync(checkFile, 'utf8'));
    assert.equal(check.autoReply.status, 'confirmed');
    assert.equal(check.stateChange, false);
    const afterSecond = JSON.parse(fs.readFileSync(proposalsFile, 'utf8'));
    assert.equal(afterSecond.outcomes.replied, 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Stage 11: reply watch records a network failure as unknown state and exits 0; the job timeout covers the random wait', async () => {
  const dir = tempDir();
  const checkFile = path.join(dir, 'check.json');
  const probe = http.createServer(() => {});
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const closedPort = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  const result = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [
      path.join(repoRoot, 'freelance/agent/reply-watch.mjs'),
      '--api-base', `http://127.0.0.1:${closedPort}`,
      '--check-file', checkFile,
      '--proposals', path.join(repoRoot, 'data/proposals/today.json'),
      '--state-dir', path.join(dir, 'state'),
      '--now', '2026-12-17T00:00:00.000Z'
    ], { cwd: repoRoot, env: { ...process.env, FREELANCERMAP_COOKIE: 'fcm-test=1' } });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (status) => resolve({ status, stdout, stderr }));
  });
  assert.equal(result.status, 0, result.stderr);
  const check = JSON.parse(fs.readFileSync(checkFile, 'utf8'));
  assert.equal(check.replied, null, 'unknown reply state is not claimed as no reply');
  assert.equal(check.needsHuman, true);
  assert.match(check.reason, /request failed before any response/);
  const wf = read('.github/workflows/freelance-inbox.yml');
  const timeout = Number(wf.match(/timeout-minutes:\s*(\d+)/)[1]);
  assert.ok(timeout >= 55, `job timeout ${timeout} min must cover the up to 36 min random wait plus ingest and send`);
  assert.match(wf, /name: Watch D05 client reply[\s\S]{0,300}continue-on-error: true/);
  const watch = read('freelance/agent/reply-watch.mjs');
  assert.match(watch, /AbortSignal\.timeout\(requestTimeoutMs\)/);
});
