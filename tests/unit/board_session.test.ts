import assert from "node:assert/strict";
import nodeTest, { type TestContext } from "node:test";
import { Worker } from "node:worker_threads";

import {
  BoardSession,
  type BoardSnapshot,
} from "../../src/serial/board_session.ts";
import type {
  ConsoleModule,
  Identity,
} from "../../src/serial/console_module.ts";
import {
  Connection,
  type ConnectionError,
} from "../../src/serial/connection.ts";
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

const TEST_MILLISECONDS = 10_000;
const FILE_MILLISECONDS = 30_000;

/** A request without an end fails its test, and the next test starts. */
const test = (name: string, body: (context: TestContext) => Promise<void>) =>
  nodeTest(name, { timeout: TEST_MILLISECONDS }, body);

// A loop that does not stop blocks this thread, so the limit of the test cannot
// run. Another thread then ends the process, which fails this file.
new Worker(
  `setTimeout(() => {
    require("node:fs").writeSync(2, "a loop does not stop\\n");
    process.kill(process.pid, "SIGKILL");
  }, ${FILE_MILLISECONDS})`,
  { eval: true },
).unref();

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

/** A connection without the rules of `BoardSession`. */
async function connectPort(options: FalseBoardOptions) {
  const { serial, controls } = createFalseBoard(options);
  const port = await (serial as unknown as Serial).requestPort();
  const calls: string[] = [];
  const { connection } = await Connection.open(
    port,
    await loadConsole(),
    {
      onStatus: ({ state }) => calls.push(state),
      onSleep: () => calls.push("sleep"),
      onWake: () => calls.push("wake"),
      onEnd: () => calls.push("end"),
    },
    new AbortController().signal,
  );
  return { connection, controls, calls };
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

const give = (userName: string, password: string) => () => ({
  userName,
  password,
});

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
    asked: 1,
    rate: 115_200,
    signals: [{ dataTerminalReady: true, requestToSend: true }],
  });

  await session.signIn(give("alix", "secret one"));
  assert.equal(session.snapshot.status.state, "privileged");
  assert.equal(session.snapshot.userName, "alix");
  assert.equal(session.snapshot.identity.storageFree, 1_000_000);
});

test("a refused sign-in keeps the session, and a second one passes", async (context) => {
  falseClock(context);
  const { opening, ends } = await connect();
  const session = await opening;
  await assert.rejects(
    session.signIn(give("guest", "false")),
    hasCode("authentication-failed"),
  );
  assert.equal(session.snapshot.userName, "");
  await session.signIn(give("guest", "secret two"));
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
  await session.signIn(give("alix", "secret one"));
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
  await assert.rejects(
    session.signIn(give("alix", "x".repeat(200))),
    hasCode("credentials-too-long"),
  );
  assert.ok(controls.requests().every((text) => !text.includes("xxx")));
});

test("the first account signs in", async (context) => {
  falseClock(context);
  const { opening } = await connect({ accounts: [] });
  const session = await opening;
  assert.equal(session.snapshot.status.state, "account-required");
  await session.createFirstAccount(give("alix", "secret one"));
  assert.equal(session.snapshot.status.state, "privileged");
});

test("only an administrator permits the management", async (context) => {
  falseClock(context);
  const guest = await (await connect({ enabled: false })).opening;
  await guest.signIn(give("guest", "secret two"));
  assert.equal(guest.snapshot.status.state, "disabled");
  await assert.rejects(guest.enable(), hasCode("permission-denied"));

  const administrator = await (await connect({ enabled: false })).opening;
  await administrator.signIn(give("alix", "secret one"));
  await administrator.enable();
  assert.equal(administrator.snapshot.status.state, "privileged");
  assert.equal(administrator.snapshot.identity.storageSize, 4_000_000);
});

test("an open page keeps the session, and the board stays signed in", async (context) => {
  const clock = falseClock(context);
  const { opening, snapshots, ends } = await connect();
  const session = await opening;
  await session.signIn(give("alix", "secret one"));
  snapshots.length = 0;
  await clock.run(60_000);
  assert.deepEqual([snapshots, ends], [[], []]);
  assert.equal(session.snapshot.status.state, "privileged");
});

