// Reads, checks and copies the files of one release of Platforms.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";

import type { PartitionReport } from "nanoflash";

import type { SupportedBoard } from "../src/firmware/boards.ts";
import {
  manifestName,
  readTag,
  type Release,
  type ReleaseFile,
  type UpdateDescription,
} from "../src/firmware/release.ts";
import { CONSOLE_PROTOCOL } from "../src/serial/console_module.ts";
import { readLayout, type Layout } from "./layout.ts";

/** Reads one file of a release by its name. */
export type Source = (name: string) => Promise<Uint8Array>;

const SUMS = "SHA256SUMS";
/** The facts of a release that are valid for all boards. */
const FACTS = "release.json";
const FILE_NAME = /^[a-z0-9][a-z0-9.-]*$/;
const SHA256 = /^[0-9a-f]{64}$/;
// The largest file of a release, the firmware or the storage of a board with
// 16 MiB of flash memory, is far below this limit.
const LARGEST_FILE = 16 * 1024 * 1024;
const TIMEOUT_MILLISECONDS = 60_000;
const ATTEMPTS = 3;

export function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Reads the files from GitHub. A network error or a server error is tried again. */
export function fromGitHub(repository: string, tag: string): Source {
  const base = `https://github.com/${repository}/releases/download/${tag}`;
  return async (name) => {
    for (let attempt = 1; ; attempt += 1) {
      const response = await fetch(`${base}/${name}`, {
        signal: AbortSignal.timeout(TIMEOUT_MILLISECONDS),
      }).catch((error: unknown) => {
        if (attempt === ATTEMPTS) throw error;
        return undefined;
      });
      if (response?.ok) {
        const length = Number(response.headers.get("content-length"));
        if (length > LARGEST_FILE) throw new Error(`${name} is too large`);
        return new Uint8Array(await response.arrayBuffer());
      }
      if (
        response !== undefined &&
        (response.status < 500 || attempt === ATTEMPTS)
      )
        throw new Error(`${name}: the server answered ${response.status}`);
      await wait(1000 * attempt);
    }
  };
}

/** Reads the files from a directory with a downloaded release. */
export function fromDirectory(directory: string): Source {
  return (name) => fs.promises.readFile(path.join(directory, name));
}

/** Selects the directory of XILA_BOARD_RELEASE_DIRECTORY, else GitHub. */
export function selectSource(repository: string, tag: string): Source {
  const directory = process.env["XILA_BOARD_RELEASE_DIRECTORY"];
  return directory ? fromDirectory(directory) : fromGitHub(repository, tag);
}

interface Manifest {
  readonly board: readonly {
    readonly chip: string;
    readonly layout?: string;
    readonly erase?: readonly {
      readonly offset?: number;
      readonly size?: number;
    }[];
    readonly image: readonly {
      readonly partition?: string;
      readonly offset?: number;
      readonly path: string;
      readonly sha256: string;
    }[];
  }[];
}

/** Reads the only board of a manifest. */
function readBoard(board: SupportedBoard, name: string, text: string) {
  const [entry, ...others] = (JSON.parse(text) as Manifest).board;
  if (entry === undefined || others.length > 0)
    throw new Error(`${name} must hold one board`);
  if (entry.chip !== board.chip)
    throw new Error(`${name} is for the chip ${entry.chip}`);
  return entry;
}

interface ManifestFile {
  readonly name: string;
  /** Missing for the layout. */
  readonly sha256?: string;
  readonly partition?: string;
}

/**
 * Reads the files that a manifest names, the layout first, and refuses a manifest that this page
 * cannot use for a new installation. nanoflash checks the rest.
 */
export function filesOfManifest(
  board: SupportedBoard,
  text: string,
): [layout: ManifestFile, ...images: ManifestFile[]] {
  const name = manifestName(board, "install");
  const entry = readBoard(board, name, text);
  if (entry.layout === undefined) throw new Error(`${name} has no layout`);
  const files: [ManifestFile, ...ManifestFile[]] = [
    { name: entry.layout },
    ...entry.image.map(({ path: name, sha256, partition }) => ({
      name,
      sha256,
      ...(partition === undefined ? {} : { partition }),
    })),
  ];
  for (const file of files)
    if (!FILE_NAME.test(file.name) || !file.name.startsWith(board.identifier))
      throw new Error(`${name} names the file ${file.name}`);
  return files;
}

