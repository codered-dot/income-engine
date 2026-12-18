export const TOPIC_CATALOG = [
  { topic_id: 'valorant', topic_slug: 'valorant', topic_name: 'Valorant', topic_entities: ['valorant', 'radiant', 'vandal', 'jett', 'reyna', 'spike'] },
  { topic_id: 'xonotic', topic_slug: 'xonotic', topic_name: 'Xonotic', topic_entities: ['xonotic', 'nexuiz', 'arena fps'] },
  { topic_id: '0-ad', topic_slug: '0-ad', topic_name: '0 A.D.', topic_entities: ['0 a.d.', '0ad', '0-ad', 'wildfire games'] },
  { topic_id: 'supertuxkart', topic_slug: 'supertuxkart', topic_name: 'SuperTuxKart', topic_entities: ['supertuxkart', 'tuxkart', 'stk'] },
  { topic_id: 'minecraft', topic_slug: 'minecraft', topic_name: 'Minecraft', topic_entities: ['minecraft', 'luanti', 'minetest', 'speedrun'] },
  { topic_id: 'counter-strike-2', topic_slug: 'counter-strike-2', topic_name: 'Counter-Strike 2', topic_entities: ['counter-strike', 'cs2', 'csgo', 'mirage', 'inferno'] },
  { topic_id: 'chess', topic_slug: 'chess', topic_name: 'Chess', topic_entities: ['chess', 'grandmaster', 'blitz', 'checkmate', 'fide'] },
  { topic_id: 'spacex-launch', topic_slug: 'spacex-launch', topic_name: 'SpaceX Rocket Launches', topic_entities: ['spacex', 'starship', 'falcon 9', 'rocket launch', 'booster'] },
  { topic_id: 'iss-earth-4k', topic_slug: 'iss-earth-4k', topic_name: 'ISS Earth Orbit 4K', topic_entities: ['international space station', 'iss', 'earth from space', 'orbital', 'nasa'] },
  { topic_id: 'openarena', topic_slug: 'openarena', topic_name: 'OpenArena', topic_entities: ['openarena', 'quake 3'] },
  { topic_id: 'sim-racing', topic_slug: 'sim-racing', topic_name: 'Sim Racing & Motorsport', topic_entities: ['racing', 'rally', 'formula', 'motorsport', 'nurburgring', 'torcs', 'speed dreams'] }
];

export function normalizeText(str) {
  return String(str || '').toLowerCase();
}

export function containsEntity(haystack, entity) {
  const h = normalizeText(haystack);
  const e = normalizeText(entity).trim();
  if (!e) return false;
  if (/^[a-z0-9 ]+$/.test(e)) {
    const escaped = e.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(h);
  }
  return h.includes(e);
}

export function classifyTextTopic(text) {
  const matched = [];
  for (const t of TOPIC_CATALOG) {
    const hits = t.topic_entities.filter((ent) => containsEntity(text, ent));
    if (hits.length > 0) matched.push({ topic: t, hits });
  }
  if (matched.length === 1) return { topic_slug: matched[0].topic.topic_slug, topic_name: matched[0].topic.topic_name, hits: matched[0].hits };
  if (matched.length > 1) return { topic_slug: 'mixed_unclassified', topic_name: 'Mixed', hits: [] };
  return { topic_slug: 'unclassified', topic_name: 'Unclassified', hits: [] };
}

