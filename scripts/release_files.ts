// Reads, checks and copies the files of one release of Platforms.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";

import type { SupportedBoard } from "../src/firmware/boards.ts";
import {
  manifestName,
  type Release,
  type ReleaseFile,
} from "../src/firmware/release.ts";

/** Reads one file of a release by its name. */
export type Source = (name: string) => Promise<Uint8Array>;

const SUMS = "SHA256SUMS";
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
    readonly image: readonly {
      readonly partition?: string;
      readonly path: string;
      readonly sha256: string;
    }[];
  }[];
}

/**
 * Reads the files that a manifest names, and refuses a manifest that this page
 * cannot use for a new installation. nanoflash checks the rest.
 */
export function filesOfManifest(
  board: SupportedBoard,
  text: string,
): { name: string; sha256?: string; partition?: string }[] {
  const name = manifestName(board);
  const [entry, ...others] = (JSON.parse(text) as Manifest).board;
  if (entry === undefined || others.length > 0)
    throw new Error(`${name} must hold one board`);
  if (entry.chip !== board.chip)
    throw new Error(`${name} is for the chip ${entry.chip}`);
  if (entry.layout === undefined) throw new Error(`${name} has no layout`);
  const files = [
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

/** The size of a partition in a layout file of Platforms, in bytes. */
export function partitionSize(layout: string, partition: string): number {
  for (const block of layout.split("[[partition]]").slice(1)) {
    if (/^name = "([^"]+)"$/m.exec(block)?.[1] !== partition) continue;
    const size = /^size = "(\d+) KiB"$/m.exec(block)?.[1];
    if (size !== undefined) return Number(size) * 1024;
  }
  throw new Error(`the layout gives no size of the partition ${partition}`);
}

/** Adds bytes with the value of erased flash memory. */
function fill(bytes: Uint8Array, size: number): Uint8Array {
  if (bytes.length > size)
    throw new Error(`${bytes.length} bytes do not fit in ${size} bytes`);
  const filled = new Uint8Array(size).fill(0xff);
  filled.set(bytes);
  return filled;
}

/** Describes a release: the size and the digest of each file that the page needs. */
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
  const entries: Record<string, ReleaseFile[]> = {};
  for (const board of boards) {
    const manifest = await read(manifestName(board));
    const files: ReleaseFile[] = [manifest.file];
    let layout = "";
    for (const { name, sha256: expected, partition } of filesOfManifest(
      board,
      text.decode(manifest.bytes),
    )) {
      const { bytes, file } = await read(name, expected);
      if (expected === undefined) layout = text.decode(bytes);
      if (!board.fillFirmware || partition !== FIRMWARE) {
        files.push(file);
        continue;
      }
      const filled = fill(bytes, partitionSize(layout, FIRMWARE));
      files.push({
        ...file,
        filled: { size: filled.length, sha256: sha256(filled) },
      });
    }
    entries[board.identifier] = files;
  }
  return { repository, tag, boards: entries };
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
 * content is not read again. Returns the number of files that it read.
 */
export async function copyRelease(
  release: Release,
  source: Source,
  directory: string,
): Promise<number> {
  fs.mkdirSync(directory, { recursive: true });
  const boards = Object.values(release.boards);
  const names = new Set(boards.flat().map(({ name }) => name));
  for (const present of fs.readdirSync(directory))
    if (!names.has(present))
      throw new Error(`${path.join(directory, present)} is not in the release`);
  let count = 0;
  for (const files of boards)
    for (const [index, file] of files.entries()) {
      // The first file of a board is its manifest.
      const change = (bytes: Uint8Array, direction: "fill" | "restore") =>
        index === 0 ? changeDigests(bytes, files, direction) : bytes;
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
  return count;
}
