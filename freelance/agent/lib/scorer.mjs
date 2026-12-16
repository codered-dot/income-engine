import { SERVICES, SCORE_THRESHOLD } from '../config/services.mjs';
import { FX_TO_EUR, PLATFORMS } from '../config/platforms.mjs';

const HARD_FLAGS = [
  {
    id: 'location_restriction',
    reason: 'role has a location or residency restriction we do not meet',
    test: (t) => /\b(uk[- ]based freelancer|must be based in (north or south america|the us|usa|uk)|applicant location requirement[^.\n]*india|only applicants from|must reside in|us[- ]based freelancer required)\b/i.test(t)
  },
  {
    id: 'off_platform_or_fraud',
    reason: 'off-platform payment, fake reviews or bypass request',
    test: (t) => /\b(whatsapp me|contact me on whatsapp|message me on whatsapp|whatsapp for payment|pay (?:me )?(?:on|via) whatsapp|telegram|gift card|bypass captcha|captcha bypass|fake reviews?|buy reviews?|scrape behind a login|off[- ]platform payment)\b/i.test(t)
  },
  {
    id: 'personal_data_scraping',
    reason: 'bulk email or personal-data scraping is outside our delivery rules',
    test: (t) => /\b(scrap|scraping|data collection|company data|datenerfassung)\b/i.test(t) && /\b(email addresses|business emails|geschäftliche e-mails|e-mails|personal data|gdpr|data protection|contact details|phone numbers|business contact)\b/i.test(t)
  },
  {
    id: 'out_of_scope_creative_video',
    reason: 'creative scripted video or motion-graphics work is outside our pipeline',
    test: (t) => /\b(adobe premiere|after effects|motion graphics|3d text|remotion|funny stories|scripted sketch|fun or trending|photos or video clips set to music|original vertical videos|script writing|voice over|social publishing)\b/i.test(t)
  },
  {
    id: 'full_time_employment',
    reason: 'employment role is outside our fixed-scope service model',
    test: (t) => /\b(full[- ]time|fulltime|permanent role|position responsibilities|key responsibilities|reporting to|reports to|employment type|salary range|annual salary|salary of|paid time off|health insurance|401\(k\)|visa sponsorship|equal opportunity employer)\b/i.test(t)
  },
  {
    id: 'out_of_scope_platform_build',
    reason: 'large platform build, ad-ops migration or AI consulting role is outside our service inventory',
    test: (t) => /\b(meta ads|gohighlevel|build a proprietary|full[- ]stack development|solutions architect|ai automation consultant|edtech|career development platform)\b/i.test(t) || /\bbuild a\b[^.]{0,80}\b(platform|saas|marketplace|web app)\b/i.test(t) || /\bproduction-ready\b[^.]{0,50}\b(platform|saas|marketplace)\b/i.test(t)
  },
  {
    id: 'out_of_scope_infrastructure',
    reason: 'mail server or infrastructure engineering is outside our service inventory',
    test: (t) => /\b(kumomta|wildduck|proxmox|ansible|email infrastructure|multi-tenant email|multi-tenant saas)\b/i.test(t)
  },
  {
    id: 'out_of_scope_wordpress_remediation',
    reason: 'large WordPress remediation/WCAG project is outside our service inventory',
    test: (t) => /\b(wordpress remediation|wordpress engineer|25 sections|wcag 2\.2|openai codex|claude code-style)\b/i.test(t)
  },
  {
    id: 'out_of_scope_infra',
    reason: 'AWS/Docker infrastructure work is outside our proof list',
    // Stage 5: Python is a real skill; a skill tag or "Python or Node.js" must
    // not kill a job. Only real cloud/container infrastructure terms count.
    test: (t) => /\b(aws|amazon web services|ecs|ecr|kubernetes|k8s|terraform|dockerized|devops|sre)\b/i.test(t) || /\b(docker (?:builds?|deploy|image|compose)|deploy (?:on|to) docker)\b/i.test(t)
  }
];

function hits(text, list) {
  return list.filter((word) => text.includes(word.toLowerCase()));
}

