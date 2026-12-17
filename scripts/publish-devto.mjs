#!/usr/bin/env node
/**
 * Publish the ready post records listed in traffic/posts/RELEASE to dev.to.
 *
 * The API key is read from DEVTO_API_KEY (or DEV_TO_API_KEY). It is never
 * written to a record or printed. Each record names the exact Markdown file
 * and its SHA-256; the rule checked; and the live URL returned by dev.to.
 *
 * Every run also refreshes the owner-only stats snapshot in
 * traffic/posts/stats/ (views, reactions, comments) through the same key, so
 * a run with nothing left to publish still leaves dated numbers.
 *
 *   node scripts/publish-devto.mjs
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { snapshotDevtoStats } from "./devto-stats.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API = "https://dev.to/api/articles";
const POSTS = "traffic/posts";
const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;

export function sha256(text) {
  return createHash("sha256").update(String(text), "utf8").digest("hex");
}

export function slugsFromRelease(text) {
  return [...new Set(
    String(text || "")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#") && !line.startsWith("//")),
  )];
}

function timestamp() {
  return new Date().toISOString();
}

async function recordFailure(root, slug, record, failure) {
  const recordPath = join(root, POSTS, slug, "record.json");
  record.lastAttempt = { at: timestamp(), ok: false, ...failure };
  await writeFile(recordPath, JSON.stringify(record, null, 2) + "\n");
}

async function writeLedger(root, records) {
  const ledgerPath = join(root, POSTS, "published.json");
  let ledger = { version: 1, updatedAt: null, posts: [] };
  if (existsSync(ledgerPath)) {
    try {
      ledger = JSON.parse(await readFile(ledgerPath, "utf8"));
    } catch {
      ledger = { version: 1, updatedAt: null, posts: [] };
    }
  }
  const bySlug = new Map((ledger.posts || []).map((p) => [p.slug, p]));
  for (const r of records) {
    if (r.status !== "published") continue;
    bySlug.set(r.slug, {
      slug: r.slug,
      venue: r.venue,
      account: r.account,
      title: r.title,
      url: r.liveUrl,
      devtoId: r.devtoId,
      publishedAt: r.publishedAt,
      dataSources: r.dataSources,
    });
  }
  const next = {
    version: 1,
    updatedAt: timestamp(),
    posts: [...bySlug.values()].sort((a, b) => String(a.publishedAt).localeCompare(String(b.publishedAt))),
  };
  await writeFile(ledgerPath, JSON.stringify(next, null, 2) + "\n");
}

export async function publishReady({
  root = ROOT,
  token = process.env.DEVTO_API_KEY || process.env.DEV_TO_API_KEY || "",
  fetchImpl = fetch,
  log = console.log,
} = {}) {
  const postsDir = join(root, POSTS);
  const releasePath = join(postsDir, "RELEASE");
  if (!existsSync(releasePath)) {
    log("no traffic/posts/RELEASE file; nothing to publish");
    return { published: [], skipped: [], failed: [] };
  }
  const slugs = slugsFromRelease(await readFile(releasePath, "utf8"));
  const published = [];
  const skipped = [];
  const failed = [];
  const touched = [];

  for (const slug of slugs) {
    if (!SLUG_RE.test(slug)) {
      failed.push({ slug, reason: "invalid slug in RELEASE" });
      continue;
    }
    const recordPath = join(root, POSTS, slug, "record.json");
    if (!existsSync(recordPath)) {
      failed.push({ slug, reason: "record.json is missing" });
      continue;
    }
    const record = JSON.parse(await readFile(recordPath, "utf8"));
    touched.push(record);

    if (record.status === "published" && record.liveUrl) {
      log(`skip ${slug}: already published at ${record.liveUrl}`);
      skipped.push(slug);
      continue;
    }
    if (record.status !== "ready") {
      log(`skip ${slug}: status is ${record.status}`);
      skipped.push(slug);
      continue;
    }
    const articlePath = join(root, POSTS, slug, "article.md");
    let body = typeof record.exactText === "string" ? record.exactText : "";
    if (!body && existsSync(articlePath)) body = await readFile(articlePath, "utf8");
    if (!record.title || !body || !Array.isArray(record.tags) || !record.tags.length) {
      const reason = "record is missing title, article text or tags";
      await recordFailure(root, slug, record, { reason });
      failed.push({ slug, reason });
      continue;
    }
    if (record.tags.length > 4) {
      const reason = "dev.to accepts at most four tags";
      await recordFailure(root, slug, record, { reason });
      failed.push({ slug, reason });
      continue;
    }
    if (record.textSha256 && record.textSha256 !== sha256(body)) {
      const reason = "textSha256 does not match the article text";
      await recordFailure(root, slug, record, { reason });
      failed.push({ slug, reason });
      continue;
    }
    if (record.canonicalUrl && !/^https:\/\//.test(record.canonicalUrl)) {
      const reason = "canonicalUrl must be an https URL";
      await recordFailure(root, slug, record, { reason });
      failed.push({ slug, reason });
      continue;
    }
    if (!token) {
      const reason =
        "not published: the GitHub Actions secret DEVTO_API_KEY is not set, so no request was sent to dev.to";
      await recordFailure(root, slug, record, { reason, code: "missing-secret" });
      failed.push({ slug, reason });
      continue;
    }

    let res;
    let data = null;
    try {
      res = await fetchImpl(API, {
        method: "POST",
        headers: {
          "api-key": token,
          "content-type": "application/json",
          accept: "application/json",
          "user-agent": "codered-engine-publisher/1.0",
        },
        body: JSON.stringify({
          article: {
            title: record.title,
            body_markdown: body,
            published: true,
            description: record.description || "",
            tags: record.tags,
            ...(record.canonicalUrl ? { canonical_url: record.canonicalUrl } : {}),
          },
        }),
      });
      data = await res.json().catch(() => null);
    } catch (err) {
      const reason = `request to dev.to failed: ${String((err && err.message) || err).slice(0, 300)}`;
      await recordFailure(root, slug, record, { reason });
      failed.push({ slug, reason });
      continue;
    }

    if (!res.ok || !data || !data.url) {
      const reason = `dev.to refused the article: HTTP ${res.status} ${JSON.stringify(data).slice(0, 500)}`;
      await recordFailure(root, slug, record, { reason, httpStatus: res.status });
      failed.push({ slug, reason });
      continue;
    }

    record.status = "published";
    record.url = data.url;
    record.liveUrl = data.url;
    record.devtoId = data.id ?? null;
    record.publishedAt = data.published_at || timestamp();
    record.recordedAt = timestamp();
    record.lastAttempt = { at: timestamp(), ok: true, httpStatus: res.status };
    record.devto = {
      id: data.id ?? null,
      url: data.url,
      canonical_url: data.canonical_url ?? null,
      published: data.published ?? null,
      title: data.title ?? record.title,
      tags: data.tags ?? record.tags,
    };
    await writeFile(recordPath, JSON.stringify(record, null, 2) + "\n");
    log(`published ${slug}: ${record.liveUrl}`);
    published.push({ slug, url: record.liveUrl, id: record.devtoId });
  }

  await writeLedger(root, touched);
  const stats = await snapshotDevtoStats({ root, token, fetchImpl, log });
  return { published, skipped, failed, stats };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (isMain) {
  const result = await publishReady();
  if (result.failed.length) {
    for (const f of result.failed) console.error(`FAILED ${f.slug}: ${f.reason}`);
    process.exit(1);
  }
  console.log(JSON.stringify({ published: result.published.length, skipped: result.skipped.length, statsRows: result.stats ? result.stats.rows.length : 0 }));
}
