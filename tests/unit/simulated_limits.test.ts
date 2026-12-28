import assert from "node:assert/strict";
import test from "node:test";

import { SIMULATED_CATALOG } from "../../src/board/simulated/catalog.ts";
import { estimate, findFault } from "../../src/board/simulated/limits.ts";

const settings = { timeZone: "UTC", timeServer: "pool.ntp.org", network: "" };

test("the estimate of an installation follows the size", () => {
  const [entry] = SIMULATED_CATALOG;
  assert.ok(entry);
  assert.deepEqual(estimate({ ...entry, size: 105_472 }), {
    storage: 210_944,
    seconds: 18,
  });
  assert.equal(estimate({ ...entry, size: 1 }).seconds, 1);
});

test("a wrong server or a network name that is too long is a fault", () => {
  assert.equal(findFault(settings), undefined);
  assert.equal(findFault({ ...settings, timeServer: "10.0.0.1" }), undefined);
  for (const timeServer of ["", "a b", "-a", "a..b", "a".repeat(254)])
    assert.equal(findFault({ ...settings, timeServer }), "time-server");
  assert.equal(findFault({ ...settings, network: "é".repeat(16) }), undefined);
  assert.equal(findFault({ ...settings, network: "é".repeat(17) }), "network");
});
