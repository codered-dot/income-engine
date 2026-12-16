import test from 'node:test';
import assert from 'node:assert/strict';
import { LIVE_SOURCES } from '../config/sources.mjs';
import { PARSERS } from '../lib/live-ingest.mjs';

const UA = 'CodeRedIncomeEngine/1.0 (public job feeds; contact: github.com/codered-dot/income-engine)';

async function get(url, headers = {}) {
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { 'user-agent': UA, accept: 'application/json, application/rss+xml, application/xml, text/xml, text/html;q=0.8, */*;q=0.5', ...headers },
        signal: AbortSignal.timeout(30000)
      });
      const body = await response.text();
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      if (!body || body.length < 200) throw new Error('response body is too short');
      return { body, status: response.status, url, label: 'test', fetchedAt: new Date().toISOString() };
    } catch (error) {
      lastError = error;
      if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
    }
  }
  throw lastError;
}

test('every required public source returns real jobs from its live feed or page', async () => {
  const required = [
    'freelancermap', 'weworkremotely', 'himalayas', 'jobicy', 'arbeitnow', 'remoteok',
    'peopleperhour_public', 'twine', 'contra_public'
  ];
  const results = await Promise.all(required.map(async (id) => {
    const source = LIVE_SOURCES[id];
    const raw = await get(source.url, source.headers || {});
    if (id === 'peopleperhour_public') raw.label = 'feed';
    const jobs = PARSERS[source.adapter]([raw], source) || [];
    return { id, count: jobs.length, first: jobs[0]?.title || null };
  }));
  for (const result of results) {
    assert.ok(result.count > 0, `${result.id} returned no jobs (first: ${result.first})`);
  }

  // Freelancer.com: prove both old and newly added categories return jobs.
  const freestyle = LIVE_SOURCES.freelancer_rss;
  const feedIds = ['website-design', 'video-editing', 'excel', 'wordpress', 'copywriting', 'video-production', 'landing-pages', 'email-marketing'];
  const feedResults = await Promise.all(feedIds.map(async (feedId) => {
    const feed = freestyle.feeds.find((f) => f.id === feedId);
    assert.ok(feed, `missing feed config ${feedId}`);
    const raw = await get(feed.url);
    raw.label = feedId;
    const jobs = PARSERS.freelancer_rss([raw], freestyle) || [];
    return { feedId, count: jobs.length };
  }));
  for (const result of feedResults) {
    assert.ok(result.count > 0, `Freelancer feed ${result.feedId} returned no jobs`);
  }

  // Hacker News Who is hiring uses the free Algolia API (two requests).
  const search = await get('https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=10');
  const hits = (JSON.parse(search.body).hits || []).filter((h) => /who is hiring\?/i.test(h.title || ''));
  assert.ok(hits.length > 0, 'HN Who is hiring story found');
  const thread = await get(`https://hn.algolia.com/api/v1/items/${hits[0].objectID}`);
  const hnJobs = PARSERS.hn([
    { ...search, label: 'who-is-hiring-story' },
    { ...thread, label: 'who-is-hiring-thread' }
  ], LIVE_SOURCES.hn_who_is_hiring);
  assert.ok(hnJobs.length > 0, 'HN Who is hiring thread returned no parseable jobs');

  // Existing remote sources not in the Stage 6 list above still return jobs.
  for (const id of ['remotive', 'workingnomads', 'berlinstartupjobs']) {
    const source = LIVE_SOURCES[id];
    const raw = await get(source.url, source.headers || {});
    raw.label = source.id;
    const jobs = PARSERS[source.adapter]([raw], source) || [];
    assert.ok(jobs.length > 0, `${id} returned no jobs`);
  }
});
