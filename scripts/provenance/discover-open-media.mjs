#!/usr/bin/env node
/**
 * Non-destructive multi-source discovery probe for clean, licence-clear,
 * >=1080p, >=26s unlooped video candidates across high-yield topics.
 * Writes stream/pools/candidates-v2.json without modifying cc-verified-pool.json.
 */

import fs from "node:fs";
import path from "node:path";

const USER_AGENT =
  "CoderedVideoEngine/2.0 (https://github.com/codered-dot/income-engine; automated-cc-research)";

const OUT_PATH = path.resolve("stream/pools/candidates-v2.json");

const BLOCKED_CONTEXT_RE =
  /\b(interview|podcast|podcasting|lecture|keynote|panel|webinar|symposium|conference|press\s+briefing|press\s+conference|town\s+hall|remarks|speech|debate|sermon|guitar|singing|song|concert|karaoke|lyrics|music\s+video|chess\.js|pygame|minimax|gcam|pegi|esrb|usk|age\s+rating|rating\s+card|telomerase|biology|foreign\s+policy|tesla|boring\s+company|trailer|teaser|commercial|advertisement|promo|promotional|unboxing|reaction|facecam|webcam|vlog|talking\s+head|tutorial|course|lesson|classroom|slideshow|powerpoint|presentation|q\s*&\s*a)\b/i;

const FORBIDDEN_LICENSE_RE =
  /\b(nc|noncommercial|non-commercial|nd|noderiv|no-deriv|all\s*rights\s*reserved|copyrighted|esa\s*standard|fair\s*use|editorial|unknown)\b/i;

const ALLOWED_LICENSE_RE =
  /(cc0|cc-0|public\s*domain|pd-usgov|pd-usgov-nasa|pdm\b|free\s*of\s*known\s*copyright|cc[\s-]*by[\s-]*(?:sa[\s-]*)?(?:1\.0|2\.0|2\.5|3\.0|4\.0)(?:\s*igo)?|attribution(?:\s*-\s*share\s*alike)?|creativecommons\.org\/licenses\/by(?:-sa)?\/|creativecommons\.org\/publicdomain\/)/i;

const PEERTUBE_ALLOWED_LICENCE_IDS = new Set([1, 2, 7]); // 1=Attribution, 2=Attribution-ShareAlike, 7=Public Domain Dedication

