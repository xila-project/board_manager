import assert from "node:assert/strict";
import test from "node:test";

import { SIMULATED_CATALOG } from "../../src/board/simulated/catalog.ts";
import {
  findFault,
  necessaryStorage,
} from "../../src/board/simulated/limits.ts";

const settings = { timeZone: "UTC", timeServer: "pool.ntp.org", network: "" };

test("an installation needs storage for the archive and the application", () => {
  const [entry] = SIMULATED_CATALOG;
  assert.ok(entry);
  assert.equal(necessaryStorage({ ...entry, size: 105_472 }), 210_944);
});

test("a wrong server or a network name that is too long is a fault", () => {
  assert.equal(findFault(settings), undefined);
  assert.equal(findFault({ ...settings, timeServer: "10.0.0.1" }), undefined);
  for (const timeServer of ["", "a b", "-a", "a..b", "a".repeat(254)])
    assert.equal(findFault({ ...settings, timeServer }), "time-server");
  assert.equal(findFault({ ...settings, network: "é".repeat(16) }), undefined);
  assert.equal(findFault({ ...settings, network: "é".repeat(17) }), "network");
});
