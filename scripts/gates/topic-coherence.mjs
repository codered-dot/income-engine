export const TOPIC_CATALOG = [
  {
    topic_id: 'iss-earth-4k', topic_slug: 'iss-earth-4k', topic_name: 'ISS Earth Orbit', short_label: 'ISS ORBIT',
    topic_entities: ['international space station', 'earth from space', 'orbital view', 'iss expedition', 'aurora from space', 'iss cupola', 'iss timelapse', 'earth orbit', 'spacewalk'],
    foreign_block_entities: ['international space station', 'iss expedition', 'iss cupola'],
    required_context: ['space', 'earth', 'orbit', 'station', 'nasa', 'esa', 'astronaut', 'aurora', 'cupola', 'timelapse'],
    exclude_terms: ['telomerase', 'biology', 'cell division', 'medical', 'interview', 'podcast', 'tinelli', 'conference', 'briefing', 'press', 'panel', 'webinar']
  },
  {
    topic_id: 'spacex-launch', topic_slug: 'spacex-launch', topic_name: 'SpaceX Launches', short_label: 'SPACEX',
    topic_entities: ['spacex', 'falcon 9', 'falcon heavy', 'starship', 'crew dragon', 'rocket launch'],
    foreign_block_entities: ['spacex', 'falcon 9', 'falcon heavy', 'starship', 'crew dragon'],
    required_context: ['launch', 'liftoff', 'booster', 'rocket', 'pad', 'orbit', 'landing', 'engine'],
    exclude_terms: ['guitar', 'song', 'singing', 'vogons', 'ietf', 'boring company', 'tesla', 'model s', 'interview', 'podcast', 'chief', 'sso-a slide']
  },
  {
    topic_id: 'earth-storms-nature', topic_slug: 'earth-storms-nature', topic_name: 'Earth Storms & Nature', short_label: 'EARTH 4K',
    topic_entities: [
      'clouds', 'cloud', 'storm', 'thunderstorm', 'lightning', 'hurricane', 'cyclone', 'tornado',
      'cumulonimbus', 'volcano', 'volcanic', 'lava', 'eruption', 'ocean', 'waves', 'waterfall',
      'glacier', 'geyser', 'sunrise', 'sunset', 'mountain', 'river', 'forest', 'nature', 'wildlife',
      'aurora borealis', 'northern lights', 'timelapse', 'time-lapse', 'time lapse', 'earth storms'
    ],
    foreign_block_entities: ['volcanic eruption', 'lava flow', 'cumulonimbus', 'tornado', 'waterfall', 'earth storms'],
    required_context: [
      'timelapse', 'time-lapse', 'time lapse', 'clouds', 'storm', 'thunderstorm', 'lightning',
      'hurricane', 'tornado', 'volcano', 'volcanic', 'lava', 'eruption', 'ocean', 'waves',
      'waterfall', 'glacier', 'aurora', 'nature', 'sky', 'sunset', 'sunrise', '4k', 'uhd',
      '1080p', 'webm', 'mp4', 'footage', 'noaa', 'earth'
    ],
    exclude_terms: [
      'interview', 'podcast', 'lecture', 'keynote', 'panel', 'webinar', 'symposium', 'conference',
      'press briefing', 'press conference', 'speech', 'sermon', 'guitar', 'singing', 'song',
      'music video', 'telomerase', 'biology', 'medical', 'foreign policy', 'trailer', 'teaser',
      'promo', 'commercial', 'pegi', 'gcam', 'esrb', 'age rating', 'slideshow', 'presentation',
      'tutorial', 'reaction', 'vlog', 'webcam', 'facecam', 'tinelli'
    ]
  },
  {
    topic_id: 'deep-space-cosmos', topic_slug: 'deep-space-cosmos', topic_name: 'Deep Space Cosmos', short_label: 'COSMOS 4K',
    topic_entities: [
      'solar dynamics observatory', 'sdo', 'solar flare', 'coronal mass ejection', 'sunspot', 'sun',
      'mars', 'perseverance', 'curiosity', 'ingenuity', 'moon', 'lunar', 'lro', 'apollo',
      'james webb', 'jwst', 'nebula', 'galaxy', 'jupiter', 'saturn', 'pluto', 'comet', 'asteroid',
      'cosmos', 'deep space', 'supernova', 'exoplanet'
    ],
    foreign_block_entities: ['solar dynamics observatory', 'james webb', 'jwst', 'mars perseverance', 'perseverance rover', 'deep space cosmos'],
    required_context: [
      'solar', 'flare', 'corona', 'sun', 'mars', 'rover', 'moon', 'lunar', 'orbit', 'flyover',
      'crater', 'nebula', 'galaxy', 'webb', 'jwst', 'telescope', 'planet', 'jupiter', 'saturn',
      'nasa', 'esa', 'sdo', 'cosmos', 'space', '4k', '1080p', 'webm', 'mp4', 'visualization'
    ],
    exclude_terms: [
      'interview', 'podcast', 'lecture', 'keynote', 'panel', 'webinar', 'symposium', 'conference',
      'press briefing', 'press conference', 'town hall', 'remarks', 'speech', 'guitar', 'singing',
      'song', 'telomerase', 'biology', 'medical', 'foreign policy', 'trailer', 'teaser', 'promo',
      'pegi', 'gcam', 'esrb', 'slideshow', 'presentation', 'tutorial', 'reaction', 'vlog', 'facecam'
    ]
  },
  {
    topic_id: 'aviation-flight-4k', topic_slug: 'aviation-flight-4k', topic_name: 'Aviation & Flight 4K', short_label: 'AVIATION',
    topic_entities: [
      'aircraft', 'airplane', 'airbus', 'boeing', 'jet', 'fighter jet', 'helicopter', 'cockpit',
      'runway', 'landing', 'takeoff', 'take-off', 'aviation', 'aircraft carrier', 'supersonic',
      'fpv', 'glider', 'flight test'
    ],
    foreign_block_entities: ['airbus', 'boeing', 'aircraft landing', 'aircraft carrier', 'helicopter', 'aviation flight'],
    required_context: [
      'landing', 'takeoff', 'take-off', 'runway', 'cockpit', 'flight', 'aviation', 'aerial',
      'airport', 'carrier', 'jet', 'helicopter', 'aircraft', 'wing', '1080p', '4k', 'webm', 'mp4'
    ],
    exclude_terms: [
      'interview', 'podcast', 'lecture', 'panel', 'webinar', 'conference', 'press', 'speech',
      'guitar', 'singing', 'song', 'trailer', 'teaser', 'promo', 'commercial', 'pegi', 'gcam',
      'slideshow', 'presentation', 'tutorial', 'reaction', 'vlog', 'facecam', 'crash investigation'
    ]
  },
  {
    topic_id: 'open-sandbox-gameplay', topic_slug: 'open-sandbox-gameplay', topic_name: 'Open Sandbox Gameplay', short_label: 'GAMEPLAY',
    topic_entities: ['minetest', 'luanti', 'minecraft', 'supertuxkart', 'xonotic', '0 a.d.', 'flightgear', 'openarena', 'sandbox gameplay'],
    foreign_block_entities: ['minetest', 'luanti', 'supertuxkart', 'xonotic', '0 a.d.'],
    required_context: ['gameplay', 'longplay', 'speedrun', 'race', 'duel', 'match', 'build', 'world', 'track', 'kart', 'flight', 'arena', '4k', '1080p', 'webm', 'mp4'],
    exclude_terms: ['pegi', 'gcam', 'esrb', 'age rating', 'countdown', 'spongebob', 'hulk', 'trailer', 'promo', 'teaser', 'song', 'parody', 'interview', 'podcast', 'reaction', 'facecam', 'lecture']
  },
  {
    topic_id: 'minecraft', topic_slug: 'minecraft', topic_name: 'Minecraft', short_label: 'MINECRAFT',
    topic_entities: ['minecraft', 'luanti', 'minetest'],
    foreign_block_entities: ['minecraft'],
    required_context: ['gameplay', 'longplay', 'speedrun', 'parkour', 'survival', 'build', 'shaders', 'world'],
    exclude_terms: ['pegi', 'gcam', 'age rating', 'countdown', 'spongebob', 'hulk', 'trailer', 'promo', 'teaser', 'song', 'parody', 'interview', 'reaction']
  },
  {
    topic_id: 'chess', topic_slug: 'chess', topic_name: 'Chess', short_label: 'CHESS',
    topic_entities: ['chess'],
    foreign_block_entities: ['chess', 'chessboard'],
    required_context: ['chessboard', 'tournament', 'blitz', 'rapid', 'checkmate', 'grandmaster', 'match', 'board', 'gameplay'],
    exclude_terms: ['chess.js', 'pygame', 'minimax', 'python', 'github', 'foreign policy', 'podcast', 'interview', 'turk', 'mannequin', 'lecture', 'tutorial', 'afn']
  },
  {
    topic_id: 'xonotic', topic_slug: 'xonotic', topic_name: 'Xonotic', short_label: 'XONOTIC',
    topic_entities: ['xonotic', 'nexuiz', 'arena fps'],
    foreign_block_entities: ['xonotic', 'nexuiz'],
    required_context: ['gameplay', 'duel', 'match', 'frag', 'ctf', 'arena'],
    exclude_terms: ['interview', 'podcast', 'tutorial', 'presentation', 'slide']
  },
  {
    topic_id: '0-ad', topic_slug: '0-ad', topic_name: '0 A.D.', short_label: '0 A.D.',
    topic_entities: ['0 a.d.', '0ad', '0-ad', 'wildfire games'],
    foreign_block_entities: ['0 a.d.', 'wildfire games'],
    required_context: ['gameplay', 'siege', 'skirmish', 'battle', 'rts', 'match'],
    exclude_terms: ['interview', 'podcast', 'lecture', 'slide']
  },
  {
    topic_id: 'supertuxkart', topic_slug: 'supertuxkart', topic_name: 'SuperTuxKart', short_label: 'SUPERTUXKART',
    topic_entities: ['supertuxkart', 'tuxkart'],
    foreign_block_entities: ['supertuxkart', 'tuxkart'],
    required_context: ['gameplay', 'race', 'track', 'kart', 'grand prix'],
    exclude_terms: ['interview', 'podcast', 'slide', 'tutorial']
  },
  {
    topic_id: 'sim-racing', topic_slug: 'sim-racing', topic_name: 'Sim Racing', short_label: 'SIM RACING',
    topic_entities: ['sim racing', 'rally', 'formula', 'nurburgring', 'torcs', 'speed dreams', 'motorsport'],
    foreign_block_entities: ['sim racing', 'nurburgring', 'speed dreams'],
    required_context: ['cockpit', 'lap', 'track', 'race', 'drift', 'onboard', 'gameplay'],
    exclude_terms: ['interview', 'podcast', 'press conference', 'commercial', 'car review']
  }
];

