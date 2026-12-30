import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";

import {
  checkConsole,
  checkStorageChange,
  copyRelease,
  describeRelease,
  describeUpdate,
  filesOfManifest,
  identifyLayout,
  sha256,
  type Source,
} from "../../scripts/release_files.ts";
import { readLayout } from "../../scripts/layout.ts";
import { BOARDS, type SupportedBoard } from "../../src/firmware/boards.ts";
import {
  downloadSize,
  expectedTable,
  manifestAddress,
  readTag,
  RELEASE,
  type Release,
} from "../../src/firmware/release.ts";
import { CONSOLE_PROTOCOL } from "../../src/serial/console_module.ts";

const BOARD: SupportedBoard = {
  identifier: "example",
  name: "Example",
  chip: "esp32",
  chipName: "ESP32",
  storageSince: "2026-12-28",
  withoutConsole: true,
};
const LAYOUT = `[flash]
size = "1 MiB"

[[partition]]
name = "firmware"
role = "firmware"
offset = 0x10000
size = "4 KiB"

[[partition]]
name = "storage"
role = "storage"
offset = 0x11000
size = "8 KiB"
`;
const TAG = "development-2026-12-28-1fca2bf7b8";
const encode = (text: string) => new TextEncoder().encode(text);

function manifest(changes: object = {}): string {
  const image = [
    {
      partition: "firmware",
      path: "example.bin",
      sha256: sha256(encode("firmware")),
    },
  ];
  const board = { chip: "esp32", layout: "example-layout.toml", image };
  return JSON.stringify({ board: [{ ...board, ...changes }] });
}

const FACTS = '{"storage-format": 3, "console-protocol": 5, "new": {}}';

/** The files of a small release, with correct sums. */
function files(
  text = manifest(),
  firmware = "firmware",
  facts = FACTS,
): Map<string, Uint8Array> {
  const content = new Map([
    ["example-install.json", encode(text)],
    ["example-layout.toml", encode(LAYOUT)],
    ["example.bin", encode(firmware)],
    ["example-update.json", encode(manifest())],
    ["release.json", encode(facts)],
  ]);
  const sums = [...content].map(([name, bytes]) => `${sha256(bytes)}  ${name}`);
  return content.set("SHA256SUMS", encode(`${sums.join("\n")}\n`));
}

const sourceOf =
  (content: Map<string, Uint8Array>): Source =>
  (name) => {
    const bytes = content.get(name);
    return bytes ? Promise.resolve(bytes) : Promise.reject(new Error(name));
  };
const describeFiles = (
  content: Map<string, Uint8Array>,
  board: SupportedBoard = BOARD,
) => describeRelease("owner/name", TAG, [board], sourceOf(content));

function temporaryDirectory(t: TestContext): string {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "release-"));
  t.after(() => fs.rmSync(directory, { recursive: true }));
  return directory;
}

test("the pinned release holds an installation for each board", () => {
  assert.deepEqual(
    Object.keys(RELEASE.boards).sort(),
    BOARDS.map(({ identifier }) => identifier).sort(),
  );
  for (const board of BOARDS) {
    const names = (RELEASE.boards[board.identifier] ?? []).map(
      ({ name }) => name,
    );
    assert.ok(names.includes(path.basename(manifestAddress(board, "install"))));
    assert.ok(names.includes(`${board.identifier}-storage.img`));
    assert.ok(downloadSize(board, "install") > 500_000);
  }
  assert.deepEqual(readTag(TAG), { date: "2026-12-28", commit: "1fca2bf7b8" });
  assert.throws(() => readTag("v0.1.0"));
});

test("a release is described with the size and the digest of each file", async () => {
  const release = await describeFiles(files());
  assert.deepEqual(
    release.boards["example"]?.map(({ name, size }) => [name, size]),
    [
      ["example-install.json", manifest().length],
      ["example-layout.toml", LAYOUT.length],
      ["example.bin", 8],
    ],
  );
});

/** Describes a release that gives these facts about itself. */
const describeFacts = (facts: object) =>
  describeFiles(files(undefined, undefined, JSON.stringify(facts)));