test("after a sleep, the old state is marked until the board answers", async (context) => {
  const clock = falseClock(context);
  const { opening, snapshots } = await connect();
  const session = await opening;
  await session.signIn(give("alix", "secret one"));
  snapshots.length = 0;
  clock.sleep(20_000);
  session.wake();
  assert.equal(session.snapshot.isAsleep, true);
  await clock.run(500);
  assert.deepEqual(
    snapshots.map(({ isAsleep, hasEnded, status }) => [
      isAsleep,
      hasEnded,
      status.state,
    ]),
    [
      [true, false, "privileged"],
      [true, true, "sign-in-required"],
      [false, true, "sign-in-required"],
      // The identity without the storage.
      [false, true, "sign-in-required"],
    ],
  );
  // The storage belongs to the session that ended.
  assert.equal(session.snapshot.identity.storageFree, undefined);
  await session.signIn(give("alix", "secret one"));
  assert.equal(session.snapshot.hasEnded, false);
});

test("an answer from before the sleep does not show the old state", async (context) => {
  const clock = falseClock(context);
  const { opening } = await connect();
  const session = await opening;
  await session.signIn(give("alix", "secret one"));
  await settle();
  // The page asks for the state, and sleeps before the answer.
  clock.sleep(3_000);
  session.wake();
  clock.sleep(20_000);
  await settle();
  assert.equal(session.snapshot.isAsleep, true);
  assert.equal(session.snapshot.status.state, "privileged");
  await clock.run(3_500);
  assert.equal(session.snapshot.isAsleep, false);
});

test("a board that did not answer before the sleep gets a new session", async (context) => {
  const clock = falseClock(context);
  const { opening, controls, ends } = await connect();
  const session = await opening;
  await session.signIn(give("alix", "secret one"));
  controls.silence();
  await clock.run(3_000);
  clock.sleep(20_000);
  controls.silence(false);
  session.wake();
  assert.equal(session.snapshot.isAsleep, true);
  await clock.run(500);
  assert.equal(session.snapshot.isAsleep, false);
  assert.equal(session.snapshot.status.state, "sign-in-required");
  assert.equal(session.snapshot.hasEnded, true);
  await session.signIn(give("alix", "secret one"));

  // A board that is not there any more ends the connection.
  controls.silence();
  await clock.run(3_000);
  clock.sleep(20_000);
  session.wake();
  await clock.run(29_000);
  assert.equal(ends.length, 0);
  await clock.run(11_000);
  assert.deepEqual(
    ends.map((error) => error?.code),
    ["no-answer"],
  );
  assert.equal(controls.state().open, false);
});

test("the name of the board counts when another person has the session", async (context) => {
  const clock = falseClock(context);
  const { opening, controls } = await connect();
  const session = await opening;
  await session.signIn(give("alix", "secret one"));
  assert.equal(session.snapshot.userName, "alix");
  controls.silence();
  await clock.run(3_000);
  clock.sleep(20_000);
  controls.silence(false);
  controls.signInOnConsole("guest");
  session.wake();
  await clock.run(500);
  assert.equal(session.snapshot.status.state, "privileged");
  assert.equal(session.snapshot.userName, "guest");
});

test("a second sleep during the new session gives the state before the wake", async (context) => {
  const clock = falseClock(context);
  const { connection, controls, calls } = await connectPort({
    accounts: ACCOUNTS,
  });
  controls.silence();
  await clock.run(3_000);
  clock.sleep(20_000);
  connection.wake();
  await settle();
  clock.sleep(15_000);
  controls.silence(false);
  connection.wake();
  await clock.run(500);
  assert.deepEqual(calls, ["sleep", "sleep", "sign-in-required", "wake"]);
});

test("a request that is the first event after a sleep does not take the password", async (context) => {
  const clock = falseClock(context);
  const { opening, controls } = await connect();
  const session = await opening;
  controls.silence();
  await clock.run(3_000);
  clock.sleep(20_000);
  controls.silence(false);
  const read = context.mock.fn(give("alix", "secret one"));
  await assert.rejects(session.signIn(read), hasCode("busy"));
  assert.equal(read.mock.callCount(), 0);
  await clock.run(500);
  await session.signIn(read);
  assert.equal(session.snapshot.status.state, "privileged");
});