export function normalizeText(str) {
  return String(str || '').toLowerCase();
}

export function containsEntity(haystack, entity) {
  const h = normalizeText(haystack);
  const e = normalizeText(entity).trim();
  if (!e) return false;
  if (/^[a-z0-9 .-]+$/.test(e)) {
    const escaped = e.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(h);
  }
  return h.includes(e);
}

export function passesTopicTextPolicy(text, topic) {
  const entitiesOk = (topic.topic_entities || []).some((e) => containsEntity(text, e));
  if (!entitiesOk) return { ok: false, reason: 'missing_topic_entity' };
  const excludes = topic.exclude_terms || [];
  const hitEx = excludes.find((ex) => containsEntity(text, ex));
  if (hitEx) return { ok: false, reason: `excluded_term:${hitEx}` };
  if (topic.required_context && topic.required_context.length > 0) {
    if (!topic.required_context.some((ctx) => containsEntity(text, ctx))) {
      return { ok: false, reason: 'missing_required_action_context' };
    }
  }
  return { ok: true };
}

export function classifyTextTopic(text) {
  const matched = [];
  for (const t of TOPIC_CATALOG) {
    const p = passesTopicTextPolicy(text, t);
    if (p.ok) {
      const hits = t.topic_entities.filter((ent) => containsEntity(text, ent));
      matched.push({ topic: t, hits });
    }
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
  const cat = TOPIC_CATALOG.find((t) => t.topic_slug === topic.topic_slug) || {
    topic_slug: topic.topic_slug,
    topic_name: topic.topic_name,
    topic_entities: topic.topic_entities || [topic.topic_name],
    required_context: [],
    exclude_terms: ['interview', 'podcast', 'lecture', 'guitar', 'singing', 'telomerase', 'biology', 'pegi', 'gcam', 'esrb', 'slideshow', 'chess.js', 'pygame']
  };
  const allowedEntities = (cat.topic_entities && cat.topic_entities.length ? cat.topic_entities : [topic.topic_name]).map(normalizeText);
  const foreignTopics = TOPIC_CATALOG.filter((t) => t.topic_slug !== topic.topic_slug);

  if (!clips.length) errors.push(`${platform}/${format}: zero clips in plan`);
  const clipIds = new Set();
  for (const c of clips) {
    clipIds.add(c.clip_id);
    const clipText = [c.source_title, c.title, c.attribution_text, ...(c.topic_tags || [])].join(' ');
    const matchesTarget = allowedEntities.some((e) => containsEntity(clipText, e));
    if (!matchesTarget) {
      errors.push(`${platform}/${format}: clip ${c.clip_id} lacks live trend entities for ${topic.topic_slug}`);
    }
    const hitEx = (cat.exclude_terms || []).find((ex) => containsEntity(clipText, ex));
    if (hitEx) errors.push(`${platform}/${format}: clip ${c.clip_id} hit excluded term (${hitEx})`);
  }

  const title = String(metadata.title || '');
  const desc = String(metadata.description || '');
  const tagText = [...(metadata.hashtags || []), ...(metadata.tags || [])].join(' ');
  const topicWords = [topic.topic_name, ...allowedEntities].map(normalizeText);
  if (!topicWords.some((e) => containsEntity(title, e))) errors.push(`${platform}/${format}: title "${title}" lacks topic ${topic.topic_name}`);
  if (!topicWords.some((e) => containsEntity(desc, e))) errors.push(`${platform}/${format}: description lacks topic ${topic.topic_name}`);
  if (!topicWords.some((e) => containsEntity(tagText, e))) errors.push(`${platform}/${format}: tags/hashtags lack topic ${topic.topic_name}`);
  for (const ft of foreignTopics) {
    const fList = ft.foreign_block_entities || ft.topic_entities || [];
    const fTitle = fList.find((fe) => !allowedEntities.includes(normalizeText(fe)) && containsEntity(title + ' ' + tagText, fe));
    if (fTitle) errors.push(`${platform}/${format}: metadata mentions foreign topic '${ft.topic_slug}' (${fTitle})`);
  }
  for (const cap of captions || []) {
    const ct = String(cap.text || '');
    for (const ft of foreignTopics) {
      const fList = ft.foreign_block_entities || ft.topic_entities || [];
      const fCap = fList.find((fe) => !allowedEntities.includes(normalizeText(fe)) && containsEntity(ct, fe));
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