export function verifyTopicCoherence({ platform, format, topic, clips = [], metadata = {}, captions = [], thumbnailSpec = null }) {
  const errors = [];
  if (!topic || !topic.topic_slug || topic.topic_slug === 'unclassified' || topic.topic_slug === 'mixed_unclassified') {
    errors.push(`${platform}/${format}: invalid target topic_slug=${topic?.topic_slug}`);
    return { ok: false, errors };
  }
  const allowedEntities = (topic.topic_entities && topic.topic_entities.length ? topic.topic_entities : [topic.topic_name]).map(normalizeText);
  const foreignTopics = TOPIC_CATALOG.filter((t) => t.topic_slug !== topic.topic_slug);

  if (!clips.length) errors.push(`${platform}/${format}: zero clips in plan`);
  const clipIds = new Set();
  for (const c of clips) {
    clipIds.add(c.clip_id);
    if (!c.topic_slug || c.topic_slug !== topic.topic_slug) {
      errors.push(`${platform}/${format}: clip ${c.clip_id} topic_slug=${c.topic_slug || 'missing'} !== ${topic.topic_slug}`);
    }
    const clipText = [c.source_title, c.title, c.attribution_text, ...(c.topic_tags || [])].join(' ');
    if (!allowedEntities.some((e) => containsEntity(clipText, e))) {
      errors.push(`${platform}/${format}: clip ${c.clip_id} lacks topic entity [${allowedEntities.join(',')}]`);
    }
    for (const ft of foreignTopics) {
      const fHit = ft.topic_entities.find((fe) => !allowedEntities.includes(fe) && containsEntity(clipText, fe));
      if (fHit) errors.push(`${platform}/${format}: clip ${c.clip_id} contaminated with foreign topic '${ft.topic_slug}' (${fHit})`);
    }
  }

  const title = String(metadata.title || '');
  const desc = String(metadata.description || '');
  const tagText = [...(metadata.hashtags || []), ...(metadata.tags || [])].join(' ');
  if (!allowedEntities.some((e) => containsEntity(title, e))) errors.push(`${platform}/${format}: title "${title}" lacks topic ${topic.topic_name}`);
  if (!allowedEntities.some((e) => containsEntity(desc, e))) errors.push(`${platform}/${format}: description lacks topic ${topic.topic_name}`);
  if (!allowedEntities.some((e) => containsEntity(tagText, e))) errors.push(`${platform}/${format}: tags/hashtags lack topic ${topic.topic_name}`);
  for (const ft of foreignTopics) {
    const fTitle = ft.topic_entities.find((fe) => !allowedEntities.includes(fe) && containsEntity(title + ' ' + tagText, fe));
    if (fTitle) errors.push(`${platform}/${format}: metadata mentions foreign topic '${ft.topic_slug}' (${fTitle})`);
  }
  for (const cap of captions || []) {
    const ct = String(cap.text || '');
    for (const ft of foreignTopics) {
      const fCap = ft.topic_entities.find((fe) => !allowedEntities.includes(fe) && containsEntity(ct, fe));
      if (fCap) errors.push(`${platform}/${format}: caption '${ct}' references foreign topic '${ft.topic_slug}'`);
    }
  }
  if (thumbnailSpec && thumbnailSpec.source_clip_id && !clipIds.has(thumbnailSpec.source_clip_id)) {
    errors.push(`${platform}/${format}: thumbnail source_clip_id ${thumbnailSpec.source_clip_id} not in this video's clips`);
  }
  return { ok: errors.length === 0, errors };
}

export function verifyPerPlatformIndependence({ platformPackages = [] }) {
  const errors = [];
  const usedClipIds = new Map();
  for (const pkg of platformPackages) {
    if (!pkg.platform_evidence || pkg.platform_evidence.length === 0) {
      errors.push(`${pkg.platform}: missing platform-specific trend evidence`);
    } else if (!pkg.platform_evidence.some((e) => e.platform === pkg.platform || e.source_platform === pkg.platform)) {
      errors.push(`${pkg.platform}: evidence not sourced from ${pkg.platform}'s own trend collector`);
    }
    for (const c of [...(pkg.short_clips || []), ...(pkg.long_clips || [])]) {
      if (usedClipIds.has(c.clip_id)) {
        errors.push(`cross_platform_or_format_clip_reuse: ${c.clip_id} used in ${usedClipIds.get(c.clip_id)} and ${pkg.platform}`);
      } else {
        usedClipIds.set(c.clip_id, pkg.platform);
      }
    }
  }
  return { ok: errors.length === 0, errors };
}
