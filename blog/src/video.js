// The video section: one page per finished episode, an index, and an RSS feed
// with the MP4 enclosure so the site also works as a video podcast.
//
// Every episode is a real file on this site. The page carries the poster, the
// player, the WebVTT captions, the full transcript as text, the date, and every
// source clip with its author and licence URL. There are no view counts and no
// subscriber numbers on this page, because a static site cannot see either.

import { SITE } from "./catalog.js";
import { VIDEO_BODIES, VIDEO_ASSETS } from "./video.generated.js";
import { escapeHtml, renderMarkdown } from "./markdown.js";
import { formatDate, pageShell, rfc822 } from "./site.js";
import {
  EPISODES,
  VIDEO_FEED_PATH,
  VIDEO_INDEX_PATH,
  assetUrl,
  durationLabel,
  episodeBySlug,
  episodesNewestFirst,
  fileMegabytes,
  isoDuration,
  videoPath,
  videoUrl,
} from "./video-catalog.js";

const ORIGIN = SITE.origin;

function assetBytes(episode, key) {
  return VIDEO_ASSETS[episode.slug]?.[key] || 0;
}

function transcriptFor(episode) {
  return VIDEO_BODIES[episode.slug] || "";
}

function sourcesList(episode) {
  return `<ul class="src">${episode.sources
    .map(
      (source) =>
        `<li><a href="${escapeHtml(source.page)}">${escapeHtml(source.title)}</a> by ${escapeHtml(source.author)}. Licence: <a href="${escapeHtml(source.licenceUrl)}">${escapeHtml(source.licence)}</a>.</li>`,
    )
    .join("\n")}</ul>`;
}

function playerBlock(episode) {
  return `<figure class="player">
<video controls preload="metadata" playsinline width="${episode.width}" height="${episode.height}" style="display:block;width:100% !important;max-width:${episode.width > episode.height ? "360px" : "100%"};height:auto !important;aspect-ratio:${episode.width}/${episode.height};object-fit:contain;margin:0 auto;background:#000" poster="${escapeHtml(assetUrl(episode, "poster"))}">
<source src="${escapeHtml(assetUrl(episode, "video"))}" type="video/mp4">
<track kind="captions" src="${escapeHtml(assetUrl(episode, "captions"))}" srclang="en" label="English" default>
Your browser cannot play this file. <a href="${escapeHtml(assetUrl(episode, "video"))}">Download the MP4</a>.
</video>
<figcaption>${durationLabel(episode.seconds)} · ${episode.width}x${episode.height} · ${episode.fps} fps · <a href="${escapeHtml(assetUrl(episode, "video"))}">MP4</a> · <a href="${escapeHtml(assetUrl(episode, "captions"))}">Captions (WebVTT)</a></figcaption>
</figure>`;
}

