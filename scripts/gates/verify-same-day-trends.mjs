export function verifySameDayTrendsGate({ platformPlans = {}, skipped = {}, now = new Date() }) {
  const todayUtc = now.toISOString().slice(0, 10);
  const errors = [];
  const skippedMap = skipped && typeof skipped === 'object' ? skipped : {};
  for (const [platform, info] of Object.entries(skippedMap)) {
    const reason = typeof info === 'string' ? info : (info?.reason || info?.errorCode || '');
    if (!String(reason || '').trim()) errors.push(`${platform}: skipped platform missing reason`);
  }
  let evaluated = 0;
  for (const platform of ['youtube', 'tiktok', 'rumble', 'odysee']) {
    if (Object.prototype.hasOwnProperty.call(skippedMap, platform)) continue;
    evaluated += 1;
    const plan = platformPlans[platform];
    if (!plan) { errors.push(`${platform}: missing platform plan`); continue; }
    const ev = Array.isArray(plan.platform_evidence) ? plan.platform_evidence : [];
    const hit = ev.find((e) => {
      const p = e?.platform || e?.source_platform;
      const d = String(e?.captured_date || e?.captured_at_utc || e?.checked_at_utc || '').slice(0, 10);
      const urlOk = typeof e?.evidence_url === 'string' && /^https?:\/\//i.test(e.evidence_url);
      const rankOk = Number(e?.rank) >= 1;
      const kw = e?.normalized_keywords || e?.topic_entities || [];
      return p === platform && d === todayUtc && urlOk && rankOk && Array.isArray(kw) && kw.length >= 1;
    });
    if (!hit) {
      errors.push(`${platform}: ERR_NO_SAME_DAY_LIVE_TREND_${platform.toUpperCase()} (date=${todayUtc}, slug=${plan.topic?.topic_slug})`);
    } else if (hit.subject_slug && plan.topic?.topic_slug && hit.subject_slug !== plan.topic.topic_slug) {
      errors.push(`${platform}: subject_slug=${plan.topic.topic_slug} !== trend.subject_slug=${hit.subject_slug}`);
    }
  }
  if (evaluated === 0) errors.push('ERR_NO_SAME_DAY_LIVE_TREND_PLATFORMS: no resolved platform plan');
  return { ok: errors.length === 0, date: todayUtc, errors };
}
