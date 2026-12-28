import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";

import {
  copyRelease,
  describeRelease,
  filesOfManifest,
  partitionSize,
  sha256,
  type Source,
} from "../../scripts/release_files.ts";
import { BOARDS, type SupportedBoard } from "../../src/firmware/boards.ts";
import {
  downloadSize,
  manifestAddress,
  readTag,
  RELEASE,
} from "../../src/firmware/release.ts";

const BOARD: SupportedBoard = {
  identifier: "example",
  name: "Example",
  chip: "esp32",
  chipName: "ESP32",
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

/** The files of a small release, with correct sums. */
function files(text = manifest()): Map<string, Uint8Array> {
  const content = new Map([
    ["example-install.json", encode(text)],
    ["example-layout.toml", encode(LAYOUT)],
    ["example.bin", encode("firmware")],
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
    assert.ok(names.includes(path.basename(manifestAddress(board))));
    assert.ok(names.includes(`${board.identifier}-storage.img`));
    assert.ok(downloadSize(board) > 500_000);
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
  assert.equal(await copyRelease(release, sourceOf(content), directory), 3);
  assert.equal(await copyRelease(release, sourceOf(content), directory), 0);
  fs.writeFileSync(path.join(directory, "example.bin"), "damaged!");
  assert.equal(await copyRelease(release, sourceOf(content), directory), 1);
  content.set("example.bin", encode("changed!"));
  fs.writeFileSync(path.join(directory, "example.bin"), "damaged!");
  await assert.rejects(
    copyRelease(release, sourceOf(content), directory),
    /different from release.json/,
  );
  fs.writeFileSync(path.join(directory, "foreign"), "");
  await assert.rejects(
    copyRelease(release, sourceOf(files()), directory),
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
  assert.equal(await copyRelease(release, sourceOf(content), directory), 3);
  const image = read("example.bin");
  assert.equal(image.length, partitionSize(LAYOUT, "firmware"));
  assert.equal(image.subarray(0, 8).toString(), "firmware");
  assert.ok(image.subarray(8).every((byte) => byte === 0xff));
  const [entry] = filesOfManifest(
    BOARD,
    read("example-install.json").toString(),
  ).filter(({ name }) => name === "example.bin");
  assert.equal(entry?.sha256, sha256(image));
  assert.equal(await copyRelease(release, sourceOf(content), directory), 0);
  // The files of the release without the filling are replaced.
  fs.writeFileSync(path.join(directory, "example.bin"), "firmware");
  fs.writeFileSync(path.join(directory, "example-install.json"), manifest());
  assert.equal(await copyRelease(release, sourceOf(content), directory), 2);
  assert.equal(read("example.bin").length, 4096);
  assert.ok(read("example-install.json").includes(sha256(image)));
});

test("an image that does not fit in its partition is refused", async () => {
  const small = files().set("example-layout.toml", encode("[[partition]]"));
  assert.throws(() => partitionSize("[[partition]]", "firmware"));
  assert.equal(partitionSize(LAYOUT, "storage"), 8192);
  await assert.rejects(describeFiles(small, { ...BOARD, fillFirmware: true }));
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
