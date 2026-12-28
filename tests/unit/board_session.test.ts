import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import {
  BoardSession,
  type BoardSnapshot,
} from "../../src/serial/board_session.ts";
import type { Identity } from "../../src/serial/console_module.ts";
import type { ConnectionError } from "../../src/serial/connection.ts";
import { loadConsole } from "../console/console_session.ts";
import {
  createFalseBoard,
  type FalseBoardOptions,
} from "../console/false_board.ts";

const ACCOUNTS = [
  { name: "alix", password: "secret one", administrator: true },
  { name: "guest", password: "secret two" },
];
const IDENTITY: Identity = {
  board: "wt32-sc01-plus",
  version: "0.1.0",
  storageSize: 4_000_000,
  storageFree: 1_000_000,
};

/** Lets each stream and each promise continue, without the clock. */
const settle = async () => {
  for (let turn = 0; turn < 30; turn += 1)
    await new Promise((resolve) => setImmediate(resolve));
};

/** A clock that the test moves. */
function falseClock(context: TestContext) {
  let now = 1000;
  context.mock.timers.enable({ apis: ["setTimeout"] });
  context.mock.method(performance, "now", () => now);
  return {
    /** Runs each timer at its time. */
    async run(milliseconds: number) {
      for (let passed = 0; passed < milliseconds; passed += 500) {
        now += 500;
        context.mock.timers.tick(500);
        await settle();
      }
    },
    /** The computer sleeps: the time passes, and no timer runs. */
    sleep(milliseconds: number) {
      now += milliseconds;
    },
  };
}

async function connect(
  options: FalseBoardOptions = {},
  signal = new AbortController().signal,
) {
  const { serial, controls } = createFalseBoard({
    accounts: ACCOUNTS,
    identity: IDENTITY,
    ...options,
  });
  const port = await (serial as unknown as Serial).requestPort();
  const snapshots: BoardSnapshot[] = [];
  const ends: (ConnectionError | undefined)[] = [];
  const opening = loadConsole().then((module) =>
    BoardSession.open(
      port,
      module,
      {
        onChange: (snapshot) => snapshots.push(snapshot),
        onEnd: (error) => ends.push(error),
      },
      signal,
    ),
  );
  return { opening, controls, snapshots, ends };
}

const hasCode = (code: string) => (error: unknown) =>
  (error as ConnectionError).code === code;

test("a board tells its identity before the sign-in, and its storage after it", async (context) => {
  falseClock(context);
  const { opening, controls } = await connect();
  const session = await opening;
  assert.equal(session.snapshot.status.state, "sign-in-required");
  const { board, version, storageFree } = session.snapshot.identity;
  assert.deepEqual(
    [board, version, storageFree],
    ["wt32-sc01-plus", "0.1.0", undefined],
  );
  // DTR and RTS together do not reset an ESP32.
  assert.deepEqual(controls.state(), {
    open: true,
    opened: 1,
    rate: 115_200,
    signals: [{ dataTerminalReady: true, requestToSend: true }],
  });

  await session.signIn("alix", "secret one");
  assert.equal(session.snapshot.status.state, "privileged");
  assert.equal(session.snapshot.userName, "alix");
  assert.equal(session.snapshot.identity.storageFree, 1_000_000);
});

test("a refused sign-in keeps the session, and a second one passes", async (context) => {
  falseClock(context);
  const { opening, ends } = await connect();
  const session = await opening;
  await assert.rejects(
    session.signIn("guest", "false"),
    hasCode("authentication-failed"),
  );
  assert.equal(session.snapshot.userName, "");
  await session.signIn("guest", "secret two");
  assert.equal(session.snapshot.status.state, "unprivileged");
  assert.deepEqual(ends, []);
});

test("the bytes of a password are zero after the port has them", async (context) => {
  falseClock(context);
  const sent: Uint8Array[] = [];
  const { ConsoleSession } = await loadConsole();
  const { takeOutput } = ConsoleSession.prototype;
  context.mock.method(
    ConsoleSession.prototype,
    "takeOutput",
    function (this: typeof ConsoleSession.prototype) {
      const bytes = takeOutput.call(this);
      if (bytes) sent.push(bytes);
      return bytes;
    },
  );
  const { opening, controls } = await connect();
  const session = await opening;
  await session.signIn("alix", "secret one");
  await settle();
  assert.ok(sent.length >= 3);
  assert.ok(sent.every((bytes) => bytes.every((byte) => byte === 0)));
  assert.equal(
    controls.requests().filter((text) => text.includes("secret one")).length,
    1,
  );
});

