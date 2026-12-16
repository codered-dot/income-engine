import { SERVICES, SCORE_THRESHOLD } from '../config/services.mjs';
import { FX_TO_EUR, PLATFORMS } from '../config/platforms.mjs';
import { stackRefusal } from './listing-policy.mjs';

const HARD_FLAGS = [
  {
    id: 'location_restriction',
    reason: 'role has a location or residency restriction we do not meet',
    test: (t) => /\b(uk[- ]based freelancer|must be based in (north or south america|the us|usa|uk)|applicant location requirement[^.\n]*india|only applicants from|must reside in|us[- ]based freelancer required|nur bewerber aus|muss in deutschland wohnen|vor ort in)\b/i.test(t)
  },
  {
    id: 'off_platform_or_fraud',
    reason: 'off-platform payment, fake reviews or bypass request',
    test: (t) => /\b(whatsapp me|contact me on whatsapp|message me on whatsapp|whatsapp for payment|pay (?:me )?(?:on|via) whatsapp|telegram|gift card|bypass captcha|captcha bypass|fake reviews?|buy reviews?|scrape behind a login|off[- ]platform payment)\b/i.test(t)
  },
  {
    id: 'personal_data_scraping',
    reason: 'bulk email or personal-data scraping is outside our delivery rules',
    test: (t) => /\b(scrap|scraping|data collection|company data|datenerfassung)\b/i.test(t) && /\b(email addresses|business emails|geschäftliche e-mails|e-mails|personal data|gdpr|data protection|contact details|phone numbers|business contact|kontaktdaten|telefonnummern)\b/i.test(t)
  },
  {
    id: 'out_of_scope_creative_video',
    reason: 'creative scripted video or motion-graphics work is outside our pipeline',
    test: (t) => /\b(motion graphics|motion-graphics|3d text|3d animation|remotion|funny stories|scripted sketch|fun or trending|photos or video clips set to music|original vertical videos|script writing|voice over|voice-over|social publishing|documentary filmmaker|creative storyteller|vfx|visual effects)\b/i.test(t)
  },
  {
    id: 'full_time_employment',
    reason: 'employment or employee-leasing role is outside our fixed-scope service model',
    test: (t, job) => {
      const type = String(job?.contractType || '').toLowerCase();
      if (/employee[_-]?leasing|permanent[_-]?position/.test(type)) return true;
      // Stage 8: do not flag availability words such as Vollzeit/full-time on a
      // genuine freelance project. Flag only explicit employment/leasing wording.
      return /\b(feste anstellung|fest angestellt|festanstellung|arbeitsvertrag|sozialversicherungspflichtig|unbefristet|befristete stelle|befristeter arbeitsvertrag|auf \d+ monate befristet|fixed[- ]term position|contract duration of \d+ months|arbeitnehmerüberlassung|zeitarbeit|leiharbeit|employee[- ]leasing|permanent role|permanent position|full[- ]time position|part[- ]time position|position responsibilities|key responsibilities|reporting to|reports to|employment type|salary range|annual salary|salary of|paid time off|health insurance|401\(k\)|visa sponsorship|equal opportunity employer|working student|werkstudent|student assistant|studentische hilfskraft|internship|praktikum|praktikant)\b/i.test(t) || /\bm\s*\/\s*w\s*\/\s*d\b/i.test(t) || /\bauslastung\s*:\s*(?:vollzeit|teilzeit)\b/i.test(t) || /\blaufzeit\s*:\s*\d+\s*(?:monate|monaten|wochen)\b/i.test(t) || /\b(?:attach(?:ing)? (?:your )?resume|send (?:your )?resume|upload (?:your )?resume|apply with your resume|english speaking jobs in)\b/i.test(t) || /(?:^|[\s(])anü(?=\s|$|[.,;:])/i.test(t);
    }
  },
  {
    id: 'out_of_scope_sales_role',
    reason: 'sales, commission or business-development role is outside our fixed-scope service model',
    test: (t) => /\b(vertriebler|vertriebsmitarbeiter|vertriebspartner|sales manager|sales representative|sales executive|business development|akquise|kaltakquise|commission[- ]only|provision[- ]only|provisionsbasis)\b/i.test(t)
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
    test: (t) => /\b(aws|amazon web services|ecs|ecr|kubernetes|k8s|terraform|dockerized|devops|sre)\b/i.test(t) || /\b(docker (?:builds?|deploy|image|compose)|deploy (?:on|to) docker)\b/i.test(t)
  },
  {
    id: 'out_of_scope_paid_ads',
    reason: 'paid ads campaign management is outside our copy and build services',
    test: (t, job) => {
      const title = String(job?.title || '');
      const body = `${title} ${job?.description || ''}`;
      const adWork = /\b(google ads|google adwords|meta ads|facebook ads|linkedin ads|ppc|paid ads|adwords|ads manager|campaign management|ad optimisation|ad optimization|google ads specialist|google ads manager)\b/i.test(body);
      const adRole = /\b(specialist|manager|expert|consultant|management|manage|optimise|optimize|campaign|set ?up|run)\b/i.test(title);
      const copyJob = /\b(landing page copy|landing-page copy|website copy|web copy|copywriting|copy writer|video editing|apps script|technical writing)\b/i.test(title);
      return adWork && adRole && !copyJob;
    }
  },
  {
    id: 'out_of_scope_email_outreach',
    reason: 'cold email outreach and lead-generation work is outside our service list',
    test: (t, job) => {
      const title = String(job?.title || '');
      const body = `${title} ${job?.description || ''}`;
      const outreach = /\b(email outreach|b2b email outreach|cold email|outreach specialist|outreach campaign|lead generation specialist|appointment setting|lead generation executive|outbound email)\b/i.test(body);
      const copyJob = /\b(landing page copy|website copy|copywriting|technical writing|google apps script|apps script|video editing)\b/i.test(title);
      return outreach && !copyJob;
    }
  }
];

const DE_WORDS = ['ich', 'wir', 'sie', 'und', 'der', 'die', 'das', 'den', 'dem', 'des', 'ein', 'eine', 'einen', 'einem', 'einer', 'für', 'mit', 'von', 'auf', 'ist', 'sind', 'wird', 'werden', 'nicht', 'bitte', 'projekt', 'aufgaben', 'gesucht', 'benötigen', 'benötige', 'brauche', 'ihre', 'ihr', 'unser', 'unsere', 'bei', 'als', 'zu', 'im', 'zum', 'zur', 'über', 'nach', 'aus', 'oder', 'aber', 'auch', 'noch', 'sehr', 'kann', 'muss', 'sollen', 'haben', 'hat', 'wurde', 'würde', 'möchte', 'gerne', 'gern', 'sowie', 'deutsch', 'deutschsprachig', 'webseite', 'seite', 'inhalte', 'texte', 'jetzt'];
const EN_WORDS = ['the', 'and', 'for', 'with', 'you', 'we', 'your', 'our', 'is', 'are', 'to', 'of', 'in', 'on', 'that', 'this', 'need', 'looking', 'project', 'please', 'want', 'from', 'will', 'have', 'has', 'can', 'would', 'should', 'about', 'who', 'what', 'how', 'website', 'pages'];

export function detectLanguage(jobOrText) {
  const text = typeof jobOrText === 'string'
    ? jobOrText
    : `${jobOrText?.title || ''} ${jobOrText?.description || ''} ${(jobOrText?.skills || []).join(' ')}`;
  if (!String(text || '').trim()) return 'en';
  const lower = ` ${String(text).toLowerCase()} `;
  let de = 0;
  let en = 0;
  for (const word of DE_WORDS) {
    const m = lower.match(new RegExp(`\\b${word}\\b`, 'g'));
    if (m) de += m.length;
  }
  for (const word of EN_WORDS) {
    const m = lower.match(new RegExp(`\\b${word}\\b`, 'g'));
    if (m) en += m.length;
  }
  // Umlauts and ß are a strong extra signal when the word lists are close.
  const umlauts = (lower.match(/[äöüß]/g) || []).length;
  if (umlauts >= 2) de += 2;
  if (de >= 3 && de >= en * 1.15) return 'de';
  if (umlauts >= 2 && de >= en) return 'de';
  if (de >= 2 && de > en * 2) return 'de';
  return 'en';
}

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
  if (/\b(deliver|deliverables|report|build|fix|audit|setup|migrate|integration|script|pdf|debug|analysis|recommendation|liefern|erstellen|bericht|reparieren|beheben|prüfung|analyse|empfehlung|einrichten|konfiguration|migration|skript)\b/i.test(text)) scope += 3;
  if (/\b(5-page|10 pages|up to 10 pages|fixed price|delivery|handover|export|clean|festpreis|lieferung|übergabe|bereinigen)\b/i.test(text)) scope += 2;
  return Math.min(12, scope);
}

