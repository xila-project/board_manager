import assert from "node:assert/strict";
import test from "node:test";

import { SimulatedBoard } from "../../src/board/simulated/simulated_board.ts";

test("a board keeps the settings that a change does not have", async () => {
  const board = new SimulatedBoard(() => Promise.resolve());
  const before = await board.settings();
  await board.changeSettings({ timeZone: "Asia/Tokyo" });
  assert.deepEqual(await board.settings(), {
    ...before,
    timeZone: "Asia/Tokyo",
  });
});