test("a release with an older or unknown console protocol is refused", async () => {
  const release = (protocol?: unknown) =>
    describeFacts({ "storage-format": 3, "console-protocol": protocol });
  await release(CONSOLE_PROTOCOL);
  await release(CONSOLE_PROTOCOL + 1);
  await assert.rejects(
    release(CONSOLE_PROTOCOL - 1),
    /development-2026-12-28-1fca2bf7b8 has the console protocol 4, and the page needs 5/,
  );
  for (const wrong of [undefined, null, "5", 5.5, 0])
    await assert.rejects(release(wrong), /no correct console-protocol/);
  const content = files();
  const sums = new TextDecoder().decode(content.get("SHA256SUMS"));
  content.set("SHA256SUMS", encode(sums.replace(/.*release\.json\n/, "")));
  await assert.rejects(
    describeFiles(content),
    /has no release\.json: its console protocol is unknown/,
  );
});

test("the firmware image shows if a board has the console protocol", async (t) => {
  const { withoutConsole, ...managed } = BOARD;
  for (const text of [LAYOUT, UPDATE_LAYOUT]) {
    const layout = await readLayout(text);
    const firmware = encode(`code ${identifyLayout(layout)} code`);
    checkConsole(managed, layout, firmware);
    checkConsole(BOARD, layout, encode("code sha256: code"));
    assert.throws(() => checkConsole(BOARD, layout, firmware), /must be false/);
    assert.throws(
      () => checkConsole(managed, layout, encode("code")),
      /withoutConsole of Example .* must be true/,
    );
  }
  // The pin and the build both compare the value.
  await assert.rejects(describeFiles(files(), managed), /must be true/);
  const content = files();
  await assert.rejects(
    copyRelease(
      await describeFiles(content),
      [managed],
      sourceOf(content),
      temporaryDirectory(t),
    ),
    /must be true/,
  );
});

test("a release names its storage format", async (t) => {
  const content = files();
  const release = await describeFiles(content);
  assert.equal(release.storageFormat, 3);
  for (const wrong of [undefined, "1", 0])
    await assert.rejects(
      describeFacts({ "console-protocol": 5, "storage-format": wrong }),
      /no correct storage-format/,
    );
  // A number that a person changed does not pass the build.
  const { storageFormat, ...unnamed } = release;
  const { facts, ...unproved } = release;
  const copy = (changed: Release) =>
    copyRelease(changed, [BOARD], sourceOf(content), temporaryDirectory(t));
  await copy(release);
  for (const changed of [{ ...release, storageFormat: 4 }, unnamed, unproved])
    await assert.rejects(copy(changed), /storage format differs/);
});

test("a new storage format needs the build date of each board with an equal table", () => {
  const releaseOf = (
    day: string,
    format?: number,
    offset = 0x8000,
  ): Release => ({
    repository: "owner/name",
    tag: `development-${day}-1fca2bf7b8`,
    ...(format !== undefined && { storageFormat: format }),
    boards: {},
    updates: {
      example: {
        manifest: { name: "example-update.json", size: 1, sha256: "" },
        image: "example.bin",
        partitionTable: { offset, rows: ["aa50"] },
      },
    },
  });
  const earlier = releaseOf("2026-12-28", 1);
  const check = (release: Release, storageSince?: string, before = earlier) =>
    checkStorageChange(before, release, [
      { ...BOARD, ...(storageSince !== undefined && { storageSince }) },
    ]);
  const later = releaseOf("2027-01-05", 2);
  assert.throws(
    () => check(later),
    /from 1 to 2\. Set storageSince .* after 2026-12-28, for: Example$/,
  );
  // The value of an earlier change does not protect against this one.
  assert.throws(() => check(later, "2026-12-28"), /Set storageSince/);
  check(later, "2027-01-05");
  check(releaseOf("2027-01-05", 1));
  // nanoflash refuses the update of a board with another table.
  check(releaseOf("2027-01-05", 2, 0x9000));
  check(releaseOf("2027-01-05"));
  check(later, undefined, releaseOf("2026-12-28"));
});

