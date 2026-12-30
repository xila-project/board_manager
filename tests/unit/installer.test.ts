import assert from "node:assert/strict";
import test from "node:test";

import {
  InstallationError,
  Installer,
  type Library,
} from "../../src/serial/installer.ts";

type Flash = Awaited<ReturnType<Library["prepare"]>>["flash"];

const failure = (kind: string) => Object.assign(new Error(kind), { kind });
const report = (warnings: object[] = []) => ({ warnings, verified: true });
const ignore = () => undefined;

/** A false nanoflash that records the filters of each request for a port. */
function library(
  flash: (options: Parameters<Flash>[0]) => Promise<unknown>,
  bootloaderFilters: readonly string[] = ["boot loader"],
  filters: readonly string[] = ["application"],
) {
  const requests: unknown[] = [];
  const functions = {
    prepare: () =>
      Promise.resolve({
        filters,
        bootloaderFilters,
        flash,
      }),
    requestPort: (filters: unknown) => {
      requests.push(filters);
      return Promise.resolve({});
    },
  };
  return { requests, load: () => Promise.resolve(functions as never) };
}

test("the steps follow nanoflash, with the bytes of all images", async () => {
  const { load, requests } = library((options) => {
    const events = [
      ["connecting", 0, 0],
      ["erasing", 0, 0],
      ["writing", 0, 50],
      ["writing", 4096, 25],
      ["verifying", 0, 50],
      ["resetting", 0, 0],
    ] as const;
    for (const [stage, offset, done] of events)
      options?.onProgress?.({ stage, offset, done, total: 0 });
    return Promise.resolve(report());
  });
  const steps: [string, number | undefined][] = [];
  const installer = new Installer("manifest", 100, { load });
  assert.deepEqual(
    await installer.install((step, completed) => steps.push([step, completed])),
    { name: "done", restarted: true, compared: true },
  );
  assert.deepEqual(steps, [
    ["download", 0],
    ["connection", 0],
    ["writing", 0],
    ["writing", 0.5],
    ["writing", 0.75],
    ["verification", 0.5],
    ["restart", 0],
  ]);
  assert.deepEqual(requests, [["application"]]);
});

test("a board in its boot loader needs a second port", async () => {
  let calls = 0;
  const { load, requests } = library(() => {
    calls += 1;
    return calls === 1
      ? Promise.reject(
          Object.assign(failure("not-granted"), { flashChanged: false }),
        )
      : Promise.resolve(report([{ kind: "reset-failed", message: "" }]));
  });
  const installer = new Installer("manifest", 1, { load });
  assert.deepEqual(await installer.install(ignore), { name: "bootloader" });
  assert.deepEqual(await installer.install(ignore), {
    name: "done",
    restarted: false,
    compared: false,
  });
  assert.deepEqual(requests, [["application"], ["boot loader"]]);
});

test("a board with a bridge shows the usual bridges, or all ports", async () => {
  const { load, requests } = library(() => Promise.resolve(report()), [], []);
  const installer = new Installer("manifest", 1, {
    load,
    bridges: [0x10c4, 0x1a86],
  });
  await installer.install(ignore);
  await installer.install(ignore, { allPorts: true });
  assert.deepEqual(requests, [
    [{ usbVendorId: 0x10c4 }, { usbVendorId: 0x1a86 }],
    [],
  ]);
});

test("a storage format decides before the write", async () => {
  let writes = 0;
  const { load, requests } = library(() => {
    writes += 1;
    return Promise.resolve(report());
  });
  const results = [
    "readable",
    "unknown",
    "other-storage-format",
    "unknown",
  ] as const;
  let checks = 0;
  const installer = new Installer("manifest", 1, {
    load,
    storage: () => Promise.resolve(results[checks++] ?? "readable"),
  });
  const steps: string[] = [];
  const install = () => installer.install((step) => steps.push(step));

  assert.equal((await install()).name, "done");
  assert.deepEqual(steps, ["storage", "download"]);
  // The next call writes to the port of the unknown board, without a request.
  assert.equal((await install()).name, "unknown-storage");
  assert.equal(writes, 1);
  assert.equal((await install()).name, "done");
  assert.equal(requests.length, 2);
  await assert.rejects(install(), (error) => {
    assert.ok(error instanceof InstallationError);
    assert.equal(error.kind, "other-storage-format");
    assert.equal(error.written, false);
    return true;
  });
  assert.equal(writes, 2);
  // The permission was for one write: the page asks the next board again.
  assert.equal((await install()).name, "unknown-storage");
  assert.equal(requests.length, 4);
});

