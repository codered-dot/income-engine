import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, statSync } from "node:fs";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import vm from "node:vm";
import { freshScript, startScript, welcomeScript } from "../src/client-fresh.mjs";
import { buildSite, badgeSvg } from "../src/render.mjs";
import { DATA_DIR } from "../src/store.mjs";

const NOW = 1_800_000_000_000;
const MIN = 60_000;
const DAY = 86_400_000;
const config = JSON.parse(await readFile(join(DATA_DIR, "config.json"), "utf8"));
const SITE = config.site_url;
const EXAMPLE_ID = config.example_monitor;
const FRESH_ID = "fresh-test-aaaaaaaa";
const NEVER_ID = "never-test-bbbbbbbb";

function fixture(overrides = {}) {
  const monitors = {
    schema: 1,
    monitors: [
      { id: EXAMPLE_ID, owner: "codered-dot", issue: null, name: "Example Domain", url: "https://example.com/", created_at: NOW - 10 * DAY },
      { id: FRESH_ID, owner: "freshuser", issue: 11, name: "Fresh Site", url: "https://fresh.test/", created_at: NOW - DAY },
      { id: NEVER_ID, owner: "newuser", issue: 12, name: "New Site", url: "https://new.test/", created_at: NOW - MIN },
    ],
  };
  const checks = {
    [EXAMPLE_ID]: {
      state: "up",
      checked_at: NOW - 5 * MIN,
      ok_at: NOW - 5 * MIN,
      status_code: 200,
      latency_ms: 123,
      tls_days_left: 60,
      title: "Example Domain",
      final_url: "https://example.com/",
      summary: "HTTP 200 in 123 ms, TLS certificate valid for 60 more days",
      error: null,
      down_since: null,
      history: [[NOW - 5 * MIN, 1, 200, 123]],
    },
    [FRESH_ID]: {
      state: "up",
      checked_at: NOW - MIN,
      ok_at: NOW - MIN,
      status_code: 200,
      latency_ms: 88,
      tls_days_left: 20,
      title: "Fresh Site",
      final_url: "https://fresh.test/",
      summary: "HTTP 200 in 88 ms, TLS certificate valid for 20 more days",
      error: null,
      down_since: null,
      history: [[NOW - MIN, 1, 200, 88], [NOW - 16 * MIN, 1, 200, 91]],
    },
  };
  const status = {
    schema: 1,
    last_pages_at: NOW - 10 * MIN,
    last_run: { at: NOW - 2 * MIN, ok: true, kind: "scheduled", checked: 2, error: null },
    checks,
  };
  const pro = { schema: 1, grants: [] };
  return { config, monitors, status, pro, ...overrides };
}

async function build(data, now = NOW) {
  const out = await mkdtemp(join(tmpdir(), "watch-build-"));
  const result = await buildSite({ data, now, outDir: out });
  const read = async (rel) => readFile(join(out, rel), "utf8");
  return { out, result, read };
}