test("a file with another digest than the sums or the manifest is refused", async () => {
  const changed = files().set("example-layout.toml", encode("other"));
  await assert.rejects(describeFiles(changed), /example-layout.toml/);
  const image = [{ path: "example.bin", sha256: sha256(encode("other")) }];
  await assert.rejects(
    describeFiles(files(manifest({ image }))),
    /example.bin/,
  );
});

test("a manifest for another chip, without a layout or with a foreign file is refused", () => {
  const image = (name: string) => [{ path: name, sha256: "" }];
  for (const changes of [
    { chip: "esp32-s3" },
    { layout: undefined },
    { image: image("other.bin") },
    { image: image("example/../other.bin") },
  ])
    assert.throws(() => filesOfManifest(BOARD, manifest(changes)));
  assert.throws(() => filesOfManifest(BOARD, '{"board":[]}'));
});

test("the copy keeps correct files, replaces wrong ones and refuses the others", async (t) => {
  const directory = temporaryDirectory(t);
  const content = files();
  const release = await describeFiles(content);
  assert.equal(
    await copyRelease(release, [BOARD], sourceOf(content), directory),
    5,
  );
  assert.equal(
    await copyRelease(release, [BOARD], sourceOf(content), directory),
    0,
  );
  fs.writeFileSync(path.join(directory, "example.bin"), "damaged!");
  assert.equal(
    await copyRelease(release, [BOARD], sourceOf(content), directory),
    1,
  );
  content.set("example.bin", encode("changed!"));
  fs.writeFileSync(path.join(directory, "example.bin"), "damaged!");
  await assert.rejects(
    copyRelease(release, [BOARD], sourceOf(content), directory),
    /different from release.json/,
  );
  fs.writeFileSync(path.join(directory, "foreign"), "");
  await assert.rejects(
    copyRelease(release, [BOARD], sourceOf(files()), directory),
    /not in the release/,
  );
});

test("a filled image covers its partition, and the manifest has its digest", async (t) => {
  const directory = temporaryDirectory(t);
  const read = (name: string) => fs.readFileSync(path.join(directory, name));
  const content = files();
  const release = await describeFiles(content, {
    ...BOARD,
    fillFirmware: true,
  });
  assert.equal(
    await copyRelease(release, [BOARD], sourceOf(content), directory),
    5,
  );
  const image = read("example.bin");
  assert.equal(image.length, 4096);
  assert.equal(image.subarray(0, 8).toString(), "firmware");
  assert.ok(image.subarray(8).every((byte) => byte === 0xff));
  assert.ok(read("example-update.json").equals(read("example-install.json")));
  const [entry] = filesOfManifest(
    BOARD,
    read("example-install.json").toString(),
  ).filter(({ name }) => name === "example.bin");
  assert.equal(entry?.sha256, sha256(image));
  assert.equal(
    await copyRelease(release, [BOARD], sourceOf(content), directory),
    0,
  );
  // The files of the release without the filling are replaced.
  fs.writeFileSync(path.join(directory, "example.bin"), "firmware");
  fs.writeFileSync(path.join(directory, "example-install.json"), manifest());
  assert.equal(
    await copyRelease(release, [BOARD], sourceOf(content), directory),
    2,
  );
  assert.equal(read("example.bin").length, 4096);
  assert.ok(read("example-install.json").includes(sha256(image)));
});

