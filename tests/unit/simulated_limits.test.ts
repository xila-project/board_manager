import assert from "node:assert/strict";
import test from "node:test";

import { BoardError } from "../../src/board/board.ts";
import { SIMULATED_CATALOG } from "../../src/board/simulated/catalog.ts";
import {
  checkNetwork,
  checkSettings,
  necessaryStorage,
} from "../../src/board/simulated/limits.ts";

const failsWith = (kind: string) => (error: unknown) =>
  error instanceof BoardError && error.kind === kind;

test("an installation needs storage for the archive and the application", () => {
  const [entry] = SIMULATED_CATALOG;
  assert.ok(entry);
  assert.equal(necessaryStorage({ ...entry, size: 105_472 }), 210_944);
});

test("the simulated board refuses the values that a board refuses", () => {
  checkSettings({ timeServers: ["10.0.0.1", "pool.ntp.org"], hostName: "a-1" });
  for (const name of ["", "a b", "-a", "a..b", "a".repeat(254)])
    assert.throws(
      () => checkSettings({ timeServers: [name] }),
      failsWith("invalid-time-servers"),
    );
  assert.throws(
    () => checkSettings({ hostName: "a.b" }),
    failsWith("invalid-host-name"),
  );
  checkNetwork("é".repeat(16), null);
  assert.throws(
    () => checkNetwork("é".repeat(17), null),
    failsWith("invalid-wifi-name"),
  );
  assert.throws(
    () => checkNetwork("Garden", "short"),
    failsWith("invalid-wifi-password"),
  );
});
