import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { REPO_ROOT } from "../src/store.mjs";
import { patchPagesYaml } from "../scripts/patch-pages.mjs";

const read = (rel) => readFile(join(REPO_ROOT, rel), "utf8");

test("the four watch workflows use GitHub alone: checkout, Node 22, no Cloudflare", async () => {
  const checks = [
    { file: ".github/workflows/watch-first-check.yml", trigger: "issues:", script: "node watch/github/scripts/first-check.mjs", heading: "### Website URL" },
    { file: ".github/workflows/watch-checks.yml", trigger: "schedule:", script: "node watch/github/scripts/check-now.mjs", cron: "*/5 * * * *" },
    { file: ".github/workflows/watch-pro.yml", trigger: "issues:", script: "node watch/github/scripts/claim-pro.mjs", heading: "### Stripe checkout session id" },
    { file: ".github/workflows/watch-pro-sync.yml", trigger: "schedule:", script: "node watch/github/scripts/sync-pro.mjs" },
  ];
  for (const entry of checks) {
    const text = await read(entry.file);
    assert.ok(text.includes(entry.trigger), `${entry.file} must have its trigger`);
    assert.ok(text.includes("actions/checkout@v4"), `${entry.file} must check out the repository`);
    assert.ok(text.includes("actions/setup-node@v4"), `${entry.file} must set up Node`);
    assert.ok(text.includes('node-version: "22"'), `${entry.file} must pin Node 22`);
    assert.ok(text.includes("permissions:"), `${entry.file} must declare permissions`);
    assert.ok(text.includes("contents: write"), `${entry.file} must be able to commit the data`);
    assert.ok(text.includes("group: watch-state"), `${entry.file} must serialize state changes`);
    assert.ok(text.includes(entry.script), `${entry.file} must run ${entry.script}`);
    assert.ok(text.includes("GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}"), `${entry.file} must use the built-in token`);
    if (entry.heading) assert.ok(text.includes(`contains(github.event.issue.body, '${entry.heading}')`), `${entry.file} must gate on its form heading`);
    if (entry.cron) assert.ok(text.includes(`cron: "${entry.cron}"`), `${entry.file} must use the 5-minute schedule`);
    assert.equal(/cloudflare|wrangler|workers\.dev/i.test(text), false, `${entry.file} must not mention Cloudflare`);
  }
  const pro = await read(".github/workflows/watch-pro.yml");
  assert.ok(pro.includes("STRIPE_SECRET_KEY: ${{ secrets.STRIPE_SECRET_KEY }}"));
  const sync = await read(".github/workflows/watch-pro-sync.yml");
  assert.ok(sync.includes("STRIPE_SECRET_KEY: ${{ secrets.STRIPE_SECRET_KEY }}"));
});

test("the two issue forms are the whole sign-up and Pro surface, with no email field", async () => {
  const check = await read(".github/ISSUE_TEMPLATE/watch-check.yml");
  assert.ok(check.includes("id: url"));
  assert.ok(check.includes("label: Website URL"));
  assert.ok(check.includes("id: name"));
  assert.ok(check.includes("label: Name (optional)"));
  assert.ok(check.includes('labels: ["watch-check"]'));
  assert.ok(check.includes('title: "[watch] "'));
  assert.ok(check.includes("GitHub account"));
  assert.ok(check.includes("public repository"));
  assert.equal(/^\s*id:\s*email\s*$/m.test(check), false);
  assert.equal(/\bemail\b/i.test(check), false, "sign-up must not ask for an email");

  const pro = await read(".github/ISSUE_TEMPLATE/watch-pro.yml");
  assert.ok(pro.includes("id: session"));
  assert.ok(pro.includes("label: Stripe checkout session id"));
  assert.ok(pro.includes('labels: ["watch-pro"]'));
  assert.ok(pro.includes("$9 per month"));
  assert.ok(pro.includes("This issue is public"));
  assert.equal(/^\s*id:\s*email\s*$/m.test(pro), false);
  assert.ok(pro.includes("No card data and no email is stored."));
  assert.equal(/email\s+(address|field|input)/i.test(pro), false, "the Pro form must not ask for an email");
});

test("the runtime has no Cloudflare dependency left in it", async () => {
  const roots = ["watch/github/src", "watch/github/scripts", "watch/github/data"];
  const files = [];
  const walk = async (rel) => {
    for (const entry of await readdir(join(REPO_ROOT, rel), { withFileTypes: true })) {
      const child = `${rel}/${entry.name}`;
      if (entry.isDirectory()) await walk(child);
      else files.push(child);
    }
  };
  for (const root of roots) await walk(root);
  assert.ok(files.length >= 15);
  for (const file of files) {
    const text = await read(file);
    assert.equal(/\bcloudflare\b/i.test(text), false, `${file} mentions Cloudflare`);
    assert.equal(/workers\.dev|wrangler|\bD1\b|KV namespace/i.test(text), false, `${file} depends on a Cloudflare service`);
  }
});

test("patch-pages adds exactly the watch build step and is idempotent", () => {
  const sample = [
    "name: pages",
    "",
    "on:",
    "  push:",
    "    branches: [main]",
    "    paths:",
    '      - "migrate/**"',
    '      - ".github/workflows/pages.yml"',
    "  workflow_dispatch:",
    "",
    "jobs:",
    "  build:",
    "    steps:",
    "      - name: Turn off Jekyll",
    "        run: touch public/.nojekyll",
    "",
    "      - uses: actions/configure-pages@v5",
    "",
    "      - uses: actions/upload-pages-artifact@v3",
    "        with:",
    "          path: public",
    "",
  ].join("\n");
  const first = patchPagesYaml(sample);
  assert.equal(first.ok, true);
  assert.equal(first.changed, true);
  assert.ok(first.text.includes('      - "watch/github/**"\n      - "migrate/**"'));
  assert.ok(first.text.includes("      - name: Build Codered Watch\n        run: node watch/github/scripts/build.mjs\n\n      - uses: actions/configure-pages@v5"));
  assert.ok(first.text.includes("      - uses: actions/upload-pages-artifact@v3"));
  assert.equal(first.text.includes("run: touch public/.nojekyll"), true, "nothing else is removed");
  const second = patchPagesYaml(first.text);
  assert.equal(second.ok, true);
  assert.equal(second.changed, false);
  assert.equal(second.text, first.text);
  const unrelated = patchPagesYaml("name: ci\non: push\njobs: {}\n");
  assert.equal(unrelated.ok, false);
  assert.equal(unrelated.changed, false);
});

test("the README names the Stripe ids, the price and the honest limits", async () => {
  const readme = await read("watch/github/README.md");
  assert.ok(readme.includes("price_1Ul4LWV05gWq3LvXb6zBzW5p"));
  assert.ok(readme.includes("https://buy.stripe.com/4gM3cy3zI9sk16p0Xu4ko1f"));
  assert.ok(readme.includes("$9"));
  assert.ok(readme.includes("900 cents"));
  assert.ok(readme.includes("STRIPE_SECRET_KEY"));
  assert.ok(readme.includes("patch-pages.mjs"));
  assert.ok(/honest limits/i.test(readme));
  assert.ok(readme.includes("https://codered-dot.github.io/income-engine/watch/"));
  assert.ok(readme.includes("node --test watch/github/test/*.test.mjs"));
  assert.ok(readme.includes("test-mode-proof.mjs"));
  assert.ok(/TEST MODE only/i.test(readme), "the README must mark the proof as test mode only");
  assert.equal(/buy Pro once|your own card/i.test(readme), false, "the README must not tell anyone to buy with a real card");
});