test("an image that does not fit in its partition is refused", async (t) => {
  const large = "f".repeat(4097);
  const image = {
    partition: "firmware",
    path: "example.bin",
    sha256: sha256(encode(large)),
  };
  const content = files(manifest({ image: [image] }), large);
  for (const fillFirmware of [false, true])
    await assert.rejects(
      describeFiles(content, { ...BOARD, fillFirmware }),
      /example.bin is larger than the partition firmware/,
    );
  await assert.rejects(
    describeFiles(
      files(manifest({ image: [{ ...image, partition: "x" }] }), large),
    ),
    /example.bin has no partition/,
  );
  // The build refuses such an image too, if release.json has it.
  const names = ["example-install.json", "example-layout.toml", "example.bin"];
  const entries = names.map((name) => {
    const bytes = content.get(name) ?? new Uint8Array();
    return { name, size: bytes.length, sha256: sha256(bytes) };
  });
  await assert.rejects(
    copyRelease(
      {
        repository: "owner/name",
        tag: TAG,
        boards: { example: entries },
        updates: {},
      },
      [BOARD],
      sourceOf(content),
      temporaryDirectory(t),
    ),
    /larger than the partition/,
  );
});

test("an installation on the Arduino leaves no byte of an earlier storage", () => {
  // The builds of 15 to 22 December 2026 had the storage at 0x80000-0x100000.
  // This one has the firmware at 0x10000 and the storage at 0x90000.
  const files = RELEASE.boards["nano-33-ble"] ?? [];
  const sizeOf = (name: string) => {
    const file = files.find((candidate) => candidate.name === name);
    return file?.filled?.size ?? file?.size ?? 0;
  };
  assert.equal(0x10000 + sizeOf("nano-33-ble.bin"), 0x90000);
  assert.equal(0x90000 + sizeOf("nano-33-ble-storage.img"), 0x100000);
});

/** A layout as on the WT32-SC01 Plus: a boot selection, and one firmware slot. */
const UPDATE_LAYOUT = `[flash]
size = "1 MiB"
alignment = "4 KiB"
base-address = 0x0

[[partition]]
name = "bootloader"
role = "bootloader"
offset = 0x0
size = "32 KiB"

[[partition]]
name = "partition-table"
role = "partition-table"
offset = 0x8000
size = "4 KiB"

[[partition]]
name = "update-state"
role = "custom"
offset = 0x9000
size = "8 KiB"
espressif = { type = "data", subtype = "ota" }

[[partition]]
name = "firmware"
role = "firmware"
offset = 0x10000
size = "64 KiB"

[[partition]]
name = "storage"
role = "storage"
offset = 0x20000
size = "64 KiB"
filesystem = "littlefs"
`;
const IMAGE = {
  offset: 0x10000,
  path: "example.bin",
  sha256: sha256(encode("firmware")),
};
const update = (changes: object = {}) =>
  JSON.stringify({
    board: [
      {
        chip: "esp32",
        erase: [{ offset: 0x9000, size: 0x2000 }],
        image: [IMAGE],
        ...changes,
      },
    ],
  });
const describe = async (text: string) =>
  describeUpdate(
    BOARD,
    text,
    await readLayout(UPDATE_LAYOUT),
    filesOfManifest(BOARD, manifest()),
  );

test("an update has the partition table of its layout, without the padding", async () => {
  const description = await describe(update());
  assert.equal(description.image, "example.bin");
  assert.equal(description.partitionTable?.offset, 0x8000);
  const { rows } = description.partitionTable;
  assert.deepEqual(
    rows.map((row) => [row.length, row.slice(0, 4)]),
    [
      [64, "aa50"],
      [64, "aa50"],
      [64, "aa50"],
      [64, "ebeb"],
    ],
  );
  const { table } = await readLayout(UPDATE_LAYOUT);
  const padded = Buffer.alloc(0xc00, 0xff);
  Buffer.from(rows.join(""), "hex").copy(padded);
  assert.ok(padded.equals(table ?? new Uint8Array()));
});

test("an update that touches more than the firmware is refused", async () => {
  for (const [changes, message] of [
    [{ chip: "esp32-s3" }, /chip/],
    [{ layout: "example-layout.toml" }, /has a layout/],
    [{ image: [] }, /one image/],
    [{ image: [IMAGE, { ...IMAGE, offset: 0x20000 }] }, /one image/],
    [{ image: [{ ...IMAGE, offset: 0x20000 }] }, /another place/],
    [{ image: [{ ...IMAGE, path: "example-storage.img" }] }, /another firm/],
    [{ image: [{ ...IMAGE, sha256: "0" }] }, /another firmware/],
    [{ erase: [{ offset: 0x20000, size: 0x10000 }] }, /erases more/],
    [{ erase: [{ offset: 0x9000, size: 0x20000 }] }, /erases more/],
    [{ erase: [{ partition: "storage" }] }, /erases more/],
  ] as const)
    await assert.rejects(describe(update(changes)), message);
});

