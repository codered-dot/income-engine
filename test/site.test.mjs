/**
 * Tests for the built site and the JSON the workflows write.
 * Run after `node migrate/build.mjs` (the pages workflow does this).
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, posix } from "node:path";
import { INDEXNOW_KEY, INDEXNOW_KEY_FILE } from "../migrate/lib/indexnow.mjs";
import { OFFERS, STRIPE_URLS } from "../migrate/lib/conversion.mjs";

const ROOT = new URL("../", import.meta.url).pathname.replace(/\/$/, "");
const PUB = join(ROOT, "public");
const ORIGIN = "https://codered-dot.github.io/income-engine";
const built = existsSync(join(PUB, "index.html"));
const skip = !built && "run migrate/build.mjs first";

async function walk(dir, base = dir, out = []) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, e.name);
    if (e.isDirectory()) await walk(full, base, out);
    else out.push("/" + full.slice(base.length + 1).split("\\").join("/"));
  }
  return out;
}

const json = async (p) => JSON.parse(await readFile(join(PUB, p), "utf8"));

describe("the build exists", () => {
  test("the four sections are present", { skip }, async () => {
    for (const p of ["index.html", "de/index.html", "tools/index.html", "hire/index.html", "404.html", ".nojekyll"]) {
      assert.ok(existsSync(join(PUB, p)), `${p} must exist`);
    }
  });
});

describe("workflow output shapes", () => {
  test("inventory.json", { skip }, async () => {
    const d = await json("data/inventory.json");
    assert.equal(d.version, 1);
    assert.ok(!Number.isNaN(Date.parse(d.generatedAt)));
    for (const k of ["blogEn", "blogDe", "tools", "hire", "reports"]) {
      assert.equal(typeof d.sections[k], "number", `sections.${k}`);
      assert.ok(d.sections[k] >= 0);
    }
    assert.equal(typeof d.pages, "number");
    assert.equal(typeof d.stubs, "number");
    assert.equal(typeof d.articles.en, "number");
    assert.equal(typeof d.articles.de, "number");
  });

  test("stats.json", { skip }, async () => {
    const d = await json("data/stats.json");
    assert.equal(d.version, 1);
    assert.ok(!Number.isNaN(Date.parse(d.generatedAt)));
    assert.match(d.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(typeof d.counts.articles.en, "number");
    assert.equal(d.counts.articles.total, d.counts.articles.en + d.counts.articles.de);
    assert.equal(typeof d.counts.pages, "number");
    assert.equal(typeof d.traffic.views, "number");
    assert.equal(d.traffic.windowDays, 14);
    assert.ok(["github-traffic", "unavailable", "inbox"].includes(d.traffic.source));
    for (const k of ["visits", "checks", "clicks"]) assert.equal(typeof d.counters[k], "number");
    assert.equal(typeof d.checks.count, "number");
  });

  test("counters: one aggregated file per day", { skip }, async () => {
    const latest = await json("data/counters/latest.json");
    assert.equal(latest.version, 1);
    assert.match(latest.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(!Number.isNaN(Date.parse(latest.generatedAt)));
    for (const k of ["visits", "checks", "clicks", "pages"]) assert.equal(typeof latest.counts[k], "number");
    assert.ok(Array.isArray(latest.byPage));
    assert.ok(Array.isArray(latest.byTool));
    assert.ok(latest.byPage.length <= 40, "byPage is capped at 40 rows");
    const day = await json(`data/counters/${latest.date}.json`);
    assert.equal(day.date, latest.date);
  });

  test("check results", { skip }, async () => {
    const idx = await json("data/check/index.json");
    assert.equal(idx.version, 1);
    assert.equal(idx.count, idx.results.length);
    assert.ok(idx.count > 0);
    for (const r of idx.results.slice(0, 5)) {
      assert.match(r.url, /^https?:\/\//);
      assert.match(r.hash, /^[0-9a-f]{16}$/);
      assert.ok(r.score >= 0 && r.score <= 100);
      assert.ok(["A", "B", "C", "D", "F"].includes(r.grade));
      assert.equal(r.checks.length, 5);
      for (const c of r.checks) assert.ok(["pass", "warn", "fail"].includes(c.status));
      const one = await json(`data/check/${r.hash}.json`);
      assert.equal(one.hash, r.hash);
    }
  });
});

describe("sitemaps and robots", () => {
  test("every sitemap URL is absolute and on the site origin", { skip }, async () => {
    for (const file of ["sitemap.xml", "sitemap-de.xml", "tools/sitemap.xml", "hire/sitemap.xml"]) {
      const xml = await readFile(join(PUB, file), "utf8");
      const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
      assert.ok(locs.length > 0, `${file} has URLs`);
      for (const loc of locs) assert.ok(loc.startsWith(ORIGIN + "/"), `${loc} on the origin`);
    }
    const de = await readFile(join(PUB, "sitemap-de.xml"), "utf8");
    for (const loc of [...de.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])) {
      assert.ok(loc.includes("/de/"), `${loc} is a German page`);
    }
  });

  test("the sitemap index lists all four sitemaps", { skip }, async () => {
    const xml = await readFile(join(PUB, "sitemap-index.xml"), "utf8");
    for (const s of ["sitemap.xml", "sitemap-de.xml", "tools/sitemap.xml", "hire/sitemap.xml"]) {
      assert.ok(xml.includes(`${ORIGIN}/${s}`), `index lists ${s}`);
    }
  });

  test("robots.txt hides the private reports", { skip }, async () => {
    const txt = await readFile(join(PUB, "robots.txt"), "utf8");
    assert.match(txt, /Disallow:\s*\/reports\//);
    assert.match(txt, /Sitemap:/);
    assert.ok(txt.includes(`Sitemap: ${ORIGIN}/hire/sitemap.xml`), "robots.txt lists the hire sitemap");
    assert.ok(!txt.includes("sitemap-en.xml"), "robots.txt lists no dead sitemap");
  });

  test("every indexable local page is listed in a sitemap", { skip }, async () => {
    const locs = new Set();
    for (const file of ["sitemap.xml", "sitemap-de.xml", "tools/sitemap.xml", "hire/sitemap.xml"]) {
      const xml = await readFile(join(PUB, file), "utf8");
      for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
        if (m[1].startsWith(ORIGIN)) locs.add(m[1].slice(ORIGIN.length) || "/");
      }
    }
    const files = await walk(PUB);
    const missing = [];
    for (const file of files) {
      if (!(file === "/index.html" || file.endsWith("/index.html"))) continue;
      const html = await readFile(join(PUB, file.slice(1)), "utf8");
      if (/<meta name="robots" content="[^"]*noindex/i.test(html)) continue;
      const sitePath = file === "/index.html" ? "/" : file.replace(/index\.html$/, "");
      if (!locs.has(sitePath)) missing.push(sitePath);
    }
    assert.deepEqual(missing, [], "indexable pages missing from sitemaps");
    const root = await readFile(join(PUB, "sitemap.xml"), "utf8");
    const tools = await readFile(join(PUB, "tools/sitemap.xml"), "utf8");
    for (const [name, xml] of [["root", root], ["tools", tools]]) {
      assert.ok(xml.includes(`<loc>${ORIGIN}/tools/stats/</loc>`), `${name} sitemap lists /tools/stats/`);
    }
    for (const sitePath of ["/tools/", "/hire/", "/tools/stats/"]) {
      assert.ok(locs.has(sitePath), `sitemaps list ${sitePath}`);
    }
  });
});

describe("IndexNow and the conversion pass", () => {
  test("the IndexNow key file is written at the site root", { skip }, async () => {
    const key = await readFile(join(PUB, INDEXNOW_KEY_FILE), "utf8");
    assert.equal(key.trim(), INDEXNOW_KEY);
    assert.match(INDEXNOW_KEY, /^[a-f0-9]{32}$/);
  });

  test("/hire/ has one next step, the hourly offer and Service/Offer JSON-LD", { skip }, async () => {
    const html = await readFile(join(PUB, "hire/index.html"), "utf8");
    assert.ok(html.includes(`<link rel="canonical" href="${ORIGIN}/hire/">`));
    assert.ok(html.includes(`<meta property="og:url" content="${ORIGIN}/hire/">`));
    assert.ok(html.includes("data-conversion-next-step"), "above-fold next step exists");
    const note = html.match(/<p class="hero-note" data-currency-note>([\s\S]*?)<\/p>/);
    assert.ok(note, "hero has the payment expectation note");
    assert.match(note[1], /Pick <b>EUR<\/b> at the top of the Stripe page to pay €149\.00/, "note says how to pay in euro");
    assert.match(note[1], /4% conversion fee/, "note names the USD conversion fee");
    assert.match(note[1], /does not ask for your site URL/, "note says Stripe does not ask for the URL");
    assert.ok(html.indexOf("data-currency-note") < html.indexOf("data-proof"), "note sits above the proof box in the hero");
    assert.ok(html.includes('id="tiers"'), "tier section anchor exists");
    assert.ok(html.includes('id="hourly"'), "hourly card exists");
    assert.ok(html.includes("€95/hour"), "hourly price is visible");
    for (const tier of [OFFERS.small, OFFERS.middle, OFFERS.high]) {
      assert.ok(html.includes(tier.url), `hire page links ${tier.key} Stripe URL`);
      assert.ok(html.includes(tier.priceText), `hire page shows ${tier.priceText}`);
    }
    assert.ok(html.includes(OFFERS.hourly.url.replace(/&/g, "&amp;")), "hourly email link is present");
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, "hire page has one h1");
    assert.ok(html.includes('data-hit-beacon="hire"'), "hire page-load beacon is wired");
    assert.ok(html.includes('data-hit-click-beacon="hire-cta"'), "checkout click beacon is wired");
    assert.ok((html.match(/data-hit-cta/g) || []).length >= 4, "checkout buttons carry the click marker");
    assert.ok(html.includes("Who runs this"), "trust block names who runs the service");
    assert.ok(html.includes("codered") && html.includes("ProvenLine"), "trust block names the identity and the Stripe account");
    assert.ok(html.includes("median 57/100") && html.includes("highest 92/100"), "proof numbers match the live leaderboard");
    assert.ok(html.includes("GEO Audit Small (up to 10 pages) — 24-hour delivery"), "tier name matches the Stripe product");
    assert.ok(!html.includes("Checkout asks for your site URL"), "no false claim that Stripe asks for the URL");
    assert.ok(!html.includes("fiverr.com"), "no $80 Fiverr link on the €149 page");
    const blocks = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)];
    assert.equal(blocks.length, 1, "hire page has one JSON-LD block");
    const ld = JSON.parse(blocks[0][1]);
    const graph = ld["@graph"];
    assert.ok(Array.isArray(graph), "JSON-LD uses @graph");
    const services = graph.filter((n) => n["@type"] === "Service");
    assert.ok(services.length >= 1, "has a Service");
    const audit = services.find((s) => s["@id"] === `${ORIGIN}/hire/#ai-readiness-audit`);
    assert.ok(audit, "has the audit Service");
    assert.equal(audit.provider["@id"], `${ORIGIN}/hire/#org`);
    assert.ok(Array.isArray(audit.offers), "Service has an offers array");
    const offers = audit.offers;
    assert.equal(offers.length, 4, "three audit tiers and hourly");
    for (const price of ["149", "299", "499", "95"]) {
      assert.ok(offers.some((o) => o["@type"] === "Offer" && o.price === price && o.priceCurrency === "EUR"), `Offer ${price} EUR is present`);
    }
    for (const url of STRIPE_URLS) assert.ok(offers.some((o) => o.url === url), `Offer URL ${url} is in JSON-LD`);
    const hourly = offers.find((o) => o.price === "95");
    assert.equal(hourly.priceSpecification.unitCode, "HUR");
    assert.equal(hourly.url, `${ORIGIN}/hire/#hourly`);
    assert.ok(graph.some((n) => n["@type"] === "FAQPage"), "FAQPage is present");
    const crumbs = graph.find((n) => n["@type"] === "BreadcrumbList");
    assert.equal(crumbs.itemListElement[1].item, `${ORIGIN}/hire/`);
  });

  test("the terms pages match the three EUR tiers and Stripe's ProvenLine account", { skip }, async () => {
    const en = await readFile(join(PUB, "hire/terms/index.html"), "utf8");
    for (const s of ["GEO Audit Small — €149, 24-hour delivery", "GEO Audit Middle — €299, 3-day delivery", "GEO Audit High — €499, 5-day delivery", "ProvenLine", "does not ask for your site URL"]) {
      assert.ok(en.includes(s), `EN terms: ${s}`);
    }
    assert.ok(!en.includes("in US dollars, paid up front through Stripe"), "old USD-only terms text is gone");
    const de = await readFile(join(PUB, "hire/de/terms/index.html"), "utf8");
    for (const s of ["GEO Audit Small — 149 €, Lieferung in 24 Stunden", "GEO Audit Middle — 299 €, Lieferung in 3 Tagen", "GEO Audit High — 499 €, Lieferung in 5 Tagen", "ProvenLine"]) {
      assert.ok(de.includes(s), `DE terms: ${s}`);
    }
  });

  test("/hire/de/ uses the same offer, beacon and click counter", { skip }, async () => {
    const html = await readFile(join(PUB, "hire/de/index.html"), "utf8");
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, "German page has one h1");
    assert.ok(html.includes(`<link rel="canonical" href="${ORIGIN}/hire/de/">`));
    assert.ok(html.includes('data-hit-beacon="hire-de"'), "German page-load beacon is wired");
    assert.ok(html.includes('data-hit-click-beacon="hire-cta"'), "German checkout click beacon is wired");
    for (const tier of [OFFERS.small, OFFERS.middle, OFFERS.high]) {
      assert.ok(html.includes(tier.url), `German page links ${tier.key} Stripe URL`);
    }
    assert.ok(html.includes("Wer dahinter steht"), "German trust block exists");
    assert.ok(html.includes("ProvenLine"), "German trust block names the Stripe account");
    assert.ok(html.includes("Median 57/100"), "German proof numbers match the live leaderboard");
    const note = html.match(/<p class="hero-note" data-currency-note>([\s\S]*?)<\/p>/);
    assert.ok(note, "German hero has the payment expectation note");
    assert.match(note[1], /Wählen Sie oben <b>EUR<\/b>, um 149,00 € zu zahlen/, "German note says how to pay in euro");
    assert.match(note[1], /4 % Umrechnungsgebühr/, "German note names the USD conversion fee");
    assert.match(note[1], /fragt nicht nach Ihrer Website-URL/, "German note says Stripe does not ask for the URL");
    assert.ok(html.indexOf("data-currency-note") < html.indexOf("data-proof"), "German note sits above the proof box in the hero");
  });

  test("/tools/ has an above-fold next step and shows the €299 and €95/hour offers", { skip }, async () => {
    const html = await readFile(join(PUB, "tools/index.html"), "utf8");
    assert.ok(html.includes("data-conversion-next-step"), "above-fold next step exists");
    assert.ok(html.includes('href="#quick-check"'), "next step links the free check");
    assert.ok(html.includes('id="quick-check"'), "free check anchor exists");
    assert.ok(html.includes('id="offers"'), "paid offers section exists");
    assert.ok(html.includes('id="hourly"'), "hourly offer exists");
    assert.ok(html.includes("€95/hour"), "hourly price is visible");
    assert.ok(html.includes("GEO Audit Middle — €299"), "€299 offer with name is visible");
    assert.ok(html.includes("priority fixes from the report"), "€299 buyer outcome is stated");
    for (const url of STRIPE_URLS) assert.ok(html.includes(`href="${url}"`), `tools page links ${url}`);
    assert.ok(html.includes(OFFERS.hourly.url.replace(/&/g, "&amp;")), "hourly email link is present");
    assert.doesNotMatch(html, /class="paid-audit-note"/, "old single-sentence paid note was replaced");
    const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    assert.equal(blocks.length, 1, "tools page keeps one JSON-LD block");
    assert.equal(JSON.parse(blocks[0][1])["@type"], "CollectionPage");
  });
});

describe("private reports", () => {
  test("the report folder index is noindex and lists no token", { skip }, async () => {
    const html = await readFile(join(PUB, "reports/index.html"), "utf8");
    assert.match(html, /noindex/);
    assert.doesNotMatch(html, /[a-z2-7]{52}/, "no token in the index page");
  });

  test("registry tokens never appear in public/", { skip }, async () => {
    const reg = JSON.parse(await readFile(join(ROOT, "reports/registry.json"), "utf8"));
    const tokens = (reg.reports || []).map((r) => r.token);
    if (!tokens.length) return;
    for (const f of await walk(PUB)) {
      if (!f.endsWith(".html") && !f.endsWith(".json")) continue;
      const text = await readFile(join(PUB, f), "utf8");
      for (const t of tokens) {
        const expected = f.startsWith("/reports/" + t + "/");
        if (!expected) assert.ok(!text.includes(t), `token ${t} must not appear in ${f}`);
      }
    }
  });
});

describe("the move kept the old URLs", () => {
  test("every stub has a canonical, a refresh, and a target that exists", { skip }, async () => {
    const files = (await walk(PUB)).filter((f) => f.endsWith(".html"));
    let checked = 0;
    for (const f of files) {
      const html = await readFile(join(PUB, f), "utf8");
      if (!html.slice(0, 900).includes('http-equiv="refresh"')) continue;
      assert.match(html, /rel="canonical"/, `${f} has a canonical`);
      assert.match(html, /noindex/, `${f} is noindex`);
      const target = (html.match(/http-equiv="refresh" content="0; url=([^"]+)"/) || [])[1];
      assert.ok(target, `${f} has a refresh`);
      if (/^https?:\/\//.test(target)) continue;
      const resolved = posix.normalize(posix.join(posix.dirname(f), target));
      const asDir = resolved.endsWith("/") ? resolved + "index.html" : resolved;
      assert.ok(
        existsSync(join(PUB, asDir)) || existsSync(join(PUB, resolved, "index.html")),
        `${f} redirects to ${target}, which must exist`,
      );
      checked++;
    }
    assert.ok(checked > 50, `expected many stubs, got ${checked}`);
  });

  test("the main moved URLs have stubs", { skip }, async () => {
    const expect = {
      "check/index.html": "/tools/check/",
      "stats/index.html": "/tools/stats/",
      "p/what-is-llms-txt/index.html": "/tools/p/what-is-llms-txt",
      "for/wordpress/index.html": "/tools/for/wordpress",
      "de/was-ist-llms-txt/index.html": "/tools/de/was-ist-llms-txt",
      "guides/index.html": "/tools/guides",
    };
    for (const [file, target] of Object.entries(expect)) {
      assert.ok(existsSync(join(PUB, file)), `${file} exists`);
      assert.ok((await readFile(join(PUB, file), "utf8")).includes(target), `${file} points at ${target}`);
    }
  });

  test("the homepage, /start/ pages and tool pages link the live /hire/ page", { skip }, async () => {
    const home = await readFile(join(PUB, "index.html"), "utf8");
    assert.ok(home.includes('href="hire/"'), "homepage links the English hire page");
    assert.ok(home.includes("€149"), "homepage names the EUR price");
    const homeDe = await readFile(join(PUB, "de/index.html"), "utf8");
    assert.ok(homeDe.includes('href="../hire/de/"'), "German homepage links the German hire page");
    assert.ok(homeDe.includes("149 €"), "German homepage names the EUR price");
    for (const [file, lang] of [["index.html", "en"], ["de/index.html", "de"]]) {
      const html = await readFile(join(PUB, file), "utf8");
      const aside = (html.match(/<aside class="audit-cta"[\s\S]*?<\/aside>/) || [""])[0];
      assert.ok(aside.includes(lang === "de" ? "149 €" : "€149"), `${file} audit CTA names the EUR price`);
      assert.ok(aside.includes(lang === "de" ? 'href="../hire/de/"' : 'href="hire/"'), `${file} audit CTA links /hire/`);
      assert.ok(!aside.includes("audit-api.codered-engine.workers.dev"), `${file} audit CTA leaves the old pricing host`);
    }
    for (const [file, href] of [["start/index.html", `${ORIGIN}/hire/`], ["start/de/index.html", `${ORIGIN}/hire/de/`]]) {
      const html = await readFile(join(PUB, file), "utf8");
      assert.ok(html.includes(`href="${href}"`), `${file} links ${href}`);
      assert.ok(!html.includes(`${ORIGIN}/go/audit/`), `${file} links the hire page directly`);
    }
    const sitemapDe = await readFile(join(PUB, "sitemap-de.xml"), "utf8");
    for (const loc of ["/hire/de/", "/hire/de/terms/", "/hire/de/privacy/"]) {
      assert.ok(sitemapDe.includes(`<loc>${ORIGIN}${loc}</loc>`), `sitemap-de lists ${loc}`);
    }
  });

  test("the audit CTAs route to the new /hire/ page", { skip }, async () => {
    for (const file of ["/go/audit/index.html", "/tools/go/audit/index.html"]) {
      const html = await readFile(join(PUB, file), "utf8");
      assert.ok(html.includes(`content="0; url=${ORIGIN}/hire/"`), `${file} refreshes to /hire/`);
      assert.ok(html.includes(`href="${ORIGIN}/hire/"`), `${file} links /hire/`);
      assert.ok(!html.includes("hire.codered-engine.workers.dev"), `${file} does not point at the old offer host`);
    }
  });

  test("no page still points at an old worker host", { skip }, async () => {
    const files = (await walk(PUB)).filter((f) => f.endsWith(".html") || f.endsWith(".xml") || f.endsWith(".txt"));
    for (const f of files) {
      const text = await readFile(join(PUB, f), "utf8");
      for (const host of [
        "blog.codered-engine.workers.dev",
        "freetools.codered-engine.workers.dev",
        "hire.codered-engine.workers.dev",
        "audit-delivery.codered-engine.workers.dev",
      ]) {
        // The proof page records the exact host that was fetched in the real run.
        if (host === "hire.codered-engine.workers.dev" && f.startsWith("/proof/llms-robots/")) continue;
        assert.ok(!text.includes(host), `${f} still mentions ${host}`);
      }
    }
  });
});

describe("internal links resolve", () => {
  test("every href and src points at a file or a real external URL", { skip }, async () => {
    const files = (await walk(PUB)).filter((f) => f.endsWith(".html"));
    const broken = [];
    for (const f of files) {
      const html = await readFile(join(PUB, f), "utf8");
      for (const m of html.matchAll(/(?:href|src)\s*=\s*"([^"]+)"/g)) {
        let v = m[1];
        if (!v || v.startsWith("#") || /^(mailto:|tel:|data:|javascript:)/i.test(v) || /^https?:\/\//i.test(v)) continue;
        v = v.split("#")[0].split("?")[0];
        if (!v) continue;
        // The blog is exported after this test in the Pages workflow, so its
        // root-relative links are checked by the blog's own link checker.
        if (v.startsWith("/blog/")) continue;
        if (v.startsWith("/")) { broken.push(`${f}: absolute ${v}`); continue; }
        const resolved = posix.normalize(posix.join(posix.dirname(f), v));
        const candidates = [resolved, resolved + ".html", posix.join(resolved, "index.html")];
        if (!candidates.some((c) => existsSync(join(PUB, c))) && !resolved.startsWith("/../")) broken.push(`${f}: ${v}`);
      }
    }
    assert.deepEqual(broken.slice(0, 20), [], `broken internal links: ${broken.length}`);
  });
});

describe("the new pages", () => {
  test("the check page is static and honest about the limits", { skip }, async () => {
    const html = await readFile(join(PUB, "tools/check/index.html"), "utf8");
    assert.ok(html.includes("data/check/index.json"), "reads the precomputed results");
    assert.ok(html.includes("scripts/check.mjs"), "offers the local check");
    assert.match(html, /access-control-allow-origin/);
    assert.doesNotMatch(html, /method="post"/i);
  });

  test("the stats page reads committed JSON only", { skip }, async () => {
    const html = await readFile(join(PUB, "tools/stats/index.html"), "utf8");
    assert.ok(html.includes("data/stats.json"));
    assert.ok(html.includes("data/counters/latest.json"));
  });

  test("tool forms became GET to the static check page", { skip }, async () => {
    const html = await readFile(join(PUB, "tools/llms-txt-checker/index.html"), "utf8");
    const forms = [...html.matchAll(/<form\b[^>]*>/g)].map((m) => m[0]);
    assert.ok(forms.length > 0, "the page has a form");
    for (const f of forms) {
      assert.match(f, /method="get"/i);
      assert.doesNotMatch(f, /method="post"/i);
      const action = (f.match(/action="([^"]*)"/i) || [])[1] || "";
      const resolved = posix.normalize(posix.join("/tools/llms-txt-checker", action)).replace(/\/?$/, "/");
      assert.equal(resolved, "/tools/check/", `form action ${action} resolves to the check page`);
    }
  });
});

describe("the free-tools pack", () => {
  const tools = [
    "tools/llms-txt-checker/",
    "tools/robots-ai-checker/",
    "tools/security-headers-grader/",
    "tools/json-ld-checker/",
    "tools/sitemap-checker/",
    "tools/ai-readiness-check/",
    "tools/ai-readability-checker/",
    "tools/chatgpt-visibility-checker/",
    "tools/ai-sitemap-schema-checker/",
    "tools/ai-agent-task-checker/",
    "tools/competitor-ai-compare/",
    "tools/ai-crawler-policy-generator/",
    "tools/llms-txt-generator/",
    "tools/de/llms-txt-generator/",
    "tools/score/",
    "tools/check/",
  ];

  test("every tool page has indexable metadata, schema, a runtime and both paid links", { skip }, async () => {
    for (const dir of tools) {
      const file = join(PUB, dir, "index.html");
      assert.ok(existsSync(file), `${dir} exists`);
      const html = await readFile(file, "utf8");
      const url = `${ORIGIN}/${dir}`;
      assert.ok(existsSync(join(PUB, "tools/tool-runtime.js")), "shared runtime exists");
      assert.match(html, /<h1[\s>]/, `${dir} has an h1`);
      assert.ok(html.includes(`<link rel="canonical" href="${url}">`), `${dir} canonical has trailing slash`);
      assert.ok(html.includes(`<meta property="og:url" content="${url}">`), `${dir} og:url has trailing slash`);
      assert.match(html, /<meta name="description" content="[^"]{40,}"/, `${dir} has a meta description`);
      assert.match(html, /<title>[^<]{10,}<\/title>/, `${dir} has a title`);
      assert.ok(html.includes("Who it is for:"), `${dir} says who it is for`);
      const auditHref = dir === "tools/de/llms-txt-generator/" ? `${ORIGIN}/hire/de/` : `${ORIGIN}/hire/`;
      assert.ok(html.includes(`href="${auditHref}"`), `${dir} links the audit offer`);
      assert.ok(html.includes(`href="${ORIGIN}/watch/"`), `${dir} links Watch Pro`);
      assert.ok(html.includes('id="next-step"'), `${dir} has a next step`);
      assert.doesNotMatch(html, /cached for 24 hours/, `${dir} does not claim server caching`);
      assert.doesNotMatch(html, /This Worker fetches/, `${dir} does not claim a Worker fetch`);
      if (dir !== "tools/check/") {
        assert.match(html, /import \{ wireTool \} from "[./]*tool-runtime\.js"; wireTool\("[a-z-]+"/, `${dir} loads the browser runtime`);
        if (dir !== "tools/ai-crawler-policy-generator/") assert.ok(html.includes('id="tool-result"'), `${dir} has a result container`);
      }
      const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
      assert.equal(blocks.length, 1, `${dir} has one JSON-LD block`);
      const ld = JSON.parse(blocks[0]);
      const graph = ld["@graph"] || [ld];
      const app = graph.find((n) => n["@type"] === "WebApplication");
      assert.ok(app, `${dir} schema has WebApplication`);
      assert.equal(app.url, url);
      assert.equal(app.offers["@type"], "Offer");
      assert.equal(String(app.offers.price), "0");
      assert.ok(graph.some((n) => n["@type"] === "BreadcrumbList"), `${dir} schema has breadcrumbs`);
    }
  });

  test("both sitemaps list every tool URL", { skip }, async () => {
    for (const file of ["tools/sitemap.xml", "sitemap.xml"]) {
      const xml = await readFile(join(PUB, file), "utf8");
      for (const dir of tools) assert.ok(xml.includes(`<loc>${ORIGIN}/${dir}</loc>`), `${file} lists ${dir}`);
    }
  });

  test("every tool page has a unique title and meta description", { skip }, async () => {
    const titles = new Set();
    const descriptions = new Set();
    for (const dir of tools) {
      const html = await readFile(join(PUB, dir, "index.html"), "utf8");
      const title = (html.match(/<title>([^<]+)<\/title>/) || [])[1];
      const description = (html.match(/<meta name="description" content="([^"]+)"/) || [])[1];
      assert.ok(title, `${dir} has a title`);
      assert.ok(description, `${dir} has a meta description`);
      assert.ok(!titles.has(title), `${dir} repeats the title ${title}`);
      assert.ok(!descriptions.has(description), `${dir} repeats the meta description ${description}`);
      titles.add(title);
      descriptions.add(description);
    }
    assert.equal(titles.size, tools.length);
    assert.equal(descriptions.size, tools.length);
  });

  test("the tools hub has one heading and lists all 16 tools with a purpose", { skip }, async () => {
    const html = await readFile(join(PUB, "tools/index.html"), "utf8");
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, "the hub has exactly one H1");
    assert.match(html, /Sixteen free tools for AI readiness/);
    assert.ok(html.includes('class="tool-list"'), "the hub has the full tool list");
    for (const dir of tools) {
      const href = dir.replace(/^tools\//, "");
      assert.ok(html.includes(`href="${href}"`), `the hub links ${href}`);
    }
    assert.equal((html.match(/<li style="border-bottom/g) || []).length, tools.length, "the list has one row per tool");
  });

  test("every tool page links one blog guide that explains the fix", { skip }, async () => {
    for (const dir of tools) {
      const html = await readFile(join(PUB, dir, "index.html"), "utf8");
      assert.equal((html.match(/class="fix-guide"/g) || []).length, 1, `${dir} has one fix guide`);
      assert.match(html, /class="fix-guide"[\s\S]*?href="\/blog\/[^"]+"/, `${dir} links a blog guide`);
    }
  });

  test("robots.txt names the root and tools sitemaps", { skip }, async () => {
    const txt = await readFile(join(PUB, "robots.txt"), "utf8");
    assert.ok(txt.includes(`Sitemap: ${ORIGIN}/sitemap.xml`), "robots.txt names the root sitemap");
    assert.ok(txt.includes(`Sitemap: ${ORIGIN}/tools/sitemap.xml`), "robots.txt names the tools sitemap");
  });

  test("llms.txt and ai.txt list all 16 tools", { skip }, async () => {
    const llms = await readFile(join(PUB, "llms.txt"), "utf8");
    const ai = await readFile(join(PUB, "ai.txt"), "utf8");
    for (const dir of tools) {
      assert.ok(llms.includes(`/${dir}`), `llms.txt lists ${dir}`);
      assert.ok(ai.includes(`/${dir}`), `ai.txt lists ${dir}`);
    }
  });

  test("the tools index lists every tool in its schema and links both offers", { skip }, async () => {
    const html = await readFile(join(PUB, "tools/index.html"), "utf8");
    assert.ok(html.includes(`href="${ORIGIN}/hire/"`));
    assert.ok(html.includes(`href="${ORIGIN}/watch/"`));
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    assert.equal(ld["@type"], "CollectionPage");
    assert.equal(ld.hasPart.length, 16);
    for (const part of ld.hasPart) assert.ok(part.url.endsWith("/"), `${part.url} has a trailing slash`);
  });

  test("the browser check functions give real answers", async () => {
    const rt = await import("../migrate/lib/tool-runtime.js");
    const sample = "# Acme\n\n> Acme makes widgets for teams.\n\n## Pages\n\n- [Home](https://acme.example/): What Acme does.\n";
    const good = rt.validateLlms(sample, 200, { llmsFullStatus: 200 });
    assert.equal(good.served, true);
    assert.deepEqual(good.problems, []);
    const missing = rt.validateLlms("", 404);
    assert.equal(missing.served, false);
    assert.ok(missing.problems.length > 0);

    const robots = rt.parseRobots("User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nAllow: /\n");
    assert.equal(rt.botAccess(robots, "GPTBot", "/").allowed, false);
    assert.equal(rt.botAccess(robots, "ClaudeBot", "/").allowed, true);

    const graded = rt.gradeHeaders({
      "strict-transport-security": "max-age=31536000",
      "content-security-policy": "default-src 'self'",
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
      "permissions-policy": "geolocation=()",
      "x-frame-options": "DENY",
    });
    assert.ok(graded.score >= 80, `headers score ${graded.score}`);
    assert.ok(graded.findings.length >= 6);

    const ld = rt.checkJsonLd('<script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"Acme","url":"https://acme.example/"}</script>');
    assert.ok(ld.score > 0);
    assert.ok(ld.types.includes("Organization"));

    const sm = rt.checkSitemap(
      { status: 200, text: '<?xml version="1.0"?><urlset><url><loc>https://acme.example/</loc><lastmod>2026-01-01</lastmod></url></urlset>' },
      "Sitemap: https://acme.example/sitemap.xml",
    );
    assert.ok(sm.score >= 80, `sitemap score ${sm.score}`);

    const result = rt.runChecks({
      domain: "acme.example",
      home: { status: 200, headers: { "content-type": "text/html" }, text: "<html lang=en><head><title>Acme widgets for busy teams</title><meta name=description content='Acme makes widgets that help small teams track orders and invoices every day without spreadsheets.'></head><body><main><h1>Acme</h1><p>" + "Acme widgets help teams track orders and invoices. ".repeat(40) + '</p></main></body></html>' },
      robots: { status: 200, text: "User-agent: GPTBot\nAllow: /\nSitemap: https://acme.example/sitemap.xml\n" },
      llms: { status: 200, text: sample },
      llmsFull: { status: 200, text: sample },
      sitemap: { status: 200, text: '<urlset><url><loc>https://acme.example/</loc><lastmod>2026-01-01</lastmod></url></urlset>' },
    });
    assert.ok(result.score >= 0 && result.score <= 100);
    assert.equal(result.checks.length, 5);
    assert.equal(rt.elevenRows(result).length, 11);
    assert.ok(rt.plainVerdict(result).includes("acme.example"));

    const policy = rt.policyOutput({ agents: ["GPTBot"], keepSearch: true, sitemap: "https://acme.example/sitemap.xml", name: "Acme" }, "https://acme.example");
    assert.match(policy.robots, /User-agent: GPTBot/);
    assert.ok(policy.llms.includes("Acme"));

    const built = await rt.buildFromSite({
      url: "https://acme.example/",
      origin: "https://codered-dot.github.io/income-engine",
      now: new Date("2026-01-01T00:00:00Z"),
      fetchPage: async (url) => {
        if (url === "https://acme.example" || url === "https://acme.example/") return { status: 200, headers: { "content-type": "text/html" }, finalUrl: url, text: '<html><head><title>Acme widgets</title><meta name="description" content="Acme makes widgets for small teams that track orders and invoices."></head><body><a href="/pricing">Pricing</a></body></html>' };
        if (url === "https://acme.example/sitemap.xml") return { status: 200, headers: { "content-type": "application/xml" }, finalUrl: url, text: "<urlset><url><loc>https://acme.example/pricing</loc></url></urlset>" };
        if (url === "https://acme.example/pricing") return { status: 200, headers: { "content-type": "text/html" }, finalUrl: url, text: "<html><head><title>Pricing</title></head><body>Prices</body></html>" };
        return { status: 404, headers: {}, finalUrl: url, text: "" };
      },
    });
    assert.equal(built.ok, true);
    assert.match(built.file, /# Acme widgets/);
    assert.match(built.file, /\(https:\/\/acme\.example\/pricing\)/);
  });
});

describe("the GPSR field-check research brief", () => {
  const file = "research/gpsr-field-check/index.html";
  const briefPath = "/research/gpsr-field-check/";
  const briefUrl = `${ORIGIN}${briefPath}`;

  test("is static, indexable, in the sitemap and has no executable script", { skip }, async () => {
    assert.ok(existsSync(join(PUB, file)), `${file} exists`);
    const html = await readFile(join(PUB, file), "utf8");
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, "one h1");
    assert.ok(html.includes(`<link rel="canonical" href="${briefUrl}">`), "canonical URL");
    assert.ok(html.includes(`<meta property="og:url" content="${briefUrl}">`), "og:url");
    assert.match(html, /<meta name="description" content="[^"]{40,}"/, "meta description");
    assert.match(html, /<title>[^<]{10,}<\/title>/, "title");
    assert.ok(!/<meta name="robots" content="[^"]*noindex/i.test(html), "indexable");
    const sitemap = await readFile(join(PUB, "sitemap.xml"), "utf8");
    assert.ok(sitemap.includes(`<loc>${briefUrl}</loc>`), "sitemap lists the brief");
    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
    assert.equal(scripts.length, 1, "only the JSON-LD script block");
    assert.match(scripts[0][1], /type="application\/ld\+json"/, "the block is JSON-LD");
    const ld = JSON.parse(scripts[0][2]);
    assert.ok(Array.isArray(ld["@graph"]), "JSON-LD uses @graph");
    const article = ld["@graph"].find((n) => n["@type"] === "Article");
    assert.ok(article, "JSON-LD has an Article");
    assert.equal(article.datePublished, "2026-12-17");
    assert.doesNotMatch(html, /<script[^>]+src=/i, "no external script");
    assert.doesNotMatch(html, /<link[^>]+rel="stylesheet"/i, "no external stylesheet");
    assert.doesNotMatch(html, /<img\b/i, "no images");
    assert.doesNotMatch(html, /\son[a-z]+\s*=/i, "no inline event handlers");
    assert.doesNotMatch(html, /<form\b/i, "no form");
    assert.doesNotMatch(html, /https:\/\/[^"]*fonts\./i, "no web fonts");
  });

  test("carries the Gate B counts and the dated enforcement figures", { skip }, async () => {
    const html = await readFile(join(PUB, file), "utf8");
    const score = JSON.parse(await readFile(join(ROOT, "research/ptp-field/2026-12-17/score.json"), "utf8"));
    assert.ok(html.includes(`${score.G1.measured} of ${score.total}`), "G1 count");
    assert.ok(html.includes(`${score.G2.measured} of ${score.assessable}`), "G2 count");
    assert.ok(html.includes(`${score.G5.verifiedCount} of ${score.total}`), "signed authority count");
    assert.ok(html.includes(`${score.dpp.batteryPresent} of ${score.categories.battery}`), "DPP link count");
    for (const s of [
      "49 of 49 loaded pages",
      "34 of 50",
      "0 of 50",
      "0 of 25",
      "1,681 offers on 35 online marketplaces",
      "Only 58%",
      "297 (41%)",
      "727",
      "560 orders",
      "4,671 alerts",
      "5,794 follow-up actions",
      "1.6 million websites",
      "20,800 products",
      "265 products",
      "7 of 10 checks",
      "42 offers (48.3%)",
      "87 offers",
      "18 February 2027",
      "13 December 2024",
    ]) {
      assert.ok(html.includes(s), `brief states ${s}`);
    }
  });

  test("lists every cited public source with its recorded URL and date", { skip }, async () => {
    const html = await readFile(join(PUB, file), "utf8");
    const sources = JSON.parse(await readFile(join(ROOT, "research/ptp-gate-c/2026-12-17/sources.json"), "utf8")).sources;
    const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    for (const id of ["R1", "R2", "R3", "E1", "E2", "E4", "E5"]) {
      const s = sources.find((x) => x.id === id);
      assert.ok(s, `source ${id} exists`);
      assert.ok(html.includes(`href="${esc(s.url)}"`), `${id} URL is linked`);
      assert.ok(html.includes(esc(s.published)), `${id} date is shown`);
      assert.ok(html.includes(esc(s.title)), `${id} title is shown`);
    }
    for (const s of [
      "https://agenceurope.eu/en/bulletin/article/13932/20/2026-product-safety-sweep-shows-improving-compliance-with-product-safety-rules-while-some-gaps-remain",
      "https://github.com/codered-dot/income-engine/blob/0d38b385b536405fa1754d3bb7407dc69b3ddec3/plans/PTP-1-GATE-B-RESULT.md",
      "https://github.com/codered-dot/income-engine/tree/e6e18fdbb6dae675e95c12cd61b3984463523d3a/research/ptp-field/2026-12-17",
      "https://github.com/codered-dot/income-engine/blob/cbfeac4c4b9b3437aa97b351a29cc071676f29bf/research/ptp-gate-c/2026-12-17/sources.json",
    ]) {
      assert.ok(html.includes(s), `evidence link present: ${s}`);
    }
  });

  test("names no shop, no internal candidate name and no price", { skip }, async () => {
    const html = await readFile(join(PUB, file), "utf8");
    const sample = JSON.parse(await readFile(join(ROOT, "research/ptp-field/2026-12-17/sample.json"), "utf8"));
    const hosts = [...new Set(sample.records.map((r) => new URL(r.url).hostname.replace(/^www\./, "")))];
    assert.equal(hosts.length, 10);
    for (const host of hosts) {
      for (const part of [host, host.split(".")[0]].filter((p) => p.length > 3)) {
        assert.ok(!html.toLowerCase().includes(part.toLowerCase()), `brief must not name shop host ${host}`);
      }
    }
    for (const token of ["PTP/1", "PTPFieldTestBot", "Product Truth", "Markattest", "Attestigo", "Markvoice", "MandateScope", "Stripe", "€", "$", "price", "pricing", "pilot", "receipt"]) {
      assert.ok(!html.includes(token), `brief must not contain "${token}"`);
    }
  });

  test("the generator recomputes the counts from run.json", async () => {
    const mod = await import("../migrate/lib/gpsr-field-check.mjs");
    const data = await mod.loadGpsrBriefData(ROOT);
    assert.equal(data.computed.total, 50);
    assert.equal(data.computed.shops, 10);
    assert.equal(data.computed.gtinValid, 34);
    assert.equal(data.computed.gapRows, 49);
    assert.equal(data.computed.assessable, 49);
    assert.equal(data.computed.signed, 0);
    assert.equal(data.computed.dppPresent, 0);
    assert.equal(data.computed.battery, 25);
    assert.equal(data.computed.reviewedMatched, 10);
    assert.equal(data.publicSources.length, 7);
    const html = mod.renderGpsrFieldCheck({ origin: ORIGIN, data });
    assert.ok(html.includes(`<link rel="canonical" href="${briefUrl}">`));
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
  });
});


describe("Round 17 revenue conversion", () => {
  const ANSWER = "/mandatescope/ai-agent-purchase-dispute/";

  test("the home pages carry the start band with every price and working link", { skip }, async () => {
    const en = await readFile(join(PUB, "index.html"), "utf8");
    const de = await readFile(join(PUB, "de/index.html"), "utf8");
    for (const [name, html] of [["EN", en], ["DE", de]]) {
      assert.equal((html.match(/data-start-band/g) || []).length, 1, `${name} home has one start band`);
      assert.ok(html.indexOf("data-start-band") < html.indexOf('<section class="block">'), `${name} band sits above the article list`);
    }
    for (const s of [
      'href="tools/check/"',
      'href="hire/"',
      "€149, €299 or €499",
      "Data API Pro — $19/month or $190/year",
      "https://data.codered-engine.workers.dev/pricing",
      "https://buy.stripe.com/bJe5kGgmuawo9CV6hO4ko1d",
      "https://buy.stripe.com/7sYfZk4DM33W8yR8pW4ko1e",
      'href="mandatescope/"',
      'href="mandatescope/ai-agent-purchase-dispute/"',
    ]) {
      assert.ok(en.includes(s), `EN home band includes ${s}`);
    }
    for (const s of [
      'href="../tools/check/"',
      'href="../hire/de/"',
      "149 €, 299 € oder 499 €",
      "https://data.codered-engine.workers.dev/pricing",
      "https://buy.stripe.com/bJe5kGgmuawo9CV6hO4ko1d",
      "https://buy.stripe.com/7sYfZk4DM33W8yR8pW4ko1e",
      'href="../mandatescope/"',
      'href="../mandatescope/ai-agent-purchase-dispute/"',
    ]) {
      assert.ok(de.includes(s), `DE home band includes ${s}`);
    }
  });

  test("/tools/ links the Data API Pro plans and MandateScope", { skip }, async () => {
    const html = await readFile(join(PUB, "tools/index.html"), "utf8");
    for (const s of [
      "data-developer-offers",
      "https://data.codered-engine.workers.dev/pricing",
      "Data API Pro — $19/month or $190/year",
      `${ORIGIN}/mandatescope/`,
      `${ORIGIN}/mandatescope/ai-agent-purchase-dispute/`,
    ]) {
      assert.ok(html.includes(s), `tools page includes ${s}`);
    }
  });

  test("the answer page exists, is indexable, canonical and carries Article and FAQ JSON-LD", { skip }, async () => {
    const file = join(PUB, "mandatescope/ai-agent-purchase-dispute/index.html");
    assert.ok(existsSync(file), "answer page is built");
    const html = await readFile(file, "utf8");
    assert.ok(!html.includes("__ORIGIN__"), "origin token is replaced");
    assert.ok(html.includes(`<link rel="canonical" href="${ORIGIN}${ANSWER}">`));
    assert.ok(html.includes(`<meta property="og:url" content="${ORIGIN}${ANSWER}">`));
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, "one h1");
    assert.ok(html.includes("Who pays when an AI agent <em>buys the wrong thing?</em>"));
    assert.ok(html.includes("Under the open policy MS-POLICY-1, the signed spending mandate decides."));
    for (const rule of ["MS-RULE-4", "HUMAN_APPROVAL_REQUIRED", "OUTSIDE_MANDATE", "PARTIAL_EXCESS", "HUMAN_REVIEW"]) {
      assert.ok(html.includes(rule), `answer page names ${rule}`);
    }
    for (const piece of [
      "3. split_at_total_cap",
      "ord_C  SPLIT",
      "principal=3200 merchant=2800",
      "4. merchant_not_allowed",
      "MERCHANT_BEARS  principal=0 merchant=2500",
    ]) {
      assert.ok(html.includes(piece), `answer page shows real demo output: ${piece}`);
    }
    assert.ok(html.includes("--branch v1.0.0"));
    assert.ok(html.includes("npm publish is not done yet"));
    assert.ok(html.includes("not legal advice"));
    for (const href of [
      'href="../"',
      "https://github.com/codered-dot/income-engine/releases/tag/v1.0.0",
      "https://github.com/codered-dot/income-engine/blob/main/mandatescope/spec/mandate-scope-1.md",
      "https://dev.to/codered-engine/your-agent-said-it-was-allowed-prove-it-1ca",
      "https://dev.to/codered-engine/rule-5-in-code-proving-a-human-approved-an-ai-agent-purchase-above-the-limit-36km",
    ]) {
      assert.ok(html.includes(href), `answer page links ${href}`);
    }
    const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    assert.equal(blocks.length, 1, "answer page has one JSON-LD block");
    const graph = JSON.parse(blocks[0][1])["@graph"];
    const article = graph.find((n) => n["@type"] === "Article");
    assert.ok(article, "Article node");
    assert.equal(article.mainEntityOfPage["@id"], `${ORIGIN}${ANSWER}#page`);
    assert.match(article.datePublished, /^\d{4}-\d{2}-\d{2}$/);
    const faq = graph.find((n) => n["@type"] === "FAQPage");
    assert.ok(faq && faq.mainEntity.length >= 6, "FAQPage with at least six questions");
    for (const q of faq.mainEntity) {
      assert.ok(html.includes(q.name), `visible question: ${q.name}`);
      const esc = q.acceptedAnswer.text.replace(/&/g, "&amp;");
      assert.ok(html.includes(esc), `visible answer for: ${q.name}`);
    }
    const crumbs = graph.find((n) => n["@type"] === "BreadcrumbList");
    assert.equal(crumbs.itemListElement[1].item, `${ORIGIN}/mandatescope/`);
    const sitemap = await readFile(join(PUB, "sitemap.xml"), "utf8");
    assert.ok(sitemap.includes(`<loc>${ORIGIN}${ANSWER}</loc>`), "root sitemap lists the answer page");
    const hub = await readFile(join(PUB, "mandatescope/index.html"), "utf8");
    assert.ok(hub.includes('href="ai-agent-purchase-dispute/"'), "hub links the answer page");
  });

  test("llms.txt and llms-full.txt list MandateScope and the answer page", { skip }, async () => {
    const llms = await readFile(join(PUB, "llms.txt"), "utf8");
    const full = await readFile(join(PUB, "llms-full.txt"), "utf8");
    for (const s of [
      `${ORIGIN}/mandatescope/`,
      `${ORIGIN}${ANSWER}`,
      "https://github.com/codered-dot/income-engine/blob/main/mandatescope/spec/mandate-scope-1.md",
      "https://github.com/codered-dot/income-engine/releases/tag/v1.0.0",
    ]) {
      assert.ok(llms.includes(s), `llms.txt lists ${s}`);
      assert.ok(full.includes(s), `llms-full.txt lists ${s}`);
    }
    assert.ok(llms.includes(`${ORIGIN}/llms-full.txt`), "llms.txt points at the full index");
    assert.ok(full.includes("## MandateScope: AI-agent purchase disputes"));
    assert.ok(full.includes("MS-POLICY-1"));
    assert.ok(!llms.includes("codered-watch.codered-engine.workers.dev"), "llms.txt points Watch at the live page");
    assert.ok(llms.includes(`${ORIGIN}/watch/`), "llms.txt links the live Watch page");
    const card = await json(".well-known/mcp/server-card.json");
    assert.ok(Array.isArray(card.tools) && card.tools.length >= 4, "MCP server card is written");
  });
});
