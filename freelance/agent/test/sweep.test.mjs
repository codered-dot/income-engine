import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractBudget, extractContact, extractEmails, detectProviderAd, contactBucket, scoreFit, classifyRawAd,
  assembleReport, parseRss, cleanText, suggestTier, SWEEP_SCHEMA
} from '../sweep-ads.mjs';

test('extractBudget reads ranges, single amounts, hourly and salary; rejects revenue-share', () => {
  const b1 = extractBudget('Phase 1 fixed price ($200–$300) and two paid phases');
  assert.equal(b1.stated, true);
  assert.equal(b1.currency, 'USD');
  assert.equal(b1.min, 200);
  assert.equal(b1.max, 300);
  assert.equal(b1.basis, 'fixed');

  const b2 = extractBudget('Agent-Proof Sheet Rescue is €290 one-time');
  assert.equal(b2.stated, true);
  assert.equal(b2.currency, 'EUR');
  assert.equal(b2.min, 290);
  assert.equal(b2.max, 290);

  const b3 = extractBudget('Rate: $50/hr for spreadsheet fixes');
  assert.equal(b3.basis, 'hourly');
  assert.equal(b3.min, 50);

  const b4 = extractBudget('Salary $120k-$160k base, full-time');
  assert.equal(b4.basis, 'salary_or_monthly');
  assert.equal(b4.min, 120000);
  assert.equal(b4.max, 160000);

  const b5 = extractBudget('Compensation is a revenue-sharing model, not a fixed salary');
  assert.equal(b5.stated, false);
  assert.equal(extractBudget('We need a Google Sheets expert. Apply with your email.').stated, false);

  const brl = extractBudget('Equity + R$ 30,000 (~US$ 5,280) contest prize');
  assert.equal(brl.stated, true);
  assert.equal(brl.currency, 'BRL');
  assert.equal(brl.min, 30000);
});

test('extractContact finds published email first, then form/DM/link, and ignores privacy mailboxes', () => {
  assert.deepEqual(extractEmails('Contact privacy@acme.com or jobs@acme.com'), ['jobs@acme.com']);
  const c1 = extractContact('Send your quote to info@speedtoleadsites.com by Friday.', null);
  assert.equal(c1.channel, 'email');
  assert.equal(c1.email, 'info@speedtoleadsites.com');
  const c2 = extractContact('Replies are closed. DM me if you can build this.', null);
  assert.equal(c2.channel, 'forum_dm');
  const c3 = extractContact('Apply here: fill in the application form', 'https://example.com/apply');
  assert.equal(c3.channel, 'application_form');
  const c4 = extractContact('No contact details in text', 'https://remoteok.com/x');
  assert.equal(c4.channel, 'apply_link');
  assert.equal(extractContact('nothing at all', null).channel, 'none');
});

test('provider self-promo posts are separated from client ads', () => {
  assert.equal(detectProviderAd('[For Hire] Make workflow fixes for Google Sheets, forms', 'I build and repair Make workflows.'), true);
  assert.equal(detectProviderAd('Google Sheets feeding Make? I can check one wrong count', 'I can check one wrong count for free.'), true);
  assert.equal(detectProviderAd('Hiring: long-term Make + AI voice developer for a US agency', 'Hi, I am Evan and I run STL Sites. Reply to info@speedtoleadsites.com'), false);
  assert.equal(detectProviderAd('[HIRING] AI Implementation Specialist', 'Company: Perunium. Send your application to peria@eventai.fun'), false);
  assert.equal(detectProviderAd('Remote Work', 'We are looking for a dependable person to work directly with me on simple operational tasks.'), false);
  assert.equal(detectProviderAd('SEEKING WORK | Berlin | Backend engineer', 'Available for contract work.'), true);
  assert.equal(detectProviderAd('CONTACT: audit@example.com. Remote (China). One-person freight-invoice line-audit practice: I reconcile carrier invoices line by line.', 'Free five-invoice trial on your real bills.'), true);
});

test('contactBucket splits apply link, platform reply, invited email and cold email', () => {
  assert.equal(contactBucket('apply_link'), 'apply_link');
  assert.equal(contactBucket('application_form'), 'apply_link');
  assert.equal(contactBucket('forum_dm'), 'platform_reply');
  assert.equal(contactBucket('email'), 'invited_email');
  assert.equal(contactBucket('none'), 'cold_email');
});

