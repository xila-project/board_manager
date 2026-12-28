import assert from "node:assert/strict";
import test from "node:test";

import {
  addressOf,
  addressOfBoard,
  FIRMWARE_ADDRESS,
  readRoute,
} from "../../src/route.ts";

test("an address selects a view of the demonstration", () => {
  assert.deepEqual(readRoute(addressOf("applications"), "complete"), {
    page: "demonstration",
    view: "applications",
  });
});

test("the address of the firmware shows the demonstration in a frame", () => {
  assert.deepEqual(readRoute(FIRMWARE_ADDRESS, "complete"), {
    page: "firmware",
  });
  assert.deepEqual(readRoute(addressOfBoard("nano-33-ble"), "complete"), {
    page: "firmware",
    board: "nano-33-ble",
  });
  assert.deepEqual(readRoute("#firmware/", "complete"), { page: "firmware" });
  assert.equal(readRoute(FIRMWARE_ADDRESS, "framed").page, "demonstration");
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