function budgetFit(job, service) {
  const b = job.budget || {};
  if (!b.currency || b.max == null) return { score: 10, known: false, note: 'budget not stated; confirm before work' };
  const rate = FX_TO_EUR[b.currency];
  if (!rate) return { score: 5, known: true, note: `unsupported currency ${b.currency}` };
  const hours = b.basis === 'hourly' ? service.estimatedHours : 1;
  const maxEur = (b.max * rate) * hours;
  if (maxEur < service.floor) return { score: 0, known: true, maxEur: Math.round(maxEur * 100) / 100, note: 'budget below floor' };
  if (maxEur >= service.floor * 2) return { score: 25, known: true, maxEur: Math.round(maxEur * 100) / 100, note: 'budget covers scope' };
  return { score: 20, known: true, maxEur: Math.round(maxEur * 100) / 100, note: 'budget meets floor' };
}

function scopeFit(text) {
  let scope = text.length >= 120 ? 7 : 4;
  if (/\b(deliver|deliverables|report|build|fix|audit|setup|migrate|integration|script|pdf|debug|analysis|recommendation)\b/i.test(text)) scope += 3;
  if (/\b(5-page|10 pages|up to 10 pages|fixed price|delivery|handover|export|clean)\b/i.test(text)) scope += 2;
  return Math.min(12, scope);
}

export function scoreJob(job) {
  const base = {
    jobId: job.jobId || null,
    ref: job.id || null,
    platform: job.platform,
    title: job.title,
    url: job.url,
    score: 0,
    serviceId: null,
    serviceName: null,
    status: 'rejected',
    reasons: [],
    matchedKeywords: [],
    budgetNote: null
  };
  const mainText = `${job.title || ''} ${job.description || ''}`.toLowerCase();
  const skillText = (job.skills || []).join(' ').toLowerCase();
  const text = `${mainText} ${skillText}`;

  if (!job.platform || !PLATFORMS[job.platform]) {
    return { ...base, reasons: ['platform not in policy config'] };
  }
  if (!job.title || !job.url || !job.description || job.description.trim().length < 50) {
    return { ...base, reasons: ['incomplete job: title, URL or description missing'] };
  }

  const flags = HARD_FLAGS.filter((flag) => flag.test(text)).map((flag) => ({ id: flag.id, reason: flag.reason }));
  let best = null;
  for (const [serviceId, service] of Object.entries(SERVICES)) {
    // Stage 5: strong terms must appear in the title or description. Skill tags
    // still count as normal and negative signals, but cannot pick the service.
    const strong = hits(mainText, service.strong);
    const normalMain = hits(mainText, service.normal);
    const normalSkills = hits(skillText, service.normal).filter((word) => !normalMain.includes(word));
    const normal = [...normalMain, ...normalSkills];
    const negative = hits(text, service.negative);
    const raw = strong.length * 14 + normal.length * 6 - negative.length * 12;
    const serviceMatch = Math.max(0, Math.min(50, raw));
    const b = budgetFit(job, service);
    const score = Math.round(Math.max(0, Math.min(100, serviceMatch + b.score + scopeFit(text) + 10)));
    const candidate = { serviceId, service, serviceMatch, score, strong, normal, negative, budget: b };
    if (!best || candidate.score > best.score || (candidate.score === best.score && candidate.serviceMatch > best.serviceMatch)) best = candidate;
  }

  const reasons = [];
  if (flags.length) reasons.push(...flags.map((f) => f.reason));
  if (!best || best.serviceMatch < 8) reasons.push('outside our delivery ability: no real service match');
  else if (best.score < SCORE_THRESHOLD) reasons.push(`low fit score (${best.score} < ${SCORE_THRESHOLD})`);

  return {
    ...base,
    jobId: job.jobId || null,
    score: best ? best.score : 0,
    serviceId: best && best.serviceMatch >= 8 ? best.serviceId : null,
    serviceName: best && best.serviceMatch >= 8 ? best.service.name : null,
    status: reasons.length === 0 ? 'eligible' : 'rejected',
    reasons,
    hardFlags: flags.map((f) => f.id),
    matchedKeywords: best ? [...best.strong, ...best.normal].slice(0, 8) : [],
    negativeKeywords: best ? best.negative : [],
    budgetNote: best ? best.budget.note : null
  };
}
