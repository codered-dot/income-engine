/**
 * Tests for the built site and the JSON the workflows write.
 * Run after `node migrate/build.mjs` (the pages workflow does this).
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, posix } from "node:path";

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
        // The tracked audit redirect intentionally sends readers to the live offer.
        if (host === "hire.codered-engine.workers.dev" && (f === "/go/audit/index.html" || f === "/tools/go/audit/index.html")) continue;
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