const FIRMWARE = "firmware";

/** Finds the partition of an image, and refuses an image that does not fit in it. */
function partitionOf(
  { partitions }: Layout,
  { name, partition }: ManifestFile,
  size: number,
): PartitionReport {
  const place = partitions.find((entry) => entry.name === partition);
  if (place === undefined) throw new Error(`${name} has no partition`);
  if (size > place.size)
    throw new Error(`${name} is larger than the partition ${place.name}`);
  return place;
}

/** Adds bytes with the value of erased flash memory. */
function fill(bytes: Uint8Array, size: number): Uint8Array {
  const filled = new Uint8Array(size).fill(0xff);
  filled.set(bytes);
  return filled;
}

/** The boot loader reads the start of the firmware slot from this partition. */
const BOOT_SELECTION = "update-state";
const ROW_SIZE = 32;
/** The first bytes of the row after the partitions: the MD5 digest of the table. */
const DIGEST_ROW = "ebeb";

/**
 * The value that a firmware with the console protocol gives for its layout: the
 * digest of the partition table with its padding or, without a table, of one
 * line for each partition (decision record 0118 of Platforms).
 */
export function identifyLayout({ partitions, table }: Layout): string {
  const lines = partitions.map(
    ({ name, offset, size }) =>
      `${name} 0x${offset.toString(16)} 0x${size.toString(16)}\n`,
  );
  return `sha256:${sha256(table ?? new TextEncoder().encode(lines.join("")))}`;
}

/**
 * Compares `withoutConsole` with the firmware image. Only a firmware with the
 * console protocol holds the text that identifies its layout.
 */
export function checkConsole(
  { name, withoutConsole = false }: SupportedBoard,
  layout: Layout,
  firmware: Uint8Array,
): void {
  if (Buffer.from(firmware).includes(identifyLayout(layout)) === withoutConsole)
    throw new Error(
      `withoutConsole of ${name} in src/firmware/boards.ts must be ${!withoutConsole}: the firmware image shows it`,
    );
}

/**
 * Describes the update of a board, and refuses an update manifest that touches
 * more than the firmware and the boot selection. The page can then say that the
 * storage stays. A board without a partition table needs `storageSince`, because
 * nanoflash cannot compare anything on it.
 */
export function describeUpdate(
  board: SupportedBoard,
  text: string,
  { partitions, table }: Layout,
  installation: readonly ManifestFile[],
): Omit<UpdateDescription, "manifest"> {
  const name = manifestName(board, "update");
  const { layout, image, erase = [] } = readBoard(board, name, text);
  const [firmware, ...others] = image;
  if (firmware === undefined || others.length > 0)
    throw new Error(`${name} must hold one image`);
  const present = installation.find((file) => file.name === firmware.path);
  if (present === undefined || present.sha256 !== firmware.sha256)
    throw new Error(`${name} has another firmware than the installation`);
  if (table === undefined) {
    if (board.storageSince === undefined)
      throw new Error(`${board.name} has no question before an update`);
    if (layout !== installation[0]?.name)
      throw new Error(`${name} has another layout`);
    if (firmware.partition !== FIRMWARE || firmware.offset !== undefined)
      throw new Error(`${name} writes the firmware at another place`);
    if (erase.length > 0) throw new Error(`${name} erases a region`);
    return {
      image: firmware.path,
      flashLayout: identifyLayout({ partitions, table }),
    };
  }
  // With a layout, nanoflash would also write a partition table.
  if (layout !== undefined) throw new Error(`${name} has a layout`);
  const place = partitions.find((entry) => entry.name === present.partition);
  if (place === undefined || place.offset !== firmware.offset)
    throw new Error(`${name} writes the firmware at another place`);
  const selection = partitions.find((entry) => entry.name === BOOT_SELECTION);
  for (const { offset, size } of erase)
    if (offset !== selection?.offset || size !== selection?.size)
      throw new Error(`${name} erases more than the boot selection`);
  const offset = partitions.find(
    ({ role }) => role === "partition-table",
  )?.offset;
  const rows: string[] = [];
  for (let start = 0; !rows.at(-1)?.startsWith(DIGEST_ROW); start += ROW_SIZE) {
    if (start >= table.length) throw new Error("the table has no digest");
    rows.push(
      Buffer.from(table.subarray(start, start + ROW_SIZE)).toString("hex"),
    );
  }
  if (offset === undefined) throw new Error("the table has no place");
  return { image: firmware.path, partitionTable: { offset, rows } };
}

