/**
 * Footage sources, pluggable.
 *
 * Every source declares:
 *   name        - shown in the manifest and the credits
 *   secret      - the Actions secret that switches it on ("" = always on)
 *   search()    - returns candidates: { title, pageUrl, fileUrl, author,
 *                 licence, licenceUrl, width, height, duration, bytes }
 *
 * Adding a source is one object in SOURCES. No other file changes.
 */

// Wikimedia asks for a descriptive agent with a contact, and rate limits the
// upload servers per IP. See https://meta.wikimedia.org/wiki/User-Agent_policy
const UA = "CodeRedEngine/1.0 (https://github.com/codered-dot/income-engine; codered-dot) node-fetch";

const stripHtml = (text) =>
  String(text || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

const CC_URL = {
  "cc0": "https://creativecommons.org/publicdomain/zero/1.0/",
  "public domain": "https://creativecommons.org/publicdomain/mark/1.0/",
  "pd": "https://creativecommons.org/publicdomain/mark/1.0/",
  "cc by 2.0": "https://creativecommons.org/licenses/by/2.0/",
  "cc by 3.0": "https://creativecommons.org/licenses/by/3.0/",
  "cc by 4.0": "https://creativecommons.org/licenses/by/4.0/",
  "cc by-sa 2.0": "https://creativecommons.org/licenses/by-sa/2.0/",
  "cc by-sa 3.0": "https://creativecommons.org/licenses/by-sa/3.0/",
  "cc by-sa 4.0": "https://creativecommons.org/licenses/by-sa/4.0/",
  "pixabay content license": "https://pixabay.com/service/license-summary/",
  "pexels license": "https://www.pexels.com/license/",
};

const COMMONS = "https://commons.wikimedia.org/w/api.php";

async function commonsSearch(terms) {
  const results = [];
  for (const term of terms) {
    const params = new URLSearchParams({
      action: "query",
      format: "json",
      formatversion: "2",
      generator: "search",
      gsrsearch: `filetype:video ${term}`,
      gsrnamespace: "6",
      gsrlimit: "40",
      prop: "imageinfo",
      iiprop: "url|size|extmetadata|mediatype",
      iiextmetadatafilter: "LicenseShortName|Artist|LicenseUrl|Restrictions",
    });
    const res = await fetch(`${COMMONS}?${params}`, { headers: { "user-agent": UA } });
    if (!res.ok) continue;
    const json = await res.json();
    for (const page of json.query?.pages || []) {
      const info = page.imageinfo?.[0];
      if (!info?.url) continue;
      if (info.mediatype && info.mediatype !== "VIDEO") continue;
      const meta = info.extmetadata || {};
      const licence = stripHtml(meta.LicenseShortName?.value).toLowerCase();
      results.push({
        source: "wikimedia-commons",
        title: page.title.replace(/^File:/, "").replace(/\.\w+$/, "").replace(/_/g, " "),
        pageUrl: `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title)}`,
        fileUrl: info.url,
        author: stripHtml(meta.Artist?.value) || "Wikimedia Commons contributor",
        licence,
        licenceUrl: stripHtml(meta.LicenseUrl?.value) || CC_URL[licence] || "",
        width: info.width || 0,
        height: info.height || 0,
        duration: Number(info.duration || 0),
        bytes: info.size || 0,
        restrictions: stripHtml(meta.Restrictions?.value),
      });
    }
  }
  return results;
}

async function pixabaySearch(terms) {
  const key = process.env.PIXABAY_API_KEY;
  const results = [];
  for (const term of terms) {
    const params = new URLSearchParams({
      key,
      q: term,
      video_type: "film",
      min_width: "1920",
      safesearch: "true",
      per_page: "40",
      order: "latest",
    });
    const res = await fetch(`https://pixabay.com/api/videos/?${params}`, { headers: { "user-agent": UA } });
    if (!res.ok) continue;
    const json = await res.json();
    for (const hit of json.hits || []) {
      const v = hit.videos?.large || hit.videos?.medium || {};
      if (!v.url) continue;
      results.push({
        source: "pixabay",
        title: String(hit.tags || `pixabay ${hit.id}`),
        pageUrl: hit.pageURL || `https://pixabay.com/videos/id-${hit.id}/`,
        fileUrl: v.url,
        author: hit.user || "Pixabay contributor",
        licence: "pixabay content license",
        licenceUrl: CC_URL["pixabay content license"],
        width: v.width || hit.videos?.large?.width || 0,
        height: v.height || hit.videos?.large?.height || 0,
        duration: Number(hit.duration || 0),
        bytes: v.size || 0,
        restrictions: "",
      });
    }
  }
  return results;
}

async function pexelsSearch(terms) {
  const key = process.env.PEXELS_API_KEY;
  const results = [];
  for (const term of terms) {
    const params = new URLSearchParams({ query: term, per_page: "40", size: "large", orientation: "landscape" });
    const res = await fetch(`https://api.pexels.com/videos/search?${params}`, {
      headers: { authorization: key, "user-agent": UA },
    });
    if (!res.ok) continue;
    const json = await res.json();
    for (const hit of json.videos || []) {
      const files = (hit.video_files || []).filter((f) => f.width >= 1920).sort((a, b) => b.width - a.width);
      const best = files[0];
      if (!best?.link) continue;
      results.push({
        source: "pexels",
        title: String(hit.url || `pexels ${hit.id}`).split("/").filter(Boolean).pop() || `pexels ${hit.id}`,
        pageUrl: hit.url || `https://www.pexels.com/video/${hit.id}/`,
        fileUrl: best.link,
        author: hit.user?.name || "Pexels contributor",
        licence: "pexels license",
        licenceUrl: CC_URL["pexels license"],
        width: best.width || 0,
        height: best.height || 0,
        duration: Number(hit.duration || 0),
        bytes: best.size || 0,
        restrictions: "",
      });
    }
  }
  return results;
}

export const SOURCES = [
  { name: "wikimedia-commons", secret: "", search: commonsSearch },
  { name: "pixabay", secret: "PIXABAY_API_KEY", search: pixabaySearch },
  { name: "pexels", secret: "PEXELS_API_KEY", search: pexelsSearch },
];

export const enabledSources = () =>
  SOURCES.map((s) => ({
    name: s.name,
    enabled: s.secret ? Boolean(process.env[s.secret]) : true,
    reason: s.secret && !process.env[s.secret] ? `needs ${s.secret}` : null,
  }));

export const activeSources = () => SOURCES.filter((s) => !s.secret || process.env[s.secret]);

export { CC_URL, stripHtml, UA };
