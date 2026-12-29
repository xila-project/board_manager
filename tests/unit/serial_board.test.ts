import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import {
  BoardError,
  INSTALLATION_STEPS,
  type CatalogEntry,
} from "../../src/board/board.ts";
import { readApplications } from "../../src/board/state.ts";
import { BoardSession } from "../../src/serial/board_session.ts";
import type { ConnectionError } from "../../src/serial/connection.ts";
import { SerialBoard } from "../../src/serial/serial_board.ts";
import { loadConsole } from "../console/console_session.ts";
import {
  createFalseBoard,
  type FalseBoardOptions,
} from "../console/false_board.ts";
import {
  createFalseRegistry,
  digestOf,
  type FalsePackage,
} from "../registry/false_registry.ts";

const CLOCK: FalsePackage = { name: "dev.xila.clock", version: "0.6.1" };
const ALARM: FalsePackage = {
  name: "org.example.alarm",
  version: "1.0.0",
};
const ignore = () => undefined;
/** Lets each stream and each promise continue. */
const settle = async () => {
  for (let turn = 0; turn < 30; turn += 1)
    await new Promise((resolve) => setImmediate(resolve));
};
const isKind = (kind: string) => (error: unknown) =>
  error instanceof BoardError && error.kind === kind;

/** A board with an old Clock, whose administrator is signed in. */
async function open(context: TestContext, options: FalseBoardOptions = {}) {
  const files = createFalseRegistry([CLOCK, ALARM]);
  context.mock.method(globalThis, "fetch", (address: string) => {
    const content = files.get(address);
    return Promise.resolve(
      new Response(content ? Buffer.from(content) : null, {
        status: content ? 200 : 404,
      }),
    );
  });
  const { serial, controls } = createFalseBoard({
    console: "privileged",
    identity: { storageFree: 900_000 },
    applications: [
      {
        name: CLOCK.name,
        origin: { version: "0.5.0", repository: "xila", archiveDigest: "00" },
      },
      { name: "org.example.damaged" },
    ],
    ...options,
  });
  const ends: (ConnectionError | undefined)[] = [];
  const port = await (serial as unknown as Serial).requestPort();
  const session = await BoardSession.open(
    port,
    await loadConsole(),
    { onChange: ignore, onEnd: (error) => ends.push(error) },
    new AbortController().signal,
  );
  context.after(() => session.disconnect());
  const board = new SerialBoard(session);
  const state = await readApplications(board);
  const entry = (name: string): CatalogEntry => {
    const found = state.catalog?.find((item) => item.name === name);
    assert.ok(found);
    return found;
  };
  return { board, controls, state, ends, entry, files, port, serial, session };
}

test("the list has the version of the record, also without a record", async (context) => {
  const { state } = await open(context);
  assert.equal(state.free, 900_000);
  assert.deepEqual(
    state.applications.map(({ displayName, version }) => [
      displayName,
      version,
    ]),
    [
      ["Clock", "0.5.0"],
      ["org.example.damaged", undefined],
    ],
  );
});

test("an installation gives its steps, the present time and the files", async (context) => {
  const { board, controls, entry } = await open(context);
  const steps: string[] = [];
  const before = Date.now();
  await board.install(
    entry(CLOCK.name),
    (step, completed) => {
      assert.ok(completed >= 0 && completed <= 1);
      if (steps.at(-1) !== step) steps.push(step);
    },
    false,
  );
  assert.deepEqual(steps, [...INSTALLATION_STEPS]);
  const operation = controls
    .operations()
    .find(({ request }) => request === "install");
  assert.ok(Number(operation?.["time"]) >= before);
  assert.deepEqual((operation?.["paths"] as string[]).slice(0, 2), [
    "root.json",
    "root.json.sig",
  ]);
  const { applications } = await readApplications(board);
  assert.equal(applications[0]?.version, CLOCK.version);
});

test("the board describes what the user accepts, and gets the same files again", async (context) => {
  const { board, controls, entry, files } = await open(context, {
    services: "ring",
  });
  const [clock, alarm] = [entry(CLOCK.name), entry(ALARM.name)];
  const consents = () =>
    controls
      .operations()
      .filter(({ request }) => request === "install")
      .map(({ allowServices }) => allowServices);
  assert.equal(await board.install(alarm, ignore, false), "ring");
  // A consent is only for the application that the board described.
  assert.equal(await board.install(clock, ignore, true), "ring");
  assert.deepEqual(consents(), [false, false]);
  files.clear();
  assert.equal(await board.install(clock, ignore, true), undefined);
  assert.deepEqual(consents(), [false, false, true]);
  // A consent is for one installation.
  await assert.rejects(board.install(clock, ignore, true), isKind("registry"));
});

test("an incomplete message is no question for the user", async (context) => {
  const { board, controls, entry } = await open(context);
  const report = { text: "clo", isComplete: false };
  controls.setFault({ request: "install", code: "consent-needed", report });
  await assert.rejects(
    board.install(entry(CLOCK.name), ignore, false),
    isKind("unknown-services"),
  );
});

