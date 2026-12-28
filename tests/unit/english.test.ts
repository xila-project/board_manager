import assert from "node:assert/strict";
import test from "node:test";

import { english } from "../../src/locales/english.ts";

/** Each text without a value in it. */
const TEXTS = JSON.stringify([
  english.unsupported,
  english.firmware,
  english.connection,
]);

test("the page says only sign in, and gives no path of the board", () => {
  assert.match(TEXTS, /Sign in/);
  assert.doesNotMatch(TEXTS, /\blog(ged)? (in|out)\b/i);
  assert.doesNotMatch(TEXTS, /\/configuration\//);
});