test("credentials that are too long do not leave the page", async (context) => {
  falseClock(context);
  const { opening, controls } = await connect();
  const session = await opening;
  const before = controls.requests().length;
  await assert.rejects(
    session.signIn("alix", "x".repeat(200)),
    hasCode("credentials-too-long"),
  );
  assert.equal(controls.requests().length, before);
});

test("the first account signs in", async (context) => {
  falseClock(context);
  const { opening } = await connect({ accounts: [] });
  const session = await opening;
  assert.equal(session.snapshot.status.state, "account-required");
  await session.createFirstAccount("alix", "secret one");
  assert.equal(session.snapshot.status.state, "privileged");
});

test("only an administrator permits the management", async (context) => {
  falseClock(context);
  const guest = await (await connect({ enabled: false })).opening;
  await guest.signIn("guest", "secret two");
  assert.equal(guest.snapshot.status.state, "disabled");
  await assert.rejects(guest.enable(), hasCode("permission-denied"));

  const administrator = await (await connect({ enabled: false })).opening;
  await administrator.signIn("alix", "secret one");
  await administrator.enable();
  assert.equal(administrator.snapshot.status.state, "privileged");
  assert.equal(administrator.snapshot.identity.storageSize, 4_000_000);
});

test("an open page keeps the session, and the board stays signed in", async (context) => {
  const clock = falseClock(context);
  const { opening, snapshots, ends } = await connect();
  const session = await opening;
  await session.signIn("alix", "secret one");
  snapshots.length = 0;
  await clock.run(60_000);
  assert.deepEqual([snapshots, ends], [[], []]);
  assert.equal(session.snapshot.status.state, "privileged");
});

test("after a sleep, the old state is marked until the board answers", async (context) => {
  const clock = falseClock(context);
  const { opening, snapshots } = await connect();
  const session = await opening;
  await session.signIn("alix", "secret one");
  snapshots.length = 0;
  clock.sleep(20_000);
  session.wake();
  assert.equal(session.snapshot.isAsleep, true);
  await settle();
  assert.deepEqual(
    snapshots.map(({ isAsleep, hasEnded, status }) => [
      isAsleep,
      hasEnded,
      status.state,
    ]),
    [
      [true, false, "privileged"],
      [false, true, "sign-in-required"],
      [false, true, "sign-in-required"],
      [false, true, "sign-in-required"],
    ],
  );
  // The storage belongs to the session that ended.
  assert.equal(session.snapshot.identity.storageFree, undefined);
  await session.signIn("alix", "secret one");
  assert.equal(session.snapshot.hasEnded, false);
});

test("a restart of the board asks for the sign-in again", async (context) => {
  const clock = falseClock(context);
  const { opening, controls, snapshots } = await connect();
  const session = await opening;
  await session.signIn("alix", "secret one");
  controls.restart();
  await clock.run(3_000);
  assert.equal(session.snapshot.status.state, "sign-in-required");
  assert.equal(session.snapshot.hasEnded, true);
  // Not even the first change shows the storage of the earlier session.
  const later = snapshots.filter(({ hasEnded }) => hasEnded);
  assert.ok(later.length > 1);
  assert.ok(later.every(({ identity }) => identity.storageFree === undefined));
});

test("the page waits for a board that starts, at most 30 seconds", async (context) => {
  const clock = falseClock(context);
  const slow = await connect({ startTime: 12_000 });
  await clock.run(16_000);
  assert.equal((await slow.opening).snapshot.identity.version, "0.1.0");

  const silent = await connect({ startTime: Infinity });
  const refusal = assert.rejects(silent.opening, hasCode("no-answer"));
  await clock.run(31_000);
  await refusal;
  assert.equal(silent.controls.state().open, false);
  assert.deepEqual(silent.ends, []);
});

test("the user can stop the wait, and the port closes", async (context) => {
  falseClock(context);
  const cancel = new AbortController();
  const { opening, controls, ends } = await connect(
    { startTime: Infinity },
    cancel.signal,
  );
  await settle();
  cancel.abort();
  await assert.rejects(opening, hasCode("disconnected"));
  assert.equal(controls.state().open, false);
  assert.deepEqual(ends, []);
});

