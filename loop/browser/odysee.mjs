/**
 * Odysee. One page, four numbered steps: 1 File, 2 Details, 3 Visibility,
 * 4 Publish. The real page (read from its own evidence) drops the file into an
 * "Optimize Video" panel with a Next button; the title field lives on step 2
 * and only appears after Next. A OneTrust cookie dialog sits over the page.
 *
 * The address is never read by order off the page. Before Publish this module
 * records every claim id the channel already holds (plus every id the ledger
 * already knows from this run). After Publish it accepts only a claim id that
 * is NEW against that set, polls the upload page, the channel page and the
 * public lighthouse search (subject slug first, full episode name fallback),
 * and accepts a claim from any of them. The query that found the claim is
 * recorded. A claim found during the late scan after the primary wait is still
 * a success, never NO_NEW_ID.
 *
 * Every link is built from the claim's own name and claim id. A claim whose
 * name does not match the published file, or whose kind suffix disagrees with
 * the row (Short needs -short, Long needs -long), is a hard error. Nothing
 * wrong is written to the ledger.
 */
import { open, Retry, Stop } from "./session.mjs";
import { attachAny, dismiss, fieldLine, fillFirstField, fillText, waitFileInput } from "./forms.mjs";

export const name = "odysee";
export const transport = "browser";
export const needs = ["ODYSEE_COOKIES"];

