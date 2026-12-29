import assert from "node:assert/strict";
import test from "node:test";

import {
  BoardError,
  freeStorage,
  INSTALLATION_STEPS,
  type CatalogEntry,
} from "../../src/board/board.ts";
import { SIMULATED_CATALOG } from "../../src/board/simulated/catalog.ts";
import { SimulatedBoard } from "../../src/board/simulated/simulated_board.ts";
import {
  availableUpdates,
  readApplications,
  searchCatalog,
} from "../../src/board/state.ts";

const ignore = () => undefined;
const newBoard = () => new SimulatedBoard(() => Promise.resolve());

function entry(name: string): CatalogEntry {
  const found = SIMULATED_CATALOG.find((item) => item.name === name);
  assert.ok(found);
  return found;
}

const failsWith = (kind: string) => (error: unknown) =>
  error instanceof BoardError && error.kind === kind;

test("the board is one with Wi-Fi, a time server and time zones", () => {
  // The WT32-SC01 has none of these settings in its image.
  const { identifier, chip, storage } = newBoard().description;
  assert.equal(identifier, "wt32-sc01-plus");
  assert.equal(chip, "ESP32-S3");
  assert.equal(storage.size, 4_063_232);
});

test("a new board has seven applications and two updates", async () => {
  const state = await readApplications(newBoard());
  assert.deepEqual(
    state.applications.map(({ displayName }) => displayName),
    [
      "Calculator",
      "Clock",
      "Digits",
      "Hardware Lab",
      "Pixel Painter",
      "Text Editor",
      "Tile Merge",
    ],
  );
  assert.deepEqual(
    availableUpdates(state).map(({ entry }) => entry.name),
    ["dev.xila.calculator", "dev.xila.pixel-painter"],
  );
});

test("an installation runs each step in order and uses storage", async () => {
  const board = newBoard();
  const before = freeStorage(board.description);
  const steps: string[] = [];
  let last = 0;
  await board.install(entry("dev.xila.serpent"), (step, completed) => {
    if (steps.at(-1) !== step) {
      steps.push(step);
      last = 0;
    }
    assert.ok(completed >= last && completed <= 1);
    last = completed;
  });
  assert.deepEqual(steps, [...INSTALLATION_STEPS]);
  const { free, applications } = await readApplications(board);
  assert.ok(free !== undefined);
  assert.ok(applications.some(({ name }) => name === "dev.xila.serpent"));
  assert.equal(before - free, entry("dev.xila.serpent").size);
});

test("an update replaces the installed version", async () => {
  const board = newBoard();
  await board.install(entry("dev.xila.calculator"), ignore);
  const state = await readApplications(board);
  assert.equal(state.applications.length, 7);
  assert.equal(availableUpdates(state).length, 1);
});

test("an application without sufficient storage is refused before the transfer", async () => {
  const board = newBoard();
  const story = entry("dev.xila.story-writer");
  assert.ok(board.necessaryStorage(story) > freeStorage(board.description));
  let started = false;
  await assert.rejects(
    board.install(story, () => {
      started = true;
    }),
    failsWith("storage-full"),
  );
  assert.equal(started, false);
});

test("a removal makes storage free, and a second one fails", async () => {
  const board = newBoard();
  const before = freeStorage(board.description);
  await board.remove("dev.xila.clock");
  assert.ok(freeStorage(board.description) > before);
  await assert.rejects(
    board.remove("dev.xila.clock"),
    failsWith("unknown-application"),
  );
});

test("a board does one operation at a time", async () => {
  const board = newBoard();
  const restart = board.restart();
  await assert.rejects(board.remove("dev.xila.clock"), failsWith("busy"));
  await restart;
  await board.remove("dev.xila.clock");
});

test("the search needs each word and leaves out installed applications", async () => {
  const state = await readApplications(newBoard());
  const names = (search: string) =>
    searchCatalog(state, search).map(({ name }) => name);
  assert.deepEqual(names(" SNAKE game "), ["dev.xila.serpent"]);
  assert.deepEqual(names("clock"), []);
  assert.equal(names("").length, SIMULATED_CATALOG.length - 7);
});