test("another board after a sleep has its own identity", async (context) => {
  const clock = falseClock(context);
  const { opening, controls } = await connect();
  const session = await opening;
  await settle();
  clock.sleep(20_000);
  controls.replace({ board: "wt32-sc01" });
  const before = controls.requests().length;
  session.wake();
  await clock.run(500);
  assert.equal(session.snapshot.isAsleep, false);
  assert.deepEqual(session.snapshot.identity, { board: "wt32-sc01" });
  assert.equal(controls.requests().length, before + 1);
});

test("the end after a sleep is not an error, when the board did not answer", async (context) => {
  const clock = falseClock(context);
  const { opening, controls, ends } = await connect();
  const session = await opening;
  controls.silence();
  await clock.run(3_000);
  clock.sleep(20_000);
  const end = session.disconnect();
  await clock.run(1_000);
  await end;
  assert.deepEqual(ends, [undefined]);
  assert.equal(controls.state().open, false);
});

test("after a pause, the state comes before the sign-in", async (context) => {
  const clock = falseClock(context);
  const { opening } = await connect();
  const session = await opening;
  await settle();
  // The board shows its login prompt again after 60 seconds. No timer ran.
  clock.sleep(70_000);
  await session.signIn(give("alix", "secret one"));
  assert.equal(session.snapshot.status.state, "privileged");
});

test("each request with a password gives the module the time first", async (context) => {
  const clock = falseClock(context);
  const { ConsoleSession } = await loadConsole();
  const calls: unknown[] = [];
  for (const name of [
    "advance",
    "authenticate",
    "createFirstAccount",
  ] as const) {
    const method = ConsoleSession.prototype[name] as (
      ...values: unknown[]
    ) => void;
    context.mock.method(
      ConsoleSession.prototype,
      name,
      function (this: unknown, ...values: unknown[]) {
        calls.push(name === "advance" ? values[0] : name);
        method.apply(this, values);
      },
    );
  }
  for (const [name, accounts] of [
    ["authenticate", ACCOUNTS],
    ["createFirstAccount", []],
  ] as const) {
    const { connection } = await connectPort({ accounts });
    await settle();
    clock.sleep(70_000);
    calls.length = 0;
    await connection[name]("alix", "secret one");
    assert.deepEqual(calls.slice(0, 2), [performance.now(), name]);
  }
});

test("a password does not leave the page when the state changed", async (context) => {
  falseClock(context);
  const { connection, controls, calls } = await connectPort({ accounts: [] });
  controls.setAccounts(ACCOUNTS);
  const refusal = assert.rejects(
    connection.createFirstAccount("alix", "secret one"),
    (error) => {
      calls.push((error as ConnectionError).code);
      return true;
    },
  );
  await refusal;
  assert.deepEqual(calls, ["sign-in-required", "not-permitted"]);
  assert.deepEqual(controls.requests(), []);
});

test("a restart of the board asks for the sign-in again", async (context) => {
  const clock = falseClock(context);
  const { opening, controls, snapshots } = await connect();
  const session = await opening;
  await session.signIn(give("alix", "secret one"));
  controls.restart();
  await clock.run(3_000);
  assert.equal(session.snapshot.status.state, "sign-in-required");
  assert.equal(session.snapshot.hasEnded, true);
  // Another person can be the next one who signs in.
  assert.equal(session.snapshot.userName, "");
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
  const request = session.signIn(give("alix", "secret one"));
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
  await assert.rejects(
    session.signIn(give("alix", "x")),
    hasCode("disconnected"),
  );
});

test("a damaged byte does not end the connection", async (context) => {
  falseClock(context);
  const { opening, controls, ends } = await connect();
  const session = await opening;
  controls.damage();
  await settle();
  await session.signIn(give("alix", "secret one"));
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
  await session.signIn(give("alix", "secret one"));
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

  const named = await connect({ console: "privileged", consoleName: "guest" });
  assert.equal((await named.opening).snapshot.userName, "guest");
});