type Fact = "storage-format" | "console-protocol";

/** Reads one of the facts that the page uses. Later releases can have others. */
function readFact(text: string, name: Fact): number {
  const fact = (JSON.parse(text) as Partial<Record<Fact, unknown>>)[name];
  if (typeof fact !== "number" || !Number.isSafeInteger(fact) || fact < 1)
    throw new Error(`${FACTS} has no correct ${name}`);
  return fact;
}

/**
 * Describes a release: the size and the digest of each file that the page needs.
 * Refuses a release whose console protocol is older than the one of the page, or
 * not known: after the installation, the page could not manage the board.
 */
export async function describeRelease(
  repository: string,
  tag: string,
  boards: readonly SupportedBoard[],
  source: Source,
): Promise<Release> {
  const text = new TextDecoder();
  const sums = new Map(
    text
      .decode(await source(SUMS))
      .trim()
      .split("\n")
      .map((line) => {
        const [digest = "", name = ""] = line.split(/ [ *]/);
        if (!SHA256.test(digest)) throw new Error(`${SUMS} has a wrong line`);
        return [name, digest] as const;
      }),
  );
  const read = async (name: string, expected?: string) => {
    const bytes = await source(name);
    const digest = sha256(bytes);
    if (digest !== sums.get(name) || digest !== (expected ?? digest))
      throw new Error(`${name} has a different digest in the release`);
    return { bytes, file: { name, size: bytes.length, sha256: digest } };
  };
  if (!sums.has(FACTS))
    throw new Error(`${tag} has no ${FACTS}: its console protocol is unknown`);
  const facts = await read(FACTS);
  const content = text.decode(facts.bytes);
  const protocol = readFact(content, "console-protocol");
  if (protocol < CONSOLE_PROTOCOL)
    throw new Error(
      `${tag} has the console protocol ${protocol}, and the page needs ${CONSOLE_PROTOCOL}`,
    );
  const entries: Record<string, ReleaseFile[]> = {};
  const updates: Record<string, UpdateDescription> = {};
  for (const board of boards) {
    const manifest = await read(manifestName(board, "install"));
    const installation = filesOfManifest(board, text.decode(manifest.bytes));
    const [layoutFile, ...images] = installation;
    const { bytes, file } = await read(layoutFile.name);
    const layout = await readLayout(text.decode(bytes));
    const files: ReleaseFile[] = [manifest.file, file];
    const contents = new Map<string, Uint8Array>();
    for (const image of images) {
      const { bytes, file } = await read(image.name, image.sha256);
      contents.set(image.name, bytes);
      const place = partitionOf(layout, image, bytes.length);
      if (!board.fillFirmware || image.partition !== FIRMWARE) {
        files.push(file);
        continue;
      }
      const filled = fill(bytes, place.size);
      files.push({
        ...file,
        filled: { size: filled.length, sha256: sha256(filled) },
      });
    }
    entries[board.identifier] = files;
    const update = await read(manifestName(board, "update"));
    const description = describeUpdate(
      board,
      text.decode(update.bytes),
      layout,
      installation,
    );
    checkConsole(
      board,
      layout,
      contents.get(description.image) ?? new Uint8Array(),
    );
    updates[board.identifier] = { manifest: update.file, ...description };
  }
  return {
    repository,
    tag,
    storageFormat: readFact(content, "storage-format"),
    facts: facts.file,
    boards: entries,
    updates,
  };
}

type Content = Pick<ReleaseFile, "size" | "sha256">;

function matches(bytes: Uint8Array, content: Content): boolean {
  return bytes.length === content.size && sha256(bytes) === content.sha256;
}

/**
 * Writes the digests of the filled files into a manifest, or takes them out.
 * Each digest has the same length, so the size of the manifest stays.
 */
function changeDigests(
  manifest: Uint8Array,
  files: readonly ReleaseFile[],
  direction: "fill" | "restore",
): Uint8Array {
  let text = new TextDecoder().decode(manifest);
  for (const { sha256, filled } of files)
    if (filled)
      text =
        direction === "fill"
          ? text.replace(sha256, filled.sha256)
          : text.replace(filled.sha256, sha256);
  return new TextEncoder().encode(text);
}

