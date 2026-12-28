import assert from "node:assert/strict";
import test from "node:test";

import type { Identity } from "../../src/serial/console_module.ts";
import { createStorageCheck } from "../../src/serial/storage_format.ts";
import { loadConsole } from "../console/console_session.ts";
import {
  createFalseBoard,
  type FalseBoardOptions,
} from "../console/false_board.ts";

const LAYOUT = "sha256:01";

/** Checks a board with a release of the format 2. */
async function check(options: FalseBoardOptions, flashLayout?: string) {
  const { serial, controls } = createFalseBoard(options);
  const port = await (serial as unknown as Serial).requestPort();
  const result = await createStorageCheck(loadConsole, 2, flashLayout)(port);
  // nanoflash opens the port after this.
  assert.equal(controls.state().open, false);
  return result;
}

test("the format of the storage decides on a board with a partition table", async () => {
  const cases: [Identity, string][] = [
    [{ storageFormat: 2 }, "readable"],
    [{ storageFormat: 2, flashLayout: "sha256:02" }, "readable"],
    [{ storageFormat: 1 }, "other-storage-format"],
    [{ storageFormat: 3 }, "other-storage-format"],
    [{}, "unknown"],
  ];
  for (const [identity, result] of cases)
    assert.equal(await check({ identity }), result);
});

test("a board without a partition table also needs the same layout", async () => {
  const cases: [Identity, string][] = [
    [{ storageFormat: 2, flashLayout: LAYOUT }, "readable"],
    [{ storageFormat: 2, flashLayout: "sha256:02" }, "other-flash-layout"],
    [{ storageFormat: 2 }, "unknown"],
    [{ storageFormat: 1, flashLayout: LAYOUT }, "other-storage-format"],
    [{ flashLayout: LAYOUT }, "unknown"],
  ];
  for (const [identity, result] of cases)
    assert.equal(await check({ identity }, LAYOUT), result);
});

test("a port that does not open is an error, not an unknown storage", async () => {
  await assert.rejects(check({ busy: true }), { kind: "port-not-open" });
});
