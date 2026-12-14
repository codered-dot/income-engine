// The weekly digest record.
// Pure functions only: ISO week maths, the summary of one index payload, and
// the edition object that the page, the archive and the RSS feed render.
// Every number comes from the payload. Nothing here estimates or rounds up.

export const DIGEST_SCHEMA = 1;
export const DIGEST_API = "https://aiindex.codered-engine.workers.dev/api/v1/index.json";
export const DIGEST_INDEX_URL = "https://aiindex.codered-engine.workers.dev/";
export const DIGEST_METHOD_URL = "https://aiindex.codered-engine.workers.dev/method";
export const DIGEST_SITE_JSON = "https://aiindex.codered-engine.workers.dev/api/v1/s";

// A category needs this many scored sites before its median is called the
// weakest. With fewer, one site is the whole category and the comparison says
// nothing.
export const MIN_CATEGORY_SITES = 3;

const DAY = 86400000;

function pad2(value) {
  return String(value).padStart(2, "0");
}

/** The ISO week of a date, in UTC. Returns null for an unreadable date. */
export function isoWeekOf(value) {
  const source = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(source.getTime())) return null;
  const thursday = new Date(Date.UTC(source.getUTCFullYear(), source.getUTCMonth(), source.getUTCDate()));
  const weekday = thursday.getUTCDay() || 7;
  thursday.setUTCDate(thursday.getUTCDate() + 4 - weekday);
  const year = thursday.getUTCFullYear();
  const firstDay = Date.UTC(year, 0, 1);
  const week = Math.floor((thursday.getTime() - firstDay) / DAY / 7) + 1;
  return { year, week };
}

/** `2026-W50`. */
export function weekIdOf(value) {
  const found = isoWeekOf(value);
  return found ? `${found.year}-W${pad2(found.week)}` : null;
}

/** The Monday of an ISO week, at 00:00 UTC. */
export function weekStart(year, week) {
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const weekday = jan4.getUTCDay() || 7;
  const monday = new Date(jan4.getTime() - (weekday - 1) * DAY);
  return new Date(monday.getTime() + (week - 1) * 7 * DAY);
}

/**
 * Parse `2026-W50` and prove it is a real week: the round trip through
 * weekStart() must give the same id. That rejects 2026-W54 and 2026-W00.
 */
export function parseWeekId(value) {
  const match = /^(\d{4})-w(\d{2})$/i.exec(String(value || "").trim());
  if (!match) return null;
  const year = Number(match[1]);
  const week = Number(match[2]);
  if (!Number.isInteger(year) || !Number.isInteger(week) || week < 1 || week > 53) return null;
  const id = `${year}-W${pad2(week)}`;
  if (weekIdOf(weekStart(year, week)) !== id) return null;
  return { year, week, id };
}

/** The Monday and the Sunday of an ISO week, as YYYY-MM-DD. */
export function weekRange(year, week) {
  const start = weekStart(year, week);
  const end = new Date(start.getTime() + 6 * DAY);
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}

/** The week id in a path such as /digest/2026-W50, or null. */
export function weekFromPath(pathname) {
  const match = /^\/(?:de\/)?digest\/([0-9]{4}-w[0-9]{2})$/.exec(String(pathname || "").toLowerCase());
  if (!match) return null;
  const parsed = parseWeekId(match[1]);
  return parsed ? parsed.id : null;
}

