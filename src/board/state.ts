import type {
  Application,
  Board,
  BoardDescription,
  CatalogEntry,
  Settings,
} from "./board.ts";

/** What the page knows about a board after it read the board. */
export interface BoardState {
  readonly description: BoardDescription;
  readonly applications: readonly Application[];
  readonly settings: Settings;
}

export interface AvailableUpdate {
  readonly installed: Application;
  readonly entry: CatalogEntry;
}

/** Reads a board. */
export async function readBoard(board: Board): Promise<BoardState> {
  const [description, applications, settings] = await Promise.all([
    board.describe(),
    board.applications(),
    board.settings(),
  ]);
  return { description, applications, settings };
}

/** The installed applications with another version in the catalog. */
export function availableUpdates(
  { applications }: BoardState,
  catalog: readonly CatalogEntry[],
): AvailableUpdate[] {
  return applications.flatMap((installed) => {
    const entry = catalog.find(({ name }) => name === installed.name);
    return entry === undefined || entry.version === installed.version
      ? []
      : [{ installed, entry }];
  });
}

/**
 * The applications of the catalog that are not on the board and that hold each
 * word of the search in their name or summary.
 */
export function searchCatalog(
  { applications }: BoardState,
  catalog: readonly CatalogEntry[],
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

const HOST_PART = "[a-z0-9]([a-z0-9-]*[a-z0-9])?";
const HOST = new RegExp(`^${HOST_PART}(\\.${HOST_PART})*$`, "i");
const HOST_LENGTH = 253;
const NETWORK_BYTES = 32;

export type SettingsFault = "time-server" | "network";

/** Finds the first setting that a board cannot use. */
export function findFault({
  timeServer,
  network,
}: Settings): SettingsFault | undefined {
  if (timeServer.length > HOST_LENGTH || !HOST.test(timeServer))
    return "time-server";
  const bytes = new TextEncoder().encode(network).length;
  return bytes > NETWORK_BYTES ? "network" : undefined;
}

/** Counts the settings with another value. */
export function countChanges(before: Settings, after: Settings): number {
  const names = Object.keys(before) as (keyof Settings)[];
  return names.filter((name) => before[name] !== after[name]).length;
}