export function scoreJob(job) {
  const language = detectLanguage(job);
  const base = {
    jobId: job.jobId || null,
    ref: job.id || null,
    platform: job.platform,
    title: job.title,
    url: job.url,
    language,
    score: 0,
    serviceId: null,
    serviceName: null,
    status: 'rejected',
    reasons: [],
    refusalCode: null,
    stackRefusal: null,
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

  const flags = HARD_FLAGS.filter((flag) => flag.test(text, job)).map((flag) => ({ id: flag.id, reason: flag.reason }));
  let best = null;
  for (const [serviceId, service] of Object.entries(SERVICES)) {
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
  if (job.budgetUnconfirmed) reasons.push('budget not confirmed on detail page');
  const stack = best && best.serviceMatch >= 8 ? stackRefusal(job, best.serviceId) : null;
  if (stack) reasons.push(stack.reason);
  if (!best || best.serviceMatch < 8) reasons.push('outside our delivery ability: no real service match');
  else if (best.score < SCORE_THRESHOLD) reasons.push(`low fit score (${best.score} < ${SCORE_THRESHOLD})`);

  let refusalCode = null;
  if (flags.some((f) => f.id === 'full_time_employment')) refusalCode = 'EMPLOYMENT_OR_LEASING';
  else if (flags.length) refusalCode = flags[0].id.toUpperCase();
  else if (stack) refusalCode = 'STACK_NOT_OFFERED';
  else if (!best || best.serviceMatch < 8) refusalCode = 'NO_SERVICE_MATCH';
  else if (best.score < SCORE_THRESHOLD) refusalCode = 'LOW_FIT_SCORE';
  else if (job.budgetUnconfirmed) refusalCode = 'BUDGET_NOT_CONFIRMED';

  return {
    ...base,
    jobId: job.jobId || null,
    score: best ? best.score : 0,
    serviceId: best && best.serviceMatch >= 8 ? best.serviceId : null,
    serviceName: best && best.serviceMatch >= 8 ? best.service.name : null,
    status: reasons.length === 0 ? 'eligible' : 'rejected',
    reasons,
    refusalCode,
    stackRefusal: stack,
    hardFlags: flags.map((f) => f.id),
    matchedKeywords: best ? [...best.strong, ...best.normal].slice(0, 8) : [],
    negativeKeywords: best ? best.negative : [],
    budgetNote: best ? best.budget.note : null
  };
}
