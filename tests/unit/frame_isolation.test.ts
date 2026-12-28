import assert from "node:assert/strict";
import test from "node:test";

import {
  FRAMED_ENTRY,
  reachableSerialModules,
  type BuiltChunk,
} from "../../configuration/frame_isolation.ts";

const chunks = (shared: readonly string[]): Map<string, BuiltChunk> =>
  new Map([
    [
      "framed.js",
      { modules: [`/page${FRAMED_ENTRY}`], imports: ["shared.js"] },
    ],
    ["shared.js", { modules: ["/page/src/application.tsx"], imports: shared }],
    ["serial.js", { modules: ["/page/src/serial/support.ts"], imports: [] }],
  ]);

test("a frame without a path to serial code passes", () => {
  assert.deepEqual(reachableSerialModules(chunks([]), FRAMED_ENTRY), []);
});

test("an import through another file is found, also in a circle", () => {
  assert.deepEqual(
    reachableSerialModules(chunks(["framed.js", "serial.js"]), FRAMED_ENTRY),
    ["/page/src/serial/support.ts"],
  );
});

test("a build without the entry of the frame fails", () => {
  assert.throws(() => reachableSerialModules(new Map(), FRAMED_ENTRY));
});