const TOPIC_SPECS = [
  {
    id: "iss-earth-4k",
    label: "ISS ORBIT",
    nasaImagesQueries: [
      "International Space Station Earth",
      "ISS cupola Earth",
      "aurora space station"
    ],
    nasaSvsQueries: ["International Space Station", "ISS aurora"],
    wikimediaCategories: ["Category:Videos_of_the_International_Space_Station"],
    wikimediaSearch: [
      "International Space Station Earth filew:>1919 fileh:>1079 filemime:video/webm"
    ],
    peertubeQueries: ["ISS Earth orbit", "space station Earth"],
    archiveQueries: ['("International Space Station" OR "ISS") AND Earth']
  },
  {
    id: "spacex-launch",
    label: "SPACEX",
    nasaImagesQueries: [
      "SpaceX Falcon 9 launch",
      "SpaceX Crew Dragon launch",
      "rocket liftoff launch pad"
    ],
    nasaSvsQueries: ["SpaceX", "Artemis launch"],
    wikimediaCategories: ["Category:Falcon_9_Block_5"],
    wikimediaSearch: [
      "Falcon 9 launch filew:>1919 fileh:>1079 filemime:video/webm",
      "rocket launch liftoff filew:>1919 fileh:>1079 filemime:video/webm"
    ],
    peertubeQueries: ["Falcon 9 launch", "rocket launch"],
    archiveQueries: ['("Falcon 9" OR "SpaceX") AND launch']
  },
  {
    id: "earth-storms-nature",
    label: "EARTH 4K",
    nasaImagesQueries: ["hurricane Earth satellite", "Kilauea volcano lava"],
    nasaSvsQueries: ["hurricane", "ocean current", "aurora", "clouds Earth"],
    wikimediaCategories: [
      "Category:Time-lapse_videos_of_clouds",
      "Category:Time-lapse_videos_of_storms_on_Earth",
      "Category:Time-lapse_videos_of_nature",
      "Category:Time-lapse_videos_of_bodies_of_water",
      "Category:Videos_of_volcanoes",
      "Category:Videos_of_volcanic_eruptions",
      "Category:Videos_of_oceans",
      "Category:Videos_of_nature",
      "Category:Time-lapse_videos_of_animals",
      "Category:Time-lapse_videos_of_plants"
    ],
    wikimediaSearch: [
      "timelapse clouds mountain ocean filew:>1919 fileh:>1079 filemime:video/webm",
      "aurora volcano lava timelapse filew:>1919 fileh:>1079 filemime:video/webm"
    ],
    peertubeQueries: [
      "timelapse nature",
      "aurora borealis",
      "volcano eruption",
      "ocean waves timelapse"
    ],
    archiveQueries: [
      "timelapse clouds nature",
      "volcano lava eruption",
      "aurora borealis"
    ]
  },
  {
    id: "deep-space-cosmos",
    label: "COSMOS 4K",
    nasaImagesQueries: [
      "Perseverance Mars rover",
      "Solar Dynamics Observatory",
      "Moon lunar surface",
      "James Webb Space Telescope"
    ],
    nasaSvsQueries: [
      "Moon phases libration",
      "Solar Dynamics Observatory flare",
      "James Webb",
      "Mars Perseverance"
    ],
    wikimediaCategories: [
      "Category:Videos_of_Mars",
      "Category:Videos_of_the_Sun",
      "Category:Videos_of_the_Moon"
    ],
    wikimediaSearch: [
      "solar flare SDO filew:>1919 fileh:>1079",
      "Mars Perseverance filew:>1919 fileh:>1079",
      "Moon flyover filew:>1919 fileh:>1079"
    ],
    peertubeQueries: ["solar flare", "mars rover", "lunar surface"],
    archiveQueries: ['"Solar Dynamics Observatory"', '"Mars Perseverance"']
  },
  {
    id: "aviation-flight-4k",
    label: "AVIATION",
    nasaImagesQueries: ["Armstrong Flight Research aircraft", "supersonic test flight"],
    nasaSvsQueries: [],
    wikimediaCategories: [
      "Category:Videos_of_aircraft_landings",
      "Category:Videos_of_aircraft_take_offs",
      "Category:Videos_of_helicopters",
      "Category:Videos_of_aircraft_carriers"
    ],
    wikimediaSearch: [
      "aircraft landing takeoff filew:>1919 fileh:>1079 filemime:video/webm"
    ],
    peertubeQueries: ["aircraft landing", "fpv drone mountain"],
    archiveQueries: ['"aircraft landing" OR "flight test"']
  },
  {
    id: "open-sandbox-gameplay",
    label: "GAMEPLAY",
    nasaImagesQueries: [],
    nasaSvsQueries: [],
    wikimediaCategories: ["Category:Videos_of_Minetest", "Category:Videos_of_Minecraft"],
    wikimediaSearch: [
      "Minetest filew:>1919 fileh:>1079",
      "Minecraft filew:>1919 fileh:>1079",
      "SuperTuxKart",
      "Xonotic"
    ],
    peertubeQueries: [
      "minetest gameplay",
      "luanti gameplay",
      "supertuxkart",
      "xonotic",
      "0 a.d. gameplay",
      "minecraft timelapse"
    ],
    archiveQueries: ["minetest", "supertuxkart", "xonotic", "minecraft gameplay"]
  }
];

