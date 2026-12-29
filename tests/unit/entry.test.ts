import assert from "node:assert/strict";
import test from "node:test";

import { modeOf, type Surroundings } from "../../src/entry.ts";

const WEBSITE = "https://www.xila.dev";

/** A page in a frame with these ancestors. */
const framed = (
  ancestorOrigins?: Readonly<ArrayLike<string>>,
  origin = "https://board.xila.dev",
): Surroundings => ({
  top: "website",
  self: "frame",
  origin,
  location: ancestorOrigins ? { ancestorOrigins } : {},
});

test("a page without a frame is complete", () => {
  assert.equal(modeOf({ ...framed([]), top: "frame" }), "complete");
});

test("only a frame directly in the website gets the complete page", () => {
  assert.equal(modeOf(framed([WEBSITE])), "embedded");
  for (const ancestors of [
    undefined,
    [],
    ["null"],
    ["http://www.xila.dev"],
    ["https://xila.dev"],
    ["https://board.xila.dev"],
    ["https://www.xila.dev:8443"],
    ["https://www.xila.dev.example"],
    [WEBSITE, WEBSITE],
    [WEBSITE, "https://other.example"],
    ["https://other.example", WEBSITE],
  ])
    assert.equal(modeOf(framed(ancestors)), "framed", String(ancestors));
});

test("a frame with a sandbox that removes the origin gets the demonstration", () => {
  assert.equal(modeOf(framed([WEBSITE], "null")), "framed");
});
