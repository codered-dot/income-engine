// Stage 9: human-style send review before any proposal leaves the rail.
// A draft is refused if it reads machine-made, answers in the wrong language,
// substitutes a different service, or pushes a payment link the client did not ask for.
const INDONESIAN_RE = /\b(saya|anda|yang|untuk|dengan|halaman|teks|iklan|promosi|membutuhkan|menarik)\b/i;
const CREATIVE_VIDEO_RE = /\b(violin|performance|music video|cinematic|creative edit|colour grad|color grad|wedding|motion graphics|animation)\b/i;
const MARKETING_WEBSITE_RE = /\b(marketing expert|website designer|online presence|rebrand|lead generation|digital marketing agency)\b/i;
const PAYMENT_LINK_RE = /https:\/\/buy\.stripe\.com\//i;

function sentenceList(text) {
  return String(text || '').split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
}

function fail(code, reason, detail = null) {
  return { ok: false, code, reason, detail };
}

export function reviewDraftForSend(draft) {
  if (!draft || typeof draft !== 'object') return fail('INCOMPLETE_DRAFT', 'draft is missing');
  const text = String(draft.proposal || '').trim();
  const quote = String(draft.quote || '').trim();
  const sourceText = [draft.title, quote].filter(Boolean).join(' ');
  const serviceId = String(draft.serviceId || '');

  if (!draft.id || !draft.url || !draft.source || !text) {
    return fail('INCOMPLETE_DRAFT', 'draft must have id, platform/source, listing URL and proposal text');
  }
  if (!/^(?:You wrote|Sie schrieben):\s*["“]/.test(text)) {
    return fail('NO_CLIENT_QUOTE', 'proposal does not open by naming the client\'s own words back');
  }
  if (quote && !text.includes(quote)) {
    return fail('QUOTE_MISMATCH', 'proposal quote does not match the stored listing quote');
  }
  if ((text.match(/\?/g) || []).length !== 1) {
    return fail('QUESTION_COUNT', 'proposal must ask exactly one clear question');
  }

  if (INDONESIAN_RE.test(sourceText) || INDONESIAN_RE.test(quote)) {
    return fail('WRONG_LANGUAGE', 'listing is written in Indonesian; this rail only writes English and German proposals, and the stored draft is an unrelated English B2B template');
  }

  if (serviceId === 'video' && CREATIVE_VIDEO_RE.test(sourceText)) {
    return fail('WRONG_FIT_CREATIVE_VIDEO', 'listing asks for creative editing of technical performance videos; the video service covers only an ffmpeg batch editing pipeline and the draft offers no matching proof');
  }

  if (serviceId === 'static_site' && MARKETING_WEBSITE_RE.test(sourceText)) {
    return fail('WRONG_FIT_MARKETING_WEBSITE', 'listing asks for a marketing expert and website designer to create a new online presence; the static-site service covers a static rebuild only and the draft wrongly offers to rebuild a page that does not exist yet');
  }

  for (const sentence of sentenceList(text)) {
    const plusCount = (sentence.match(/\bplus\b/gi) || []).length;
    if (plusCount >= 2) {
      return fail('MACHINE_MADE_DRAFT', 'the package sentence repeats "plus" and bundles unrelated deliverables in one run-on clause; it reads machine-assembled');
    }
    const repeatPages = sentence.match(/\b(\d+)[- ]pages?\b[^.\n]*\b\1[- ]page\b/i);
    if (/adds\b/i.test(sentence) && repeatPages) {
      return fail('MACHINE_MADE_DRAFT', `the package sentence repeats the ${repeatPages[1]}-page scope after already naming it; it reads machine-assembled`);
    }
  }

  if (PAYMENT_LINK_RE.test(text) && ['video', 'actions', 'node_script', 'sheets_apps_script', 'apify', 'worker_api'].includes(serviceId)) {
    const relevant = /\b(geo|seo|ai search|llms|website|website text|content)\b/i.test(sourceText);
    if (!relevant) {
      return fail('UNRELATED_PAYMENT_LINK', 'proposal adds a GEO audit payment link to a listing that did not ask for SEO, GEO or website work; the payment link belongs only where a client would expect it');
    }
  }

  return { ok: true, code: null, reason: null, checks: ['quote', 'language', 'fit', 'human_style', 'payment_link'] };
}