test("a cable that is pulled out ends the request and the connection", async (context) => {
  falseClock(context);
  const { opening, controls, ends } = await connect();
  const session = await opening;
  controls.silence();
  const request = session.signIn("alix", "secret one");
  await settle();
  controls.unplug();
  await assert.rejects(request, hasCode("disconnected"));
  await settle();
  assert.deepEqual(
    ends.map((error) => error?.code),
    ["disconnected"],
  );
  assert.equal(controls.state().open, false);
  // The page shows the end, so that nobody waits for this board.
  await assert.rejects(session.signIn("alix", "x"), hasCode("disconnected"));
});

test("a damaged byte does not end the connection", async (context) => {
  falseClock(context);
  const { opening, controls, ends } = await connect();
  const session = await opening;
  controls.damage();
  await settle();
  await session.signIn("alix", "secret one");
  assert.deepEqual(ends, []);
});

test("a board that stops to answer ends the connection", async (context) => {
  const clock = falseClock(context);
  const { opening, controls, ends } = await connect();
  await opening;
  controls.silence();
  await clock.run(14_000);
  assert.deepEqual(
    ends.map((error) => error?.code),
    ["no-answer"],
  );
  assert.equal(controls.state().open, false);
});

test("the end of the session signs out and closes the port", async (context) => {
  falseClock(context);
  const { opening, controls, ends } = await connect();
  const session = await opening;
  await session.signIn("alix", "secret one");
  await session.disconnect();
  assert.match(controls.requests().at(-1) ?? "", /"end"/);
  assert.deepEqual(ends, [undefined]);
  assert.equal(controls.state().open, false);
});

test("a silent board does not hold the port", async (context) => {
  const clock = falseClock(context);
  const { opening, controls } = await connect();
  const session = await opening;
  controls.silence();
  const end = session.disconnect();
  await clock.run(1_000);
  await end;
  assert.equal(controls.state().open, false);
});

test("a port that another program uses, and another protocol, have their errors", async (context) => {
  falseClock(context);
  await assert.rejects(
    (await connect({ busy: true })).opening,
    hasCode("port-not-open"),
  );
  await assert.rejects(
    (await connect({ protocol: 4 })).opening,
    hasCode("board-older"),
  );
  await assert.rejects(
    (await connect({ protocol: 6 })).opening,
    hasCode("module-older"),
  );
});

test("a person on the console of the board gives the rights of the session", async (context) => {
  falseClock(context);
  const { opening } = await connect({ console: "unprivileged" });
  const { snapshot } = await opening;
  assert.equal(snapshot.status.state, "unprivileged");
  assert.equal(snapshot.userName, "");
});

test("a board that is lost before its first description is not connected", async (context) => {
  falseClock(context);
  const { opening, controls, ends } = await connect({ ignored: "describe" });
  const refusal = assert.rejects(opening, hasCode("disconnected"));
  await settle();
  assert.equal(controls.requests().length, 1);
  controls.unplug();
  await refusal;
  assert.deepEqual(ends, []);
  assert.equal(controls.state().open, false);
});

test("a view that closes during the first description closes the port", async (context) => {
  falseClock(context);
  const cancel = new AbortController();
  const { opening, controls, ends } = await connect({}, cancel.signal);
  const refusal = assert.rejects(opening);
  while (controls.requests().length === 0)
    await new Promise((resolve) => queueMicrotask(() => resolve(undefined)));
  cancel.abort();
  await refusal;
  assert.deepEqual(ends, []);
  assert.equal(controls.state().open, false);
});

test("an error of the module ends the connection", async (context) => {
  const clock = falseClock(context);
  const { opening, controls, ends } = await connect();
  await opening;
  const { ConsoleSession } = await loadConsole();
  for (const method of ["receive", "free"] as const)
    context.mock.method(ConsoleSession.prototype, method, () => {
      throw new Error("unreachable");
    });
  await clock.run(4_000);
  assert.deepEqual(
    ends.map((error) => [error?.code, error?.message]),
    [["unknown", "unreachable"]],
  );
  assert.equal(controls.state().open, false);
});
