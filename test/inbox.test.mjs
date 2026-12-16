import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("../", import.meta.url).pathname.replace(/\/$/, "");
const PUB = join(ROOT, "public");
const built = existsSync(join(PUB, "inbox/index.html"));
const skip = !built && "run migrate/build.mjs first";

describe("the proposal inbox", () => {
  test("is static, reads today.json and shows each draft with a copy button", { skip }, async () => {
    const html = await readFile(join(PUB, "inbox/index.html"), "utf8");
    assert.ok(html.includes("data/proposals/today.json"), "inbox reads the committed proposals JSON");
    assert.match(html, /noindex/);
    assert.match(html, /DRAFT — YOU SEND IT/);
    assert.ok(html.includes("Copy proposal"), "inbox has a copy button");
    assert.ok(html.includes("Open job link"), "inbox links the job");
    assert.ok(html.includes("Daily digest"), "inbox has the daily digest at the top");
    assert.ok(html.includes("Jobs seen"), "digest shows jobs seen");
    assert.ok(html.includes("Drafts ready"), "digest shows drafts ready");
    assert.ok(html.includes("Waiting on me"), "digest shows how many drafts wait on the person");
    assert.ok(html.includes("Best draft:"), "digest names the single best draft");
    assert.ok(html.includes("Highest fit score"), "digest gives the reason the best draft was picked");
    assert.ok(html.indexOf("Daily digest") < html.indexOf("class=\"summary\""), "digest is above the rest of the page");
    assert.doesNotMatch(html, /method="post"/i);
    assert.doesNotMatch(html, /send proposal/i);
  });

  test("committed JSON carries source, title, link, price, full proposal and draft state", { skip }, async () => {
    const data = JSON.parse(await readFile(join(PUB, "data/proposals/today.json"), "utf8"));
    assert.equal(data.schema, "income-engine/proposals-v1");
    assert.equal(data.state, "draft_you_send");
    assert.ok(Array.isArray(data.drafts));
    assert.ok(Array.isArray(data.sources));
    assert.ok(data.digest, "committed JSON carries the digest");
    assert.ok(data.digest.date && data.digest.jobsSeen != null && data.digest.draftsReady != null && data.digest.waitingOnMe != null);
    assert.ok(data.digest.bestDraft && data.digest.bestDraftReason);
    assert.ok(data.outcomes, "committed JSON carries an outcome summary");
    assert.ok(data.outcomes.sent != null && data.outcomes.won != null && data.outcomes.lost != null && data.outcomes.winRate != null && data.outcomes.averagePrice != null);
    assert.ok(data.drafts.length >= 1);
    for (const d of data.drafts) {
      assert.ok(d.sourceName || d.source, "draft has a source");
      assert.ok(d.title, "draft has a title");
      assert.ok(/^https?:\/\//.test(d.url), "draft has a job link");
      assert.ok(d.price, "draft has a price");
      assert.ok(d.proposal && d.proposal.length > 70, "draft has full proposal text");
      assert.equal(d.state, "draft_you_send");
      assert.equal(d.liveSendAllowed, false);
      assert.equal(d.requiresHuman, true);
    }
  });
});
