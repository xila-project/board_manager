import type { SupportedBoard } from "./boards.ts";
import pinned from "./release.json" with { type: "json" };

export interface ReleaseFile {
  readonly name: string;
  readonly size: number;
  readonly sha256: string;
  /** The file of the page, if the build fills the file of the release. */
  readonly filled?: { readonly size: number; readonly sha256: string };
}

/** What an update of the firmware writes, and the board that it needs. */
export interface UpdateDescription {
  readonly manifest: ReleaseFile;
  /** The name of the firmware image, which is also a file of the installation. */
  readonly image: string;
  /** The partition table that the board must have. Some boards have none. */
  readonly partitionTable?: {
    readonly offset: number;
    /** Hexadecimal rows of 32 bytes: the partitions, then the MD5 digest. */
    readonly rows: readonly string[];
  };
  /**
   * The layout that the firmware names in its identity. Only for a board without
   * a partition table: on another board, the table in the flash memory decides.
   */
  readonly flashLayout?: string;
}

/**
 * The files of one release of xila-project/platforms. `scripts/pin_release.ts`
 * writes release.json, and `scripts/copy_release.ts` copies the files to
 * `public/boards/` and compares them with it.
 */
export interface Release {
  readonly repository: string;
  readonly tag: string;
  /**
   * The format of the storage that this firmware reads and writes. Missing if
   * the release does not name it.
   */
  readonly storageFormat?: number;
  /** The file of the release that names the storage format. */
  readonly facts?: ReleaseFile;
  /** The files for a new installation of each board. */
  readonly boards: Readonly<Record<string, readonly ReleaseFile[]>>;
  /** The updates that keep the data. */
  readonly updates: Readonly<Record<string, UpdateDescription>>;
}

export const RELEASE: Release = pinned;

const DEVELOPMENT_TAG = /^development-(\d{4}-\d{2}-\d{2})-([0-9a-f]{7,40})$/;

/** The day and the commit in the tag of a development release. */
export function readTag(tag: string): { date: string; commit: string } {
  const [, date, commit] = DEVELOPMENT_TAG.exec(tag) ?? [];
  if (date === undefined || commit === undefined)
    throw new Error(`${tag} is not the tag of a development release`);
  return { date, commit };
}

export type Variant = "install" | "update";

export function manifestName(
  { identifier }: SupportedBoard,
  variant: Variant,
): string {
  return `${identifier}-${variant}.json`;
}

/** The address of a manifest of a board, relative to the page. */
export function manifestAddress(
  board: SupportedBoard,
  variant: Variant,
): string {
  return `boards/${RELEASE.tag}/${manifestName(board, variant)}`;
}

/** The bytes that the browser downloads for a board. */
export function downloadSize(
  { identifier }: SupportedBoard,
  variant: Variant,
): number {
  const files = RELEASE.boards[identifier] ?? [];
  const sizeOf = (used: readonly ReleaseFile[]) =>
    used.reduce((sum, { size, filled }) => sum + (filled?.size ?? size), 0);
  if (variant === "install") return sizeOf(files);
  const { manifest, image } = RELEASE.updates[identifier] ?? {};
  return manifest
    ? sizeOf([manifest, ...files.filter(({ name }) => name === image)])
    : 0;
}

/** The partition table that a board must have before an update, if it has one. */
export function expectedTable({
  identifier,
}: SupportedBoard): { bytes: Uint8Array; offset: number } | undefined {
  const table = RELEASE.updates[identifier]?.partitionTable;
  if (table === undefined) return undefined;
  const digits = table.rows.join("").match(/../g) ?? [];
  return {
    bytes: Uint8Array.from(digits, (byte) => Number.parseInt(byte, 16)),
    offset: table.offset,
  };
}
