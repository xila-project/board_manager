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

test("a problem never tells the user to install, which erases the files", () => {
  const { connection, firmware } = english;
  // The name of the view that has both ways and says what each one changes.
  const problems = JSON.stringify(connection).replaceAll(firmware.title, "");
  assert.doesNotMatch(problems, /\binstall\b/i);
  assert.match(firmware.update.notStarted.text, /Do not use Erase and install/);
  assert.match(firmware.update.notStarted.text, /as an update/);
});