export function videoEpisodePage(slug) {
  const episode = episodeBySlug(slug);
  if (!episode) return null;
  const body = transcriptFor(episode);
  const rendered = body ? renderMarkdown(body) : { html: "", lead: "" };
  const canonical = videoUrl(episode.slug);
  const date = formatDate(episode.date, "en");
  const videoBytes = assetBytes(episode, "video");
  const posterBytes = assetBytes(episode, "poster");

  const content = `<p class="crumbs"><a href="/">Home</a> / <a href="${VIDEO_INDEX_PATH}">Video</a> / ${escapeHtml(episode.title)}</p>
<h1>${escapeHtml(episode.title)}</h1>
<p class="meta">${date} · ${durationLabel(episode.seconds)} · series ${escapeHtml(episode.series)} · ${episode.width}x${episode.height}, ${episode.fps} fps · <a href="${VIDEO_FEED_PATH}">RSS</a></p>
<p class="lead">${escapeHtml(episode.hook)}</p>
${playerBlock(episode)}
<h2>What this episode shows</h2>
<p>${escapeHtml(episode.summary)}</p>
<h2>Transcript</h2>
<article>${rendered.html}</article>
<h2>Footage and licences</h2>
<p>Every clip below is used under its own licence, with the author named. Clips were trimmed, cropped, captioned and colour graded. ${episode.sources.length} source clips.</p>
${sourcesList(episode)}
<p>This episode is published under <a href="${escapeHtml(episode.licenceUrl)}">${escapeHtml(episode.licence)}</a>. ${escapeHtml(episode.voice)} ${escapeHtml(episode.music)}</p>
<h2>Files</h2>
<ul>
<li><a href="${escapeHtml(assetUrl(episode, "video"))}">MP4, H.264, ${episode.width}x${episode.height}</a>, ${fileMegabytes(videoBytes)}. Plays in a browser and downloads for a podcast app.</li>
<li><a href="${escapeHtml(assetUrl(episode, "captions"))}">WebVTT captions</a>, one cue per line of narration.</li>
<li><a href="${escapeHtml(assetUrl(episode, "poster"))}">Poster, 1200x630 JPG</a>, ${Math.round(posterBytes / 1024)} KB.</li>
</ul>
<p class="notice">This page shows no view count and no subscriber count. The site is static, so it cannot see who watched. The only numbers above are the length of the file and its picture size.</p>
<p class="meta">More episodes: <a href="${VIDEO_INDEX_PATH}">the video home</a>.</p>`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "VideoObject",
        name: episode.title,
        description: episode.summary,
        thumbnailUrl: assetUrl(episode, "poster"),
        uploadDate: `${episode.date}T09:00:00+00:00`,
        duration: isoDuration(episode.seconds),
        contentUrl: assetUrl(episode, "video"),
        encodingFormat: "video/mp4",
        width: episode.width,
        height: episode.height,
        inLanguage: "en",
        isFamilyFriendly: true,
        license: episode.licenceUrl,
        creator: { "@type": "Organization", name: "CodeRed Engineering", url: `${ORIGIN}/` },
        transcript: body,
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${ORIGIN}/` },
          { "@type": "ListItem", position: 2, name: "Video", item: `${ORIGIN}${VIDEO_INDEX_PATH}` },
          { "@type": "ListItem", position: 3, name: episode.title, item: canonical },
        ],
      },
    ],
  };

  return {
    status: 200,
    type: "text/html; charset=utf-8",
    body: pageShell({
      lang: "en",
      title: episode.title,
      description: episode.summary,
      canonical,
      content,
      jsonLd,
      ogType: "video.other",
    }),
    cache: "public, max-age=600",
  };
}

export function videoIndexPage() {
  const episodes = episodesNewestFirst();
  const items = episodes
    .map(
      (episode) => `<li>
<a class="card-link" href="${videoPath(episode.slug)}">
<span class="card-kicker">${formatDate(episode.date, "en")} · ${durationLabel(episode.seconds)}</span>
<span class="card-title">${escapeHtml(episode.title)}</span>
<span class="card-text">${escapeHtml(episode.summary)}</span>
</a>
</li>`,
    )
    .join("\n");

  const content = `<p class="crumbs"><a href="/">Home</a> / Video</p>
<h1>Video</h1>
<p class="lead">Short episodes from CodeRed Engineering. Each one plays on its own page, with captions, a full transcript and every source clip named with its licence.</p>
<p>There ${episodes.length === 1 ? "is" : "are"} ${episodes.length} ${episodes.length === 1 ? "episode" : "episodes"} so far, newest first. Watch on the episode page, read the transcript there, or subscribe to the <a href="${VIDEO_FEED_PATH}">RSS feed</a>, which carries the MP4 file itself so a podcast app can download it.</p>
<ul class="cards">
${items}
</ul>
<h2>What is here</h2>
<ul>
<li><a href="${VIDEO_FEED_PATH}">RSS feed with the MP4</a>: one item per episode, with the file as an enclosure.</li>
<li><a href="/llms.txt">llms.txt</a>: every episode, its transcript and its files, in plain text.</li>
</ul>
<p class="notice">No view counts, no subscriber numbers and no analytics are shown or collected here. The site is a set of static files on GitHub Pages.</p>`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        name: "Video",
        description: "Short episodes with captions, full transcripts and every source clip named with its licence.",
        url: `${ORIGIN}${VIDEO_INDEX_PATH}`,
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${ORIGIN}/` },
          { "@type": "ListItem", position: 2, name: "Video", item: `${ORIGIN}${VIDEO_INDEX_PATH}` },
        ],
      },
    ],
  };

  return {
    status: 200,
    type: "text/html; charset=utf-8",
    body: pageShell({
      lang: "en",
      title: "Video",
      description: "Short episodes with captions, full transcripts and every source clip named with its licence.",
      canonical: `${ORIGIN}${VIDEO_INDEX_PATH}`,
      content,
      jsonLd,
    }),
    cache: "public, max-age=600",
  };
}

