/**
 * Odysee. One page, four numbered steps: 1 File, 2 Details, 3 Visibility,
 * 4 Publish. The real page (read from its own evidence) drops the file into an
 * "Optimize Video" panel with a Next button; the title field lives on step 2
 * and only appears after Next. A OneTrust cookie dialog sits over the page.
 *
 * The address is never read by order off the page. Before Publish this module
 * records every claim id the channel already holds (plus every id the ledger
 * already knows from this run). After Publish it accepts only a claim id that
 * is NEW against that set. If two or more are new, it takes the newest by the
 * claim page's own date. If none is new it stops with NO_NEW_ID, never with a
 * link to an older video.
 */
import { open, Retry, Stop } from "./session.mjs";
import { attachAny, dismiss, fieldLine, fillFirstField, fillText, waitFileInput } from "./forms.mjs";

export const name = "odysee";
export const transport = "browser";
export const needs = ["ODYSEE_COOKIES"];

const UPLOAD = "https://odysee.com/$/upload";
const CHANNEL = process.env.ODYSEE_CHANNEL || "https://odysee.com/@coderedengine:9";
const ABS_CLAIM = /https?:\/\/(?:www\.)?odysee\.com\/@[\w.:%-]+\/[^/\s"'<>?#]+/gi;
const REL_CLAIM = /\/@[\w.:%-]+\/[^/\s"'<>?#]+/gi;
const CLAIM_PATH = /\/@[\w.:%-]+\/([^/\s"'<>?#]+)/;

/** The claim id in an address: the last path part, never a query string. */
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

/** Every claim address and id in a page's links, text or HTML, in page order. */
export function extractClaims(text) {
  const out = [];
  const seen = new Set();
  const source = String(text || "");
  const add = (raw) => {
    let url;
    try {
      url = new URL(raw, "https://odysee.com").href;
    } catch {
      return;
    }
    if (!/^https?:\/\/(?:www\.)?odysee\.com\//i.test(url)) return;
    url = url.split("?")[0].split("#")[0];
    const id = claimIdFromUrl(url);
    if (!id) return;
    const key = id.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ id, url });
  };
  for (const match of source.matchAll(ABS_CLAIM)) add(match[0]);
  for (const match of source.matchAll(REL_CLAIM)) add(match[0]);
  return out;
}

/** Keep only claim ids that are not in the known set (ledger + snapshot). */
export function pickNewClaims(candidates, knownIds = []) {
  const known = new Set();
  for (const value of knownIds || []) {
    const id = claimIdFromUrl(value) || String(value || "").trim();
    if (id) known.add(id.toLowerCase());
  }
  const out = [];
  const seen = new Set();
  for (const candidate of candidates || []) {
    const item = typeof candidate === "string" ? { url: candidate, id: claimIdFromUrl(candidate) } : candidate;
    const id = item?.id || claimIdFromUrl(item?.url);
    if (!id) continue;
    const key = id.toLowerCase();
    if (known.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push({ id, url: item.url || `${CHANNEL}/${id}` });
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

export async function upload({ page, video, meta, box, knownIds = [] }) {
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

  let titleFilled = false;
  let published = false;
  const steps = [];
  for (let round = 0; round < 14 && !published; round += 1) {
    await dismiss(page, 1);

    // The facts step: the first visible text box that is not the site search.
    if (!titleFilled) {
      try {
        const hit = await fillText(page, ["Title", "Titel", "Name", "Add a title", "Video title"], meta.title, { timeout: 2500 });
        titleFilled = true;
        steps.push(`title by ${hit}`);
        const description = page.locator('textarea, [contenteditable="true"]').filter({ visible: true }).first();
        if (await description.count().catch(() => 0)) {
          await description.fill(String(meta.description || "").slice(0, 5000)).catch(() => {});
        }
        await fillText(page, ["Tags"], (meta.tags || []).slice(0, 10).join(", "), { timeout: 4000 }).catch(() => {});
      } catch {
        steps.push(`round ${round}: no title field yet`);
      }
    }

    const publish = page.getByRole("button", { name: /^(Publish|Veröffentlichen)$/i }).first();
    const publishVisible = (await publish.count().catch(() => 0)) && (await publish.isVisible().catch(() => false));
    if (publishVisible && !(await publish.isDisabled().catch(() => true))) {
      if (!titleFilled) {
        await fillFirstField(page, meta.title, { timeout: 15_000, skip: ["search"] }).catch(() => {});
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
    if ((await next.count().catch(() => 0)) && (await next.isVisible().catch(() => false)) && !(await next.isDisabled().catch(() => true))) {
      await next.click({ timeout: 8000 }).catch(() => {});
      steps.push("next clicked");
      await page.waitForTimeout(2500);
      continue;
    }
    await page.waitForTimeout(2000);
  }

  if (!published) {
    throw new Retry("WIZARD_STUCK", `odysee: no Publish button became enabled (${steps.join(", ")}; attached ${attached}); ${await fieldLine(page)}`);
  }

  // Only an id that is new against the snapshot and the ledger is accepted.
  const waitMs = Number(process.env.ODYSEE_WAIT_MS || 5 * 60_000);
  const started = Date.now();
  let fresh = [];
  let chosen = null;
  while (Date.now() - started < waitMs) {
    let found = pickNewClaims(await readPageClaims(page), knownList);
    if (!found.length) {
      const response = await page.request
        .get(CHANNEL, { headers: { "cache-control": "no-cache" } })
        .catch(() => null);
      if (response && response.ok()) {
        const html = await response.text().catch(() => "");
        found = pickNewClaims(extractClaims(html), knownList);
      }
    }
    if (found.length) {
      fresh = found;
      chosen = await chooseNewest(found, page);
      break;
    }
    await page.waitForTimeout(3000);
  }

  if (!chosen) {
    throw new Stop(
      "NO_NEW_ID",
      `odysee: Publish was pressed, but no new claim id appeared on ${CHANNEL} in ${Math.round(waitMs / 1000)} s; ${knownList.length} known ids excluded (ledger ${(knownIds || []).length}, channel snapshot ${snapshot.length}); page ${page.url()}; ${await fieldLine(page)}`,
    );
  }

  const id = chosen.id;
  const url = chosen.url || `${CHANNEL}/${id}`;
  if (pickNewClaims([{ id, url }], knownIds).length === 0) {
    throw new Stop("ALREADY_PUBLISHED", `odysee: the only claim found (${id}) is already in the ledger; not reported as a new link`);
  }
  const body = await page.locator("body").innerText().catch(() => "");
  const state = claimIdFromUrl(page.url()) === id && /waiting for confirmation|warte auf bestätigung/i.test(body)
    ? "confirming"
    : "published";
  return {
    id,
    url,
    state,
    readBack: true,
    evidence: `new claim ${id} appeared after Publish (not in ${knownList.length} known ids: ledger ${(knownIds || []).length} + channel snapshot ${snapshot.length}; ${fresh.length} new candidate(s)); the claim page is ${url}${state === "confirming" ? " (the page still shows it waiting for confirmation)" : ""}; attached by ${attached}; ${steps.join(", ")}`,
  };
}