function stripHtml(s) {
  return String(s || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isCommercialSafeLicense(labelOrUrl) {
  const s = stripHtml(labelOrUrl);
  if (!s) return false;
  if (FORBIDDEN_LICENSE_RE.test(s)) return false;
  return ALLOWED_LICENSE_RE.test(s);
}

function hasBlockedContext(...parts) {
  const joined = parts.map((p) => stripHtml(p)).join(" ");
  return BLOCKED_CONTEXT_RE.test(joined);
}

function estimateSegments(durationSec) {
  const d = Number(durationSec) || 0;
  if (d < 26) return 0;
  if (d < 100) return 1;
  if (d < 175) return 2;
  return 3;
}

async function fetchJson(url, { headers = {}, timeoutMs = 20000 } = {}) {
  const res = await fetch(url, {
    headers: {
      "User-Agent": USER_AGENT,
      "Api-User-Agent": USER_AGENT,
      Accept: "application/json",
      ...headers
    },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return res.json();
}

function extractSvsMovies(obj, found = []) {
  if (!obj || typeof obj !== "object") return found;
  if (Array.isArray(obj)) {
    for (const item of obj) extractSvsMovies(item, found);
    return found;
  }
  if (
    obj.media_type === "Movie" &&
    typeof obj.filename === "string" &&
    /\.(mp4|webm)$/i.test(obj.filename)
  ) {
    found.push(obj);
  }
  for (const val of Object.values(obj)) {
    if (val && typeof val === "object") extractSvsMovies(val, found);
  }
  return found;
}

async function probeNasaSvs(topic) {
  const out = [];
  for (const q of topic.nasaSvsQueries) {
    try {
      const searchUrl = `https://svs.gsfc.nasa.gov/api/search/?search=${encodeURIComponent(q)}&limit=35`;
      const data = await fetchJson(searchUrl);
      const results = Array.isArray(data?.results) ? data.results : [];
      for (const item of results.slice(0, 25)) {
        const title = item.title || "";
        const desc = item.description || item.summary || "";
        if (hasBlockedContext(title, desc)) continue;

        let movies = extractSvsMovies(item);
        if (movies.length === 0 && item.id) {
          try {
            const detail = await fetchJson(`https://svs.gsfc.nasa.gov/api/${item.id}/`, {
              timeoutMs: 12000
            });
            movies = extractSvsMovies(detail);
          } catch {
            // skip detail fetch errors
          }
        }
        const hdSilent = movies
          .filter(
            (m) =>
              Number(m.width) >= 1920 &&
              Number(m.height) >= 1080 &&
              (m.audio_track === null || m.audio_track === undefined) &&
              (m.url || m.filename)
          )
          .sort((a, b) => Number(a.width) - Number(b.width)); // prefer 1080p over huge 4K
        const pick = hdSilent[0];
        if (!pick) continue;

        let mediaUrl = pick.url || "";
        if (mediaUrl && mediaUrl.startsWith("/")) {
          mediaUrl = `https://svs.gsfc.nasa.gov${mediaUrl}`;
        } else if (!mediaUrl && item.id && pick.filename) {
          const pad = String(item.id).padStart(6, "0");
          const hundreds = `${pad.slice(0, 4)}00`;
          const thousands = `${pad.slice(0, 3)}000`;
          mediaUrl = `https://svs.gsfc.nasa.gov/vis/a${thousands}/a${hundreds}/a${pad}/${pick.filename}`;
        }
        if (!mediaUrl.startsWith("http")) continue;

        const creatorName =
          (Array.isArray(item.credits) && item.credits[0]?.name) ||
          item.center ||
          "NASA/GSFC SVS";

        out.push({
          topic: topic.id,
          source: "nasa-svs",
          id: `svs:${item.id}`,
          title,
          creator: `NASA SVS - ${creatorName}`,
          license: "PD-USGov-NASA",
          licenseUrl: "https://www.nasa.gov/nasa-brand-center/images-and-media/",
          sourcePage: item.url || `https://svs.gsfc.nasa.gov/${item.id}/`,
          mediaUrl,
          width: Number(pick.width),
          height: Number(pick.height),
          durationSec: Number(pick.duration || item.duration || 30),
          segmentsPossible: Math.max(1, estimateSegments(pick.duration || item.duration || 30))
        });
      }
    } catch (err) {
      console.warn(`[nasa-svs][${topic.id}] query "${q}": ${err.message}`);
    }
  }
  return out;
}

async function probeNasaImages(topic) {
  const out = [];
  for (const q of topic.nasaImagesQueries) {
    try {
      const url = `https://images-api.nasa.gov/search?${new URLSearchParams({
        q,
        media_type: "video",
        page_size: "30"
      })}`;
      const json = await fetchJson(url);
      const items = json?.collection?.items || [];
      for (const item of items.slice(0, 20)) {
        const d = item?.data?.[0];
        if (!d || !d.nasa_id || !item.href) continue;
        if (hasBlockedContext(d.title, d.description, (d.keywords || []).join(" "))) continue;
        try {
          const assets = await fetchJson(item.href, { timeoutMs: 12000 });
          if (!Array.isArray(assets)) continue;
          const mp4s = assets.filter((a) => typeof a === "string" && /\.mp4$/i.test(a));
          const pick =
            mp4s.find((u) => /~large\.mp4$/i.test(u)) ||
            mp4s.find((u) => /~medium\.mp4$/i.test(u)) ||
            mp4s.find((u) => /~orig\.mp4$/i.test(u));
          if (!pick) continue;
          const creator = d.photographer || d.secondary_creator || `NASA-${d.center || "HQ"}`;
          out.push({
            topic: topic.id,
            source: "nasa-images",
            id: `nasa:${d.nasa_id}`,
            title: d.title || d.nasa_id,
            creator,
            license: "PD-USGov-NASA",
            licenseUrl: "https://www.nasa.gov/nasa-brand-center/images-and-media/",
            sourcePage: `https://images.nasa.gov/details/${d.nasa_id}`,
            mediaUrl: pick.replace(/^http:/, "https:"),
            width: 1920,
            height: 1080,
            durationSec: null,
            segmentsPossible: 1
          });
        } catch {
          // ignore per-asset timeout
        }
      }
    } catch (err) {
      console.warn(`[nasa-images][${topic.id}] query "${q}": ${err.message}`);
    }
  }
  return out;
}

async function resolvePeerTubeVideo(host, uuid, topicId, sourceTag) {
  if (!host || !uuid) return null;
  const cleanHost = host.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const data = await fetchJson(`https://${cleanHost}/api/v1/videos/${uuid}`, {
    timeoutMs: 12000
  });
  if (!data || data.isLive || data.nsfw) return null;
  const duration = Number(data.duration || 0);
  if (duration < 27) return null;
  const licId = Number(data?.licence?.id);
  const licLabel = data?.licence?.label || "";
  if (!PEERTUBE_ALLOWED_LICENCE_IDS.has(licId)) return null;
  if (FORBIDDEN_LICENSE_RE.test(licLabel)) return null;
  if (hasBlockedContext(data.name, data.description, (data.tags || []).join(" "))) {
    return null;
  }

  const allFiles = [
    ...(Array.isArray(data.files) ? data.files : []),
    ...((Array.isArray(data.streamingPlaylists) ? data.streamingPlaylists : []).flatMap((p) =>
      Array.isArray(p.files) ? p.files : []
    ))
  ];
  const hdFiles = allFiles
    .filter((f) => Number(f?.resolution?.id || 0) >= 1080 && (f.fileDownloadUrl || f.fileUrl))
    .sort((a, b) => Number(a.resolution.id) - Number(b.resolution.id));
  const pick = hdFiles[0];
  if (!pick) return null;

  const sizeBytes = Number(pick.size || 0);
  if (sizeBytes > 350 * 1024 * 1024) return null;

  const creator =
    data?.channel?.displayName ||
    data?.channel?.name ||
    data?.account?.displayName ||
    data?.account?.name ||
    cleanHost;

  return {
    topic: topicId,
    source: sourceTag,
    id: `pt:${cleanHost}:${uuid}`,
    title: data.name || uuid,
    creator: `${creator}@${cleanHost}`,
    license: licLabel || `PeerTubeLicence-${licId}`,
    licenseUrl: null,
    sourcePage: data.url || `https://${cleanHost}/w/${data.shortUUID || uuid}`,
    mediaUrl: pick.fileDownloadUrl || pick.fileUrl,
    width: Number(pick.resolution.id) === 2160 ? 3840 : 1920,
    height: Number(pick.resolution.id) || 1080,
    durationSec: duration,
    segmentsPossible: estimateSegments(duration)
  };
}

async function probePeerseekAndSepia(topic) {
  const out = [];
  const seenPt = new Set();

  for (const q of topic.peertubeQueries) {
    // 1. Peerseek API
    try {
      const psUrl = `https://peerseek.video/v1/search?${new URLSearchParams({
        q,
        size: "25",
        page: "1"
      })}`;
      const psJson = await fetchJson(psUrl);
      const vids = Array.isArray(psJson?.videos) ? psJson.videos : [];
      for (const v of vids.slice(0, 15)) {
        if (v.is_live || v.isLive || v.nsfw) continue;
        if (Number(v.duration || 0) < 27) continue;
        if (hasBlockedContext(v.title, v.description, Array.isArray(v.tags) ? v.tags.join(" ") : "")) {
          continue;
        }
        const watchUrl = v.watch_url || v.watchUrl || v.url || "";
        const host =
          v.instance_host ||
          v.instanceHost ||
          v.instance ||
          (watchUrl ? new URL(watchUrl).host : "");
        const uuid = v.uuid || (watchUrl ? watchUrl.split("/").pop() : "");
        const key = `${host}:${uuid}`;
        if (!host || !uuid || seenPt.has(key)) continue;
        seenPt.add(key);
        try {
          const resolved = await resolvePeerTubeVideo(host, uuid, topic.id, "peerseek");
          if (resolved) out.push(resolved);
        } catch {
          // ignore offline instance
        }
      }
    } catch (err) {
      console.warn(`[peerseek][${topic.id}] query "${q}": ${err.message}`);
    }

    // 2. SepiaSearch API
    try {
      const params = new URLSearchParams({
        search: q,
        count: "25",
        isLive: "false",
        nsfw: "false",
        durationMin: "28"
      });
      params.append("licenceOneOf[]", "1");
      params.append("licenceOneOf[]", "2");
      params.append("licenceOneOf[]", "7");
      const ssJson = await fetchJson(
        `https://sepiasearch.org/api/v1/search/videos?${params.toString()}`
      );
      const rows = Array.isArray(ssJson?.data) ? ssJson.data : [];
      for (const v of rows.slice(0, 15)) {
        const watchUrl = v.url || "";
        const host =
          v?.account?.host ||
          v?.channel?.host ||
          (watchUrl ? new URL(watchUrl).host : "");
        const uuid = v.uuid;
        const key = `${host}:${uuid}`;
        if (!host || !uuid || seenPt.has(key)) continue;
        seenPt.add(key);
        try {
          const resolved = await resolvePeerTubeVideo(host, uuid, topic.id, "sepiasearch");
          if (resolved) out.push(resolved);
        } catch {
          // ignore offline instance
        }
      }
    } catch (err) {
      console.warn(`[sepiasearch][${topic.id}] query "${q}": ${err.message}`);
    }
  }
  return out;
}

function parseWikimediaPages(pages, topicId, sourceTag) {
  const out = [];
  for (const page of Object.values(pages || {})) {
    const ii = page?.imageinfo?.[0];
    if (!ii || !ii.url) continue;
    const mime = String(ii.mime || "");
    if (!mime.startsWith("video/") && mime !== "application/ogg") continue;
    const w = Number(ii.width || 0);
    const h = Number(ii.height || 0);
    const dur = Number(ii.duration || 0);
    const size = Number(ii.size || 0);
    if (w < 1920 || h < 1080 || dur < 26.5 || size > 350 * 1024 * 1024) continue;

    const meta = ii.extmetadata || {};
    const lic = meta?.LicenseShortName?.value || meta?.UsageTerms?.value || "";
    const artist = stripHtml(meta?.Artist?.value || meta?.Credit?.value || "WikimediaUploader");
    const desc = stripHtml(meta?.ImageDescription?.value || "");
    if (!isCommercialSafeLicense(lic)) continue;
    if (hasBlockedContext(page.title, desc)) continue;

    out.push({
      topic: topicId,
      source: sourceTag,
      id: `commons:${page.pageid || page.title}`,
      title: page.title.replace(/^File:/, ""),
      creator: artist.slice(0, 100) || "WikimediaUploader",
      license: stripHtml(lic),
      licenseUrl: meta?.LicenseUrl?.value || null,
      sourcePage: `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title)}`,
      mediaUrl: ii.url,
      width: w,
      height: h,
      durationSec: dur,
      segmentsPossible: estimateSegments(dur)
    });
  }
  return out;
}

async function probeWikimedia(topic) {
  const out = [];
  const apiBase = "https://commons.wikimedia.org/w/api.php";

  for (const gsrsearch of topic.wikimediaSearch) {
    try {
      const json = await fetchJson(
        `${apiBase}?${new URLSearchParams({
          action: "query",
          format: "json",
          generator: "search",
          gsrnamespace: "6",
          gsrlimit: "35",
          gsrsearch,
          prop: "imageinfo",
          iiprop: "url|size|mime|mediatype|extmetadata",
          iiextmetadatafilter: "LicenseShortName|UsageTerms|LicenseUrl|Artist|Credit|ImageDescription"
        })}`
      );
      out.push(...parseWikimediaPages(json?.query?.pages, topic.id, "wikimedia-search"));
    } catch (err) {
      console.warn(`[wikimedia-search][${topic.id}] "${gsrsearch}": ${err.message}`);
    }
  }

  const catsToCrawl = [...topic.wikimediaCategories];
  for (const rootCat of topic.wikimediaCategories.slice(0, 6)) {
    try {
      const subJson = await fetchJson(
        `${apiBase}?${new URLSearchParams({
          action: "query",
          format: "json",
          list: "categorymembers",
          cmtitle: rootCat,
          cmtype: "subcat",
          cmlimit: "10"
        })}`
      );
      for (const sc of subJson?.query?.categorymembers || []) {
        if (sc.title && !catsToCrawl.includes(sc.title)) catsToCrawl.push(sc.title);
      }
    } catch {
      // ignore missing category
    }
  }

  for (const cat of catsToCrawl.slice(0, 24)) {
    try {
      const json = await fetchJson(
        `${apiBase}?${new URLSearchParams({
          action: "query",
          format: "json",
          generator: "categorymembers",
          gcmtitle: cat,
          gcmnamespace: "6",
          gcmtype: "file",
          gcmlimit: "50",
          prop: "imageinfo",
          iiprop: "url|size|mime|mediatype|extmetadata",
          iiextmetadatafilter: "LicenseShortName|UsageTerms|LicenseUrl|Artist|Credit|ImageDescription"
        })}`
      );
      out.push(...parseWikimediaPages(json?.query?.pages, topic.id, "wikimedia-cat"));
    } catch (err) {
      console.warn(`[wikimedia-cat][${topic.id}] "${cat}": ${err.message}`);
    }
  }

  return out;
}

async function probeInternetArchive(topic) {
  const out = [];
  for (const qTerm of topic.archiveQueries) {
    try {
      const lucene = `(${qTerm}) AND mediatype:(movies) AND (licenseurl:*publicdomain* OR licenseurl:*creativecommons.org/publicdomain* OR licenseurl:*creativecommons.org/licenses/by/*) AND -licenseurl:*nc* AND -licenseurl:*nd*`;
      const searchUrl = `https://archive.org/advancedsearch.php?${new URLSearchParams({
        q: lucene,
        "fl[]": "identifier,title,creator,licenseurl,downloads",
        "sort[]": "downloads desc",
        rows: "20",
        page: "1",
        output: "json"
      })}`;
      const json = await fetchJson(searchUrl);
      const docs = json?.response?.docs || [];
      for (const doc of docs.slice(0, 12)) {
        const licUrl = Array.isArray(doc.licenseurl) ? doc.licenseurl[0] : doc.licenseurl;
        if (!isCommercialSafeLicense(licUrl)) continue;
        if (hasBlockedContext(doc.title)) continue;
        try {
          const md = await fetchJson(`https://archive.org/metadata/${doc.identifier}`, {
            timeoutMs: 12000
          });
          const itemTitle = md?.metadata?.title || doc.title || doc.identifier;
          const itemDesc = md?.metadata?.description || "";
          if (hasBlockedContext(itemTitle, itemDesc)) continue;
          const files = Array.isArray(md?.files) ? md.files : [];
          const hdFile = files.find((f) => {
            const name = String(f.name || "");
            const w = Number(f.width || 0);
            const h = Number(f.height || 0);
            const len = Number(f.length || 0);
            const size = Number(f.size || 0);
            return (
              /\.(mp4|webm|mkv)$/i.test(name) &&
              w >= 1920 &&
              h >= 1080 &&
              len >= 27 &&
              size <= 350 * 1024 * 1024
            );
          });
          if (!hdFile) continue;
          const creator = Array.isArray(doc.creator)
            ? doc.creator[0]
            : doc.creator || md?.metadata?.creator || doc.identifier;
          out.push({
            topic: topic.id,
            source: "internet-archive",
            id: `ia:${doc.identifier}`,
            title: String(itemTitle),
            creator: stripHtml(creator).slice(0, 100) || doc.identifier,
            license: licUrl,
            licenseUrl: licUrl,
            sourcePage: `https://archive.org/details/${doc.identifier}`,
            mediaUrl: `https://archive.org/download/${doc.identifier}/${encodeURIComponent(
              hdFile.name
            ).replace(/%2F/g, "/")}`,
            width: Number(hdFile.width),
            height: Number(hdFile.height),
            durationSec: Number(hdFile.length),
            segmentsPossible: estimateSegments(hdFile.length)
          });
        } catch {
          // skip metadata timeout
        }
      }
    } catch (err) {
      console.warn(`[archive][${topic.id}] "${qTerm}": ${err.message}`);
    }
  }
  return out;
}

async function main() {
  const allCandidates = [];
  for (const topic of TOPIC_SPECS) {
    console.log(`\n=== Probing topic: ${topic.id} ===`);
    const batches = await Promise.all([
      probeNasaSvs(topic),
      probeNasaImages(topic),
      probePeerseekAndSepia(topic),
      probeWikimedia(topic),
      probeInternetArchive(topic)
    ]);
    const dedup = new Map();
    for (const item of batches.flat()) {
      if (!dedup.has(item.mediaUrl)) dedup.set(item.mediaUrl, item);
    }
    const list = [...dedup.values()];
    allCandidates.push(...list);

    const creators = new Set(list.map((x) => x.creator));
    const maxSegTotal = list.reduce((acc, x) => acc + (x.segmentsPossible || 1), 0);
    console.log(
      `Topic ${topic.id}: ${list.length} unique candidate videos | ${creators.size} unique creators | ~${maxSegTotal} potential segments`
    );
  }

  const byTopic = {};
  for (const item of allCandidates) {
    if (!byTopic[item.topic]) {
      byTopic[item.topic] = {
        candidates: 0,
        uniqueCreators: new Set(),
        potentialSegments: 0,
        bySource: {}
      };
    }
    const b = byTopic[item.topic];
    b.candidates += 1;
    b.uniqueCreators.add(item.creator);
    b.potentialSegments += item.segmentsPossible || 1;
    b.bySource[item.source] = (b.bySource[item.source] || 0) + 1;
  }

  const summary = Object.fromEntries(
    Object.entries(byTopic).map(([k, v]) => [
      k,
      {
        candidates: v.candidates,
        uniqueCreators: v.uniqueCreators.size,
        potentialSegments: v.potentialSegments,
        bySource: v.bySource
      }
    ])
  );

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(
    OUT_PATH,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        summary,
        candidates: allCandidates
      },
      null,
      2
    )
  );

  console.log("\n=== DISCOVERY SUMMARY ===");
  console.table(summary);
  console.log(`Wrote ${allCandidates.length} candidates to ${OUT_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
