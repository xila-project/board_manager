import assert from "node:assert/strict";
import test from "node:test";

import { formatDay, formatSize } from "../../src/format.ts";

test("a size and its unit stay on one line", () => {
  assert.equal(formatSize(82_432), "82\u00a0KB");
  assert.equal(formatSize(4_063_232), "4.1\u00a0MB");
});

test("a day does not depend on the time zone of the computer", () => {
  assert.equal(formatDay("2026-12-28"), "28 December 2026");
});
