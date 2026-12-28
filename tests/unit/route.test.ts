import assert from "node:assert/strict";
import test from "node:test";

import { addressOf, readRoute } from "../../src/route.ts";

test("an address selects a view of the demonstration", () => {
  assert.deepEqual(readRoute(addressOf("applications"), "complete"), {
    page: "demonstration",
    view: "applications",
  });
});

test("an unknown address shows the start view, or the demonstration in a frame", () => {
  for (const fragment of ["", "#", "#other", "#__proto__/board"]) {
    assert.deepEqual(readRoute(fragment, "complete"), { page: "start" });
    assert.deepEqual(readRoute(fragment, "framed"), {
      page: "demonstration",
      view: "board",
    });
  }
  assert.deepEqual(readRoute("#demonstration/other", "complete"), {
    page: "demonstration",
    view: "board",
  });
});
