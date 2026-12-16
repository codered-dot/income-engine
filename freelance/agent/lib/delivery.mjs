import { SERVICES } from '../config/services.mjs';

export const DELIVERY_CHECKLISTS = {
  audit: [
    'Confirm site URL, page cap (default 10), deadline and platform payment',
    'Run agentready/core on same-origin pages; record timed-out pages as not measured',
    'Verify every finding carries its URL and raw value',
    'Generate llms.txt from the sitemap, robots.txt lines and ordered fix list',
    'Build the PDF, check score/evidence, deliver with 7-day re-check note'
  ],
  llms_robots: [
    'Confirm sitemap URL, max 40 URLs, chosen AI crawler groups and who edits robots.txt',
    'Read live robots.txt and sitemap; list blocked or missing pages',
    'Write llms.txt (and llms-full.txt if ordered), check links return 200',
    'Write exact robots.txt lines and one-page note with limits',
    'Run before/after score on three pages and deliver files'
  ],
  schema: [
    'Confirm page types and existing markup',
    'Write JSON-LD for the agreed types; no fake review markup',
    'Validate JSON syntax and schema structure; test on a copy',
    'Deliver code blocks, placement notes and test output'
  ],
  static_site: [
    'Confirm page list, current URLs, DNS owner and content source',
    'Build responsive static HTML/CSS with Node build script',
    'Add sitemap.xml, robots.txt, llms.txt and 404 page',
    'Run local serve, smoke links, HTML checks and mobile view',
    'Deliver repo/zip, deploy guide and DNS checklist'
  ],
  actions: [
    'Confirm trigger, environment, secrets owner and rollback path',
    'Write workflow plus Node scripts in a branch; test locally with dry run',
    'Dispatch-test in client repo; check logs and permissions',
    'Deliver YAML, README, secret names and rollback notes'
  ],
  node_script: [
    'Confirm one input, expected output and runtime environment',
    'Write script/CLI plus node --test suite and README',
    'Run tests and a sample input; check errors and edge cases',
    'Deliver code, tests, sample run and usage note'
  ],
  technical_seo: [
    'Confirm one site, up to 20 URLs, affected pages and Search Console access',
    'Check robots.txt, sitemap, canonical tags, meta robots, status codes and internal links',
    'Reproduce each crawl/index symptom with URL and raw value; separate observed facts from guesses',
    'Write five priority fixes with evidence, owner and a re-check step for each',
    'Deliver the fix list and verification note; never promise rankings or an indexing date'
  ],
  landing_page_copy: [
    'Confirm audience, one action, language (EN or DE), word cap and facts allowed',
    'Check claims; mark anything unverified and refuse invented earnings, stats or testimonials',
    'Draft headline, three benefit blocks, proof points, short FAQ and one call to action',
    'Read aloud, trim to the agreed word cap and check tone in the target language',
    'Deliver Markdown copy with section outline and one revision note'
  ],
  sheets_apps_script: [
    'Get a copy or test sheet; confirm triggers, timezone and account limits',
    'Read execution log before code; reproduce the failing function by hand',
    'Patch on the copy; check installable triggers, quotas and duplicate-row guards',
    'Test happy path and edge cases; record what broke',
    'Deliver working copy, trigger setup note and short handover; no account setting changes'
  ],
  apify: [
    'Confirm public sources, fields, record cap and refresh schedule',
    'Check site terms/robots and exclude personal data or login-only pages',
    'Build/adapt Actor and test run on a small public sample',
    'Inspect dataset for missing fields, duplicates and stale records',
    'Deliver Actor/config, CSV/JSON dataset and run report'
  ],
  video: [
    'Confirm footage rights, target length, aspect ratios and deadline',
    'Build edit list, cut clips, apply light grade and keep audio clear',
    'Export 1080p long and/or 9:16 short plus thumbnail',
    'Check resolution, duration, audio, frames and credits',
    'Deliver MP4s, edit list and credits; recut once for in-scope changes'
  ],
  writing: [
    'Confirm brief, language, word count, audience and sources',
    'Outline and check primary sources; draft in natural first person',
    'Fact-check claims and read aloud for style',
    'Deliver Markdown/HTML with metadata and one revision note; disclose AI help where required'
  ],
  worker_api: [
    'Confirm endpoints, auth model, rate limits and deploy owner',
    'Write Worker code, tests and OpenAPI 3.1 spec when it is an API',
    'Test locally and on a client test deployment; check error responses and secrets',
    'Deliver code, tests, endpoint docs and deploy guide'
  ]
};

export const PHASES = ['do', 'deliver', 'revise', 'close'];

export function buildDeliveryPlan(serviceId, job = {}) {
  if (!SERVICES[serviceId] || !DELIVERY_CHECKLISTS[serviceId]) throw new Error(`no delivery checklist for ${serviceId}`);
  return {
    serviceId,
    serviceName: SERVICES[serviceId].name,
    jobRef: job.id || job.jobId || null,
    phases: [
      {
        phase: 'do',
        title: 'Do the work',
        checklist: [
          'Confirm scope, deadline, price and platform payment in platform chat',
          ...DELIVERY_CHECKLISTS[serviceId]
        ]
      },
      {
        phase: 'deliver',
        title: 'Deliver',
        checklist: [
          'Run self-QA against the service checklist and save evidence',
          'Package files, report, limits and next step',
          'Deliver inside the platform; never move payment off-platform'
        ]
      },
      {
        phase: 'revise',
        title: 'Revise until accepted',
        checklist: [
          'Classify request: defect in scope or new scope',
          'Fix in-scope defect within included revision and re-run checks',
          'Re-quote new scope; after two rounds ask one precise question'
        ]
      },
      {
        phase: 'close',
        title: 'Close',
        checklist: [
          'Confirm client acceptance in platform chat',
          'Ask for a review once after acceptance; never gate or reward it',
          'Run 7-day re-check if audit; archive delivery and log status'
        ]
      }
    ]
  };
}

export function enqueueDelivery(ledger, job, serviceId, now = new Date().toISOString()) {
  const plan = buildDeliveryPlan(serviceId, job);
  ledger.action({ type: 'delivery_queued', platform: job.platform, jobId: job.jobId || null, serviceId, phases: plan.phases.map((p) => p.phase) }, now);
  return plan;
}
