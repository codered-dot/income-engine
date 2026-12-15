/**
 * Every future stream description ends with one plain line for our own entry
 * page. No tracking, no promise, no invented number. Browser-free.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  START_LINE,
  buildSeoMeta,
  checkSeoMeta,
} from "../stream/seo.mjs";

const clips = [{ creator: "icebergdoto" }, { creator: "ramzes" }];
const meta = buildSeoMeta({
  game: "Dota 2",
  viewers: 50742,
  steam: { rank: 2, last_week_rank: 2 },
  checkedAt: "2026-12-15T12:10:34.652Z",
  clips,
});

test("every future description ends with the one plain entry-page line", () => {
  assert.ok(meta.description.endsWith(START_LINE));
  assert.equal((meta.description.match(/Start here:/g) || []).length, 1);
  assert.equal(
    START_LINE,
    "Start here: https://codered-dot.github.io/income-engine/start/ (German: https://codered-dot.github.io/income-engine/start/de/)",
  );
  assert.ok(!/[?&](utm_|ref=)/i.test(START_LINE), "no tracking parameter");
  assert.ok(!/\b(subscribe|guarantee|promise|views?)\b/i.test(START_LINE), "no promise or number");
});

test("the metadata gate refuses a description without the line", () => {
  const good = checkSeoMeta({ ...meta, game: "Dota 2", streamers: ["icebergdoto", "ramzes"] });
  assert.equal(good.ok, true, good.failures.join("; "));

  const bad = {
    ...meta,
    description: meta.description.replace(START_LINE, "").trim(),
  };
  const result = checkSeoMeta({ ...bad, game: "Dota 2", streamers: ["icebergdoto", "ramzes"] });
  assert.equal(result.ok, false);
  assert.ok(result.failures.some((failure) => /entry-page line/.test(failure)));
});