/**
 * Copies the files of a release to a directory, and fills the files that need
 * it after the check of their digest. A file that is there with the correct
 * content is not read again. Then it checks the images and the updates. Returns
 * the number of files that it read.
 */
export async function copyRelease(
  release: Release,
  supported: readonly SupportedBoard[],
  source: Source,
  directory: string,
): Promise<number> {
  fs.mkdirSync(directory, { recursive: true });
  const manifests = new Set<string>();
  const boards = Object.entries(release.boards).map(([identifier, files]) => {
    const update = release.updates[identifier];
    // The first file of a board is the manifest of its installation.
    for (const manifest of [files[0], update?.manifest])
      if (manifest) manifests.add(manifest.name);
    return update ? [...files, update.manifest] : files;
  });
  if (release.facts) boards.push([release.facts]);
  const names = new Set(boards.flat().map(({ name }) => name));
  for (const present of fs.readdirSync(directory))
    if (!names.has(present))
      throw new Error(`${path.join(directory, present)} is not in the release`);
  let count = 0;
  for (const files of boards)
    for (const file of files) {
      const change = (bytes: Uint8Array, direction: "fill" | "restore") =>
        manifests.has(file.name)
          ? changeDigests(bytes, files, direction)
          : bytes;
      const destination = path.join(directory, file.name);
      if (fs.existsSync(destination)) {
        const present = fs.readFileSync(destination);
        const restored = change(present, "restore");
        if (
          matches(restored, file.filled ?? file) &&
          present.equals(change(restored, "fill"))
        )
          continue;
      }
      const bytes = await source(file.name);
      if (!matches(bytes, file))
        throw new Error(`${file.name} is different from release.json`);
      const content = file.filled ? fill(bytes, file.filled.size) : bytes;
      if (file.filled && !matches(content, file.filled))
        throw new Error(`${file.name} is different after the filling`);
      fs.writeFileSync(destination, change(content, "fill"));
      count += 1;
    }
  await checkRelease(release, supported, directory);
  return count;
}

/**
 * Refuses a release with another storage format than the pinned one, if the
 * page would not ask for the build date of a board. nanoflash does not see the
 * difference on a board with an equal partition table, and the firmware does not
 * start on the old storage.
 */
export function checkStorageChange(
  earlier: Release,
  release: Release,
  supported: readonly SupportedBoard[],
): void {
  const [before, after] = [earlier.storageFormat, release.storageFormat];
  if (before === undefined || after === undefined || before === after) return;
  const { date } = readTag(earlier.tag);
  const names = supported
    .filter(({ identifier, storageSince = "" }) => {
      const present = earlier.updates[identifier];
      const next = release.updates[identifier];
      return (
        present &&
        next &&
        isDeepStrictEqual(present.partitionTable, next.partitionTable) &&
        storageSince <= date
      );
    })
    .map(({ name }) => name);
  if (names.length > 0)
    throw new Error(
      `The storage format changed from ${before} to ${after}. Set storageSince in src/firmware/boards.ts to the day of the first release with the format ${after}, which must be after ${date}, for: ${names.join(", ")}`,
    );
}

/**
 * Checks that each image fits in its partition, and compares the updates and the
 * storage format in release.json, and `withoutConsole`, with the copied files.
 */
async function checkRelease(
  { updates, storageFormat, facts }: Release,
  supported: readonly SupportedBoard[],
  directory: string,
): Promise<void> {
  const read = (name: string) =>
    fs.readFileSync(path.join(directory, name), "utf8");
  if (storageFormat !== (facts && readFact(read(facts.name), "storage-format")))
    throw new Error("the storage format differs from the file of the release");
  for (const board of supported) {
    const installation = filesOfManifest(
      board,
      read(manifestName(board, "install")),
    );
    const [layoutFile, ...images] = installation;
    const layout = await readLayout(read(layoutFile.name));
    for (const image of images)
      partitionOf(
        layout,
        image,
        fs.statSync(path.join(directory, image.name)).size,
      );
    const { manifest, ...present } = updates[board.identifier] ?? {};
    if (manifest === undefined) continue;
    const correct = describeUpdate(
      board,
      read(manifest.name),
      layout,
      installation,
    );
    if (!isDeepStrictEqual(present, correct))
      throw new Error(`the update of ${board.name} differs from its layout`);
    checkConsole(
      board,
      layout,
      fs.readFileSync(path.join(directory, correct.image)),
    );
  }
}