test('explicit contract source type is not overridden by salary words in the body', () => {
  const now = new Date('2026-12-17T03:00:00Z');
  const contract = classifyRawAd({
    source: 'jobicy', title: 'Example: Contract Google Sheets Automation Specialist',
    url: 'https://jobicy.com/jobs/contract-sheets', postedAt: '2026-12-16T10:00:00Z',
    text: 'Contract role, 6 months. Build Google Sheets and Apps Script automations. Salary $60,000 yearly. Apply via link.',
    applyUrl: 'https://jobicy.com/jobs/contract-sheets', employmentOverride: false,
    budgetOverride: { stated: true, currency: 'USD', min: 60000, max: 60000, basis: 'salary_or_monthly', raw: 'USD 60000 yearly' }
  }, now);
  assert.equal(contract.employment, false);
  assert.equal(contract.fit.family, 'sheet_guard');
});

test('HN freelancer-thread posts are separated: SEEKING WORK is a provider, SEEKING FREELANCER is a client ad', () => {
  const now = new Date('2026-12-17T03:00:00Z');
  const worker = classifyRawAd({
    source: 'hn_freelancer_thread', title: 'SEEKING WORK | Remote | Backend engineer',
    url: 'https://news.ycombinator.com/item?id=1', postedAt: '2026-12-16T10:00:00Z',
    text: 'SEEKING WORK | Remote | Backend engineer. Email me at worker@example.com with a budget.'
  }, now);
  assert.equal(worker.provider, true);
  const client = classifyRawAd({
    source: 'hn_seeking_freelancer_comments', title: 'SEEKING FREELANCER | Google Sheets guard',
    url: 'https://news.ycombinator.com/item?id=2', postedAt: '2026-12-16T11:00:00Z',
    text: 'SEEKING FREELANCER | Google Sheets guard. Budget $690 fixed. Email ops@example.com. We build automation for clients and need a guard for our lead sheet.',
    providerOverride: false
  }, now);
  assert.equal(client.provider, false);
  assert.equal(client.seeker, false);
  assert.equal(client.budget.stated, true);
  assert.equal(client.contactChannel, 'email');
  assert.equal(client.employment, false);
  assert.equal(client.fit.family, 'sheet_guard');
});

test('fit scoring favours spreadsheet/AI-readiness ads with email and budget; penalises full-time roles', () => {
  const good = scoreFit({
    title: 'Google Sheets + Apps Script guard for our lead tracker',
    text: 'Budget is $800 fixed. Send a short note to ops@example.com. Duplicate rows and accidental overwrites are hurting us.',
    budget: { stated: true, currency: 'USD', min: 800, max: 800, basis: 'fixed' },
    contact: { channel: 'email' }, employment: false, ageDays: 1
  });
  assert.equal(good.family, 'sheet_guard');
  assert.equal(good.band, 'high');
  assert.ok(good.score >= 70);
  assert.match(good.suggestedTier, /€690/);

  const llms = scoreFit({
    title: 'Make our site visible in AI search (llms.txt, AI overviews)',
    text: 'We budget €400 for an AI visibility audit.',
    budget: { stated: true, currency: 'EUR', min: 400, max: 400, basis: 'fixed' },
    contact: { channel: 'email' }, employment: false, ageDays: 2
  });
  assert.equal(llms.family, 'ai_readiness');
  assert.match(llms.suggestedTier, /Rescue €290/);

  const fullTime = scoreFit({
    title: 'Senior n8n Automation Engineer (Google Sheets)',
    text: 'Full-time role, salary $140k, health insurance, 401(k), on-site in Austin.',
    budget: { stated: true, currency: 'USD', min: 140000, max: 140000, basis: 'salary_or_monthly' },
    contact: { channel: 'apply_link' }, employment: true, ageDays: 1
  });
  assert.ok(fullTime.score < 40);
  assert.match(fullTime.suggestedTier, /not a fixed-tier fit/);
  assert.equal(suggestTier(null), 'No stated budget: ask for scope or skip');
});