test("an update without a partition table writes only the firmware", async () => {
  const layout = await readLayout(LAYOUT);
  assert.equal(layout.table, undefined);
  const describe = (changes: object = {}, board = BOARD) =>
    describeUpdate(
      board,
      manifest(changes),
      layout,
      filesOfManifest(BOARD, manifest()),
    );
  // The rule of Platforms for the value that the firmware gives.
  const lines = "firmware 0x10000 0x1000\nstorage 0x11000 0x2000\n";
  assert.deepEqual(describe(), {
    image: "example.bin",
    flashLayout: `sha256:${sha256(encode(lines))}`,
  });
  const image = {
    partition: "firmware",
    path: "example.bin",
    sha256: sha256(encode("firmware")),
  };
  for (const [changes, message] of [
    [{ layout: "example-other.toml" }, /another layout/],
    [{ layout: undefined }, /another layout/],
    [{ image: [image, image] }, /one image/],
    [{ image: [{ ...image, sha256: "0" }] }, /another firmware/],
    [{ image: [{ ...image, partition: "storage" }] }, /another place/],
    [{ image: [{ ...image, offset: 0x11000 }] }, /another place/],
    [{ erase: [{ partition: "storage" }] }, /erases a region/],
  ] as const)
    assert.throws(() => describe(changes), message);
  // Without the question, nothing protects the data on the board.
  const { storageSince, ...unasked } = BOARD;
  assert.throws(() => describe({}, unasked), /no question/);
});

test("the copy holds the update, and a changed table in release.json is refused", async (t) => {
  const directory = temporaryDirectory(t);
  const content = files();
  content.set("example-layout.toml", encode(UPDATE_LAYOUT));
  content.set("example-update.json", encode(update()));
  content.delete("SHA256SUMS");
  const sums = [...content].map(([name, bytes]) => `${sha256(bytes)}  ${name}`);
  content.set("SHA256SUMS", encode(sums.join("\n")));
  const release = await describeFiles(content);
  assert.equal(
    await copyRelease(release, [BOARD], sourceOf(content), directory),
    5,
  );
  const present = release.updates["example"];
  assert.ok(present);
  const { offset = 0, rows = [] } = present.partitionTable ?? {};
  for (const partitionTable of [
    { offset: 0x9000, rows },
    { offset, rows: rows.slice(1) },
  ])
    await assert.rejects(
      copyRelease(
        {
          ...release,
          updates: { example: { ...present, partitionTable } },
        },
        [BOARD],
        sourceOf(content),
        directory,
      ),
      /differs from its layout/,
    );
});

test("the page expects the table that Platforms names for the WT32-SC01 Plus", () => {
  const [plus] = BOARDS;
  assert.ok(plus);
  const table = expectedTable(plus);
  assert.equal(table?.offset, 0x10000);
  const padded = Buffer.alloc(0xc00, 0xff);
  padded.set(table.bytes);
  // Platforms identifies a layout by this digest (its decision record 0117).
  assert.equal(
    sha256(padded),
    "e5cce13cacf3cbf5adbd58305a6194f54311a2aa9a7f512057eb69c1608d8ec6",
  );
  assert.equal(downloadSize(plus, "update"), 3_786_928 + 613);
});

test("the page asks for the build date of each board that needs it", () => {
  // The table of these boards does not show the storage format of the release.
  assert.deepEqual(
    BOARDS.flatMap(({ identifier, storageSince }) =>
      storageSince ? [[identifier, storageSince]] : [],
    ),
    [
      ["wt32-sc01", "2026-12-28"],
      ["nano-33-ble", "2026-12-28"],
      ["esp32-generic", "2026-12-28"],
    ],
  );
});