const UPLOAD = "https://odysee.com/$/upload";
const CHANNEL = process.env.ODYSEE_CHANNEL || "https://odysee.com/@coderedengine:9";
const LIGHTHOUSE = "https://lighthouse.odysee.tv/search";
const ABS_CLAIM = /https?:\/\/(?:www\.)?odysee\.com\/@[\w.:%-]+\/[^/\s"'<>?#]+/gi;
const REL_CLAIM = /\/@[\w.:%-]+\/[^/\s"'<>?#]+/gi;
// A claim that is still confirming appears on `/$/uploads` with its permanent
// URL (`lbry://name#claimid` becomes `/name:claimid`) and no channel prefix.
// Read those claim links too; a slug with no claim id is still never accepted.
const ABS_BARE_CLAIM = /https?:\/\/(?:www\.)?odysee\.com\/(?![\$@])([A-Za-z0-9][^/\s"'<>?#]*:[a-f0-9]{1,40})(?=[/?#\s"'<>]|$)/gi;
const REL_BARE_CLAIM = /(?:^|[\s"'(>])\/(?![\$@])([A-Za-z0-9][^/\s"'<>?#]*:[a-f0-9]{1,40})(?=[/?#\s"'<>)]|$)/gi;
const CLAIM_PATH = /\/@[\w.:%-]+\/([^/\s"'<>?#]+)/;
const FULL_CLAIM_ID = /^[a-f0-9]{40}$/i;
const CLAIM_ID = /^[a-f0-9]{1,40}$/i;
const RESOLVE = "https://api.na-backend.odysee.com/api/v1/proxy?m=resolve";

/** Split a claim URL or path segment into its own name and claim id/suffix. */
export function parseClaimUrl(value) {
  let raw = String(value || "").trim();
  if (!raw) return { name: "", claimId: "", segment: "", url: "" };
  const original = raw;
  if (/^https?:/i.test(raw) || raw.startsWith("/")) {
    try {
      const parsed = /^https?:/i.test(raw) ? new URL(raw) : new URL(raw, "https://odysee.com");
      raw = parsed.pathname;
    } catch {
      /* keep the raw value */
    }
  }
  raw = raw.split("?")[0].split("#")[0];
  const hit = raw.match(CLAIM_PATH);
  const segment = hit ? hit[1] : raw.split("/").filter(Boolean).pop() || "";
  let decoded = segment;
  try {
    decoded = decodeURIComponent(segment);
  } catch {
    /* already decoded */
  }
  if (!decoded) return { name: "", claimId: "", segment: "", url: original };
  if (FULL_CLAIM_ID.test(decoded)) return { name: "", claimId: decoded, segment: decoded, url: original };
  const split = decoded.indexOf(":");
  if (split < 0) return { name: decoded, claimId: "", segment: decoded, url: original };
  return {
    name: decoded.slice(0, split),
    claimId: decoded.slice(split + 1),
    segment: decoded,
    url: original,
  };
}

/** Legacy helper: the whole claim path segment, name plus suffix. */
export function claimIdFromUrl(value) {
  let s = String(value || "").trim();
  if (!s) return "";
  if (/^https?:/i.test(s)) {
    try {
      s = new URL(s).pathname;
    } catch {
      /* keep the raw value */
    }
  }
  s = s.split("?")[0].split("#")[0];
  const hit = s.match(CLAIM_PATH);
  if (hit) {
    try {
      return decodeURIComponent(hit[1]);
    } catch {
      return hit[1];
    }
  }
  return s.split("/").filter(Boolean).pop() || "";
}

/** The claim's own name: the path part before the colon. */
export function claimNameFromUrl(value) {
  const fromUrl = parseClaimUrl(value).name;
  if (fromUrl) return fromUrl;
  const segment = claimIdFromUrl(value);
  const split = segment.indexOf(":");
  return split >= 0 ? segment.slice(0, split) : segment;
}

/** Every claim address and id in a page's links, text or HTML, in page order. */
export function extractClaims(text, source = "") {
  const out = [];
  const seen = new Set();
  const sourceText = String(text || "");
  const add = (raw) => {
    let url;
    try {
      url = new URL(raw, "https://odysee.com").href;
    } catch {
      return;
    }
    if (!/^https?:\/\/(?:www\.)?odysee\.com\//i.test(url)) return;
    url = url.split("?")[0].split("#")[0];
    const parsed = parseClaimUrl(url);
    if (!parsed.claimId && !parsed.name) return;
    // The upload page Preview card links to the slug before a claim exists
    // (`/@coderedengine:9/clip-...-short`). A link without a real claim id is
    // not a claim identity and can never be accepted as a new claim.
    if (!parsed.claimId || !CLAIM_ID.test(parsed.claimId)) return;
    const key = parsed.segment.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push({
      id: parsed.segment,
      name: parsed.name,
      claimId: parsed.claimId,
      url,
      ...(source ? { source } : {}),
    });
  };
  for (const match of sourceText.matchAll(ABS_CLAIM)) add(match[0]);
  for (const match of sourceText.matchAll(REL_CLAIM)) add(match[0]);
  for (const match of sourceText.matchAll(ABS_BARE_CLAIM)) add(match[0]);
  for (const match of sourceText.matchAll(REL_BARE_CLAIM)) add(`/${match[1]}`);
  return out;
}

/** The file stem without extension, which is the claim name expected for it. */
export function expectedClaimName(video) {
  const raw = String(video?.name || (video?.path ? String(video.path).split(/[\\/]/).pop() : "") || "").trim();
  return raw.replace(/\.[^.]+$/, "");
}

/**
 * The lighthouse queries for one episode. The full slug is not a useful search
 * term: `clip-2026-12-15-dota-2` returns nothing, while the subject `dota-2`
 * returns the claims. Search the subject first and keep the full slug as the
 * fallback, so a claim that exists is never reported as NO_NEW_ID.
 */
export function lighthouseQueriesForEpisode(episode) {
  const full = String(episode || "").trim();
  if (!full) return [];
  const subject = full.replace(/^clip-\d{4}-\d{2}-\d{2}-/i, "").trim();
  return [...new Set([subject, full].filter(Boolean))];
}

/** Build a claim link from the claim's own name and id, never by page order. */
export function buildClaimUrl(claim, channel = CHANNEL) {
  const parsedUrl = parseClaimUrl(claim?.url);
  const name = String(claim?.name || parsedUrl.name || "").trim();
  let claimId = String(claim?.claimId || claim?.claim_id || "").trim();
  if (!claimId) claimId = parsedUrl.claimId;
  if (!claimId && claim?.id) claimId = parseClaimUrl(claim.id).claimId;
  if (!name || !claimId) {
    throw new Stop("CLAIM_IDENTITY_MISSING", `odysee: claim needs its own name and id (got name="${name}" id="${claimId}")`);
  }
  const base = String(channel || CHANNEL).replace(/\/+$/, "");
  return `${base}/${encodeURIComponent(name)}:${encodeURIComponent(claimId)}`;
}

/**
 * Refuse a claim that does not belong to the file the row published. The URL's
 * own name must agree with the claim name, the claim name must match the file
 * stem, and a Short row needs a -short claim while a Long row needs -long.
 */
export function claimProblemForVideo(video, claim) {
  const kind = String(video?.kind || "").toLowerCase();
  const stem = expectedClaimName(video);
  const parsedUrl = parseClaimUrl(claim?.url);
  const urlName = parsedUrl.name;
  const claimName = String(claim?.name || urlName || "").trim();
  if (!claimName) return "claim has no name";
  if (urlName && urlName.toLowerCase() !== claimName.toLowerCase()) {
    return `claim name ${claimName} disagrees with URL name ${urlName}`;
  }
  if (!stem) return "published file has no name";
  if (claimName.toLowerCase() !== stem.toLowerCase()) {
    return `claim name ${claimName} does not match the published file ${stem}`;
  }
  const kindOk = kind === "short"
    ? /-short$/i.test(claimName) || /^short$/i.test(claimName)
    : kind === "long"
      ? /-long$/i.test(claimName) || /^long$/i.test(claimName)
      : false;
  if (!kindOk) return `${kind || "unknown"} row must carry a -${kind || "kind"} claim, not ${claimName}`;
  return null;
}

/** Validate the claim and return the link built from its own name and id. */
export function claimLinkForVideo(claim, video, channel = CHANNEL) {
  const problem = claimProblemForVideo(video, claim);
  if (problem) throw new Stop("CLAIM_NAME_MISMATCH", `odysee refused a wrong-file claim: ${problem}`);
  const parsedUrl = parseClaimUrl(claim?.url);
  const claimName = String(claim?.name || parsedUrl.name || "").trim();
  const claimId = String(claim?.claimId || claim?.claim_id || parsedUrl.claimId || "").trim();
  if (!claimId) throw new Stop("CLAIM_IDENTITY_MISSING", `odysee: claim ${claimName} has no claim id; nothing was written to the ledger`);
  return buildClaimUrl({ name: claimName, claimId }, channel);
}

/** Parse the public lighthouse search answer into claim candidates. */
export function lighthouseClaimsFromBody(body, query = "") {
  let payload = body;
  if (typeof payload === "string") {
    try {
      payload = JSON.parse(payload);
    } catch {
      return [];
    }
  }
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.data)
      ? payload.data
      : Array.isArray(payload?.results)
        ? payload.results
        : [];
  const out = [];
  for (const item of list) {
    const claimName = String(item?.name || "").trim();
    const claimId = String(item?.claimId || item?.claim_id || "").trim();
    if (!claimName || !claimId) continue;
    out.push({
      id: `${claimName}:${claimId}`,
      name: claimName,
      claimId,
      url: buildClaimUrl({ name: claimName, claimId }),
      source: "lighthouse search",
      ...(String(query || "").trim() ? { query: String(query).trim() } : {}),
      channelClaimId: item?.channel_claim_id || null,
    });
  }
  return out;
}

/** Parse an Odysee resolve answer for one exact claim name on our channel. */
export function claimFromResolveBody(body, expectedName, channel = CHANNEL) {
  let payload = body;
  if (typeof payload === "string") {
    try {
      payload = JSON.parse(payload);
    } catch {
      return null;
    }
  }
  const wanted = String(expectedName || "").trim().toLowerCase();
  if (!wanted) return null;
  const result = payload && typeof payload === "object" ? (payload.result || payload) : null;
  if (!result || typeof result !== "object") return null;
  const handle = channelHandle(channel);
  for (const value of Object.values(result)) {
    if (!value || typeof value !== "object" || value.error) continue;
    const name = String(value.name || "").trim();
    const fullId = String(value.claim_id || value.claimId || "").trim();
    if (!name || name.toLowerCase() !== wanted || !FULL_CLAIM_ID.test(fullId)) continue;
    const signer = String(value.signing_channel?.name || "").toLowerCase();
    if (handle && signer && signer !== handle) continue;
    const canonical = String(value.canonical_url || "");
    const shortId = (canonical.match(/#([a-f0-9]{1,40})$/i) || [])[1] || fullId.slice(0, 1);
    return {
      id: `${name}:${shortId}`,
      name,
      claimId: shortId,
      fullClaimId: fullId,
      url: buildClaimUrl({ name, claimId: shortId }, channel),
      source: "odysee resolve API",
    };
  }
  return null;
}

/** Ask the public Odysee resolve API for this exact claim name on our channel. */
export async function fetchResolvedClaim(expectedName, { channel = CHANNEL, fetchImpl = fetch } = {}) {
  const wanted = String(expectedName || "").trim();
  if (!wanted) return null;
  try {
    const response = await fetchImpl(RESOLVE, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 codered-clipper/1.0",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        method: "resolve",
        params: { urls: [`lbry://${channelSlug(channel)}/${wanted}`] },
        id: 1,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response || !response.ok) return null;
    const body = await response.text();
    return claimFromResolveBody(body, wanted, channel);
  } catch {
    return null;
  }
}

/** True when two claim ids name the same claim: equal, or one is a prefix of the other. */
export function claimIdsOverlap(a, b) {
  const x = String(a || "").trim().toLowerCase();
  const y = String(b || "").trim().toLowerCase();
  if (!x || !y || !CLAIM_ID.test(x) || !CLAIM_ID.test(y)) return false;
  return x === y || x.startsWith(y) || y.startsWith(x);
}

/**
 * Pull the new claim identity out of Odysee's own publish answer. The async
 * publish result is the SDK answer (`{ result: { outputs: [{ claim_id, name,
 * permanent_url, ... }] } }`), and it is the first place the claim id exists.
 * Only a claim whose name matches the published file is kept.
 */
export function claimsFromPublishBody(body, expectedName = "", channel = CHANNEL) {
  let payload = body;
  if (typeof payload === "string") {
    try {
      payload = JSON.parse(payload);
    } catch {
      return [];
    }
  }
  const wanted = String(expectedName || "").trim().toLowerCase();
  const out = [];
  const seen = new Set();
  const visit = (value, depth = 0) => {
    if (!value || typeof value !== "object" || depth > 10) return;
    if (Array.isArray(value)) {
      for (const item of value) visit(item, depth + 1);
      return;
    }
    const rawId = String(value.claim_id || value.claimId || "").trim();
    if (CLAIM_ID.test(rawId)) {
      const fromUrl = parseClaimUrl(value.permanent_url || value.canonical_url || value.short_url || value.url || "");
      const name = String(value.name || value.claim_name || fromUrl.name || "").trim();
      const key = `${name}:${rawId}`.toLowerCase();
      if (name && !name.startsWith("@") && (!wanted || name.toLowerCase() === wanted) && !seen.has(key)) {
        seen.add(key);
        out.push({
          id: `${name}:${rawId}`,
          name,
          claimId: rawId,
          url: buildClaimUrl({ name, claimId: rawId }, channel),
          source: "publish response",
        });
      }
    }
    for (const child of Object.values(value)) {
      if (child && typeof child === "object") visit(child, depth + 1);
    }
  };
  visit(payload);
  return out;
}

/** Keep only claim ids that are not in the known set (ledger + snapshot). */
export function pickNewClaims(candidates, knownIds = []) {
  const known = new Set();
  const knownEntries = [];
  for (const value of knownIds || []) {
    const raw = String(value || "").trim();
    if (!raw) continue;
    known.add(raw.toLowerCase());
    const parsed = parseClaimUrl(raw);
    if (parsed.name && parsed.claimId) {
      known.add(`${parsed.name}:${parsed.claimId}`.toLowerCase());
      knownEntries.push({ name: parsed.name.toLowerCase(), claimId: parsed.claimId.toLowerCase() });
    } else if (parsed.claimId) {
      known.add(`claim:${parsed.claimId.toLowerCase()}`);
      knownEntries.push({ name: "", claimId: parsed.claimId.toLowerCase() });
    } else if (parsed.name) {
      known.add(parsed.name.toLowerCase());
      knownEntries.push({ name: parsed.name.toLowerCase(), claimId: "" });
    }
  }
  const isKnown = (claimName, claimId) => {
    const n = claimName.toLowerCase();
    const c = claimId.toLowerCase();
    if (n && c && known.has(`${n}:${c}`)) return true;
    if (c && (known.has(c) || known.has(`claim:${c}`))) return true;
    if (n && !c && known.has(n)) return true;
    if (!c) return false;
    for (const entry of knownEntries) {
      if (!entry.claimId) continue;
      if (c === entry.claimId) {
        if (!entry.name || !n || entry.name === n) return true;
        continue;
      }
      // A page link carries the short suffix and lighthouse carries the full
      // id. Match those only for the same claim name: a bare full id with no
      // name must not match a one-character suffix just because the full id
      // starts with that same hex digit (a ledger full id starting with 7
      // blocked the new claim :7).
      if (entry.name && n && entry.name === n && (c.startsWith(entry.claimId) || entry.claimId.startsWith(c))) return true;
    }
    return false;
  };
  const out = [];
  const seen = new Set();
  for (const candidate of candidates || []) {
    const item = typeof candidate === "string" ? { url: candidate } : candidate || {};
    const fromUrl = parseClaimUrl(item.url || "");
    const fromId = parseClaimUrl(item.id || "");
    const claimName = String(item.name || fromUrl.name || fromId.name || "").trim();
    const claimId = String(item.claimId || item.claim_id || fromUrl.claimId || fromId.claimId || "").trim();
    if (!claimName && !claimId) continue;
    // A slug-only link (for example the upload page Preview card) has no claim
    // id and is never a new claim.
    if (!claimId || !CLAIM_ID.test(claimId)) continue;
    if (isKnown(claimName, claimId)) continue;
    const id = claimName && claimId ? `${claimName}:${claimId}` : claimId || claimName;
    const key = id.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id,
      name: claimName,
      claimId,
      url: item.url || buildClaimUrl({ name: claimName, claimId }),
      source: item.source || "",
      ...(item.query ? { query: String(item.query) } : {}),
      channelClaimId: item.channelClaimId || null,
    });
  }
  return out;
}

/** The claim's own date from its page meta or JSON-LD, or 0 when absent. */
export function claimDateFromHtml(html) {
  const source = String(html || "");
  const patterns = [
    /"(?:uploadDate|datePublished|release_time|releaseTime|createdAt)"\s*:\s*"([^"]+)"/i,
    /<meta[^>]+(?:property|name)=["'](?:og:updated_time|article:published_time|video:release_date|date)["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:updated_time|article:published_time|video:release_date|date)["']/i,
  ];
  for (const pattern of patterns) {
    const match = source.match(pattern);
    if (!match) continue;
    const time = Date.parse(match[1]);
    if (Number.isFinite(time)) return time;
  }
  return 0;
}

/** Newest by its own date; a candidate without a date keeps page order. */
export async function chooseNewest(candidates, page) {
  if (!candidates.length) return null;
  if (candidates.length === 1) return { ...candidates[0], date: 0 };
  const scored = [];
  for (let i = 0; i < candidates.length; i += 1) {
    const candidate = candidates[i];
    let date = 0;
    try {
      const response = await page.request.get(candidate.url, { headers: { "cache-control": "no-cache" } });
      if (response.ok()) date = claimDateFromHtml(await response.text());
    } catch {
      /* no date on this claim: page order decides */
    }
    scored.push({ ...candidate, date, index: i });
  }
  scored.sort((a, b) => (b.date || 0) - (a.date || 0) || a.index - b.index);
  return scored[0];
}

/**
 * Poll the claim sources until one new claim with the expected name appears
 * AND is publicly confirmed. The primary wait is waitMs. If nothing appears
 * by then, the late scan keeps polling for lateMs. A claim found in the late
 * scan is a success, never NO_NEW_ID, and the returned candidate records which
 * source found it. `onFresh` gets every new candidate as evidence; `confirm`
 * returns the confirmed claim (with its canonical public id) or null while the
 * claim is still confirming on Odysee.
 */
export async function pollNewClaim({
  scan,
  knownIds = [],
  expectedName = "",
  waitMs = 5 * 60_000,
  lateMs = 0,
  pollMs = 3000,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = () => Date.now(),
  choose = async (candidates) => candidates[0],
  onFresh = null,
  confirm = null,
} = {}) {
  const started = now();
  const wanted = String(expectedName || "").toLowerCase();
  let late = false;
  let lateStarted = 0;
  for (;;) {
    const elapsed = now() - started;
    if (!late && elapsed >= waitMs) {
      if (!(lateMs > 0)) break;
      late = true;
      lateStarted = now();
    }
    if (late && now() - lateStarted >= lateMs) break;
    const candidates = (await scan({ late, elapsed: now() - started })) || [];
    const fresh = pickNewClaims(candidates, knownIds)
      .filter((claim) => claim.claimId && CLAIM_ID.test(String(claim.claimId)))
      .filter((claim) => {
        if (!wanted) return true;
        return String(claim.name || parseClaimUrl(claim.url).name || "").toLowerCase() === wanted;
      });
    if (fresh.length) {
      if (onFresh) {
        try {
          onFresh(fresh);
        } catch {
          /* the hint is only for evidence */
        }
      }
      const chosen = await choose(fresh);
      if (chosen) {
        // A link on the upload page can carry the claim id while the claim is
        // still confirming. Return only after its public resolve answer exists,
        // so the public read-back cannot fail on an unpublished claim.
        const confirmed = confirm ? await confirm(chosen) : chosen;
        if (confirmed) {
          const final = confirmed && typeof confirmed === "object" ? confirmed : chosen;
          return {
            ...final,
            source: final.source || chosen.source || "unknown",
            late,
            waitedMs: now() - started,
          };
        }
      }
    }
    if (now() - started >= waitMs + lateMs) break;
    await sleep(pollMs);
  }
  return null;
}

function channelSlug(channel = CHANNEL) {
  try {
    return new URL(channel).pathname.split("/").filter(Boolean)[0] || "@coderedengine:9";
  } catch {
    return "@coderedengine:9";
  }
}

function channelHandle(channel = CHANNEL) {
  return channelSlug(channel).split(":")[0].toLowerCase();
}

async function readPageClaims(page) {
  const hrefs = await page
    .locator("a[href]")
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href") || ""))
    .catch(() => []);
  const body = await page.locator("body").innerText().catch(() => "");
  let address = "";
  try {
    address = page.url();
  } catch {
    /* page closed */
  }
  return extractClaims([address, hrefs.join("\n"), body].join("\n"));
}

async function snapshotChannel(page) {
  try {
    await open(page, CHANNEL, "odysee channel");
    await dismiss(page, 3);
    for (let i = 0; i < 3; i += 1) {
      await page.evaluate(() => window.scrollBy(0, window.innerHeight)).catch(() => {});
      await page.waitForTimeout(800);
    }
    return await readPageClaims(page);
  } catch {
    return [];
  }
}

export async function upload({ page, video, meta, box, knownIds = [], episode = "" }) {
  const wantedSlug = String(meta?.claimSlug || meta?.claim_slug || "").trim();
  const baseName = wantedSlug || expectedClaimName(video);
  const kind = String(video?.kind || "").toLowerCase();
  const expectedName = wantedSlug && kind && !new RegExp(`-${kind}$`, "i").test(wantedSlug) ? `${wantedSlug}-${kind}` : baseName;
  // A claim from an earlier aborted attempt may confirm late. If the channel
  // already holds this exact claim name, reconcile to it and never start a
  // second upload over it.
  const existing = await fetchResolvedClaim(expectedName);
  if (existing) {
    if (!pickNewClaims([existing], knownIds).length) {
      throw new Stop("ALREADY_PUBLISHED", `odysee: ${expectedName} already exists on the channel as ${existing.id}; no second upload`);
    }
    return {
      id: existing.id,
      claimId: existing.claimId,
      claimName: existing.name,
      claimSource: "odysee resolve API pre-check",
      url: existing.url,
      state: "published",
      readBack: true,
      evidence: `existing claim ${existing.id} found on the channel before any upload; no second upload was started; the claim page is ${existing.url}`,
    };
  }
  // The channel before this run: every claim id it already holds.
  const snapshot = await snapshotChannel(page);

  await open(page, UPLOAD, "odysee upload");
  await dismiss(page, 4);
  if (/\/signin|\/login/i.test(page.url())) {
    throw new Stop("SESSION_EXPIRED", `the upload page sent the page to ${page.url()}`);
  }
  if (!(await waitFileInput(page, { timeout: 45_000 }))) {
    throw new Stop("SESSION_EXPIRED", `odysee: the upload page has no file field; ${await fieldLine(page)}`);
  }

  const knownList = [];
  for (const value of knownIds || []) {
    const id = claimIdFromUrl(value) || String(value || "").trim();
    if (id) knownList.push(id);
  }
  for (const claim of snapshot) knownList.push(claim.id);
  for (const claim of await readPageClaims(page)) knownList.push(claim.id);

  const attached = await attachAny(page, video.path, {
    timeout: 60_000,
    selectors: ['input[type="file"][accept*="video"]', 'input[type="file"]'],
  });

  // A channel picker can sit in front of the facts. Take the first real option.
  const channel = page.locator("select").filter({ visible: true }).first();
  if (await channel.count().catch(() => 0)) {
    const current = await channel.inputValue().catch(() => "");
    if (!current) {
      const options = await channel.locator("option").all().catch(() => []);
      for (const option of options) {
        const value = await option.getAttribute("value").catch(() => "");
        if (value) {
          await channel.selectOption(value).catch(() => {});
          break;
        }
      }
    }
  }

  const publishClaims = new Map();
  const rememberPublishClaims = (claims) => {
    for (const claim of claims || []) {
      const key = `${claim.name}:${claim.claimId}`.toLowerCase();
      if (!publishClaims.has(key)) publishClaims.set(key, claim);
    }
  };
  // Watch Odysee's own publish answer directly. The shared network log stops
  // at 80 entries, and Odysee makes more calls than that before Publish. This
  // listener keeps the async publish result (the SDK answer with claim_id)
  // that the page gets while the claim is still "Confirming".
  const onPublishResponse = (response) => {
    try {
      if (response.status() !== 200) return;
      const url = String(response.url() || "");
      if (!/\/api\/v1\/asynqueries\/(?!uploads\/)/i.test(url) && !/[?&]m=(?:publish|stream_create|stream_update)\b/i.test(url)) return;
      Promise.resolve(response.text())
        .then((text) => rememberPublishClaims(claimsFromPublishBody(text, expectedName)))
        .catch(() => {});
    } catch {
      /* a response with no readable body is not evidence */
    }
  };
  page.on("response", onPublishResponse);

  let titleFilled = false;
  let published = false;
  const steps = [];
  // Upload and processing can outlast a fixed round count (a 621 MB Long needs
  // more than 28 s). Keep advancing and waiting until Publish is enabled or the
  // explicit wizard deadline passes.
  const wizardMs = Number(process.env.ODYSEE_WIZARD_MS || 15 * 60_000);
  const wizardDeadline = Date.now() + wizardMs;
  let lastNote = "";
  while (!published && Date.now() < wizardDeadline) {
    await dismiss(page, 1);

    // The facts step: the first visible text box that is not the site search.
    if (!titleFilled) {
      try {
        const hit = await fillText(page, ["Title", "Titel", "Name", "Add a title", "Video title"], meta.title, { timeout: 1800 });
        titleFilled = true;
        steps.push(`title by ${hit}`);
        const description = page.locator('textarea, [contenteditable="true"]').filter({ visible: true }).first();
        if (await description.count().catch(() => 0)) {
          await description.fill(String(meta.description || "").slice(0, 5000)).catch(() => {});
        }
        await fillText(page, ["Tags"], (meta.tags || []).slice(0, 10).join(", "), { timeout: 4000 }).catch(() => {});
      } catch {
        lastNote = "no title field yet";
      }
    }

    const publish = page.getByRole("button", { name: /^(Publish|Veröffentlichen)$/i }).first();
    const publishVisible = (await publish.count().catch(() => 0)) && (await publish.isVisible().catch(() => false));
    if (publishVisible && !(await publish.isDisabled().catch(() => true))) {
      if (!titleFilled) {
        await fillFirstField(page, meta.title, { timeout: 15000, skip: ["search"] }).catch(() => {});
        titleFilled = true;
        steps.push("title by order");
      }
      box.submitted = true;
      await publish.click({ timeout: 25_000 }).catch(() => {});
      published = true;
      steps.push("publish clicked");
      break;
    }

    const next = page.getByRole("button", { name: /^Next$/i }).first();
    if ((await next.count().catch(() => 0)) && (await next.isVisible().catch(() => false))) {
      if (!(await next.isDisabled().catch(() => true))) {
        await next.click({ timeout: 8000 }).catch(() => {});
        steps.push("next clicked");
        await page.waitForTimeout(1800);
        continue;
      }
      lastNote = "Next disabled (waiting for upload or a required field)";
    } else if (publishVisible) {
      lastNote = "Publish visible but disabled (waiting for processing)";
    } else {
      lastNote = "waiting for the wizard controls";
    }
    await page.waitForTimeout(1500);
  }
  if (!published) steps.push(`deadline ${Math.round(wizardMs / 1000)} s: ${lastNote || "no enabled Next/Publish"}`);

  if (!published) {
    page.off("response", onPublishResponse);
    throw new Retry("WIZARD_STUCK", `odysee: no Publish button became enabled (${steps.join(", ")}; attached ${attached}); ${await fieldLine(page)}; page ${page.url()}`);
  }

  // Only an id that is new against the snapshot and the ledger is accepted.
  const episodeName = String(episode || "").trim() || expectedName.replace(/-(short|long)$/i, "");
  const lighthouseQueries = lighthouseQueriesForEpisode(episodeName);
  // Odysee shows a new claim as "Confirming" until the chain includes it. The
  // run 51 short confirmed 12.5 min after Publish and the ARK short took 42
  // min. Keep polling for 20 min before a retryable, id-carrying outcome.
  const waitMs = Number(process.env.ODYSEE_WAIT_MS || 10 * 60_000);
  const lateMs = Number(process.env.ODYSEE_LATE_MS || 10 * 60_000);
  const pollMs = Number(process.env.ODYSEE_POLL_MS || 3000);
  const scan = async () => {
    const candidates = [];
    // The public resolve API names the exact claim and returns its real id as
    // soon as the network accepts the publish transaction.
    try {
      const resolved = await fetchResolvedClaim(expectedName);
      if (resolved) candidates.push(resolved);
    } catch {
      /* the API can lag; the page sources still count */
    }
    // Lighthouse first: its full claim id is the strongest identity. Search the
    // subject slug (`dota-2`) before the full episode slug, which returns nothing.
    for (const query of lighthouseQueries) {
      try {
        const response = await page.request.get(`${LIGHTHOUSE}?s=${encodeURIComponent(query)}`, {
          headers: { "cache-control": "no-cache" },
        });
        if (response && response.ok && response.ok()) {
          const body = await response.text();
          const claims = lighthouseClaimsFromBody(body, query);
          candidates.push(...claims);
          if (claims.some((claim) => String(claim.name || "").toLowerCase() === expectedName.toLowerCase())) break;
        }
      } catch {
        /* lighthouse can lag or fail; the page sources still count */
      }
    }
    try {
      const response = await page.request.get(CHANNEL, { headers: { "cache-control": "no-cache" } });
      if (response && response.ok && response.ok()) {
        const html = await response.text();
        candidates.push(...extractClaims(html, "channel page"));
      }
    } catch {
      /* channel page not readable this round */
    }
    try {
      candidates.push(...(await readPageClaims(page)).map((claim) => ({ ...claim, source: "upload page" })));
    } catch {
      /* upload page can be closed this round */
    }
    return candidates;
  };
  const freshClaims = new Map();
  const confirmPublic = async (claim) => {
    if (String(claim?.source || "") === "odysee resolve API") return claim;
    // The resolve API only names a claim after the chain has it. A page link
    // with a claim id (the "Confirming" card) is a hint until this succeeds.
    const resolved = await fetchResolvedClaim(expectedName).catch(() => null);
    if (!resolved) return null;
    return claimIdsOverlap(resolved.fullClaimId || resolved.claimId, claim.claimId) ? resolved : null;
  };
  const chosen = await pollNewClaim({
    scan,
    knownIds: knownList,
    expectedName,
    waitMs,
    lateMs,
    pollMs,
    choose: (candidates) => chooseNewest(candidates, page),
    onFresh: (claims) => {
      for (const claim of claims || []) {
        const key = `${claim.name}:${claim.claimId}`.toLowerCase();
        if (!freshClaims.has(key)) freshClaims.set(key, claim);
      }
    },
    confirm: confirmPublic,
  });

  if (!chosen) {
    page.off("response", onPublishResponse);
    const pending = new Map();
    for (const claim of [...publishClaims.values(), ...freshClaims.values()]) {
      const key = `${claim.name}:${claim.claimId}`.toLowerCase();
      if (!pending.has(key)) pending.set(key, claim);
    }
    const pendingIds = [...pending.values()].map((claim) => `${claim.name}:${claim.claimId}`).join(", ");
    const waited = Math.round((waitMs + lateMs) / 1000);
    const pageWords = await page.locator("body").innerText().catch(() => "");
    const confirmingOnPage =
      pageWords.toLowerCase().includes(expectedName.toLowerCase()) &&
      /confirming|waiting for confirmation|warte auf bestätigung/i.test(pageWords);
    if (pending.size || confirmingOnPage) {
      // The publish answer exists (claim id known) or the uploads page shows
      // the item Confirming. This is not a missing video id: keep the row
      // retryable so the next run reconciles to the public claim first.
      throw new Stop(
        "ODYSEE_CONFIRMING",
        `odysee: Publish was pressed and ${pendingIds ? `the claim ${pendingIds} exists` : `${expectedName} shows as Confirming on the uploads page`} but is not publicly readable after ${waited} s (primary ${Math.round(waitMs / 1000)} s + ${Math.round(lateMs / 1000)} s late scan); no second upload is allowed; the next run resolves ${expectedName} before any upload; ${knownList.length} known ids excluded (ledger ${(knownIds || []).length}, channel snapshot ${snapshot.length}); page ${page.url()}; ${await fieldLine(page)}`,
      );
    }
    const queryList = lighthouseQueries.map((query) => `"${query}"`).join(" then ");
    throw new Stop(
      "NO_NEW_ID",
      `odysee: Publish was pressed, but no new ${expectedName} claim id appeared on ${CHANNEL} or the lighthouse search for ${queryList} in ${Math.round(waitMs / 1000)} s + ${Math.round(lateMs / 1000)} s late scan; ${knownList.length} known ids excluded (ledger ${(knownIds || []).length}, channel snapshot ${snapshot.length}); page ${page.url()}; ${await fieldLine(page)}`,
    );
  }

  page.off("response", onPublishResponse);
  // Build the link from the claim's own name and id; refuse any other file.
  const url = claimLinkForVideo(chosen, video, CHANNEL);
  if (pickNewClaims([{ id: chosen.id, name: chosen.name, claimId: chosen.claimId, url: chosen.url }], knownIds).length === 0) {
    throw new Stop("ALREADY_PUBLISHED", `odysee: the only claim found (${chosen.id}) is already in the ledger; not reported as a new link`);
  }

  const body = await page.locator("body").innerText().catch(() => "");
  const onClaimPage = claimNameFromUrl(page.url()) === chosen.name;
  const state = onClaimPage && /waiting for confirmation|warte auf bestätigung/i.test(body) ? "confirming" : "published";
  const claimIdentity = FULL_CLAIM_ID.test(chosen.claimId) ? chosen.claimId : chosen.id;
  const publishNote = publishClaims.size
    ? `; the publish answer carried ${[...publishClaims.values()].map((claim) => `${claim.name}:${claim.claimId}`).join(", ")}`
    : "";
  return {
    id: claimIdentity,
    claimId: chosen.claimId,
    claimName: chosen.name,
    claimSource: chosen.source,
    ...(chosen.query ? { claimQuery: chosen.query } : {}),
    url,
    state,
    readBack: true,
    evidence: `new claim ${chosen.name}:${chosen.claimId} found by ${chosen.source}${chosen.query ? ` for "${chosen.query}"` : ""}${chosen.late ? " in the late scan after the primary timeout" : ""} after Publish (not in ${knownList.length} known ids: ledger ${(knownIds || []).length} + channel snapshot ${snapshot.length}; waited ${Math.round((chosen.waitedMs || 0) / 1000)} s)${publishNote}; the claim page is ${url}${state === "confirming" ? " (the page still shows it waiting for confirmation)" : ""}; attached by ${attached}; ${steps.join(", ")}`,
  };
}
