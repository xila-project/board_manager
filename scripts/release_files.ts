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
): { name: string; sha256?: string }[] {
  const name = manifestName(board);
  const [entry, ...others] = (JSON.parse(text) as Manifest).board;
  if (entry === undefined || others.length > 0)
    throw new Error(`${name} must hold one board`);
  if (entry.chip !== board.chip)
    throw new Error(`${name} is for the chip ${entry.chip}`);
  if (entry.layout === undefined) throw new Error(`${name} has no layout`);
  const files = [
    { name: entry.layout },
    ...entry.image.map((image) => ({ name: image.path, sha256: image.sha256 })),
  ];
  for (const file of files)
    if (!FILE_NAME.test(file.name) || !file.name.startsWith(board.identifier))
      throw new Error(`${name} names the file ${file.name}`);
  return files;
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
    const files = [manifest.file];
    for (const { name, sha256 } of filesOfManifest(
      board,
      text.decode(manifest.bytes),
    ))
      files.push((await read(name, sha256)).file);
    entries[board.identifier] = files;
  }
  return { repository, tag, boards: entries };
}

function matches(bytes: Uint8Array, file: ReleaseFile): boolean {
  return bytes.length === file.size && sha256(bytes) === file.sha256;
}

/**
 * Copies the files of a release to a directory. A file that is there with the
 * correct digest is not read again. Returns the number of files that it read.
 */
export async function copyRelease(
  release: Release,
  source: Source,
  directory: string,
): Promise<number> {
  fs.mkdirSync(directory, { recursive: true });
  const files = Object.values(release.boards).flat();
  const names = new Set(files.map(({ name }) => name));
  for (const present of fs.readdirSync(directory))
    if (!names.has(present))
      throw new Error(`${path.join(directory, present)} is not in the release`);
  let count = 0;
  for (const file of files) {
    const destination = path.join(directory, file.name);
    if (
      fs.existsSync(destination) &&
      matches(fs.readFileSync(destination), file)
    )
      continue;
    const bytes = await source(file.name);
    if (!matches(bytes, file))
      throw new Error(`${file.name} is different from release.json`);
    fs.writeFileSync(destination, bytes);
    count += 1;
  }
  return count;
}