function listHtml(dir) {
  const found = [];
  const walk = (at) => {
    for (const name of readdirSync(at)) {
      const full = join(at, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (name.endsWith(".html")) found.push(full);
    }
  };
  walk(dir);
  return found;
}

test("the landing page has one sentence, the real example, free limits, one price and a start button", async () => {
  const { read } = await build(fixture());
  const html = await read("index.html");

  assert.ok(html.includes("Codered Watch checks your website on a schedule and shows the real result, with its time, on a public page you can share."));
  assert.ok(html.includes("Know when your site goes down."));
  assert.ok(html.includes("Start free in under a minute"));
  assert.ok(html.includes("https://github.com/codered-dot/income-engine/issues/new?template=watch-check.yml"));
  assert.ok(html.includes("Check my site free on GitHub"));
  assert.ok(html.includes("you need a free GitHub account"));
  assert.ok(html.includes("your first result".replace("your first", "your issue")) || html.includes("replies on your issue with the real result"));

  // The example is the real committed check, with its measurements and time.
  assert.ok(html.includes("A real check, from this repository"));
  assert.ok(html.includes("HTTP 200 in 123 ms, TLS certificate valid for 60 more days"));
  assert.ok(html.includes("Example Domain"));
  assert.ok(html.includes("2027-01-15 07:55 UTC"));
  assert.ok(html.includes(`status/${EXAMPLE_ID}/`));
  assert.equal(html.includes("No real check is recorded yet"), false);

  // Free limits and the one Pro price.
  assert.ok(html.includes("5 monitors"));
  assert.ok(html.includes("15 min"));
  assert.ok(html.includes("7 days"));
  assert.ok(html.includes("$9 per month"));
  assert.ok(html.includes("50 monitors"));
  assert.ok(html.includes("comment on your GitHub issue"));
  assert.ok(html.includes(`href="${config.stripe.pro_payment_link_url}"`));
  assert.ok(html.includes("Buy Pro — $9 per month"));
  assert.ok(html.includes("Start free"));
  assert.ok(html.includes("No uptime guarantee and no SLA"));

  // Honest about how sign-up works and where the data lives.
  assert.ok(html.includes("public repository"));
  assert.ok(html.includes("There is no server and no database"));

  // No invented social proof, no fake uptime, nothing from Cloudflare.
  for (const banned of ["trusted by", "Trusted by", "testimonial", "99.9", "99,9", "Cloudflare", "cloudflare", "workers.dev", "wrangler", "<blockquote", "★★★★★"]) {
    assert.equal(html.includes(banned), false, `landing page must not contain "${banned}"`);
  }
  assert.equal(/href="\//.test(html), false, "no root-absolute links: the site lives under /watch/");
  assert.ok(html.includes('src="./assets/start.js"'));
  assert.ok(html.includes('src="./assets/fresh.js"'));
});

test("the German landing page is German and keeps the same numbers", async () => {
  const { read } = await build(fixture());
  const html = await read("de/index.html");
  assert.ok(html.includes("Erfahre, wenn deine Website ausfällt."));
  assert.ok(html.includes("Kostenlos starten in unter einer Minute"));
  assert.ok(html.includes("9 $ pro Monat"));
  assert.ok(html.includes("50") && html.includes("5"));
  assert.ok(html.includes("Meldungen"));
  assert.ok(html.includes("Keine Cookies"));
  assert.ok(html.includes('href="../pricing/"'));
  assert.ok(html.includes('hreflang="en"'));
  assert.equal(html.includes("Trusted"), false);
});

test("pricing exists in English and German with one price and the Stripe link", async () => {
  const { read } = await build(fixture());
  const en = await read("pricing/index.html");
  assert.ok(en.includes("One price. Two plans."));
  assert.ok(en.includes("$9 per month"));
  assert.ok(en.includes("Buy Pro — $9 per month"));
  assert.ok(en.includes(`href="${config.stripe.pro_payment_link_url}"`));
  assert.ok(en.includes("50 monitors"));
  assert.ok(en.includes("comment on your GitHub issue"));
  assert.ok(en.includes("How Pro turns on without a server"));
  assert.ok(en.includes("GitHub Actions starts scheduled runs at most every 5 minutes"));
  assert.ok(en.includes('href="../de/pricing/"'));
  assert.equal(/href="\//.test(en), false);

  const de = await read("de/pricing/index.html");
  assert.ok(de.includes("Ein Preis. Zwei Tarife."));
  assert.ok(de.includes("9 $ pro Monat"));
  assert.ok(de.includes("Pro kaufen – 9 $ pro Monat"));
  assert.ok(de.includes(`href="${config.stripe.pro_payment_link_url}"`));
  assert.ok(de.includes("So wird Pro ohne Server aktiv"));
  assert.ok(de.includes('href="../../pricing/"'));
  assert.equal(/href="\//.test(de), false);

  // A price change must reach every page from the plan table.
  const custom = fixture({ config: { ...config, stripe: { ...config.stripe, pro_payment_link_url: "" } } });
  const builtCustom = await build(custom);
  const noLink = await builtCustom.read("pricing/index.html");
  assert.equal(noLink.includes("buy.stripe.com"), false);
  assert.ok(noLink.includes("The Pro checkout link is not set yet."));
});

test("a fresh status page shows the result with its time, badge, history and embed code", async () => {
  const { read } = await build(fixture());
  const html = await read(`status/${FRESH_ID}/index.html`);
  assert.ok(html.includes("<h1>Fresh Site</h1>"));
  assert.ok(html.includes('id="state-pill"'));
  assert.ok(html.includes(">Up</span>"));
  assert.ok(html.includes("HTTP 200 in 88 ms"));
  assert.ok(html.includes("data-checked-at="));
  assert.equal(html.includes('id="fresh-banner"'), false, "no stale banner on a fresh result");
  assert.ok(html.includes('id="stale-now" hidden'));
  assert.ok(html.includes("2 checks recorded since"));
  assert.ok(html.includes("2 passed, 0 failed (100%)"));
  assert.ok(html.includes(`https://codered-dot.github.io/income-engine/watch/status/${FRESH_ID}/badge.svg`));
  assert.ok(html.includes("Put this status on your own site"));
  assert.ok(html.includes('src="../../assets/fresh.js"'));
  assert.ok(html.includes('href="../../pricing/"'));
  assert.equal(/href="\//.test(html), false);

  const json = JSON.parse(await read(`status/${FRESH_ID}/index.json`));
  assert.equal(json.fresh, true);
  assert.equal(json.fresh_reason, "ok");
  assert.equal(json.state, "up");
  assert.equal(json.status_code, 200);
  assert.equal(json.page, `${SITE}status/${FRESH_ID}/`);

  const badge = await read(`status/${FRESH_ID}/badge.svg`);
  assert.ok(badge.startsWith("<svg"));
  assert.ok(badge.includes(">up</text>"));
  assert.ok(badge.includes(`Fresh Site: up (checked 2027-01-15 07:59 UTC)`));

  const never = await read(`status/${NEVER_ID}/index.html`);
  assert.ok(never.includes("No check has run for this monitor yet"));
  assert.ok(never.includes(">Waiting</span>"));
  assert.equal(never.includes("data-checked-at="), false);
  assert.equal(never.includes("assets/fresh.js"), false);
  const neverJson = JSON.parse(await read(`status/${NEVER_ID}/index.json`));
  assert.equal(neverJson.fresh, false);
  assert.equal(neverJson.fresh_reason, "never");
  const neverBadge = await read(`status/${NEVER_ID}/badge.svg`);
  assert.ok(neverBadge.includes(">waiting</text>"));
});

test("after a failed run every page says stale and no badge says up", async () => {
  const base = fixture();
  const failed = fixture({
    status: {
      ...base.status,
      last_run: { at: NOW - 30_000, ok: false, kind: "scheduled", checked: 0, error: "simulated runner failure" },
    },
  });
  const { read } = await build(failed);
  const status = await read(`status/${FRESH_ID}/index.html`);
  assert.ok(status.includes('id="fresh-banner"'));
  assert.ok(status.includes("The last scheduled run failed at 2027-01-15 07:59 UTC (simulated runner failure)."));
  assert.ok(status.includes("is not fresh"));
  assert.ok(status.includes(">Stale</span>"));
  assert.equal(status.includes(">Up</span>"), false);
  const json = JSON.parse(await read(`status/${FRESH_ID}/index.json`));
  assert.equal(json.fresh, false);
  assert.equal(json.fresh_reason, "run_failed");
  const badge = await read(`status/${FRESH_ID}/badge.svg`);
  assert.ok(badge.includes(">stale</text>"));
  assert.equal(badge.includes(">up</text>"), false);

  const landing = await read("index.html");
  assert.ok(landing.includes('id="fresh-banner"'));
  assert.ok(landing.includes("The last scheduled run failed at"));
  assert.ok(landing.includes(">Stale</span>"));
  assert.equal(landing.includes(">Up</span>"), false);

  const exampleBadge = await read(`status/${EXAMPLE_ID}/badge.svg`);
  assert.ok(exampleBadge.includes(">stale</text>"));
});

test("a snapshot that stopped updating is stale at build time and says which time it is from", async () => {
  const { read } = await build(fixture(), NOW + 3 * 3_600_000);
  const status = await read(`status/${FRESH_ID}/index.html`);
  assert.ok(status.includes('id="fresh-banner"'));
  assert.ok(status.includes("a run should have reported by now, so this result is not fresh"));
  assert.ok(status.includes(">Stale</span>"));
  assert.ok(status.includes("2027-01-15 07:59 UTC"), "the absolute time is still shown");
  const json = JSON.parse(await read(`status/${FRESH_ID}/index.json`));
  assert.equal(json.fresh, false);
  assert.equal(json.fresh_reason, "late");
  const badge = await read(`status/${FRESH_ID}/badge.svg`);
  assert.ok(badge.includes(">stale</text>"));
});

test("an empty example is stated plainly, never faked", async () => {
  const empty = fixture({ monitors: { schema: 1, monitors: [] }, status: { schema: 1, last_run: null, last_pages_at: 0, checks: {} } });
  const { read } = await build(empty);
  const landing = await read("index.html");
  assert.ok(landing.includes("No real check is recorded yet"));
  assert.ok(landing.includes("This page never shows a made-up example."));
  assert.equal(landing.includes("data-checked-at="), false);
});

test("welcome, privacy and terms carry no card data and explain the claim step", async () => {
  const { read } = await build(fixture());
  const welcome = await read("welcome/index.html");
  assert.ok(welcome.includes("Payment received. One more step."));
  assert.ok(welcome.includes("https://github.com/codered-dot/income-engine/issues/new?template=watch-pro.yml"));
  assert.ok(welcome.includes('id="session-input"'));
  assert.ok(welcome.includes('id="claim-link"'));
  assert.ok(welcome.includes("static file"));
  assert.ok(welcome.includes('src="../assets/welcome.js"'));
  assert.ok(welcome.includes('name="robots" content="noindex"'));

  const welcomeDe = await read("de/welcome/index.html");
  assert.ok(welcomeDe.includes("Zahlung erhalten. Ein Schritt fehlt noch."));
  assert.ok(welcomeDe.includes("template=watch-pro.yml"));

  const privacy = await read("privacy/index.html");
  assert.ok(privacy.includes("Cookies and tracking"));
  assert.ok(privacy.includes("None."));
  assert.ok(privacy.includes("your password (you never create one)"));
  assert.ok(privacy.includes("watch/github/data"));

  const terms = await read("terms/index.html");
  assert.ok(terms.includes("$9 per month"));
  assert.ok(terms.includes("no uptime guarantee and no SLA"));
});

test("every relative link in the built site resolves to a file in the build", async () => {
  const { out } = await build(fixture());
  const files = listHtml(out);
  assert.ok(files.length >= 8);
  const problems = [];
  for (const file of files) {
    const html = await readFile(file, "utf8");
    const re = /(?:href|src)="([^"]+)"/g;
    let match;
    while ((match = re.exec(html))) {
      const link = match[1];
      if (/^(https?:|mailto:|data:|#)/.test(link)) continue;
      if (link.includes("&amp;")) continue;
      const clean = link.split("#")[0].split("?")[0];
      if (!clean) continue;
      let target = resolve(dirname(file), clean);
      if (clean.endsWith("/")) target = join(target, "index.html");
      if (existsSync(target)) continue;
      if (existsSync(join(target, "index.html"))) continue;
      problems.push(`${file.replace(out, "")}: ${link}`);
    }
  }
  assert.deepEqual(problems, []);
});

test("badgeSvg draws the honest state and nothing else", () => {
  const up = badgeSvg({ label: "Shop", state: "up", title: "Shop: up" });
  assert.ok(up.includes(">up</text>"));
  assert.ok(up.includes("<title>Shop: up</title>"));
  const stale = badgeSvg({ label: "Shop", state: "stale" });
  assert.ok(stale.includes(">stale</text>"));
  assert.equal(stale.includes(">up</text>"), false);
  const unknown = badgeSvg({ label: "Shop", state: "weird" });
  assert.ok(unknown.includes(">waiting</text>"));
});

test("fresh.js turns an old result stale in the browser and leaves a fresh one alone", () => {
  function run(now, attrs, timeStamps = []) {
    const span = { textContent: "" };
    const banner = {
      hidden: true,
      textContent: "",
      attrs: { hidden: "" },
      querySelector(sel) {
        return sel === "[data-stale-text]" ? span : null;
      },
      removeAttribute(name) {
        delete this.attrs[name];
      },
    };
    const pill = { className: "pill up", textContent: "Up" };
    const htmlEl = {
      attrs: {},
      setAttribute(name, value) {
        this.attrs[name] = value;
      },
    };
    const times = timeStamps.map((ts) => ({
      textContent: "",
      getAttribute: (name) => (name === "data-ts" ? String(ts) : null),
    }));
    const document = {
      body: { getAttribute: (name) => (name in attrs ? String(attrs[name]) : null) },
      documentElement: htmlEl,
      querySelectorAll: (sel) => (sel === "time[data-ts]" ? times : []),
      getElementById: (id) => (id === "stale-now" ? banner : id === "state-pill" ? pill : null),
    };
    class FakeDate extends Date {
      static now() {
        return now;
      }
      constructor(...args) {
        super(...(args.length ? args : [now]));
      }
    }
    vm.runInNewContext(freshScript, { document, Date: FakeDate, Number, Math, Boolean, String });
    return { banner, span, pill, htmlEl, times };
  }

  const now = 1_800_000_000_000;
  const freshView = run(
    now,
    {
      "data-checked-at": now - 5 * MIN,
      "data-stale-after": 30 * MIN,
      "data-run-at": now - 2 * MIN,
      "data-run-ok": "1",
      "data-run-stale-after": 45 * MIN,
    },
    [now - 5 * MIN],
  );
  assert.equal(freshView.htmlEl.attrs["data-stale"], undefined);
  assert.equal(freshView.banner.hidden, true);
  assert.equal(freshView.pill.className, "pill up");
  assert.ok(freshView.times[0].textContent.includes("UTC"));
  assert.ok(freshView.times[0].textContent.includes("ago"));

  const late = run(now, {
    "data-checked-at": now - 60 * MIN,
    "data-stale-after": 30 * MIN,
    "data-run-at": now - 2 * MIN,
    "data-run-ok": "1",
    "data-run-stale-after": 45 * MIN,
  });
  assert.equal(late.htmlEl.attrs["data-stale"], "1");
  assert.equal(late.banner.hidden, false);
  assert.ok(late.span.textContent.includes("This result is old."));
  assert.ok(late.span.textContent.includes("This page does not show it as fresh."));
  assert.equal(late.pill.className, "pill stale");
  assert.equal(late.pill.textContent, "Stale");

  const failed = run(now, {
    "data-checked-at": now - 5 * MIN,
    "data-stale-after": 30 * MIN,
    "data-run-at": now - MIN,
    "data-run-ok": "0",
    "data-run-stale-after": 45 * MIN,
  });
  assert.equal(failed.banner.hidden, false);
  assert.ok(failed.span.textContent.includes("The last scheduled check failed at"));
  assert.equal(failed.pill.textContent, "Stale");

  const silent = run(now, {
    "data-checked-at": now - 5 * MIN,
    "data-stale-after": 30 * MIN,
    "data-run-at": now - 60 * MIN,
    "data-run-ok": "1",
    "data-run-stale-after": 45 * MIN,
  });
  assert.ok(silent.span.textContent.includes("The scheduled runner has not reported since"));
  assert.equal(silent.pill.textContent, "Stale");
});

test("start.js puts the typed URL into the GitHub issue-form link", () => {
  const input = {
    value: "",
    handlers: {},
    addEventListener(type, fn) {
      this.handlers[type] = fn;
    },
  };
  const base = "https://github.com/codered-dot/income-engine/issues/new?template=watch-check.yml";
  const link = {
    href: "",
    getAttribute: (name) => (name === "href" ? base : null),
    clicked: 0,
    click() {
      this.clicked += 1;
    },
  };
  const document = {
    getElementById: (id) => (id === "watch-url" ? input : id === "watch-start" ? link : null),
  };
  vm.runInNewContext(startScript, { document });
  input.value = "example.com";
  input.handlers.input();
  assert.equal(link.href, `${base}&url=${encodeURIComponent("https://example.com")}`);
  input.value = "https://shop.test/a?b=1";
  input.handlers.change();
  assert.equal(link.href, `${base}&url=${encodeURIComponent("https://shop.test/a?b=1")}`);
  input.value = "";
  input.handlers.input();
  assert.equal(link.href, base);
  input.value = "example.com";
  input.handlers.keydown({ key: "Enter", preventDefault() {} });
  assert.equal(link.clicked, 1);
});

test("welcome.js fills the claim form link from the Stripe session id", () => {
  const input = {
    value: "",
    handlers: {},
    addEventListener(type, fn) {
      this.handlers[type] = fn;
    },
  };
  const base = "https://github.com/codered-dot/income-engine/issues/new?template=watch-pro.yml";
  const link = {
    href: "",
    getAttribute: (name) => (name === "href" ? base : null),
  };
  const shown = { textContent: "" };
  const missing = { hidden: false };
  const document = {
    getElementById: (id) =>
      id === "session-input" ? input : id === "claim-link" ? link : id === "session-id" ? shown : id === "no-session" ? missing : null,
  };
  const window = { location: { search: "?session_id=cs_live_abc1234567890" } };
  vm.runInNewContext(welcomeScript, { document, window, URLSearchParams });
  assert.equal(input.value, "cs_live_abc1234567890");
  assert.equal(link.href, `${base}&session=cs_live_abc1234567890`);
  assert.equal(missing.hidden, true);
  assert.equal(shown.textContent, "cs_live_abc1234567890");
  input.value = "";
  input.handlers.input();
  assert.equal(link.href, base);
  assert.equal(missing.hidden, false);
});
