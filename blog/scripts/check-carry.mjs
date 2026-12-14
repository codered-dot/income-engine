#!/usr/bin/env node
// Checks the click path on the static export: the free checker sends
// ?site=<domain>, the audit page must print the domain and put it in the Stripe
// link as client_reference_id, and a junk value must change nothing.
//
// This runs the page's own inline script against a small document stub. It is
// a logic test, not a browser test.
//
// Usage: node scripts/check-carry.mjs [export-dir]

import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve as resolvePath } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolvePath(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = resolvePath(process.cwd(), process.argv[2] || resolvePath(root, "static"));
const failures = [];

function scriptOf(file) {
  const html = readFileSync(file, "utf8");
  const match = html.match(/<script>([\s\S]*?)<\/script>/);
  return match ? match[1] : null;
}

function run(source, { search, lang }) {
  const buy = { href: "https://buy.stripe.com/dRm3cyb2a9skcP7dKg4ko1j" };
  const children = [];
  const box = {
    get firstChild() {
      return children[0] || null;
    },
    insertBefore(node) {
      children.unshift(node);
    },
  };
  const document = {
    documentElement: { lang },
    querySelector(selector) {
      if (selector.startsWith('a[href^="https://buy.stripe.com/"]')) return buy;
      if (selector === ".buy") return box;
      if (selector === ".buy-site") return children.find((child) => child.className === "buy-site") || null;
      return null;
    },
    createElement() {
      return { className: "", textContent: "" };
    },
  };
  new Function("document", "location", "URL", "URLSearchParams", source)(document, { search }, URL, URLSearchParams);
  return { href: buy.href, line: children[0] ? children[0].textContent : null };
}

for (const [file, lang, word] of [
  ["audit/index.html", "en", "Audit for"],
  ["audit/de/index.html", "de", "Audit für"],
]) {
  const full = resolvePath(OUT, file);
  if (!existsSync(full)) {
    failures.push(`${file}: missing`);
    continue;
  }
  const source = scriptOf(full);
  if (!source) {
    failures.push(`${file}: no inline script`);
    continue;
  }
  const good = run(source, { search: "?site=example.com", lang });
  if (!good.href.includes("client_reference_id=example.com")) failures.push(`${file}: the Stripe link has no domain (${good.href})`);
  if (good.line !== `${word} example.com`) failures.push(`${file}: the domain line is ${JSON.stringify(good.line)}`);

  const upper = run(source, { search: "?site=https%3A%2F%2FExample.COM%2Fpath", lang });
  if (!upper.href.includes("client_reference_id=example.com")) failures.push(`${file}: a URL value is not reduced to its host`);

  const junk = run(source, { search: "?site=javascript%3Aalert(1)", lang });
  if (junk.href !== "https://buy.stripe.com/dRm3cyb2a9skcP7dKg4ko1j") failures.push(`${file}: a junk value changed the Stripe link`);
  if (junk.line !== null) failures.push(`${file}: a junk value printed a domain line`);

  const empty = run(source, { search: "", lang });
  if (empty.href !== "https://buy.stripe.com/dRm3cyb2a9skcP7dKg4ko1j" || empty.line !== null) failures.push(`${file}: no ?site= must leave the page unchanged`);
}

console.log(`site carry: ${4 * 2} cases on 2 pages`);
if (failures.length > 0) {
  console.error(`\nFAIL ${failures.length}:`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exitCode = 1;
} else {
  console.log("PASS site carry: ?site= reaches the Stripe link on both audit pages, and junk changes nothing");
}
