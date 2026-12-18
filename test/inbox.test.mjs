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
    assert.match(html, /AUTONOMOUS SEND RAIL/);
    assert.match(html, /Only platform-confirmed sends are marked sent/);
    assert.match(html, /SENT — PLATFORM CONFIRMED/);
    assert.match(html, /REFUSED — NOT SENT/);
    assert.match(html, /Send funnel:/);
    assert.ok(html.includes("Copy proposal"), "inbox has a copy button");
    assert.ok(html.includes("Copy send-ready pack"), "inbox has a copy button for the send-ready pack");
    assert.ok(html.includes("SEND-READY PACK"), "inbox shows a plain-text send-ready pack per draft");
    assert.ok(html.includes("Source yield"), "inbox has the per-source yield table");
    assert.ok(html.includes("Dropped sources"), "inbox names dropped sources");
    assert.ok(html.includes("Dead sources"), "inbox names dead sources");
    assert.ok(html.includes("Last successful fetch"), "yield table shows last successful fetch time");
    assert.ok(html.includes("Open job link"), "inbox links the job");
    assert.ok(html.includes("Daily digest"), "inbox has the daily digest at the top");
    assert.ok(html.includes("Jobs seen"), "digest shows jobs seen");
    assert.ok(html.includes("Drafts ready"), "digest shows drafts ready");
    assert.ok(html.includes("Waiting on me"), "digest shows how many drafts wait on the person");
    assert.ok(html.includes("Best draft:"), "digest names the single best draft");
    assert.ok(html.includes("Highest fit score"), "digest gives the reason the best draft was picked");
    assert.ok(html.includes("Refusals by code"), "digest has the refusal breakdown table");
    const todayForChips = JSON.parse(await readFile(join(PUB, "data/proposals/today.json"), "utf8"));
    const hasAnyDraft = (Array.isArray(todayForChips.drafts) && todayForChips.drafts.length > 0) || (Array.isArray(todayForChips.manualQueue) && todayForChips.manualQueue.length > 0);
    if (hasAnyDraft) {
      assert.ok(html.includes("data-status-chip=\"new\"") || html.includes("data-status-chip=\"sent\""), "each draft card has a status chip");
    } else {
      assert.ok(html.includes("No drafts today."), "an empty inbox says no drafts today");
    }
    assert.ok(html.includes("Revenue won (EUR)"), "digest shows revenue won in euro");
    assert.ok(html.includes("Win rate"), "digest shows the win rate");
    assert.ok(html.includes("Top five fit-reject sub-reasons"), "digest shows top five fit-reject sub-reasons");
    assert.ok(html.includes("Sources with nothing usable"), "digest names sources with no usable drafts");
    assert.ok(html.includes("data/proposals/refusals.json"), "inbox links the refusal JSON");
    assert.ok(html.indexOf("Daily digest") < html.indexOf("class=\"summary\""), "digest is above the rest of the page");
    assert.doesNotMatch(html, /method="post"/i);
    assert.doesNotMatch(html, /send proposal/i);
  });

  test("committed JSON carries source, title, link, price, full proposal and draft state", { skip }, async () => {
    const data = JSON.parse(await readFile(join(PUB, "data/proposals/today.json"), "utf8"));
    assert.equal(data.schema, "income-engine/proposals-v1");
    assert.equal(data.state, "autonomous_send_rail");
    assert.ok(Array.isArray(data.drafts));
    assert.ok(Array.isArray(data.sources));
    assert.ok(data.digest, "committed JSON carries the digest");
    assert.ok(data.digest.date && data.digest.jobsSeen != null && data.digest.draftsReady != null && data.digest.waitingOnMe != null);
    if (data.drafts.length > 0) assert.ok(data.digest.bestDraft && data.digest.bestDraftReason);
    else assert.ok(typeof data.digest.bestDraftReason === "string" && data.digest.bestDraftReason.length > 0, "empty digest explains why no draft was picked");
    assert.ok(data.refusals && Array.isArray(data.refusals.codes), "committed JSON carries the refusal breakdown");
    assert.deepEqual(data.refusals.codes.map((row) => row.code), ["fit_reject", "below_floor", "too_old", "closed", "duplicate", "cap", "other"]);
    assert.ok(data.digest.refusals && Array.isArray(data.digest.refusals.topFitSubReasons));
    assert.ok(Array.isArray(data.digest.sourceTable) && data.digest.sourceTable.length === data.sources.length, "digest carries the per-source yield table");
    assert.ok(data.digest.sourceTable.every((row) => row.seen != null && row.fresh != null && row.eligible != null && row.drafted != null && row.refusedByCode != null && "lastFetchAt" in row && row.status));
    assert.ok(Array.isArray(data.digest.droppedSources), "digest lists dropped sources");
    assert.ok(Array.isArray(data.digest.deadSources), "digest lists dead sources");
    assert.ok(Array.isArray(data.digest.unavailableSources), "digest lists sources not added");
    const refusalFile = JSON.parse(await readFile(join(PUB, "data/proposals/refusals.json"), "utf8"));
    assert.equal(refusalFile.schema, "income-engine/refusals-v1");
    assert.ok(refusalFile.topFitSubReasons.length <= 5);
    assert.ok(refusalFile.sources.every((s) => s.refusedByCode && s.seen != null && s.eligible != null && s.drafts != null));
    assert.ok(data.outcomes, "committed JSON carries an outcome summary");
    assert.ok(data.outcomes.sent != null && data.outcomes.won != null && data.outcomes.lost != null && data.outcomes.winRate != null && data.outcomes.averagePrice != null);
    assert.ok(data.outcomes.new != null && data.outcomes.replied != null && data.outcomes.revenueWonEur != null, "outcomes cover new, replied and euro revenue");
    assert.ok(data.digest.sent != null && data.digest.replied != null && data.digest.won != null && data.digest.winRatePercent != null && data.digest.revenueWonEur != null, "digest carries conversion stats");
    for (const d of data.drafts) {
      assert.ok(d.sourceName || d.source, "draft has a source");
      assert.ok(d.title, "draft has a title");
      assert.ok(/^https?:\/\//.test(d.url), "draft has a job link");
      assert.ok(d.price, "draft has a price");
      assert.ok(d.proposal && d.proposal.length > 70, "draft has full proposal text");
      assert.ok(d.sendPack && d.sendPack.includes(d.proposal) && d.sendPack.includes(d.url) && d.sendPack.includes(d.price), "draft has a send-ready pack with proposal, URL and price");
      assert.ok(d.language === "en" || d.language === "de", "draft records its language");
      if (d.id === "D05") {
        assert.equal(d.sendDisposition, "sent_confirmed");
        assert.equal(d.sentRecord, "freelance/sent/2026-12-16-D05.json");
      } else {
        assert.ok(["draft_you_send", "ready_for_autonomous_send", "manual_send_required"].includes(d.state), `${d.id} state`);
      }
    }
  });
});
