import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, loadGoldenPack, loadJson, runGateCli } from '../../lib/fixtures.mjs';
import { evaluate } from '../scripts/gate.mjs';

const pack = loadGoldenPack();
const NOW = pack.nowIso;
const BASE_OUTBOUND = pack.skills['platform-and-gig-offer-packaging'];
const OFFER_BOOK = loadJson('platform-and-gig-offer-packaging/references/offer-book.json');

test('golden outbound proposal packaging passes via evaluate and CLI', () => {
  const res = evaluate(clone(BASE_OUTBOUND), { now: NOW });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  const cli = runGateCli('platform-and-gig-offer-packaging', clone(BASE_OUTBOUND), NOW);
  assert.equal(cli.status, 0);
});

test('golden inbound 3-tier Agent-Proof Sheet Fiverr offer passes cleanly', () => {
  const inbound = {
    mode: 'inbound_offer',
    offerId: 'agent_proof_sheet',
    platform: 'fiverr',
    ...clone(OFFER_BOOK.offers.agent_proof_sheet)
  };
  const res = evaluate(inbound, { now: NOW });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
});

test('missing fields fail closed via CLI', () => {
  const cli = runGateCli('platform-and-gig-offer-packaging', {}, NOW);
  assert.equal(cli.status, 1);
  assert.equal(cli.result.ok, false);
});

test('outbound > 260 words or > 3 lines per paragraph fails closed', () => {
  const tooLong = clone(BASE_OUTBOUND);
  tooLong.draftText += ' word'.repeat(200);
  assert.ok(evaluate(tooLong, { now: NOW }).errors.some((e) => e.code === 'PROPOSAL_TOO_LONG'));

  const fourLines = clone(BASE_OUTBOUND);
  fourLines.draftText = 'Line one.\nLine two.\nLine three.\nLine four breaks rule.\n\n' + 'extra word '.repeat(55);
  assert.ok(evaluate(fourLines, { now: NOW }).errors.some((e) => e.code === 'PARAGRAPH_TOO_LONG'));
});

test('outbound multi-tier price dump or Stripe checkout link fails closed', () => {
  const multi = clone(BASE_OUTBOUND);
  multi.draftText = 'Fixed prices: €290 Rescue, €690 Core, €1,290 Back Office. ' + 'detail '.repeat(55);
  assert.ok(evaluate(multi, { now: NOW }).errors.some((e) => e.code === 'MULTI_TIER_DUMP_IN_OUTBOUND'));

  const stripe = clone(BASE_OUTBOUND);
  stripe.draftText += ' https://buy.stripe.com/7sY5kGdaigUM4iBcGc4ko1l';
  assert.ok(evaluate(stripe, { now: NOW }).errors.some((e) => e.code === 'CHECKOUT_LINK_IN_PROPOSAL'));
});

test('outbound markdown bold / HTML formatting fails closed', () => {
  const md = clone(BASE_OUTBOUND);
  md.draftText = '**Bold header** breaks plain text formatting.\n\n' + md.draftText;
  assert.ok(evaluate(md, { now: NOW }).errors.some((e) => e.code === 'DISALLOWED_MARKDOWN_OR_HTML'));
});

test('inbound Fiverr gig < $150 or inconsistent Core revision cap (1 instead of 2) rejects', () => {
  const badRev = {
    mode: 'inbound_offer',
    offerId: 'agent_proof_sheet',
    platform: 'fiverr',
    ...clone(OFFER_BOOK.offers.agent_proof_sheet)
  };
  badRev.tiers[1].revisionsIncluded = 1;
  assert.ok(evaluate(badRev, { now: NOW }).errors.some((e) => e.code === 'INVALID_REVISION_CAP'));

  const badPrice = {
    mode: 'inbound_offer',
    offerId: 'custom_check',
    platform: 'fiverr',
    ...clone(OFFER_BOOK.offers.ai_readiness_geo)
  };
  badPrice.tiers[0].fiverrUsdCents = 12000;
  assert.ok(evaluate(badPrice, { now: NOW }).errors.some((e) => e.code === 'FIVERR_BELOW_150_MIN_LISTED'));
});
