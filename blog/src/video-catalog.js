// The video catalogue: every finished episode, its files and its sources.
// Page rendering lives in video.js; this file is data, so the build scripts can
// read it without loading the page code.

import { SITE } from "./catalog.js";

const ORIGIN = SITE.origin;

export const VIDEO_INDEX_PATH = "/video";
export const VIDEO_FEED_PATH = "/video/feed.xml";

export function videoPath(slug) {
  return `${VIDEO_INDEX_PATH}/${slug}`;
}

export function videoUrl(slug) {
  return `${ORIGIN}${videoPath(slug)}`;
}

// File names are relative to blog/public/video/<slug>/.
export const EPISODES = [
  {
    slug: "xv-2026-12-13-cheetah-vs-leopard",
    series: "X vs Y",
    title: "Cheetah vs Leopard: the spots and the tear marks",
    hook: "One of these cats hits 104 km/h.",
    date: "2026-12-13",
    summary:
      "Two spotted cats, side by side. The cheetah carries solid black dots and black tears from eye to mouth. The leopard carries rosettes and no tears. The episode shows both marks in footage, then closes on who is built for speed and who is built for trees.",
    seconds: 36.533333,
    width: 1080,
    height: 1920,
    fps: 30,
    files: {
      video: "xv-2026-12-13-cheetah-vs-leopard-web.mp4",
      poster: "xv-2026-12-13-cheetah-vs-leopard-poster-1200x630.jpg",
      captions: "xv-2026-12-13-cheetah-vs-leopard.vtt",
    },
    licence: "CC BY-SA 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    music: "Written for this channel. No third-party rights.",
    voice: "Piper, en_US-ryan-high. MIT model, CC BY 4.0 voice data.",
    sources: [
      {
        title: "Cheetahs on the Edge (Director's Cut)",
        author: "Gregory Wilson",
        licence: "CC BY 3.0",
        licenceUrl: "https://creativecommons.org/licenses/by/3.0/",
        page: "https://commons.wikimedia.org/wiki/File:Cheetahs_on_the_Edge_(Director%27s_Cut).webm",
      },
      {
        title: "Leopard Big Cat Wildlife Predator",
        author: "nickype",
        licence: "Pixabay Content License",
        licenceUrl: "https://pixabay.com/service/license-summary/",
        page: "https://pixabay.com/videos/leopard-big-cat-wildlife-predator-264361/",
      },
      {
        title: "Cheetah Feline Predator Carnivore",
        author: "nickype",
        licence: "Pixabay Content License",
        licenceUrl: "https://pixabay.com/service/license-summary/",
        page: "https://pixabay.com/videos/cheetah-feline-predator-carnivore-134362/",
      },
      {
        title: "Leopard (Panthera pardus) male ...",
        author: "Bernard DUPONT",
        licence: "CC BY-SA 2.0",
        licenceUrl: "https://creativecommons.org/licenses/by-sa/2.0/",
        page: "https://commons.wikimedia.org/wiki/File:Leopard_(Panthera_pardus)_male_....webm",
      },
      {
        title: "Rozi the cheetah running at the Cincinnati Zoo",
        author: "HAV0Xunderscore",
        licence: "CC0",
        licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
        page: "https://commons.wikimedia.org/wiki/File:Rozi_the_cheetah_running_at_the_Cincinnati_Zoo.webm",
      },
      {
        title: "Leopard (Panthera pardus) female resting in a tree ...",
        author: "Bernard DUPONT",
        licence: "CC BY-SA 2.0",
        licenceUrl: "https://creativecommons.org/licenses/by-sa/2.0/",
        page: "https://commons.wikimedia.org/wiki/File:Leopard_(Panthera_pardus)_female_resting_in_a_tree_....webm",
      },
      {
        title: "Cheetah Cheetah Cub Big Cat Feline",
        author: "nickype",
        licence: "Pixabay Content License",
        licenceUrl: "https://pixabay.com/service/license-summary/",
        page: "https://pixabay.com/videos/cheetah-cheetah-cub-big-cat-feline-192688/",
      },
      {
        title: "Leopard (Panthera pardus) with its kill in Masai Mara",
        author: "Christopher Michel",
        licence: "CC BY 2.0",
        licenceUrl: "https://creativecommons.org/licenses/by/2.0/",
        page: "https://commons.wikimedia.org/wiki/File:Leopard_(Panthera_pardus)_with_its_kill_in_Masai_Mara.webm",
      },
    ],
  },
];

export function episodeBySlug(slug) {
  return EPISODES.find((episode) => episode.slug === slug) || null;
}

export function episodesNewestFirst() {
  return EPISODES.slice().sort((a, b) => b.date.localeCompare(a.date));
}

export function assetUrl(episode, key) {
  return `${ORIGIN}/video/${episode.slug}/${episode.files[key]}`;
}

export function durationLabel(seconds) {
  const total = Math.round(seconds);
  const minutes = Math.floor(total / 60);
  const rest = String(total % 60).padStart(2, "0");
  return minutes > 0 ? `${minutes} min ${rest} s` : `${total} s`;
}

export function isoDuration(seconds) {
  const total = Math.round(seconds);
  const minutes = Math.floor(total / 60);
  return `PT${minutes > 0 ? `${minutes}M` : ""}${total % 60}S`;
}

export function fileMegabytes(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
