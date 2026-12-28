import assert from "node:assert/strict";
import test from "node:test";

import { readSessions } from "../browser/false_serial.ts";

test("a recorded session becomes the events of one port", () => {
  const [session, ...others] = readSessions("esp32-s3");
  assert.equal(others.length, 0);
  assert.equal(session?.vendor, 0x303a);
  assert.deepEqual(session.events[0], {
    kind: "signals",
    dtr: false,
    rts: false,
  });
});

test("a board that changes its identity becomes two ports", () => {
  const [application, bootloader] = readSessions("nano-33-ble");
  assert.equal(application?.product, 0x805a);
  assert.deepEqual(application.events.at(-1), { kind: "disconnect" });
  assert.equal(bootloader?.product, 0x005a);
  assert.deepEqual(bootloader.events.slice(0, 2), [
    { kind: "host", tokens: [0x4e, 0x23] },
    { kind: "device", bytes: [0x0a, 0x0d] },
  ]);
});
