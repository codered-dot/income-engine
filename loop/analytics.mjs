/**
 * Analytics without the read scope.
 *
 *   node loop/analytics.mjs [--channel UC...] [--date 2026-12-14]
 *
 * Only public pages are read:
 *   - the channel RSS feed: every public video, its publish time and view count
 *   - the channel about page: the subscriber count
 *   - returnyoutubedislikeapi.com: likes and views per video (public mirror)
 *
 * It writes analytics/snapshot-<date>.json and, on top of the numbers, one
 * critique file analytics/critique-<date>.md with one hypothesis and one change.
 * No login, no API scope, no spend.
 */
import { mkdir, writeFile } from "node:fs/promises";

const UA = "CodeRedEngine/1.0 (https://github.com/codered-dot/income-engine; codered-dot) node-fetch";
const arg = (name, fallback = "") => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};

const channel = arg("channel", "UCwwboPfkZ_MP7zabNXFFl4g");
const date = arg("date", new Date().toISOString().slice(0, 10));
const dir = new URL("../analytics/", import.meta.url).pathname;
await mkdir(dir, { recursive: true });

const num = (text) => Number(String(text || "").replace(/[^0-9]/g, "")) || 0;

// --- 1. the feed: public videos with view counts ---------------------------
const feedRes = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${channel}`, {
  headers: { "user-agent": UA },
});
const feed = feedRes.ok ? await feedRes.text() : "";
const entries = [...feed.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map((m) => {
  const block = m[1];
  return {
    id: (block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/) || [])[1] || "",
    title: (block.match(/<media:title>([^<]*)<\/media:title>/) || block.match(/<title>([^<]*)<\/title>/) || [])[1] || "",
    published: (block.match(/<published>([^<]+)<\/published>/) || [])[1] || "",
    views: num((block.match(/<media:statistics views="(\d+)"/) || [])[1]),
  };
});

// --- 2. subscribers from the public about page ----------------------------
let subscribers = null;
try {
  const about = await fetch(`https://www.youtube.com/channel/${channel}/about`, {
    headers: { "user-agent": "Mozilla/5.0 (compatible; CodeRedEngine/1.0)" },
  });
  const html = about.ok ? await about.text() : "";
  const m = html.match(/([\d,.]+[KM]?)\s+subscribers/i);
  if (m) {
    const raw = m[1].replace(/,/g, "");
    const mult = /K$/i.test(raw) ? 1e3 : /M$/i.test(raw) ? 1e6 : 1;
    subscribers = Math.round(Number(raw.replace(/[KM]$/i, "")) * mult);
  }
} catch {
  subscribers = null;
}

// --- 3. likes per video ---------------------------------------------------
const videos = [];
for (const entry of entries) {
  let likes = null;
  let views = entry.views;
  try {
    const r = await fetch(`https://returnyoutubedislikeapi.com/votes?videoId=${entry.id}`, {
      headers: { "user-agent": UA },
    });
    if (r.ok) {
      const j = await r.json();
      likes = Number(j.likes ?? null);
      if (Number(j.viewCount) > views) views = Number(j.viewCount);
    }
  } catch {
    likes = null;
  }
  const hours = entry.published ? Math.max(1, (Date.now() - new Date(entry.published).getTime()) / 3_600_000) : null;
  videos.push({
    id: entry.id,
    url: `https://youtu.be/${entry.id}`,
    title: entry.title,
    published: entry.published,
    views,
    likes,
    hoursLive: hours ? Number(hours.toFixed(1)) : null,
    viewsPerHour: hours ? Number((views / hours).toFixed(2)) : null,
  });
}
videos.sort((a, b) => (b.viewsPerHour || 0) - (a.viewsPerHour || 0));

// --- 4. the record --------------------------------------------------------
const snapshot = {
  date,
  channel,
  subscribers,
  readAt: new Date().toISOString(),
  source: {
    videos: "https://www.youtube.com/feeds/videos.xml?channel_id=" + channel,
    subscribers: "https://www.youtube.com/channel/" + channel + "/about",
    likes: "https://returnyoutubedislikeapi.com",
  },
  videos,
  totals: { videos: videos.length, views: videos.reduce((n, v) => n + v.views, 0), likes: videos.reduce((n, v) => n + (v.likes || 0), 0) },
};
await writeFile(`${dir}snapshot-${date}.json`, `${JSON.stringify(snapshot, null, 2)}\n`);

// --- 5. one hypothesis and one change -------------------------------------
const top = videos[0];
const rest = videos.slice(1);
const medianViews = rest.length
  ? rest.map((v) => v.viewsPerHour || 0).sort((a, b) => a - b)[Math.floor(rest.length / 2)]
  : 0;

const hypothesis = top
  ? `${top.title} is at ${top.viewsPerHour} views per hour against a median of ${medianViews} for the rest. If that holds, the first two seconds decide the video, not the subject.`
  : "No public video data yet.";

const change = top
  ? "Next episode: keep the current subject pool but cut the hook card to one short claim and start the voice on the first frame, then compare views per hour after 24 hours."
  : "Publish one short before drawing any conclusion.";

const critique = `# Critique ${date}

Numbers read from public pages only (feed, about page, like mirror). No retention or traffic-source data: that needs the YouTube read scope.

## What the numbers say

- subscribers: ${subscribers ?? "unread"}
- public videos: ${videos.length}, views in total: ${snapshot.totals.views}, likes in total: ${snapshot.totals.likes}
- best video: ${top ? `${top.title} (${top.url}) ${top.views} views, ${top.likes ?? "?"} likes, ${top.viewsPerHour} views/hour` : "none"}

| video | views | likes | hours live | views/hour |
| --- | --- | --- | --- | --- |
${videos.map((v) => `| ${v.title.slice(0, 48).replace(/\|/g, "/")} | ${v.views} | ${v.likes ?? "?"} | ${v.hoursLive} | ${v.viewsPerHour} |`).join("\n")}

## Hypothesis

${hypothesis}

## The one change

${change}

## What this cannot tell us

Retention, swipe-through rate and traffic sources are invisible without the read scope. Views per hour is the only honest speed measure we have, and it is noisy under 100 views.
`;
await writeFile(`${dir}critique-${date}.md`, critique);

console.log(JSON.stringify({
  snapshot: `${dir}snapshot-${date}.json`,
  critique: `${dir}critique-${date}.md`,
  subscribers,
  videos: videos.length,
  top: top?.id || null,
  totals: snapshot.totals,
}, null, 2));
