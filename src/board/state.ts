import type {
  Application,
  ApplicationManager,
  CatalogEntry,
  Settings,
} from "./board.ts";

/** What the page knows about the applications of a board after it read them. */
export interface ApplicationsState {
  readonly applications: readonly Application[];
  readonly free: number | undefined;
  /** Missing when the page cannot read the catalog. */
  readonly catalog: readonly CatalogEntry[] | undefined;
}

export interface AvailableUpdate {
  readonly installed: Application;
  readonly entry: CatalogEntry;
}

/** Reads the applications of a board, and the catalog at the same time. */
export async function readApplications(
  board: ApplicationManager,
): Promise<ApplicationsState> {
  const [applications, free, catalog] = await Promise.all([
    board.applications(),
    board.freeStorage(),
    // The list of the board is useful without the catalog.
    board.catalog().catch(() => undefined),
  ]);
  return { applications, free, catalog };
}

/** Whether a version is later than another one. Not for a version with a `-`. */
export function isLater(version: string, other: string): boolean {
  return version.localeCompare(other, "en", { numeric: true }) > 0;
}

/** The installed applications with a later version in the catalog. */
export function availableUpdates({
  applications,
  catalog = [],
}: ApplicationsState): AvailableUpdate[] {
  return applications.flatMap((installed) => {
    const entry = catalog.find(({ name }) => name === installed.name);
    return entry &&
      installed.version &&
      isLater(entry.version, installed.version)
      ? [{ installed, entry }]
      : [];
  });
}

/**
 * The applications of the catalog that are not on the board and that hold each
 * word of the search in their name or summary.
 */
export function searchCatalog(
  { applications, catalog = [] }: ApplicationsState,
  search: string,
): CatalogEntry[] {
  const installed = new Set(applications.map(({ name }) => name));
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return catalog.filter((entry) => {
    const text = `${entry.displayName} ${entry.summary}`.toLowerCase();
    return (
      !installed.has(entry.name) && words.every((word) => text.includes(word))
    );
  });
}

/** Counts the settings with another value. */
export function countChanges(before: Settings, after: Settings): number {
  const names = Object.keys(before) as (keyof Settings)[];
  return names.filter((name) => before[name] !== after[name]).length;
}
