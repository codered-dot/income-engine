// One small hit counter for the money pages and the checkers.
//
// GitHub Pages serves static files only, so the page cannot count its own
// request. Each instrumented page sends one no-cors GET to a 1x1 GIF that is a
// release asset in this repository. GitHub counts downloads of a release asset
// and exposes the count as download_count on the public release API. The
// hit-counter workflow copies those counts into traffic/hits/latest.json and
// public/data/hits.json. No cookie, IP address or user agent is stored.
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";

export const HIT_BEACON_BASE =
  "https://github.com/codered-dot/income-engine/releases/download/hits";

// Built file -> asset name. Only the money pages and the two checkers count.
export const HIT_BEACONS = Object.freeze({
  "hire/index.html": "hire",
  "hire/de/index.html": "hire-de",
  "start/index.html": "start",
  "start/de/index.html": "start-de",
  "tools/check/index.html": "check",
  "tools/ai-readiness-check/index.html": "ai-readiness-check",
});

// Click beacon: a checkout button carries data-hit-cta, and one click sends
// one GET to the named GIF. The same beacon name is shared by both languages,
// so hire-cta counts clicks on any Stripe checkout button on /hire/ or /hire/de/.
export const HIT_CLICK_BEACONS = Object.freeze({
  "hire/index.html": "hire-cta",
  "hire/de/index.html": "hire-cta",
});

export function beaconUrl(name) {
  return `${HIT_BEACON_BASE}/${name}.gif`;
}

export function beaconTag(name) {
  const url = JSON.stringify(beaconUrl(name));
  return (
    `<script data-hit-beacon="${name}">` +
    `(function(){try{if(navigator&&navigator.doNotTrack==="1")return;` +
    `if(typeof fetch!=="function")return;` +
    `fetch(${url}+"?t="+Date.now(),{mode:"no-cors",cache:"no-store",keepalive:true}).catch(function(){});` +
    `}catch(e){}})();</script>`
  );
}

export function clickBeaconTag(name) {
  const url = JSON.stringify(beaconUrl(name));
  return (
    `<script data-hit-click-beacon="${name}">` +
    `(function(){try{if(navigator&&navigator.doNotTrack==="1")return;` +
    `if(typeof document==="undefined"||!document.addEventListener)return;` +
    `document.addEventListener("click",function(e){` +
    `var t=e.target;var a=t&&t.closest?t.closest("a[data-hit-cta]"):null;` +
    `if(!a||typeof fetch!=="function")return;` +
    `fetch(${url}+"?t="+Date.now(),{mode:"no-cors",cache:"no-store",keepalive:true}).catch(function(){});` +
    `},true);}catch(e){}})();</script>`
  );
}

export async function injectHitBeacons({ outDir }) {
  const added = [];
  const clickAdded = [];
  const missing = [];
  for (const [rel, name] of Object.entries(HIT_BEACONS)) {
    const file = join(outDir, rel);
    if (!existsSync(file)) {
      missing.push(rel);
      continue;
    }
    let html = await readFile(file, "utf8");
    if (html.includes(`data-hit-beacon="${name}"`)) continue;
    const tag = beaconTag(name);
    const close = html.search(/<\/body>/i);
    if (close === -1) {
      missing.push(rel);
      continue;
    }
    html = html.slice(0, close) + tag + "\n" + html.slice(close);
    await writeFile(file, html);
    added.push(rel);
  }
  for (const [rel, name] of Object.entries(HIT_CLICK_BEACONS)) {
    const file = join(outDir, rel);
    if (!existsSync(file)) {
      missing.push(rel);
      continue;
    }
    let html = await readFile(file, "utf8");
    if (html.includes(`data-hit-click-beacon="${name}"`)) continue;
    const tag = clickBeaconTag(name);
    const close = html.search(/<\/body>/i);
    if (close === -1) {
      missing.push(rel);
      continue;
    }
    html = html.slice(0, close) + tag + "\n" + html.slice(close);
    await writeFile(file, html);
    clickAdded.push(rel);
  }
  return { added, clickAdded, missing };
}
