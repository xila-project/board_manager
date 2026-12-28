import assert from "node:assert/strict";
import test from "node:test";

import { countChanges, findFault } from "../../src/board/session.ts";
import { SimulatedBoard } from "../../src/board/simulated/simulated_board.ts";

const settings = {
  timeZone: "UTC",
  timeServer: "pool.ntp.org",
  network: "",
};

test("a wrong server or a network name that is too long is a fault", () => {
  assert.equal(findFault(settings), undefined);
  assert.equal(findFault({ ...settings, timeServer: "10.0.0.1" }), undefined);
  for (const timeServer of ["", "a b", "-a", "a..b", "a".repeat(254)])
    assert.equal(findFault({ ...settings, timeServer }), "time-server");
  assert.equal(findFault({ ...settings, network: "é".repeat(16) }), undefined);
  assert.equal(findFault({ ...settings, network: "é".repeat(17) }), "network");
});

test("the board keeps the new settings and does not give the network back", async () => {
  const board = new SimulatedBoard(() => Promise.resolve());
  const before = await board.settings();
  const after = { ...before, timeZone: "Asia/Tokyo", network: "Garden" };
  assert.equal(countChanges(before, after), 2);
  await board.saveSettings(after, () => undefined);
  assert.deepEqual(await board.settings(), { ...after, network: "" });
});