test("an installation compares the record of the board", async (context) => {
  const { board, entry } = await open(context);
  const clock = entry(CLOCK.name);
  // The board reports a success, but its record has another archive.
  const { archive } = clock as unknown as { archive: { sha256: string } };
  assert.equal(archive.sha256, digestOf(CLOCK));
  archive.sha256 = "ff";
  await assert.rejects(
    board.install(clock, ignore, false),
    isKind("other-archive"),
  );
});

test("an error of the board has its report", async (context) => {
  const { board, controls } = await open(context);
  const report = { text: "The service did not start.", isComplete: false };
  controls.setFault({
    request: "remove-application",
    code: "incomplete",
    report,
  });
  await assert.rejects(board.remove(CLOCK.name), (error: BoardError) => {
    assert.equal(error.kind, "incomplete");
    assert.match(error.report, /^The service did not start\.\n.*missing/);
    return true;
  });
  controls.setFault();
  await board.remove(CLOCK.name);
  assert.equal((await board.applications()).length, 1);
  await board.recover();
});

test("a cable that is pulled out during a change makes the result unknown", async (context) => {
  for (const [stop, kind, end] of [
    ["install", "no-result", "no-result"],
    ["send", "no-answer", "disconnected"],
  ] as const) {
    const { board, controls, entry, ends } = await open(context, { stop });
    const work = board.install(
      entry(CLOCK.name),
      (step) => {
        if (step === stop) setTimeout(() => controls.unplug());
      },
      false,
    );
    await assert.rejects(work, isKind(kind));
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.deepEqual(
      ends.map((error) => error?.code),
      [end],
    );
  }
});

test("the settings have a name or a rule, and only a change is sent", async (context) => {
  const { board, controls } = await open(context, {
    settings: { timeZone: { rule: "CET-1" }, timeServers: ["10.0.0.1"] },
  });
  assert.deepEqual(await board.settings(), {
    timeZone: "CET-1",
    timeServers: ["10.0.0.1"],
  });
  assert.ok(board.timeZones.includes("Europe/Paris"));
  await board.changeSettings({ timeZone: "Europe/Paris" });
  assert.deepEqual(controls.operations().at(-1), {
    request: "change-settings",
    timeZone: { name: "Europe/Paris", rule: "rule of Europe/Paris" },
  });
  assert.equal((await board.settings()).timeZone, "Europe/Paris");
  await assert.rejects(
    board.changeSettings({ timeZone: "Unknown" }),
    isKind("invalid-time-zone"),
  );
  await assert.rejects(
    board.changeSettings({ hostName: "not a name" }),
    isKind("invalid-host-name"),
  );
});

test("only null makes an open network", async (context) => {
  const { board, controls } = await open(context);
  await assert.rejects(
    board.setNetwork("Garden", ""),
    isKind("invalid-wifi-password"),
  );
  await board.setNetwork("Garden", null);
  const requests = controls.operations();
  assert.deepEqual(requests.at(-1), {
    request: "set-wifi",
    name: "Garden",
    password: null,
  });
  assert.equal(requests.filter((r) => r["request"] === "set-wifi").length, 1);
});

for (const request of ["change-settings", "set-wifi"])
  test(`a cable that is lost during ${request} gives an unknown result`, async (context) => {
    const { board, controls, ends } = await open(context, { stop: request });
    const change =
      request === "set-wifi"
        ? board.setNetwork("Garden", null)
        : board.changeSettings({ hostName: "garden" });
    const failure = assert.rejects(change, isKind("setting-unknown"));
    await settle();
    controls.unplug();
    await failure;
    await settle();
    assert.deepEqual(
      ends.map((error) => error?.code),
      ["setting-unknown"],
    );
  });

test("a refusal of the board is not an unknown result", async (context) => {
  const { board, controls, ends } = await open(context);
  const refuse = (request: string) =>
    controls.setFault({ request, code: "failed", message: "read-only" });
  refuse("change-settings");
  await assert.rejects(
    board.changeSettings({ hostName: "garden" }),
    isKind("failed"),
  );
  refuse("set-wifi");
  await assert.rejects(board.setNetwork("Garden", null), isKind("failed"));
  assert.deepEqual(ends, []);
  assert.equal(board.needsRestart, false);
  controls.setFault();
  await board.setNetwork("Garden", null);
  assert.equal(board.needsRestart, true);
});

test("a restart ends the session, and the page finds the board again", async (context) => {
  const { board, serial, session, ends } = await open(context, {
    restartTime: 50,
  });
  Object.defineProperty(navigator, "serial", {
    configurable: true,
    value: serial,
  });
  await board.restart();
  await settle();
  assert.deepEqual(
    ends.map((error) => error?.code),
    ["restarted"],
  );
  const module = await loadConsole();
  const { signal } = new AbortController();
  const { restarting } = session;
  assert.ok(restarting);
  const openSession = (port: SerialPort) =>
    BoardSession.open(
      port,
      module,
      { onChange: ignore, onEnd: ignore },
      signal,
    );
  assert.equal(await restarting.hasStopped(openSession, signal), true);
  await (await restarting.open(openSession, signal)).disconnect();
});
