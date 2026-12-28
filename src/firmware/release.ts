import type { SupportedBoard } from "./boards.ts";
import pinned from "./release.json" with { type: "json" };

export interface ReleaseFile {
  readonly name: string;
  readonly size: number;
  readonly sha256: string;
  /** The file of the page, if the build fills the file of the release. */
  readonly filled?: { readonly size: number; readonly sha256: string };
}

/**
 * The files of one release of xila-project/platforms. `scripts/pin_release.ts`
 * writes release.json, and `scripts/copy_release.ts` copies the files to
 * `public/boards/` and compares them with it.
 */
export interface Release {
  readonly repository: string;
  readonly tag: string;
  /** The files for a new installation of each board. */
  readonly boards: Readonly<Record<string, readonly ReleaseFile[]>>;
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

export function manifestName({ identifier }: SupportedBoard): string {
  return `${identifier}-install.json`;
}

/** The address of the manifest of a board, relative to the page. */
export function manifestAddress(board: SupportedBoard): string {
  return `boards/${RELEASE.tag}/${manifestName(board)}`;
}

/** The bytes that the browser downloads for a board. */
export function downloadSize({ identifier }: SupportedBoard): number {
  const files = RELEASE.boards[identifier] ?? [];
  return files.reduce(
    (sum, { size, filled }) => sum + (filled?.size ?? size),
    0,
  );
}
