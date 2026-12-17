/**
 * Trend radar parsers and topic classification (no network in tests).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseVirloTable, parseVirloLd, parseGoogleTrendsRss, parseWikimediaTop, parseHackerNews,
  parseYouTubeSearchHtml, parseDailymotion, parseOdysee, categorize, hashtagsForTopic, parseCount, plainText,
} from "../stream/trend-radar.mjs";
import { readFileSync, existsSync } from "node:fs";

test("Virlo table parser handles 7-cell overall rows and 6-cell desk rows", () => {
  const overall = `<table><tr><td>1</td><td>G20 Summit Memes</td><td><a>Memes</a></td><td>Global, UK</td><td>steady</td><td>296K</td><td></td></tr></table>`;
  const rows = parseVirloTable(overall);
  assert.equal(rows.length, 1);
  assert.deepEqual({ rank: rows[0].rank, topic: rows[0].topic, desk: rows[0].desk, status: rows[0].status, views: rows[0].views_per_hour }, { rank: 1, topic: "G20 Summit Memes", desk: "Memes", status: "steady", views: 296000 });
  const desk = `<table><tr><td>2</td><td>Belgrade explosives plant blasts</td><td>Australia, Singapore</td><td>rising</td><td>144K</td><td></td></tr></table>`;
  const news = parseVirloTable(desk, "news", "https://virlo.ai/trending/news");
  assert.equal(news[0].topic, "Belgrade explosives plant blasts");
  assert.equal(news[0].desk, "news");
  assert.equal(news[0].views_per_hour, 144000);
  assert.equal(news[0].page_url, "https://virlo.ai/trending/news");
});

test("Virlo LD+JSON listener is parsed as fallback", () => {
  const html = `<script type="application/ld+json">{"@context":"https://schema.org","@type":"ItemList","itemListElement":[{"@type":"ListItem","position":1,"name":"G20 Summit Memes"},{"@type":"ListItem","position":2,"name":"Avengers: Doomsday reception"}]}</script>`;
  assert.deepEqual(parseVirloLd(html).map((r) => [r.rank, r.topic]), [[1, "G20 Summit Memes"], [2, "Avengers: Doomsday reception"]]);
});

test("Google Trends RSS parser keeps traffic, news and URL", () => {
  const xml = `<rss><channel><item><title>stratospheric warming forecast january 2027</title><ht:approx_traffic>500+</ht:approx_traffic><pubDate>Thu, 17 Dec 2026</pubDate><ht:news_item><ht:news_item_title>Cold blast</ht:news_item_title><ht:news_item_url>https://example.com/a</ht:news_item_url></ht:news_item></item></channel></rss>`;
  const rows = parseGoogleTrendsRss(xml);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].topic, "stratospheric warming forecast january 2027");
  assert.equal(rows[0].approx_traffic, "500+");
  assert.equal(rows[0].approx_traffic_num, 500);
  assert.equal(rows[0].news[0].url, "https://example.com/a");
});

test("Wikimedia top parser skips namespace pages and keeps views", () => {
  const json = { items: [{ year: "2026", month: "12", day: "16", articles: [
    { article: "Main_Page", views: 10, rank: 1 },
    { article: "Special:Search", views: 9, rank: 2 },
    { article: "Avengers:_Doomsday", views: 1499071, rank: 3 },
    { article: "JonBen%C3%A9t_Ramsey", views: 100, rank: 4 },
  ] }] };
  const rows = parseWikimediaTop(json);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].topic, "Avengers: Doomsday");
  assert.equal(rows[0].views, 1499071);
  assert.equal(rows[0].day, "2026-12-16");
});

test("HN, YouTube, Dailymotion and Odysee parsers keep real fields", () => {
  const hn = parseHackerNews([{ id: 1, title: "Bill C-22", score: 2060, descendants: 500, url: "https://example.com/bill" }]);
  assert.equal(hn[0].score, 2060);
  assert.match(hn[0].hn_url, /item\?id=1/);
  const ytHtml = `..."videoRenderer":{"videoId":"abc123","title":{"runs":[{"text":"G20 Summit Turns Into A Meme Fest"}]},"ownerText":{"runs":[{"text":"CNBC TV18"}]},"viewCountText":{"simpleText":"12,345 views"},"publishedTimeText":{"simpleText":"1 day ago"},"lengthText":{"simpleText":"8:12"}}...`;
  const yt = parseYouTubeSearchHtml(ytHtml, "G20 Summit Memes");
  assert.equal(yt[0].video_id, "abc123");
  assert.equal(yt[0].title, "G20 Summit Turns Into A Meme Fest");
  assert.equal(yt[0].views, 12345);
  assert.equal(yt[0].url, "https://www.youtube.com/watch?v=abc123");
  const dm = parseDailymotion({ list: [{ id: "x1", title: "Clip", views_total: 4497432, url: "https://www.dailymotion.com/video/x1", created_time: 1, "owner.screenname": "Owner" }] });
  assert.equal(dm[0].views, 4497432);
  assert.equal(dm[0].owner, "Owner");
  const od = parseOdysee({ result: { items: [{ claim_id: "cid", name: "name", value: { title: "Trend" }, signing_channel: { value: { title: "Chan" } } }] } });
  assert.equal(od[0].url, "https://odysee.com/name:cid");
  assert.equal(od[0].channel, "Chan");
});

test("categorisation covers cross-topic desks and puts seasonal first", () => {
  assert.equal(categorize("G20 Summit Memes", "Memes"), "viral");
  assert.equal(categorize("Avengers: Doomsday reception", "Pop culture"), "entertainment");
  assert.equal(categorize("IShowSpeed vs Robot", "Gaming & Tech"), "tech");
  assert.equal(categorize("GTA6 hype", "Gaming & Tech"), "gaming");
  assert.equal(categorize("Diego Lopes shocks UFC335", "Sports"), "sports");
  assert.equal(categorize("Belgrade explosives plant blasts", "news"), "news");
  assert.equal(categorize("Meme-worthy Christmas Grinch cycles", "Memes"), "seasonal");
  assert.equal(categorize("stratospheric warming forecast january 2027", ""), "seasonal");
  assert.equal(plainText("JonBenét Ramsey"), "JonBenet Ramsey");
  assert.equal(parseCount("296K"), 296000);
  assert.equal(parseCount("1.2M"), 1200000);
});

test("topic hashtags are ASCII, bounded and include the category", () => {
  const tags = hashtagsForTopic("Avengers: Doomsday reception and box office chatter", "entertainment");
  assert.ok(tags.length >= 2 && tags.length <= 8);
  for (const t of tags) assert.match(t, /^[A-Za-z0-9]{2,25}$/);
  assert.ok(tags.includes("AvengersDoomsdayReception") || tags.some((t) => /Avengers/i.test(t)));
  assert.ok(tags.includes("Entertainment"));
});

test("checked-in 2026-12-17 radar snapshot is real and cross-topic", () => {
  const file = "stream/trends/radar-2026-12-17.json";
  if (!existsSync(file)) return;
  const radar = JSON.parse(readFileSync(file, "utf8"));
  assert.equal(radar.day, "2026-12-17");
  assert.ok(radar.picks.length >= 5);
  const cats = new Set(radar.picks.map((p) => p.category));
  for (const needed of ["news", "tech", "sports", "entertainment", "viral", "seasonal"]) assert.ok(cats.has(needed), `missing ${needed}`);
  for (const p of radar.picks) {
    assert.ok(p.topic && p.metric && p.evidence?.url, `${p.category} pick has metric and URL`);
    assert.ok(p.copyright_rule.includes("licence-clear"));
    for (const h of p.hashtags) assert.match(h, /^[A-Za-z0-9]{2,25}$/);
  }
  assert.ok(radar.blockers.some((b) => b.platform === "tiktok"));
  assert.ok(radar.blockers.some((b) => b.platform === "rumble"));
});