test("the page does not ask a boot loader for the storage format", async () => {
  let calls = 0;
  const { load } = library(() => {
    calls += 1;
    return calls === 1
      ? Promise.reject(
          Object.assign(failure("not-granted"), { flashChanged: false }),
        )
      : Promise.resolve(report());
  });
  let reads = 0;
  const installer = new Installer("manifest", 1, {
    load,
    storage: () => {
      reads += 1;
      return Promise.resolve("readable");
    },
  });
  assert.equal((await installer.install(ignore)).name, "bootloader");
  assert.equal((await installer.install(ignore)).name, "done");
  assert.equal(reads, 1);
});

test("the log has the chip and the warnings, without a serial number", async () => {
  const usb = { vendor: 1, product: 2, serialNumber: "private" };
  const { load } = library((options) => {
    options?.onMessage?.("a message");
    return Promise.resolve({
      ...report([{ kind: "reset-failed", message: "a warning" }]),
      chip: { chip: "esp32", flashSize: 4_194_304, usb },
    });
  });
  const lines: string[] = [];
  const log = (line: string) => void lines.push(line);
  await new Installer("manifest", 1, { load }).install(ignore, { log });
  assert.deepEqual(lines, [
    "a message",
    "esp32, 4194304 bytes of flash memory",
    "a warning",
  ]);
});

test("an error says whether the flash memory possibly changed", async () => {
  for (const [stage, error, written] of [
    // nanoflash knows if it sent a command that changes the flash memory.
    ["connecting", { flashChanged: false }, false],
    ["connecting", { flashChanged: true }, true],
    ["writing", { flashChanged: true }, true],
    [
      "resetting",
      { kind: "wrong-partition-table", flashChanged: false },
      false,
    ],
    // Without this answer, a contact with the board is a possible change.
    [undefined, { during: "opening the port" }, false],
    [undefined, { kind: "layout-file", flashChanged: undefined }, false],
    ["connecting", { flashChanged: undefined }, true],
    ["writing", {}, true],
  ] as const) {
    const { load } = library((options) => {
      if (stage) options?.onProgress?.({ stage, offset: 0, done: 0, total: 0 });
      return Promise.reject(Object.assign(failure("disconnected"), error));
    });
    await assert.rejects(
      new Installer("manifest", 1, { load }).install(ignore),
      (thrown) =>
        thrown instanceof InstallationError && thrown.written === written,
      JSON.stringify([stage, error]),
    );
  }
});

test("nanoflash compares the partition table only if the installer has one", async () => {
  const given: unknown[] = [];
  const { load } = library((options) => {
    given.push(options?.expectPartitionTable);
    return Promise.resolve(report());
  });
  const expectedTable = { bytes: Uint8Array.of(0xaa, 0x50), offset: 0x10000 };
  await new Installer("manifest", 1, { load }).install(ignore);
  await new Installer("manifest", 1, { load, expectedTable }).install(ignore);
  assert.deepEqual(given, [undefined, expectedTable]);
});

test("a port that does not open has its own kind", async () => {
  const { load } = library(() =>
    Promise.reject(
      Object.assign(failure("disconnected"), { during: "opening the port" }),
    ),
  );
  await assert.rejects(
    new Installer("manifest", 1, { load }).install(ignore),
    (thrown) =>
      thrown instanceof InstallationError && thrown.kind === "port-not-open",
  );
});

test("a stop during the restart is a complete installation", async () => {
  const { load } = library((options) => {
    for (const stage of ["connecting", "writing", "verifying"] as const)
      options?.onProgress?.({ stage, offset: 0, done: 1, total: 1 });
    return Promise.reject(
      Object.assign(failure("disconnected"), {
        during: "resetting into the application",
      }),
    );
  });
  assert.deepEqual(
    await new Installer("manifest", 1, { load }).install(ignore),
    {
      name: "done",
      restarted: false,
      compared: true,
    },
  );
});

test("a board without a second port does not get a request for one", async () => {
  const { load } = library((options) => {
    options?.onProgress?.({
      stage: "connecting",
      offset: 0,
      done: 0,
      total: 0,
    });
    return Promise.reject(
      Object.assign(failure("not-granted"), { flashChanged: false }),
    );
  }, []);
  await assert.rejects(
    new Installer("manifest", 1, { load }).install(ignore),
    (thrown) =>
      thrown instanceof InstallationError &&
      thrown.kind === "not-granted" &&
      !thrown.written,
  );
});

test("a failed download is tried again at the next call", async () => {
  const { load } = library(() => Promise.resolve(report()));
  let calls = 0;
  const installer = new Installer("manifest", 1, {
    load: () => {
      calls += 1;
      return calls === 1 ? Promise.reject(new TypeError("network")) : load();
    },
  });
  await assert.rejects(installer.prepare(), TypeError);
  assert.equal((await installer.install(ignore)).name, "done");
});
