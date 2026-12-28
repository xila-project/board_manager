import assert from "node:assert/strict";
import test from "node:test";

import { transferSeconds } from "../../src/board/transfer.ts";

test("the duration on a USB bridge follows the size", () => {
  assert.equal(transferSeconds(105_472, "bridge"), 18);
  assert.equal(transferSeconds(580_096, "bridge"), 99);
  assert.equal(transferSeconds(1, "bridge"), 1);
});

test("native USB has no known duration", () => {
  assert.equal(transferSeconds(105_472, "native"), undefined);
});