/** The exact median: an even count gives a half point, never a rounded-up one. */
export function median(values) {
  const list = (values || []).filter((value) => Number.isFinite(value));
  if (list.length === 0) return null;
  const sorted = list.slice().sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function share(part, total) {
  return total > 0 ? Math.round((part / total) * 1000) / 10 : 0;
}

/**
 * Read one index payload. Throws when the payload cannot carry an edition,
 * so the caller can say why instead of printing an empty page.
 */
export function summarizeIndex(payload) {
  const list = Array.isArray(payload && payload.scores) ? payload.scores : [];
  if (list.length === 0) throw new Error("the index returned no records");
  const asOf = (payload && (payload.generated_at || (payload.last_run && payload.last_run.at))) || null;
  if (!asOf || Number.isNaN(Date.parse(asOf))) throw new Error("the index returned no usable date");
  const scored = list.filter((entry) => entry && entry.status === "scored" && Number.isFinite(entry.score));
  if (scored.length === 0) throw new Error("the index returned no scored sites");
  const blocked = list.filter((entry) => entry && entry.status === "blocked");
  const unreachable = list.filter((entry) => entry && entry.status === "unreachable");
  const values = scored.map((entry) => entry.score);
  return {
    asOf,
    methodVersion: payload.method_version === undefined ? null : payload.method_version,
    listed: list.length,
    scored,
    blocked: blocked.length,
    unreachable: unreachable.length,
    median: median(values),
    mean: Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10,
    share: share(scored.length, list.length),
  };
}

/** The most-failing check across the scored set, with its exact count. */
export function topFailingCheck(scored) {
  const tally = new Map();
  for (const entry of scored) {
    for (const [id, check] of Object.entries(entry.checks || {})) {
      const row = tally.get(id) || { id, failing: 0, partial: 0, passing: 0 };
      if (check.status === "fail") row.failing += 1;
      else if (check.status === "partial") row.partial += 1;
      else row.passing += 1;
      tally.set(id, row);
    }
  }
  const ranked = [...tally.values()].sort((a, b) => b.failing - a.failing || b.partial - a.partial || a.id.localeCompare(b.id));
  const top = ranked[0];
  if (!top) return null;
  return { id: top.id, failing: top.failing, share: share(top.failing, scored.length) };
}

function normalizeReference(reference) {
  const value = reference && typeof reference === "object" ? reference : {};
  const kind = value.kind === "edition" || value.kind === "previous_check" ? value.kind : "none";
  const scores = {};
  for (const [domain, score] of Object.entries(value.scores || {})) {
    if (Number.isFinite(Number(score))) scores[domain] = Number(score);
  }
  const dates = {};
  for (const [domain, date] of Object.entries(value.dates || {})) {
    if (typeof date === "string") dates[domain] = date;
  }
  return {
    kind,
    week: typeof value.week === "string" ? value.week : null,
    at: typeof value.at === "string" ? value.at : null,
    scores,
    dates,
    sites: Object.keys(scores).length,
  };
}

function siteEntry(record, score) {
  return {
    domain: record.domain,
    name: record.name || record.domain,
    score: Number.isFinite(score) ? score : record.score,
    grade: record.grade || null,
    checked_at: record.checked_at || null,
  };
}

/**
 * Build one edition.
 *
 * `options.reference` says what the change is measured against:
 *   {kind:"edition", week, at, scores}            the previous edition's scores
 *   {kind:"previous_check", scores, dates}        the index's own previous check
 *   {kind:"none"}                                 nothing to compare with
 * The first edition uses "previous_check", because it has no earlier edition.
 */
export function buildEdition(payload, options = {}) {
  const summary = summarizeIndex(payload);
  const builtAt = new Date(options.builtAt || Date.now());
  if (Number.isNaN(builtAt.getTime())) throw new Error("bad builtAt");
  const week = options.week || weekIdOf(builtAt);
  const parsed = parseWeekId(week);
  if (!parsed) throw new Error(`bad week id: ${week}`);
  const range = weekRange(parsed.year, parsed.week);
  const reference = normalizeReference(options.reference);

  const scoredMap = {};
  const byDomain = new Map();
  for (const entry of summary.scored) {
    scoredMap[entry.domain] = entry.score;
    byDomain.set(entry.domain, entry);
  }

  const changed = [];
  let unchanged = 0;
  let compared = 0;
  let downOne = 0;
  for (const [domain, score] of Object.entries(scoredMap)) {
    if (!(domain in reference.scores)) continue;
    compared += 1;
    const delta = score - reference.scores[domain];
    if (delta === 0) {
      unchanged += 1;
      continue;
    }
    if (delta === -1) downOne += 1;
    const record = byDomain.get(domain);
    changed.push({
      ...siteEntry(record, score),
      from: reference.scores[domain],
      delta,
      reference_at: reference.dates[domain] || reference.at || null,
    });
  }
  const byDelta = (a, b) => b.delta - a.delta || a.domain.localeCompare(b.domain);
  const up = changed.filter((item) => item.delta > 0).sort(byDelta);
  const down = changed.filter((item) => item.delta < 0).sort(byDelta);

  // A site "entered" when it now has a score and the reference had none.
  // "Left" only exists when the reference is another edition: then we can see
  // a scored site that is no longer scored, and say what happened to it.
  let entered = [];
  let left = null;
  if (reference.kind === "edition") {
    entered = summary.scored
      .filter((entry) => !(entry.domain in reference.scores))
      .map((entry) => siteEntry(entry, entry.score))
      .sort((a, b) => b.score - a.score || a.domain.localeCompare(b.domain));
    const nowScored = new Set(Object.keys(scoredMap));
    const all = Array.isArray(payload.scores) ? payload.scores : [];
    const byDomainAll = new Map(all.map((entry) => [entry.domain, entry]));
    const gone = Object.keys(reference.scores)
      .filter((domain) => !nowScored.has(domain))
      .map((domain) => {
        const record = byDomainAll.get(domain) || { domain, name: domain };
        return {
          domain,
          name: record.name || domain,
          status: record.status || "not listed",
          score: reference.scores[domain],
        };
      })
      .sort((a, b) => a.domain.localeCompare(b.domain));
    left = { count: gone.length, sites: gone.slice(0, 5) };
  } else if (reference.kind === "previous_check") {
    entered = summary.scored
      .filter((entry) => !(entry.domain in reference.scores))
      .map((entry) => siteEntry(entry, entry.score))
      .sort((a, b) => b.score - a.score || a.domain.localeCompare(b.domain));
  }

  const categories = new Map();
  for (const entry of summary.scored) {
    const id = entry.category || "unfiled";
    const row = categories.get(id) || { id, sites: 0, values: [] };
    row.sites += 1;
    row.values.push(entry.score);
    categories.set(id, row);
  }
  const categoryRows = [...categories.values()]
    .map((row) => ({ id: row.id, sites: row.sites, median: median(row.values) }))
    .sort((a, b) => a.median - b.median || b.sites - a.sites || a.id.localeCompare(b.id));
  const weakest = categoryRows.find((row) => row.sites >= MIN_CATEGORY_SITES) || null;

  return {
    schema: DIGEST_SCHEMA,
    week: parsed.id,
    iso_year: parsed.year,
    week_number: parsed.week,
    start: range.start,
    end: range.end,
    built_at: builtAt.toISOString(),
    source: DIGEST_API,
    source_as_of: summary.asOf,
    method_version: summary.methodVersion,
    // The reference scores travel with the edition, so every mover can be
    // checked from the edition alone, and a refresh of the same week keeps the
    // comparison it was built with instead of falling back to "no earlier
    // edition".
    reference: {
      kind: reference.kind,
      week: reference.week,
      at: reference.at,
      sites: reference.sites,
      scores: reference.scores,
      dates: reference.dates,
    },
    counts: {
      listed: summary.listed,
      scored: summary.scored.length,
      blocked: summary.blocked,
      unreachable: summary.unreachable,
      median: summary.median,
      mean: summary.mean,
    },
    movement: {
      compared,
      up: up.length,
      down: down.length,
      unchanged,
      // How many of the drops are exactly one point. A page can say it, and a
      // reader can check it against the two tables the index serves.
      down_one: downOne,
    },
    movers: { up: up.slice(0, 5), down: down.slice(0, 5) },
    entered: { count: entered.length, sites: entered.slice(0, 5) },
    left,
    categories: categoryRows,
    weakest,
    top_check: topFailingCheck(summary.scored),
    // The score map is what the next edition compares against. It is the only
    // bulky field and it is written once per run.
    scores: scoredMap,
  };
}

/** The small record the archive and the RSS feed need. */
export function editionSummary(edition) {
  return {
    week: edition.week,
    built_at: edition.built_at,
    source_as_of: edition.source_as_of,
    start: edition.start,
    end: edition.end,
    listed: edition.counts.listed,
    scored: edition.counts.scored,
    median: edition.counts.median,
    up: edition.movement.up,
    down: edition.movement.down,
    entered: edition.entered.count,
    left: edition.left ? edition.left.count : null,
  };
}

/** Newest first. Week ids sort as strings within a year and across years. */
export function sortEditions(editions) {
  return (editions || [])
    .filter((edition) => edition && typeof edition.week === "string")
    .slice()
    .sort((a, b) => b.week.localeCompare(a.week));
}

/** The previous edition for a week: the newest one before it, or null. */
export function previousEditionFor(editions, week) {
  const earlier = sortEditions(editions).filter((edition) => edition.week < week);
  return earlier[0] || null;
}

/**
 * The change reference for a week built from stored editions. Returns
 * {kind:"none"} when there is no earlier edition, which the page then says.
 */
export function referenceFromEditions(editions, week) {
  const previous = previousEditionFor(editions, week);
  if (!previous || !previous.scores) return { kind: "none" };
  return {
    kind: "edition",
    week: previous.week,
    at: previous.built_at,
    scores: previous.scores,
  };
}