test('RSS parsing and text cleaning handle CDATA and HTML', () => {
  const xml = `<rss><channel><item><title><![CDATA[[HIRING] Sheets guard]]></title><link>https://community.n8n.io/t/sheets-guard/12345?u=x</link><pubDate>Mon, 15 Dec 2026 10:00:00 +0000</pubDate><dc:creator><![CDATA[client]]></dc:creator><description><![CDATA[<p>Budget €690. Email <a href="mailto:a@b.co">a@b.co</a></p>]]></description></item></channel></rss>`;
  const items = parseRss(xml);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, '[HIRING] Sheets guard');
  assert.equal(items[0].link, 'https://community.n8n.io/t/sheets-guard/12345?u=x');
  assert.equal(items[0].creator, 'client');
  assert.match(items[0].description, /Budget €690/);
  assert.equal(cleanText('<p>A &amp; B</p><p>C</p>'), 'A & B\nC');
});

test('assembleReport lists only last-7-day client ads with budget and contact, ranked, and explains exclusions', () => {
  const nowDate = new Date('2026-12-17T03:00:00Z');
  const rawAds = [
    {
      source: 'n8n_jobs', title: '[HIRING] Google Sheets lead guard with duplicate protection',
      url: 'https://community.n8n.io/t/x/1', postedAt: '2026-12-16T10:00:00Z', poster: 'client1',
      text: 'We need an Agent-Proof Sheet for our lead tracker. Budget €690 fixed. Email ops@client-one.example with a short note.'
    },
    {
      source: 'make_hire_a_pro', title: 'Hiring: long-term n8n and Sheets automation developer',
      url: 'https://community.make.com/t/x/2', postedAt: '2026-12-15T10:00:00Z', poster: 'client2',
      text: 'Ongoing workflow automation across n8n and Google Sheets. Send applications to peria@eventai.fun.'
    },
    {
      source: 'make_hire_a_pro', title: '[For Hire] Make.com automation expert',
      url: 'https://community.make.com/t/x/3', postedAt: '2026-12-16T09:00:00Z', poster: 'provider',
      text: 'I build Make.com and n8n automations for Google Sheets. Budget $500. Email me at provider@example.com.'
    },
    {
      source: 'remoteok', title: 'Acme: Senior n8n Automation Engineer',
      url: 'https://remoteok.com/remote-jobs/9', postedAt: '2026-12-16T08:00:00Z', poster: 'Acme',
      text: 'Full-time role building n8n workflows with Google Sheets. Salary $140,000. Apply via link.',
      applyUrl: 'https://remoteok.com/apply/9', employmentOverride: true,
      budgetOverride: { stated: true, currency: 'USD', min: 140000, max: 140000, basis: 'salary_or_monthly', raw: '$140000' }
    },
    {
      source: 'n8n_jobs', title: 'Old Google Sheets ad outside window',
      url: 'https://community.n8n.io/t/x/4', postedAt: '2026-12-01T10:00:00Z', poster: 'old',
      text: 'Google Sheets cleanup. Budget $300. Email old@example.com.'
    }
  ];
  const report = assembleReport(rawAds, [{ id: 'n8n_jobs', label: 'n8n', url: 'u', status: 'ok' }, { id: 'make_hire_a_pro', label: 'Make', url: 'u', status: 'ok' }, { id: 'remoteok', label: 'RemoteOK', url: 'u', status: 'ok' }], { nowDate, days: 7 });
  assert.equal(report.schema, SWEEP_SCHEMA);
  assert.equal(report.summary.listedAds, 2);
  assert.equal(report.summary.recentClientAds, 3);
  assert.equal(report.listedAds[0].title.includes('Google Sheets lead guard'), true);
  assert.equal(report.listedAds[0].fit.band, 'high');
  assert.equal(report.listedAds[0].contactEmail, 'ops@client-one.example');
  assert.equal(report.summary.emailApplyCandidates, 1);
  assert.equal(report.emailApplyCandidates[0].contactEmail, 'ops@client-one.example');
  assert.deepEqual(report.summary.contactBuckets, { applyLink: 1, platformReply: 0, invitedEmail: 1, coldEmail: 0 });
  assert.equal(report.listedAds[0].contactBucket, 'invited_email');
  assert.equal(report.notListedCommunity.length, 1);
  assert.deepEqual(report.notListedCommunity[0].missing, ['stated budget']);
  assert.equal(report.listedAds.some((a) => a.title.includes('For Hire')), false);
  assert.equal(report.listedAds.some((a) => a.title.includes('Old Google Sheets')), false);
  assert.equal(report.summary.excluded.providerSelfPromo, 1);
  const employment = report.listedAds.find((a) => a.employment === true);
  assert.ok(employment);
  assert.equal(employment.fit.band, 'low');
});