test("the port gets the settings of the module", async (context) => {
  falseClock(context);
  const module = await loadConsole();
  const { serial, controls } = createFalseBoard({});
  await Connection.open(
    await (serial as unknown as Serial).requestPort(),
    {
      ...module,
      serialSettings: () => ({
        baudRate: 9_600,
        dataTerminalReady: false,
        requestToSend: true,
      }),
    },
    {
      onStatus: () => undefined,
      onSleep: () => undefined,
      onWake: () => undefined,
      onEnd: () => undefined,
    },
    new AbortController().signal,
  );
  const { rate, signals } = controls.state();
  assert.deepEqual(
    [rate, signals],
    [9_600, [{ dataTerminalReady: false, requestToSend: true }]],
  );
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

test("a change before the first sign-in is not the end of a session", async (context) => {
  const clock = falseClock(context);
  const { opening, controls } = await connect({ accounts: [] });
  const session = await opening;
  controls.setAccounts(ACCOUNTS);
  await clock.run(3_000);
  assert.equal(session.snapshot.status.state, "sign-in-required");
  assert.equal(session.snapshot.hasEnded, false);

  // After a session, its end stays until the next sign-in.
  await session.signIn(give("alix", "secret one"));
  controls.setAccounts([]);
  await clock.run(3_000);
  assert.equal(session.snapshot.status.state, "account-required");
  controls.setAccounts(ACCOUNTS);
  await clock.run(3_000);
  assert.equal(session.snapshot.status.state, "sign-in-required");
  assert.equal(session.snapshot.hasEnded, true);
  await session.signIn(give("alix", "secret one"));
  assert.equal(session.snapshot.hasEnded, false);
});

test("another board on the port does not get the password", async (context) => {
  falseClock(context);
  const { opening, controls } = await connect();
  const session = await opening;
  controls.replace({ ...IDENTITY, board: "wt32-sc01" });
  const read = context.mock.fn(give("alix", "secret one"));
  await assert.rejects(session.signIn(read), hasCode("board-changed"));
  await assert.rejects(
    (async () => {
      controls.replace({ ...IDENTITY, commit: "another" });
      await session.createFirstAccount(read);
    })(),
    hasCode("board-changed"),
  );
  assert.equal(read.mock.callCount(), 0);
  // The page shows the new board, so the user can decide.
  assert.equal(session.snapshot.identity.commit, "another");
  await session.signIn(read);
  assert.equal(session.snapshot.status.state, "privileged");
});

test("an error in the constructor of the module does not open the port", async () => {
  const { serial, controls } = createFalseBoard({});
  const port = await (serial as unknown as Serial).requestPort();
  const module = {
    ...(await loadConsole()),
    ConsoleSession: class {
      constructor() {
        throw new Error("no memory");
      }
    },
  } as unknown as ConsoleModule;
  const listener = { onChange: () => undefined, onEnd: () => undefined };
  const { signal } = new AbortController();
  await assert.rejects(BoardSession.open(port, module, listener, signal), {
    message: "no memory",
  });
  assert.equal(controls.state().opened, 0);
});

test("the Control+C of an interrupted request arrives before the port closes", async (context) => {
  const clock = falseClock(context);
  const { opening, controls } = await connect({ writeTime: 400 });
  await clock.run(3_000);
  const session = await opening;
  const request = assert.rejects(session.signIn(give("alix", "secret one")));
  await settle();
  const end = session.disconnect();
  await clock.run(2_000);
  await Promise.all([request, end]);
  assert.equal(controls.interrupts(), 1);
  assert.equal(controls.state().open, false);
});

test("a port that does not send any more closes", async (context) => {
  const clock = falseClock(context);
  const cancel = new AbortController();
  const { opening, controls } = await connect(
    { writeTime: 3_600_000 },
    cancel.signal,
  );
  await settle();
  const refusal = assert.rejects(opening);
  cancel.abort();
  await clock.run(2_000);
  await refusal;
  assert.equal(controls.state().open, false);
});