export function videoFeed() {
  const episodes = episodesNewestFirst();
  const items = episodes
    .map((episode) => {
      const url = videoUrl(episode.slug);
      return `<item>
<title>${escapeHtml(episode.title)}</title>
<link>${escapeHtml(url)}</link>
<guid isPermaLink="true">${escapeHtml(url)}</guid>
<pubDate>${rfc822(episode.date)}</pubDate>
<category>${escapeHtml(episode.series)}</category>
<description>${escapeHtml(`${episode.hook} ${episode.summary}`)}</description>
<enclosure url="${escapeHtml(assetUrl(episode, "video"))}" length="${assetBytes(episode, "video")}" type="video/mp4"/>
</item>`;
    })
    .join("\n");

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>CodeRed Engineering video</title>
<link>${escapeHtml(`${ORIGIN}${VIDEO_INDEX_PATH}`)}</link>
<description>Short episodes with captions, full transcripts and every source clip named with its licence.</description>
<language>en</language>
<lastBuildDate>${rfc822(String(SITE.built).slice(0, 10))}</lastBuildDate>
<atom:link href="${escapeHtml(`${ORIGIN}${VIDEO_FEED_PATH}`)}" rel="self" type="application/rss+xml"/>
${items}
</channel>
</rss>`;
  return { status: 200, type: "application/rss+xml; charset=utf-8", body, cache: "public, max-age=600" };
}

export function videoSitemapEntries() {
  const entries = [{ loc: `${ORIGIN}${VIDEO_INDEX_PATH}`, lastmod: episodesNewestFirst()[0]?.date || SITE.built }];
  for (const episode of EPISODES) entries.push({ loc: videoUrl(episode.slug), lastmod: episode.date });
  return entries;
}

export function videoLlmsLines() {
  const episodes = episodesNewestFirst();
  return [
    `- [Video home](${ORIGIN}${VIDEO_INDEX_PATH}): ${episodes.length} ${episodes.length === 1 ? "episode" : "episodes"}, newest first.`,
    // Each file URL ends its own line. A URL followed by a comma or a full stop
    // is read as part of the path by anything that trims punctuation badly.
    ...episodes.map((episode) =>
      [
        `- [${episode.title}](${videoUrl(episode.slug)}): ${durationLabel(episode.seconds)}, ${episode.width}x${episode.height}, ${episode.licence}. Full transcript on the page; every source clip named with author and licence.`,
        `  - MP4, ${fileMegabytes(assetBytes(episode, "video"))}: ${assetUrl(episode, "video")}`,
        `  - Captions (WebVTT): ${assetUrl(episode, "captions")}`,
        `  - Poster, 1200x630: ${assetUrl(episode, "poster")}`,
      ].join("\n"),
    ),
    `- [Video podcast feed](${ORIGIN}${VIDEO_FEED_PATH}): RSS with the MP4 as an enclosure, so a podcast app can download each episode.`,
  ];
}
