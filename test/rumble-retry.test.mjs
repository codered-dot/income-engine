/**
 * A Rumble category-only failure happens after the file is already uploading.
 * The adapter must retry the dropdown in place and then stop; it must never
 * reload the page and upload the same file again. Browser-free.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  CATEGORY_ATTEMPTS,
  categoryNotSetError,
  categoryRetryPlan,
} from "../loop/browser/rumble.mjs";

test("a category-only failure retries in place, then stops without a second upload", () => {
  assert.equal(CATEGORY_ATTEMPTS, 3);
  assert.equal(categoryRetryPlan(1), "retry-in-place");
  assert.equal(categoryRetryPlan(2), "retry-in-place");
  assert.equal(categoryRetryPlan(3), "stop");
  assert.equal(categoryRetryPlan(4), "stop");

  const err = categoryNotSetError("clicked category \"Gaming\" but the dropdown now shows \"\"");
  assert.equal(err.name, "Stop");
  assert.equal(err.reason, "RUMBLE_CATEGORY_NOT_SET");
  assert.match(err.detail, /not restarted/);
});
