import assert from "node:assert/strict";
import test from "node:test";

import { countChanges } from "../../src/board/state.ts";
import { SimulatedBoard } from "../../src/board/simulated/simulated_board.ts";

test("the board keeps the new settings and does not give the network back", async () => {
  const board = new SimulatedBoard(() => Promise.resolve());
  const before = await board.settings();
  const after = { ...before, timeZone: "Asia/Tokyo", network: "Garden" };
  assert.equal(countChanges(before, after), 2);
  await board.saveSettings(after, () => undefined);
  assert.deepEqual(await board.settings(), { ...after, network: "" });
});
