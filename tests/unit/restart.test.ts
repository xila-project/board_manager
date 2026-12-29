import assert from "node:assert/strict";
import test from "node:test";

import { ConnectionError } from "../../src/serial/connection.ts";
import { Restart } from "../../src/serial/restart.ts";

const LIMITS = { stop: 150, silence: 40, start: 150, pause: 5 };
const { signal } = new AbortController();

/** A port with the USB identifiers of its model, or without them. */
const createPort = (usbProductId?: number) =>
  Object.assign(new EventTarget(), {
    getInfo: () =>
      usbProductId === undefined ? {} : { usbVendorId: 1, usbProductId },
  }) as unknown as SerialPort;

function usePorts(ports: readonly SerialPort[]): void {
  Object.defineProperty(navigator, "serial", {
    configurable: true,
    value: { getPorts: () => Promise.resolve(ports) },
  });
}

const createProbe = (
  describe: () => Promise<unknown> = () => Promise.resolve(),
) => ({ describe, disconnect: () => Promise.resolve() });
const never = () => new Promise(() => undefined);

test("a board that answers did not stop yet", async () => {
  const port = createPort(1);
  usePorts([port]);
  const restart = new Restart(port, [port]);
  let requests = 0;
  const probe = createProbe(() =>
    ++requests < 4 ? Promise.resolve() : never(),
  );
  const open = () => Promise.resolve(probe);
  assert.equal(await restart.hasStopped(open, signal, LIMITS), true);
  assert.equal(requests, 4);
});

test("a board that always answers did not restart", async () => {
  const port = createPort(1);
  usePorts([port]);
  const restart = new Restart(port, [port]);
  const open = () => Promise.resolve(createProbe());
  assert.equal(await restart.hasStopped(open, signal, LIMITS), false);
});

const BOARD = createPort(1);
const NEIGHBOR = createPort(1);
const NEW = createPort(1);
const BARE = createPort();
for (const [title, board, before, after, result] of [
  ["the same port", BOARD, [BOARD, NEIGHBOR], [BOARD, NEIGHBOR, NEW], BOARD],
  ["a new object", BOARD, [BOARD, NEIGHBOR], [NEIGHBOR, NEW], NEW],
  ["no port", BOARD, [BOARD, NEIGHBOR], [NEIGHBOR], "not-returned"],
  ["another model", BOARD, [BOARD], [createPort(2)], "not-returned"],
  ["two new objects", BOARD, [BOARD], [NEW, createPort(1)], "several-boards"],
  ["no identifiers", BARE, [BARE], [createPort()], "not-returned"],
] as const)
  test(`after a restart: ${title}`, async () => {
    const restart = new Restart(board, before);
    usePorts(after);
    const opened: SerialPort[] = [];
    const search = restart.open(
      (port) => {
        opened.push(port);
        return Promise.resolve(port);
      },
      signal,
      LIMITS,
    );
    if (typeof result === "string") {
      await assert.rejects(search, { code: result });
      assert.deepEqual(opened, []);
    } else {
      assert.equal(await search, result);
      assert.deepEqual(opened, [result]);
    }
  });

test("the page tries again only while the board is away", async () => {
  const port = createPort(1);
  usePorts([port]);
  const search = async (
    codes: ConnectionError["code"][],
    signal: AbortSignal,
  ) => {
    const restart = new Restart(port, [port]);
    const open = () => {
      const code = codes.shift();
      return code
        ? Promise.reject(new ConnectionError(code))
        : Promise.resolve(createProbe());
    };
    return restart.open(open, signal, LIMITS);
  };
  const codes = ["port-not-open", "disconnected", "no-answer"] as const;
  assert.ok(await search([...codes], signal));
  await assert.rejects(search(["board-older"], signal), {
    code: "board-older",
  });
  await assert.rejects(search([...codes], AbortSignal.abort()), {
    name: "AbortError",
  });
});
